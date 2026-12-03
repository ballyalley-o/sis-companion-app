"""Equipment choice and registry tests use an isolated in-memory database."""
import copy
import io
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient
from openpyxl import load_workbook
from equipment_registry import register_equipment_registry
from inventory_workbook import build_workbook
from test_account_api import Collection, matches

class EditableCollection(Collection):
    async def update_one(self, query, update, upsert=False):
        doc = next((d for d in self.rows if matches(d, query)), None)
        if doc is None and upsert:
            self.rows.append({**query, **copy.deepcopy(update.get('$setOnInsert', {}))})
            return SimpleNamespace(matched_count=0, modified_count=0)
        if doc is None:
            return SimpleNamespace(matched_count=0, modified_count=0)
        doc.update(copy.deepcopy(update.get('$set', {})))
        return SimpleNamespace(matched_count=1, modified_count=1)

class RegistryTest(unittest.TestCase):
    def setUp(self):
        self.user = {'id': 'a', 'name': 'Administrator', 'role': 'admin'}
        self.db = SimpleNamespace(equipment=EditableCollection([{'id': 'e', 'code': 'KIT1', 'name': 'Kit', 'status': 'available', 'current_loan_id': None, 'warehouse_id': 'QLD', 'home_bin_id': 'b', 'category': 'Legacy type'}]), equipment_options=EditableCollection(), equipment_loans=Collection(), bins=Collection([{'id': 'b', 'code': 'SEC1-L1-B1', 'warehouse_id': 'QLD', 'active': True}]))
        app = FastAPI()
        api = APIRouter()
        async def user(): return self.user
        def roles(*allowed):
            async def check(u=Depends(user)):
                if u['role'] not in allowed: raise HTTPException(403)
                return u
            return check
        register_equipment_registry(api, self.db, user, roles, AsyncMock(), lambda: '2026-12-02', lambda: 'id')
        app.include_router(api)
        self.client = TestClient(app)
    def edit(self, **changes):
        return self.client.patch('/equipment/e/registry', json={'name': 'Updated kit', 'serial_number': 'S1', 'equipment_type': 'Legacy type', 'make_model': 'Brand / Model', 'warehouse_id': 'QLD', 'home_bin_id': 'b', 'registry_status': 'Available', **changes})
    def test_option_add_and_case_insensitive_reuse(self):
        self.assertEqual(self.client.post('/equipment-option/status', json={'name': 'Awaiting repair'}).status_code, 200)
        result = self.client.post('/equipment-option/status', json={'name': 'awaiting repair'})
        self.assertEqual(result.json()['name'], 'Awaiting repair')
        self.assertEqual(len(self.db.equipment_options.rows), 1)
        self.assertIn('Legacy type', self.client.get('/equipment-option').json()['type'])
    def test_custom_status_holds_equipment(self):
        self.client.post('/equipment-option/status', json={'name': 'Calibration'})
        self.assertEqual(self.edit(registry_status='Calibration').status_code, 200)
        self.assertEqual(self.db.equipment.rows[0]['status'], 'maintenance')
        self.assertEqual(self.db.equipment.rows[0]['registry_status'], 'Calibration')
        self.assertEqual(self.edit().status_code, 200)
        self.assertEqual(self.db.equipment.rows[0]['status'], 'available')
    def test_non_admin_cannot_change_choices_or_registry(self):
        self.user['role'] = 'administrator_2'
        self.assertEqual(self.client.post('/equipment-option/type', json={'name': 'New'}).status_code, 403)
        self.assertEqual(self.edit().status_code, 403)
    def test_status_cannot_fake_loan_and_location_must_match(self):
        self.assertEqual(self.edit(registry_status='Signed out').status_code, 422)
        self.assertEqual(self.edit(warehouse_id='NSW').status_code, 422)
        self.assertEqual(self.edit(equipment_type='Unregistered').status_code, 422)
        self.assertEqual(self.edit(name=' ').status_code, 422)
    def test_active_loan_cannot_be_cleared_or_relocated(self):
        self.db.equipment.rows[0].update(status='checked_out', current_loan_id='loan')
        self.db.equipment_loans.rows.append({'id': 'loan', 'status': 'out', 'due_at': '2027-01-01'})
        self.assertEqual(self.edit().status_code, 409)
        self.assertEqual(self.edit(registry_status='Signed out', home_bin_id=None).status_code, 409)
        self.assertEqual(self.edit(registry_status='Signed out').status_code, 200)
        self.assertEqual(self.db.equipment.rows[0]['status'], 'checked_out')
    def test_registry_workbook_schema_and_values(self):
        self.db.equipment.rows[0].update(serial_number='SERIAL', make_model='Maker / Model', registry_status='Needs inspection', status='maintenance', photo_path='private/photo.jpg', created_by='Creator')
        data = build_workbook(self.db.equipment.rows, [], [], [], self.db.bins.rows, [], '2026-12-02')
        sheet = load_workbook(io.BytesIO(data))['SIS Equipment Register']
        self.assertEqual([c.value for c in sheet[1]], ['Kit id', 'Home base', 'Serial no.', 'Equipment type', 'Make/model', 'Equipment name', 'Status', 'Attachments (pictures)', 'Created by', 'Storage location'])
        self.assertEqual([c.value for c in sheet[2]], ['KIT1', 'QLD', 'SERIAL', 'Legacy type', 'Maker / Model', 'Kit', 'Needs inspection', 'private/photo.jpg', 'Creator', 'SEC1-L1-B1'])
    def test_loan_status_overrides_stale_registry_label(self):
        self.db.equipment.rows[0].update(status='checked_out', current_loan_id='l', registry_status='Available')
        loan = {'id': 'l', 'equipment_id': 'e', 'status': 'out', 'due_at': '2026-01-01'}
        book = load_workbook(io.BytesIO(build_workbook(self.db.equipment.rows, [loan], [], [], [], [], '2026-12-02')))
        self.assertEqual(book['SIS Equipment Register']['G2'].value, 'Overdue')

if __name__ == '__main__': unittest.main()
