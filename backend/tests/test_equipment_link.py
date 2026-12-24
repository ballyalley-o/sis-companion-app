"""Lookup integrity, historical provenance, RN allocation and live-loan projection."""
import asyncio
import csv
import io
import json
import os
import unittest
import uuid
from unittest.mock import AsyncMock, patch
from urllib.parse import urlparse
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from httpx import AsyncClient, ASGITransport
from equipment_schema import TRACKER_HEADER, HANDOVER_HEADER, tracker_values, handover_values
from equipment_link_csv import register_equipment_link_csv, LinkedCsvIn, LinkedEquipmentImport, latest_loans, source_date, csv_export, read_table
from equipment_handover import EquipmentHandover, next_record_number, tracker_row


def table(header, rows):
    stream = io.StringIO(newline='')
    writer = csv.writer(stream)
    writer.writerow(header)
    for row in rows:
        writer.writerow([row.get(key, '') for key in header])
    return stream.getvalue()


def files(**changes):
    place = json.dumps({'DisplayName': 'Site A', 'Address': {'State': 'NT'}, 'Coordinates': {'Latitude': -16, 'Longitude': 136}})
    logs = [
        {'Record no. (RN)': '0001', 'Kit ID': 'SL1', 'Action': 'Confirmed track', 'Event time': '11/7/2026', 'Handed over by': 'Warehouse', 'Rig no.': '05', 'Warehouse': 'QLD', 'Destination': place, 'Condition': 'Not checked', 'Accessory check': 'Not checked', 'Missing items or damage': 'Not checked'},
        {'Record no. (RN)': '0027', 'Kit ID': 'TRUCK', 'Action': 'Signed out', 'Event time': '12/2/2026', 'Handed over by': 'Warehouse', 'Received by': 'Collector', 'Rig no.': '21', 'Warehouse': 'QLD', 'Condition': 'Good'},
        {'Record no. (RN)': '0028', 'Kit ID': 'TRUCK', 'Action': 'Returned', 'Event time': '12/2/2026', 'Handed over by': 'Rig 21', 'Received by': 'Warehouse', 'Rig no.': '21', 'Warehouse': 'QLD', 'Condition': 'TBD', 'Accessory check': 'TBD', 'Missing items or damage': 'TBD'},
    ]
    trackers = [
        {'Kit ID': 'SL1', 'Status': 'Signed out', 'Current holder': 'Rig 05', 'Last confirmed location': place, 'Condition': 'Good', 'Missing items': 'Not checked', 'Latest Record no. (RN)': '0001', 'Last confirmed at': '11/7/2026 1:00 AM'},
        {'Kit ID': 'TRUCK', 'Status': 'Signed out', 'Current holder': 'Rig 21', 'Condition': 'TBD', 'Missing items': 'TBD', 'Latest Record no. (RN)': '0028', 'Last confirmed at': '12/2/2026 6:51 PM'},
    ]
    return LinkedCsvIn(handover_csv=table(HANDOVER_HEADER, logs), tracker_csv=table(TRACKER_HEADER, trackers), **changes)

class FormatTest(unittest.TestCase):
    def test_microsoft_dates_and_precision(self):
        self.assertEqual(source_date('12/2/2026'), '2026-12-02')
        self.assertEqual(source_date('11/7/2026'), '2026-11-07')
        self.assertEqual(source_date('11/10/2026 7:43 PM'), '2026-11-10T19:43:00+10:00')
        self.assertEqual(source_date(''), '')
        with self.assertRaises(ValueError): source_date('2/31/2026')
    def test_safe_csv_roundtrip(self):
        content = csv_export(HANDOVER_HEADER, [['0001', 'KIT', 'Confirmed track', '2026-11-07', '=BAD()', '', '', '', 'QLD', '', 'Not checked', '', '', '', '']])
        parsed = read_table(content.decode('utf-8-sig'), HANDOVER_HEADER)
        self.assertEqual(parsed[0]['Record no. (RN)'], '0001')
        self.assertEqual(parsed[0]['Handed over by'], '=BAD()')

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'), 'Requires isolated local Mongo integration runner')
class LinkedTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri = os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo', 'localhost', '127.0.0.1')
        self.client = AsyncIOMotorClient(uri)
        self.db = self.client['test_sis_link_' + uuid.uuid4().hex]
        await self.db.equipment_handovers.create_index('id', unique=True)
        await self.db.equipment_handovers.create_index('record_number', unique=True)
        await self.db.equipment_record_numbers.create_index('event_id', unique=True)
        await self.db.equipment.create_index('code', unique=True)
        await self.db.equipment_loans.create_index('id', unique=True)
        await self.db.equipment.insert_many([
            {'id': 'sl', 'code': 'SL1', 'name': 'Satellite kit', 'asset_status': 'Active', 'status': 'available', 'registry_status': 'Available', 'warehouse_id': 'QLD', 'current_loan_id': None, 'photo_path': 'keep/photo.jpg'},
            {'id': 'truck', 'code': 'TRUCK', 'name': 'Truck', 'asset_status': 'Active', 'status': 'available', 'registry_status': 'Available', 'warehouse_id': 'QLD', 'current_loan_id': None},
        ])
        self.actor = {'id': 'admin', 'name': 'Admin', 'role': 'admin'}
        self.service = LinkedEquipmentImport(self.db, AsyncMock(), lambda: '2026-12-03T00:00:00+00:00')
    async def asyncTearDown(self):
        assert self.db.name.startswith('test_sis_link_') and self.db.name != os.environ.get('DB_NAME')
        await self.client.drop_database(self.db.name)
        self.client.close()
    async def import_data(self):
        body = files(resolutions={'TRUCK': 'returned'})
        plan = await self.service.preview(body, self.actor)
        self.assertEqual(plan['errors'], [])
        return await self.service.commit(body.model_copy(update={'preview_hash': plan['preview_hash']}), self.actor)
    async def test_preview_blocks_conflicting_status_and_wrong_kit_lookup(self):
        body = files()
        plan = await self.service.preview(body, self.actor)
        self.assertEqual(len(plan['conflicts']), 1)
        self.assertTrue(plan['errors'])
        with self.assertRaises(HTTPException): await self.service.commit(body.model_copy(update={'preview_hash': plan['preview_hash']}), self.actor)
        self.assertEqual(await self.db.equipment_handovers.count_documents({}), 0)
        broken = files(resolutions={'TRUCK': 'returned'})
        broken.tracker_csv = broken.tracker_csv.replace('0001', '0028')
        plan = await self.service.preview(broken, self.actor)
        self.assertTrue(any('same Kit ID' in error['message'] for error in plan['errors']))
    async def test_import_relationships_and_truthful_tracking(self):
        result = await self.import_data()
        self.assertEqual(len(result['handovers_created']), 3)
        kit = await self.db.equipment.find_one({'id': 'sl'})
        truck = await self.db.equipment.find_one({'id': 'truck'})
        self.assertEqual(kit['status'], 'checked_out')
        self.assertEqual(kit['photo_path'], 'keep/photo.jpg')
        row = kit['loan_tracker']
        event = await EquipmentHandover(self.db).get(row['latest_handover_id'])
        self.assertEqual(event['equipment_id'], kit['id'])
        self.assertEqual(event['record_number'], '0001')
        self.assertEqual(event['action'], 'Confirmed track')
        self.assertEqual(event['event_time'], '2026-11-07')
        self.assertEqual(event['destination'], 'Site A')
        self.assertFalse(event['collector_signed'])
        loan = await self.db.equipment_loans.find_one({'id': kit['current_loan_id']})
        self.assertIsNone(loan['checkout_at'], 'Do not invent a collection time from a confirmed tracking event')
        self.assertIsNone(loan['due_at'])
        self.assertIsNone(loan['collector_signature'])
        self.assertIsNone(loan['checkout_condition'], 'Tracker condition is not proof of original checkout condition')
        self.assertEqual(loan['confirmed_condition'], 'Good')
        self.assertEqual(truck['status'], 'maintenance')
        self.assertEqual(truck['loan_tracker']['tracker_status'], 'Needs inspection')
        self.assertEqual(truck['loan_tracker']['current_holder'], '')
        self.assertEqual(truck['loan_tracker']['source_row']['Current holder'], 'Rig 21')
        self.assertEqual((await EquipmentHandover(self.db).list())['total'], 3, 'Imported tracking must not add fictional checkout events')
    async def test_idempotence_and_native_return_advance_link(self):
        await self.import_data()
        again = await self.import_data()
        self.assertEqual(again['handovers_created'], [])
        self.assertEqual(again['trackers_updated'], [])
        kit = await self.db.equipment.find_one({'id': 'sl'})
        loan = await self.db.equipment_loans.find_one({'id': kit['current_loan_id']})
        rn = await next_record_number(self.db, f"{loan['id']}:Return", kit['id'])
        self.assertEqual(rn, '0029')
        await self.db.equipment_loans.update_one({'id': loan['id']}, {'$set': {'status': 'returned', 'return_at': '2026-12-03T10:00:00+00:00', 'return_condition': 'good', 'return_record_number': rn, 'returned_by': 'Warehouse'}})
        await self.db.equipment.update_one({'id': kit['id']}, {'$set': {'status': 'available', 'registry_status': 'Available', 'current_loan_id': None}})
        kit = await self.db.equipment.find_one({'id': 'sl'})
        recent = await latest_loans(self.db, ['sl'])
        tracker = tracker_row(kit, recent['sl'], '2026-12-03T11:00:00+00:00')
        self.assertEqual(tracker['tracker_status'], 'Available')
        self.assertEqual(tracker['current_holder'], '')
        self.assertEqual(tracker['latest_record_number'], '0029')
        detail = await EquipmentHandover(self.db).get('0029')
        self.assertEqual(detail['action'], 'Returned')
        self.assertEqual(detail['equipment_id'], kit['id'])
        listing = await EquipmentHandover(self.db).list()
        self.assertEqual(listing['total'], 4)
        older = await self.service.preview(files(resolutions={'TRUCK': 'returned'}), self.actor)
        self.assertTrue(any('newer app handover' in e['message'] for e in older['errors']))
    async def test_scope_and_record_number_concurrency(self):
        await self.import_data()
        with self.assertRaises(HTTPException): await EquipmentHandover(self.db).get('0001', 'NSW')
        numbers = await asyncio.gather(*(next_record_number(self.db, f'event-{i}', 'sl') for i in range(12)))
        self.assertEqual(len(set(numbers)), 12)
        self.assertEqual(min(map(int, numbers)), 29)
        self.assertEqual(max(map(int, numbers)), 40)
    async def test_native_endpoints_allocate_rn_and_advance_imported_tracker(self):
        await self.import_data()
        import server
        with patch.object(server, 'db', self.db), patch.object(server, 'audit', AsyncMock()):
            result = await server.return_equipment('sl', server.ReturnIn(contents_confirmed=True, condition='good', destination='QLD warehouse', accessory_check='Complete', missing_items_damage='None'), self.actor)
            self.assertEqual(result['return_record_number'], '0029')
            event = await EquipmentHandover(self.db).get('0029')
            self.assertEqual(event['action'], 'Returned')
            self.assertEqual(event['accessory_check'], 'No separate kit contents')
            kit = await self.db.equipment.find_one({'id': 'sl'})
            self.assertEqual(kit['status'], 'available')
            recent = await latest_loans(self.db, ['sl'])
            self.assertEqual(tracker_row(kit, recent['sl'], '2026-12-04')['latest_record_number'], '0029')
            signed = await server.checkout('sl', server.CheckoutIn(contents_confirmed=True, collector_signature=[[(0, 0), (20, 20)]], driller_name='Collector', rig_number='05', condition='good', destination='Site B'), self.actor)
            self.assertEqual(signed['checkout_record_number'], '0030')
            self.assertEqual((await EquipmentHandover(self.db).get('0030'))['received_by'], 'Collector')
            with self.assertRaises(HTTPException):
                await server.checkout('sl', server.CheckoutIn(contents_confirmed=True, collector_signature=[[(0, 0), (20, 20)]], driller_name='Other', rig_number='05', condition='good'), self.actor)
            self.assertEqual((await self.db.counters.find_one({'_id': 'equipment_handover'}))['seq'], 30)

    async def test_same_event_reuses_its_record_number(self):
        await self.import_data()
        numbers = await asyncio.gather(*(next_record_number(self.db, 'same-event:Return', 'sl') for _ in range(8)))
        self.assertEqual(len(set(numbers)), 1)
        # Competing counter increments may leave gaps; all callers must still
        # resolve to the one published RN for this event.
        self.assertGreaterEqual(int(numbers[0]), 29)
        self.assertLessEqual(int(numbers[0]), 36)
        self.assertEqual(await self.db.equipment_record_numbers.count_documents({'event_id': 'same-event:Return'}), 1)

    async def test_csv_export_does_not_invent_untracked_rows(self):
        await self.import_data()
        await self.db.equipment.insert_one({'id': 'untracked', 'code': 'UNTRACKED', 'name': 'Tool', 'status': 'available', 'warehouse_id': 'QLD'})
        def roles(*allowed):
            async def actor(): return self.actor
            return actor
        app = FastAPI()
        router = APIRouter()
        register_equipment_link_csv(router, self.db, roles, lambda user, wh: wh, AsyncMock(), lambda: '2026-12-03')
        app.include_router(router)
        async with AsyncClient(transport=ASGITransport(app=app), base_url='http://test') as client:
            response = await client.get('/equipment-linked-csv/export/loan')
        self.assertEqual(response.status_code, 200)
        rows = list(csv.DictReader(io.StringIO(response.content.decode('utf-8-sig'))))
        self.assertEqual(len(rows), 2)
        self.assertNotIn('UNTRACKED', {row['Kit ID'] for row in rows})

    async def test_export_headings_and_location_preservation(self):
        await self.import_data()
        kit = await self.db.equipment.find_one({'id': 'sl'})
        loans = await latest_loans(self.db, ['sl'])
        row = {**kit, **tracker_row(kit, loans['sl'], '2026-12-03')}
        source = dict(zip(TRACKER_HEADER, tracker_values(row)))
        self.assertEqual(source['Latest Record no. (RN)'], '0001')
        self.assertIn('Coordinates', source['Last confirmed location'])
        events = (await EquipmentHandover(self.db).list())['items']
        content = csv_export(HANDOVER_HEADER, [handover_values(e) for e in events]).decode('utf-8-sig')
        self.assertEqual(next(csv.reader(io.StringIO(content))), HANDOVER_HEADER)
        self.assertEqual(len(list(csv.DictReader(io.StringIO(content)))), 3)

if __name__ == '__main__': unittest.main()
