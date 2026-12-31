"""Delete controls never use a live database."""
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient
from catalogue_delete import register_delete_routes
from test_equipment_registry import EditableCollection

class Collection(EditableCollection):
    async def find_one(self, query, projection=None):
        for row in self.rows:
            matched = True
            for key, expected in query.items():
                if key == 'items.product_id':
                    values = [i['product_id'] for i in row.get('items', [])]
                    value = expected if expected in values else None
                else:
                    value = row.get(key)
                if isinstance(expected, dict):
                    if '$ne' in expected and value == expected['$ne']: matched = False
                    if '$gt' in expected and not (value is not None and value > expected['$gt']): matched = False
                    if '$in' in expected and value not in expected['$in']: matched = False
                elif value != expected:
                    matched = False
            if matched: return row.copy()
        return None

class DeleteTest(unittest.TestCase):
    def setUp(self):
        self.user = {'id': 'admin', 'name': 'Admin', 'role': 'admin'}
        self.db = SimpleNamespace(**{key: Collection() for key in ('products', 'equipment', 'stock', 'rig_consumable_opening', 'stock_requests', 'trips', 'orders', 'warehouse_transfers')})
        self.db.products.rows = [{'id': 'p', 'sku': 'SKU'}]
        self.db.equipment.rows = [{'id': 'e', 'code': 'KIT', 'status': 'available', 'current_loan_id': None}]
        self.audit = AsyncMock()
        app = FastAPI()
        api = APIRouter()
        def roles(*allowed):
            async def check():
                if self.user['role'] not in allowed: raise HTTPException(403)
                return self.user
            return check
        register_delete_routes(api, self.db, roles, self.audit, lambda: 'date')
        app.include_router(api)
        self.client = TestClient(app)
    def test_product_removed_without_destroying_history(self):
        self.assertEqual(self.client.request('DELETE','/products/p',json={'confirm':True}).status_code, 200)
        self.assertTrue(self.db.products.rows[0]['archived'])
        self.assertEqual(self.client.request('DELETE','/products/p',json={'confirm':True}).status_code, 404)
        self.audit.assert_awaited_once()
    def test_product_delete_requires_explicit_confirmation_and_admin(self):
        self.assertEqual(self.client.delete('/products/p').status_code,422)
        self.assertEqual(self.client.request('DELETE','/products/p',json={'confirm':False}).status_code,422)
        for role in ['driller','manager','senior_drilling_manager','general_manager','administrator_2','fitter','maintenance_manager','senior_driller']:
            self.user['role']=role
            self.assertEqual(self.client.request('DELETE','/products/p',json={'confirm':True}).status_code,403)
        self.assertNotIn('archived',self.db.products.rows[0])

    def test_draft_order_and_in_transit_stock_block_deletion(self):
        self.db.orders.rows.append({'items':[{'product_id':'p'}],'status':'draft'})
        self.assertEqual(self.client.request('DELETE','/products/p',json={'confirm':True}).status_code,409)
        self.db.orders.rows.clear()
        self.db.warehouse_transfers.rows.append({'product_id':'p','status':'in_transit'})
        self.assertEqual(self.client.request('DELETE','/products/p',json={'confirm':True}).status_code,409)

    def test_remaining_stock_blocks_deletion(self):
        self.db.stock.rows.append({'product_id': 'p', 'qty': 1})
        self.assertEqual(self.client.request('DELETE','/products/p',json={'confirm':True}).status_code, 409)
        self.assertNotIn('archived', self.db.products.rows[0])
    def test_pending_request_and_upcoming_trip_block_deletion(self):
        self.db.stock_requests.rows.append({'items': [{'product_id': 'p'}], 'status': 'pending'})
        self.assertEqual(self.client.request('DELETE','/products/p',json={'confirm':True}).status_code, 409)
        self.db.stock_requests.rows.clear()
        self.db.trips.rows.append({'items': [{'product_id': 'p'}], 'status': 'approved'})
        self.assertEqual(self.client.request('DELETE','/products/p',json={'confirm':True}).status_code, 409)
    def test_equipment_loan_blocks_deletion(self):
        self.db.equipment.rows[0].update(status='checked_out', current_loan_id='l')
        self.assertEqual(self.client.delete('/equipment/e').status_code, 409)
    def test_equipment_delete_and_permissions(self):
        self.user['role'] = 'administrator_2'
        self.assertEqual(self.client.delete('/equipment/e').status_code, 403)
        self.assertEqual(self.client.request('DELETE','/products/p',json={'confirm':True}).status_code, 403)
        self.user['role'] = 'admin'
        self.assertEqual(self.client.delete('/equipment/e').status_code, 200)
        self.assertTrue(self.db.equipment.rows[0]['archived'])

if __name__ == '__main__': unittest.main()
