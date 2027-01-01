"""Read-model and occupancy checks against disposable local Mongo databases."""
import os
import unittest
import uuid
from types import SimpleNamespace
from urllib.parse import urlparse
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient
from equipment_record import register_equipment_record
from account_policy import REGIONAL_ROLES, role_allowed
from bin_content import bin_content_counts

STAMP = '2026-12-03T12:00:00+00:00'

class PermissionTest(unittest.TestCase):
    def test_non_staff_and_invalid_query(self):
        actor = {'id': 'd', 'role': 'driller'}
        async def user(): return actor
        def roles(*allowed):
            async def check(u=Depends(user)):
                if not role_allowed(u['role'], allowed): raise HTTPException(403)
                return u
            return check
        api = APIRouter()
        register_equipment_record(api, SimpleNamespace(), roles, lambda u, wh: wh, lambda: STAMP)
        app = FastAPI(); app.include_router(api)
        with TestClient(app) as client:
            for view in ['registry', 'loan', 'handover']:
                self.assertEqual(client.get('/equipment-record', params={'view': view}).status_code, 403)
            actor['role'] = 'admin'
            for params in [{'view': 'unknown'}, {'page': 0}, {'q': 'x' * 201}, {'sort':'$where'}, {'direction':'up'}]:
                self.assertEqual(client.get('/equipment-record', params=params).status_code, 422)

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'), 'Requires isolated local Mongo integration runner')
class EquipmentRecordTest(unittest.TestCase):
    def setUp(self):
        from pymongo import MongoClient
        from motor.motor_asyncio import AsyncIOMotorClient
        uri = os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo', 'localhost', '127.0.0.1')
        self.sync = MongoClient(uri)
        self.name = 'test_sis_equipment_' + uuid.uuid4().hex
        self.db = self.sync[self.name]
        self.db.equipment.insert_many([
            {'id': 'e1', 'code': 'KIT-01', 'name': 'Satellite kit', 'warehouse_id': 'QLD', 'status': 'checked_out', 'registry_status': 'Available', 'current_loan_id': 'l1', 'home_bin_id': 'b1', 'serial_number': 'S1', 'equipment_type': 'Satellite communications', 'make_model': 'Brand Model', 'photo_path': 'private/photo.jpg', 'created_by': 'Admin'},
            {'id': 'e2', 'code': 'KIT-02', 'name': 'Available kit', 'warehouse_id': 'QLD', 'status': 'available', 'home_bin_id': 'b2'},
            {'id': 'e3', 'code': 'KIT-03', 'name': 'NSW kit', 'warehouse_id': 'NSW', 'status': 'available'},
            {'id': 'e4', 'code': 'KIT-04', 'name': 'Retired kit', 'warehouse_id': 'QLD', 'status': 'available', 'archived': True, 'home_bin_id': 'b2'},
            {'id': 'e5', 'code': 'KIT-05', 'name': 'In transit', 'warehouse_id': 'QLD', 'status': 'maintenance', 'registry_status': 'In transit', 'home_bin_id': 'b1'},
        ])
        self.db.bins.insert_many([{'id': 'b1', 'code': 'SEC1-L1-B1', 'warehouse_id': 'QLD'}, {'id': 'b2', 'code': 'SEC1-L1-B2', 'warehouse_id': 'QLD'}, {'id': 'b3', 'code': 'SEC1-L1-B3', 'warehouse_id': 'QLD'}])
        self.db.equipment_loans.insert_many([
            {'id': 'old', 'equipment_id': 'e1', 'equipment_code': 'KIT-01', 'equipment_name': 'Satellite kit', 'warehouse_id': 'QLD', 'status': 'returned', 'checkout_at': '2026-01-01', 'return_at': '2026-01-02', 'driller_name': 'Old holder', 'rig_number': 'R1', 'return_condition': 'good', 'return_photos': ['private/return.jpg'], 'returned_by': 'Receiver'},
            {'id': 'l1', 'equipment_id': 'e1', 'equipment_code': 'KIT-01', 'equipment_name': 'Satellite kit', 'warehouse_id': 'QLD', 'status': 'out', 'checkout_at': '2026-12-01', 'due_at': '2026-12-02', 'driller_name': 'New holder', 'rig_number': 'R2', 'checkout_condition': 'fair', 'checkout_photos': ['private/out.jpg'], 'collector_signature': [[[0, 0], [2, 2]]], 'checked_out_by': 'Admin'},
            {'id': 'lnsw', 'equipment_id': 'e3', 'equipment_code': 'KIT-03', 'warehouse_id': 'NSW', 'status': 'returned', 'checkout_at': '2026-10-01', 'return_at': '2026-11-01', 'driller_name': 'NSW holder'},
        ])
        self.actor = {'id': 'admin', 'role': 'admin'}
        self.motor = None
        async def user(): return self.actor
        def roles(*allowed):
            async def check(u=Depends(user)):
                if not role_allowed(u['role'], allowed): raise HTTPException(403)
                return u
            return check
        def scope(u, wh):
            if u['role'] in REGIONAL_ROLES:
                if not u.get('warehouse_id') or wh and wh != u['warehouse_id']: raise HTTPException(403)
                return u['warehouse_id']
            return wh
        from contextlib import asynccontextmanager
        @asynccontextmanager
        async def lifespan(app):
            self.motor = AsyncIOMotorClient(uri)
            yield
            self.motor.close()
        app = FastAPI(lifespan=lifespan)
        # Resolve the client inside the TestClient event loop rather than sharing loops.
        class Database:
            def __getattr__(_, name): return self.motor[self.name][name]
        api = APIRouter(); register_equipment_record(api, Database(), roles, scope, lambda: STAMP)
        @app.get('/counts')
        async def counts():
            return await bin_content_counts(Database(), await Database().bins.find({}, {'_id': 0}).to_list(10))
        app.include_router(api)
        self.client_context = TestClient(app)
        self.client = self.client_context.__enter__()
    def test_only_fitted_equipment_inherits_parent_rig(self):
        for parent in ('e1', 'e3', 'e4'):
            self.db.equipment.update_one({'id': parent}, {'$set': {'kit_items': [{'equipment_id': 'e2'}]}})
        def child():
            return self.records(q='KIT-02').json()['items'][0]
        optional = child()
        self.assertEqual(optional['optional_for'], ['KIT-01'])
        self.assertEqual(optional['display_status'], 'Available')
        self.assertNotIn('attached_to', optional)
        self.db.equipment.update_one({'id': 'e1'}, {'$set': {'kit_items.0.permanent': True}})
        self.db.equipment.update_one({'id': 'e2'}, {'$set': {'attached_to': {'id': 'e1', 'code': 'OLD'}}})
        attached = child()
        self.assertEqual(attached['attached_to'], {'id': 'e1', 'code': 'KIT-01', 'rig_number': 'R2'})
        self.assertNotIn('optional_for', attached)
        self.assertEqual(attached["display_status"], "Attached")
        for view in ("registry", "loan"):
            filtered = self.records(view=view, status="attached").json()["items"]
            self.assertEqual([r["id"] for r in filtered], ["e2"])
            self.assertEqual(filtered[0]["tracker_status"], "Attached")
            self.assertEqual(self.records(view=view, status="available", q="KIT-02").json()["total"], 0)
        self.db.equipment_loans.update_one({'id': 'l1'}, {'$set': {'status': 'returned'}})
        self.assertIsNone(child()['attached_to']['rig_number'])

    def test_column_sort_is_global_before_pagination(self):
        self.db.equipment.insert_many([{'id': f'sort-{n:03}', 'code': f'SORT-{n:03}', 'name':'SortProbe', 'serial_number':f'S{n:03}', 'warehouse_id':'QLD', 'status':'available'} for n in range(55)])
        first = self.records(q='SortProbe', sort='serial_number', direction='desc').json()
        second = self.records(q='SortProbe', sort='serial_number', direction='desc', page=2).json()
        self.assertEqual(first['total'],55)
        self.assertEqual(first['items'][0]['serial_number'],'S054')
        self.assertEqual(second['items'][0]['serial_number'],'S004')
        self.assertEqual(len(second['items']),5)
        self.db.equipment_handovers.insert_many([{'id':f'event-{n}', 'equipment_id':'sort-000', 'equipment_code':'SORT-HANDOVER', 'record_number':str(n), 'warehouse_id':'QLD', 'event_time':STAMP} for n in range(55)])
        handover = self.records(view='handover', q='SORT-HANDOVER', sort='record_number', direction='asc', page=2).json()
        self.assertEqual([row['record_number'] for row in handover['items']],['50','51','52','53','54'])

    def test_registry_search_matches_equipment_nickname(self):
        self.db.equipment.update_one({'id':'e2'},{'$set':{'nickname':'Blue packer','nicknames':['Blue packer','Transport kit']}})
        result=self.client.get('/equipment-record',params={'q':'blue packer'}).json()
        self.assertEqual([row['id'] for row in result['items']],['e2'])
        second=self.client.get('/equipment-record',params={'q':'transport kit'}).json()
        self.assertEqual([row['id'] for row in second['items']],['e2'])

    def test_location_search_resolves_bin_names_and_other_storage(self):
        self.db.bins.update_one({'id':'b1'},{'$set':{'name':'Storeroom shelf'}})
        self.db.equipment.update_one({'id':'e2'},{'$set':{'storage_location_text':'Yard container'}})
        result=self.client.get('/equipment-record',params={'location':'Storeroom'}).json()
        self.assertEqual({row['id'] for row in result['items']},{'e1','e5'})
        result=self.client.get('/equipment-record',params={'location':'Yard'}).json()
        self.assertEqual([row['id'] for row in result['items']],['e2'])
        self.assertEqual(self.client.get('/equipment-record',params={'location':'Yard','q':'Satellite'}).json()['total'],0)

    def tearDown(self):
        self.client_context.__exit__(None, None, None)
        assert self.name.startswith('test_sis_equipment_') and self.name != os.environ.get('DB_NAME')
        self.sync.drop_database(self.name)
        self.sync.close()
    def records(self, **params): return self.client.get('/equipment-record', params=params)
    def test_registry_tracker_and_current_holder(self):
        before = list(self.db.equipment.find())
        result = self.records(view='registry', warehouse_id='QLD').json()
        self.assertEqual(result['total'], 3)
        kit = next(row for row in result['items'] if row['id'] == 'e1')
        self.assertEqual(kit['display_status'], 'Overdue')
        self.assertEqual(kit['last_holder'], 'New holder')
        self.assertEqual(kit['current_loan']['rig_number'], 'R2')
        self.assertNotIn('collector_signature', kit['current_loan'])
        self.assertEqual(kit['storage_location'], 'SEC1-L1-B1')
        self.assertEqual(kit['serial_number'], 'S1')
        self.assertEqual(self.records(view='loan', q='S1').json()['total'], 1)
        self.assertEqual(self.records(view='loan', status='overdue').json()['total'], 1)
        self.assertEqual(self.records(view='registry', status='available').json()['total'], 2)
        self.assertEqual(self.records(q='[').json()['total'], 0)
        self.assertEqual(list(self.db.equipment.find()), before)
    def test_event_history_and_warehouse_scope(self):
        self.actor.update(role='senior_drilling_manager', warehouse_id='QLD')
        data = self.records(view='handover').json()
        self.assertEqual(data['total'], 3)
        self.assertEqual([r['action'] for r in data['items']], ['Sign out', 'Return', 'Sign out'])
        self.assertTrue(data['items'][0]['collector_signed'])
        self.assertEqual(data['items'][0]['photos'], ['private/out.jpg'])
        self.assertEqual(data['items'][1]['recorded_by'], 'Receiver')
        self.assertEqual(self.records(view='handover', warehouse_id='NSW').status_code, 403)
        self.assertEqual(self.records(view='loan', warehouse_id='NSW').status_code, 403)
        self.actor.update(role='administrator_2')
        self.assertEqual(self.records(view='handover').json()['total'], 5)
        self.assertEqual(self.records(view='handover', q='New holder').json()['total'], 1)
    def test_events_paged_by_event_date_not_checkout_date(self):
        self.db.equipment_loans.insert_many([{'id': f'page-{i:03}', 'equipment_id': 'e2', 'equipment_code': 'KIT-02', 'warehouse_id': 'QLD', 'checkout_at': f'2026-06-{i % 28 + 1:02}', 'return_at': '2027-01-01' if i == 0 else None} for i in range(51)])
        data = self.records(view='handover', q='KIT-02').json()
        self.assertEqual(data['total'], 52)
        self.assertEqual(data['items'][0]['action'], 'Return')
        self.assertEqual(len(data['items']), 50)
        self.assertTrue(data['has_more'])
        page2 = self.records(view='handover', q='KIT-02', page=2).json()
        self.assertEqual(len(page2['items']), 2)
        self.assertFalse(page2['has_more'])
        self.assertFalse(set(r['id'] for r in data['items']) & set(r['id'] for r in page2['items']))
    def test_bin_occupancy_includes_only_stored_contents(self):
        self.db.products.insert_many([{'id': 'p1'}, {'id': 'p2', 'archived': True}])
        self.db.stock.insert_many([{'bin_id': 'b1', 'product_id': 'p1', 'qty': 0}, {'bin_id': 'b1', 'product_id': 'p2', 'qty': 10}, {'bin_id': 'b2', 'product_id': 'p1', 'qty': 3}])
        self.db.pallet_allocations.insert_many([{'bin_id': 'b2', 'status': 'stored'}, {'bin_id': 'b1', 'status': 'released'}])
        result = self.client.get('/counts').json()
        self.assertEqual(result['b1']['content_count'], 0, 'Signed-out and in-transit kits must not occupy their home bins')
        self.assertEqual(result['b2'], {'sku_count': 1, 'equipment_count': 1, 'pallet_count': 1, 'tool_count': 0, 'content_count': 3})
        self.assertEqual(result['b3']['content_count'], 0)

    def test_permanent_assignment_filters_and_live_loan_priority(self):
        allocation={'kind':'rig','rig_id':'r11','label':'R11','tenure':'permanent'}
        self.db.equipment.insert_one({'id':'permanent','code':'ASSIGNED','name':'Assigned trailer','warehouse_id':'QLD','status':'available','registry_status':'Available','allocation':allocation})
        assigned=self.records(status='allocated').json()
        self.assertEqual([row['id'] for row in assigned['items']],['permanent'])
        self.assertEqual(assigned['items'][0]['display_status'],'Allocated')
        self.assertNotIn('permanent',[row['id'] for row in self.records(status='available').json()['items']])
        self.assertEqual(self.records(view='loan',status='allocated').json()['total'],1)
        self.db.equipment_loans.insert_one({'id':'temporary-loan','equipment_id':'permanent','warehouse_id':'QLD','status':'out','due_at':'2026-12-04T12:00:00+00:00','checkout_at':STAMP,'driller_name':'Collector','rig_number':'R17'})
        self.db.equipment.update_one({'id':'permanent'},{'$set':{'status':'checked_out','current_loan_id':'temporary-loan'}})
        row=self.records(q='ASSIGNED').json()['items'][0]
        self.assertEqual(row['display_status'],'Signed out')
        self.assertEqual(row['allocation'],allocation)
        self.assertEqual(row['current_holder_rig'],'R17')
        self.db.equipment_loans.update_one({'id':'temporary-loan'},{'$set':{'due_at':'2026-12-02T12:00:00+00:00'}})
        self.assertEqual(self.records(q='ASSIGNED').json()['items'][0]['display_status'],'Overdue')

if __name__ == '__main__': unittest.main()
