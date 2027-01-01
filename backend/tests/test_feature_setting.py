"""Optional modules: permissions, persistence and direct API enforcement."""
import copy
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.testclient import TestClient
from pymongo.errors import DuplicateKeyError
from feature_setting import DEFAULT_FLAGS, feature_for_path, feature_response, register_feature_setting

class Collection:
    def __init__(self): self.row = None
    async def find_one(self, query, projection=None):
        return copy.deepcopy(self.row) if self.row and all(self.row.get(k) == v for k,v in query.items()) else None
    async def insert_one(self, doc):
        if self.row: raise DuplicateKeyError('existing settings')
        self.row = copy.deepcopy(doc)
    async def update_one(self, query, update):
        if not await self.find_one(query): return SimpleNamespace(modified_count=0)
        self.row.update(copy.deepcopy(update['$set']))
        return SimpleNamespace(modified_count=1)

class FeatureTest(unittest.TestCase):
    def setUp(self):
        self.db = SimpleNamespace(system_settings=Collection())
        self.audit = AsyncMock()
        self.calls = []
        async def current(request: Request):
            role = request.headers.get('x-role')
            if not role: raise HTTPException(401, 'Not authenticated')
            return {'id': role, 'role': role}
        def roles(*allowed):
            async def actor(user=Depends(current)):
                if user['role'] not in allowed: raise HTTPException(403)
                return user
            return actor
        app=FastAPI()
        api=APIRouter(prefix='/api')
        register_feature_setting(api,self.db,current,roles,self.audit,lambda:'now')
        @app.middleware('http')
        async def guard(request, next):
            response=await feature_response(self.db,request,current)
            return response if response is not None else await next(request)
        @api.api_route('/purchase-orders/{id}/receive', methods=['GET','POST'])
        @api.api_route('/products', methods=['GET','POST'])
        @api.get('/counts')
        @api.get('/kits')
        async def module(user=Depends(current)):
            self.calls.append(user['role'])
            return {'ok':True}
        app.include_router(api)
        self.client=TestClient(app)
    def save(self,revision=0,role='admin',**change):
        return self.client.put('/api/feature-settings',headers={'x-role':role},json={'expected_revision':revision,'flags':{**DEFAULT_FLAGS,**change}})
    def test_only_admin_writes_all_users_can_read(self):
        self.assertEqual(self.client.get('/api/feature-settings').status_code,401)
        for role in ['driller','manager','senior_drilling_manager','general_manager','administrator_2']:
            self.assertEqual(self.client.get('/api/feature-settings',headers={'x-role':role}).status_code,200)
            self.assertEqual(self.save(role=role).status_code,403)
        self.assertIsNone(self.db.system_settings.row)
    def test_persist_disable_reenable_and_stale_revision(self):
        saved=self.save(zoho_purchase_orders=False)
        self.assertEqual(saved.status_code,200)
        self.assertEqual(saved.json()['revision'],1)
        self.assertFalse(self.client.get('/api/feature-settings',headers={'x-role':'driller'}).json()['flags']['zoho_purchase_orders'])
        self.assertEqual(self.save().status_code,409)
        self.assertEqual(self.save(revision=1).status_code,200)
        self.assertEqual(self.audit.await_count,2)
    def test_disabled_direct_read_write_and_missing_auth(self):
        self.save(zoho_purchase_orders=False,stocktake=False,rig_kits=False)
        for path in ['/api/purchase-orders/po/receive','/api/counts','/api/kits']:
            self.assertEqual(self.client.get(path,headers={'x-role':'admin'}).status_code,403)
            self.assertEqual(self.client.get(path).status_code,401)
        self.assertEqual(self.client.post('/api/purchase-orders/po/receive',headers={'x-role':'admin'}).status_code,403)
        self.assertFalse(self.calls,'Disabled modules must not reach handlers')
        self.save(revision=1)
        self.assertEqual(self.client.get('/api/counts',headers={'x-role':'admin'}).status_code,200)
    def test_invalid_flag_or_value_rejected(self):
        for flags in [{**DEFAULT_FLAGS,'unknown':False},{**DEFAULT_FLAGS,'stocktake':'false'},{'stocktake':False}]:
            response=self.client.put('/api/feature-settings',headers={'x-role':'admin'},json={'expected_revision':0,'flags':flags})
            self.assertEqual(response.status_code,422)
        self.assertIsNone(self.db.system_settings.row)
    def test_route_boundaries_keep_internal_purchases_and_accounts(self):
        self.assertEqual(feature_for_path('/api/requests/r/purchase/link'),'zoho_purchase_orders')
        self.assertEqual(feature_for_path('/api/counts/id/complete'),'stocktake')
        for path in ['/api/requests/r/purchase','/api/rig-accounts','/api/countsheet','/api/feature-settings','/api/products','/api/equipment']:
            self.assertIsNone(feature_for_path(path))

    def test_creation_only_and_admin_history(self):
        self.assertEqual(self.save(add_product=False,add_tool=False,add_equipment=False,new_order=False).status_code,200)
        headers={'x-role':'admin'}
        for path in ('products','tools','equipment','orders'):
            self.assertEqual(self.client.post('/api/'+path,headers=headers).status_code,403)
        self.assertEqual(self.client.get('/api/products',headers=headers).status_code,200)
        self.assertEqual(self.client.get('/api/admin/backup',headers={'x-role':'administrator_2'}).status_code,403)
        with unittest.mock.patch.dict('os.environ', {'BACKUP_ACTIONS_READ_TOKEN':'','RESEND_API_KEY':''}):
            self.assertFalse(self.client.get('/api/admin/backup',headers=headers).json()['connected'])
            self.assertEqual(self.save(revision=1,email_verification=True).status_code,422)
