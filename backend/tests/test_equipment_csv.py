"""CSV parsing, exact schema, formula safety and preview/commit regression checks."""
import asyncio
import csv
import io
import os
import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock
from urllib.parse import urlparse
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient
from equipment_csv import CsvIn, EquipmentCsvService, parse_registry_csv, registry_csv, register_equipment_csv
from equipment_schema import HEADER
from inventory_workbook import equipment_status
from account_policy import REGIONAL_ROLES, role_allowed


def source(*rows):
    stream = io.StringIO(newline='')
    writer = csv.writer(stream)
    writer.writerow(HEADER)
    for changes in rows:
        row = {'Kit ID': 'EQ-SAT-001', 'Home Base': 'QLD', 'Serial no.': '00073', 'Equipment Type': 'Satellite Internet Kit', 'Equipment Name': 'Satellite kit', 'Status': 'Active', 'Attachments': '0', **changes}
        writer.writerow([row.get(key, '') for key in HEADER])
    return stream.getvalue()

class CsvTest(unittest.TestCase):
    def test_all_fields_and_text_numbers(self):
        rows, errors = parse_registry_csv('\ufeff' + source({'Legion ID': 'LGN304', 'Make / Model': 'Brand, Model', 'Registration no.': '455UMN', 'Last Serviced': '02/12/2026', 'Storage Location': 'Carpark 2', 'Attachments': '1'}))
        self.assertEqual(errors, [])
        self.assertEqual(rows[0]['serial_number'], '00073')
        self.assertEqual(rows[0]['legion_id'], 'LGN304')
        self.assertEqual(rows[0]['registration_number'], '455UMN')
        self.assertEqual(rows[0]['storage_location_text'], 'Carpark 2')
        self.assertEqual(rows[0]['last_serviced'], '2026-12-02')
        self.assertEqual(rows[0]['csv_attachment_count'], 1)
    def test_errors_do_not_turn_missing_fields_into_valid_records(self):
        for changes in ({'Home Base': 'Other'}, {'Equipment Name': ''}, {'Attachments': 'photo.jpg'}, {'Last Serviced': '31/02/2026'}, {'Status': ''}):
            rows, errors = parse_registry_csv(source(changes))
            self.assertEqual(rows, [])
            self.assertEqual(len(errors), 1)
        _, errors = parse_registry_csv(source({}, {'Kit ID': 'eq-sat-001'}))
        self.assertIn('repeated', errors[0]['message'])
        with self.assertRaises(ValueError): parse_registry_csv('Kit ID,Kit ID\nx,x')
        with self.assertRaises(ValueError): parse_registry_csv(','.join(HEADER))
    def test_csv_export_roundtrip_and_formula_guard(self):
        text = registry_csv([{'id': 'e', 'code': 'EQ-SAT-001', 'name': '=HYPERLINK("bad")', 'legion_id': 'LGN1', 'warehouse_id': 'NSW', 'serial_number': '00073', 'equipment_type': 'Tool', 'make_model': 'Brand\nModel', 'asset_status': 'Inactive', 'storage_location_text': 'Yard', 'registration_number': 'ABC123', 'csv_attachment_count': 1, 'last_serviced': '2026-12-02'}], []).decode('utf-8-sig')
        header, row = list(csv.reader(io.StringIO(text)))
        self.assertEqual(header, HEADER)
        self.assertTrue(row[6].startswith("'="), 'CSV must not evaluate user text as a spreadsheet formula')
        parsed, errors = parse_registry_csv(text)
        self.assertEqual(errors, [])
        self.assertEqual(parsed[0]['name'], '=HYPERLINK("bad")')
        self.assertEqual(parsed[0]['serial_number'], '00073')
        self.assertEqual(parsed[0]['asset_status'], 'Inactive')
        self.assertEqual(parsed[0]['csv_attachment_count'], 1)
        self.assertEqual(parsed[0]['make_model'], 'Brand\nModel')
    def test_asset_status_is_not_loan_status(self):
        self.assertEqual(equipment_status({'status': 'maintenance', 'registry_status': 'Available', 'asset_status': 'Inactive'}, None, '2026'), 'Inactive')
        self.assertEqual(equipment_status({'status': 'checked_out', 'asset_status': 'Active'}, {'status': 'out', 'due_at': '2025'}, '2026'), 'Overdue')
        self.assertEqual(parse_registry_csv(source({'Status': 'active'}))[0][0]['asset_status'], 'Active')
    def test_admin_required_for_import(self):
        actor = {'id': 'm', 'role': 'manager', 'warehouse_id': 'QLD'}
        async def user(): return actor
        def roles(*allowed):
            async def check(u=Depends(user)):
                if not role_allowed(u['role'], allowed): raise HTTPException(403)
                return u
            return check
        api = APIRouter(); register_equipment_csv(api, SimpleNamespace(), roles, lambda u, wh: wh, AsyncMock(), lambda: 'now', lambda: 'id')
        app = FastAPI(); app.include_router(api)
        with TestClient(app) as client:
            for role in ('manager', 'administrator_2', 'general_manager', 'driller'):
                actor['role'] = role
                self.assertEqual(client.post('/equipment-csv/preview', json={'csv_text': source({})}).status_code, 403)
                self.assertEqual(client.post('/equipment-csv/import', json={'csv_text': source({})}).status_code, 403)

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'), 'Requires isolated local Mongo integration runner')
class CsvMongoTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri = os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo', 'localhost', '127.0.0.1')
        self.client = AsyncIOMotorClient(uri)
        self.db = self.client['test_sis_csv_' + uuid.uuid4().hex]
        await self.db.equipment.create_index('code', unique=True)
        await self.db.bins.insert_one({'id': 'b1', 'code': 'SEC1-L1-B1', 'warehouse_id': 'QLD', 'active': True})
        self.user = {'id': 'a', 'name': 'Admin', 'role': 'admin'}
        self.audit = AsyncMock()
        self.service = EquipmentCsvService(self.db, self.audit, lambda: '2026-12-03', lambda: uuid.uuid4().hex)
    async def asyncTearDown(self):
        assert self.db.name.startswith('test_sis_csv_') and self.db.name != os.environ.get('DB_NAME')
        await self.client.drop_database(self.db.name)
        self.client.close()
    async def body_and_preview(self, text):
        body = CsvIn(csv_text=text)
        preview = await self.service.preview(body, self.user)
        return body.model_copy(update={'preview_hash': preview['preview_hash']}), preview
    async def test_preview_import_skip_and_locations(self):
        body, preview = await self.body_and_preview(source({'Storage Location': 'SEC1-L1-B1', 'Attachments': '1'}, {'Kit ID': 'EQ-TRL-002', 'Home Base': 'NSW', 'Status': 'Inactive', 'Storage Location': 'Carpark 2'}))
        self.assertEqual(await self.db.equipment.count_documents({}), 0, 'Preview must not write equipment')
        self.assertEqual(preview['create_count'], 2)
        result = await self.service.commit(body, self.user)
        self.assertEqual(result['created'], ['EQ-SAT-001', 'EQ-TRL-002'])
        active = await self.db.equipment.find_one({'code': 'EQ-SAT-001'})
        inactive = await self.db.equipment.find_one({'code': 'EQ-TRL-002'})
        self.assertEqual(active['status'], 'available')
        self.assertEqual(active['home_bin_id'], 'b1')
        self.assertNotIn('photo_path', active, 'An attachment count is not a photo')
        self.assertEqual(inactive['status'], 'maintenance')
        self.assertEqual(inactive['storage_location_text'], 'Carpark 2')
        self.assertIsNone(inactive['home_bin_id'])
        self.assertEqual(await self.db.equipment_loans.count_documents({}), 0)
        body, preview = await self.body_and_preview(body.csv_text)
        self.assertEqual(preview['skip_count'], 2)
        self.assertEqual((await self.service.commit(body, self.user))['created'], [])
    async def test_existing_active_loan_and_photo_untouched(self):
        existing = {'id': 'existing', 'code': 'EQ-SAT-001', 'name': 'Keep this', 'status': 'checked_out', 'current_loan_id': 'loan', 'photo_path': 'private/photo.jpg', 'warehouse_id': 'QLD'}
        await self.db.equipment.insert_one(dict(existing))
        before = await self.db.equipment.find_one({'id': 'existing'})
        body, _ = await self.body_and_preview(source({'Equipment Name': 'Do not overwrite'}))
        result = await self.service.commit(body, self.user)
        self.assertEqual(result['skipped'], ['EQ-SAT-001'])
        self.assertEqual(await self.db.equipment.find_one({'id': 'existing'}), before)
    async def test_validation_and_stale_preview_do_not_write(self):
        body, _ = await self.body_and_preview(source({}, {'Kit ID': 'BAD', 'Home Base': 'Other'}))
        with self.assertRaises(HTTPException): await self.service.commit(body, self.user)
        self.assertEqual(await self.db.equipment.count_documents({}), 0)
        body, _ = await self.body_and_preview(source({}))
        await self.db.equipment.insert_one({'id': 'changed', 'code': 'EQ-SAT-001'})
        with self.assertRaises(HTTPException) as error: await self.service.commit(body, self.user)
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(await self.db.equipment.count_documents({}), 1)
    async def test_concurrent_import_cannot_duplicate_kit_id(self):
        body, _ = await self.body_and_preview(source({}))
        await asyncio.gather(self.service.commit(body, self.user), self.service.commit(body, self.user), return_exceptions=True)
        self.assertEqual(await self.db.equipment.count_documents({'code': 'EQ-SAT-001'}), 1)

if __name__ == '__main__': unittest.main()
