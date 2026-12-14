import os
import unittest
from uuid import uuid4
from urllib.parse import urlparse
from unittest.mock import AsyncMock
from types import SimpleNamespace
from fastapi import FastAPI, HTTPException
import httpx
from domain.allocation.schema import AllocationIn
from domain.allocation.service import register_allocation
from domain.allocation.workbook import allocation_plan
from domain.directory.service import register_directory
from domain.request.recipient import resolve_recipient, request_options

class AllocationPlanTest(unittest.TestCase):
    def test_exact_asset_identity_and_revised_group(self):
        rows = [{'identifier':'V57','group':'R21 Group','registration':'PLATE','name':'Ute','row':1}]
        plan = allocation_plan(rows,[{'id':'v','identifier':'V57','code':'LGN157'}],[{'id':'r','number':'RIG-21','legion_id':'LGN021','warehouse_id':'QLD'}])
        self.assertEqual(plan[0]['rig_id'],'r')
        self.assertEqual(plan[0]['kind'],'rig')
        self.assertEqual(plan[0]['equipment_id'],'v')
        self.assertEqual(allocation_plan(rows,[],[])[0]['status'],'missing')
        self.assertEqual(allocation_plan(rows,[{'id':'v','identifier':'V57','code':'LGN157'}],[])[0]['status'],'conflict')
    def test_target_validation(self):
        with self.assertRaises(ValueError):AllocationIn(kind='state',group='National',reason='test',expected_version=0)
        with self.assertRaises(ValueError):AllocationIn(kind='rig',rig_id='r',group='QLD',reason='test',expected_version=0)
        with self.assertRaises(ValueError):AllocationIn(kind='group',group='National',reason='test',until='2026-12-15',expected_version=0)

@unittest.skipUnless(os.getenv('ORDER_TEST_MONGO_URL'),'Requires disposable local Mongo')
class AllocationDirectoryTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri=os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo','localhost','127.0.0.1')
        self.mongo=AsyncIOMotorClient(uri)
        self.db=self.mongo['test_allocation_'+uuid4().hex]
        await self.db.rigs.insert_one({'id':'r','number':'RIG-21','warehouse_id':'QLD'})
        await self.db.equipment.insert_one({'id':'v','code':'LGN157','warehouse_id':'QLD','status':'checked_out','current_loan_id':'live-loan','home_bin_id':'original-bin'})
        await self.db.bins.insert_many([{'id':'qbin','code':'SEC1-L1-B01','warehouse_id':'QLD','active':True},{'id':'nbin','code':'SEC1-L1-B01','warehouse_id':'NSW','active':True}])
        self.user={'id':'admin','name':'Admin','role':'admin'}
        async def current():return self.user
        def roles(*allowed):
            async def check():
                if self.user['role'] not in allowed:raise HTTPException(403,'Forbidden')
                return self.user
            return check
        def scope(user,wh):
            if user['role']=='manager' and wh!=user.get('warehouse_id'):raise HTTPException(403,'Outside state')
        self.audit=AsyncMock()
        app=FastAPI()
        register_directory(app,self.db,current,roles,self.audit,lambda:'2026-12-14T00:00:00Z',scope)
        register_allocation(app,self.db,roles,scope,self.audit,lambda:'2026-12-14T00:00:00Z')
        self.client=httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test')
    async def asyncTearDown(self):
        await self.client.aclose()
        await self.mongo.drop_database(self.db.name)
        self.mongo.close()
    async def test_admin_department_alias_and_request_resolution(self):
        response=await self.client.post('/department',json={'name':'Direct Sensing','nicknames':['DS',' ds ']})
        self.assertEqual(response.status_code,200)
        self.assertEqual(response.json()['nicknames'],['DS'])
        opts=await request_options(self.db,self.user,'QLD')
        self.assertIn('Direct Sensing',opts['departments'])
        body=SimpleNamespace(assignment_type='department',rig_id=None,rig_number='',department='Direct Sensing',warehouse_id='QLD')
        self.assertEqual((await resolve_recipient(self.db,self.user,body))['department'],'Direct Sensing')
        self.user={'id':'m','name':'Manager','role':'manager','warehouse_id':'QLD'}
        self.assertEqual((await self.client.post('/department',json={'name':'Secret','nicknames':[]})).status_code,403)
        self.user={'id':'f','role':'fitter','warehouse_id':'QLD'}
        with self.assertRaises(HTTPException):await resolve_recipient(self.db,self.user,body)
    async def test_allocation_history_and_stale_edit_do_not_change_custody(self):
        body={'kind':'rig','rig_id':'r','reason':'Rig vehicle allocation','expected_version':0}
        result=await self.client.put('/equipment/v/allocation',json=body)
        self.assertEqual(result.status_code,200,result.text)
        row=await self.db.equipment.find_one({'id':'v'})
        self.assertEqual(row['status'],'checked_out')
        self.assertEqual(row['current_loan_id'],'live-loan')
        self.assertEqual(row['home_bin_id'],'original-bin')
        self.assertEqual(row['allocation']['rig_id'],'r')
        self.assertEqual(len(row['allocation_history']),1)
        self.assertEqual((await self.client.put('/equipment/v/allocation',json=body)).status_code,409)
        body={'kind':'state','group':'NSW','reason':'State transfer','expected_version':1}
        self.assertEqual((await self.client.put('/equipment/v/allocation',json=body)).status_code,200)
        row=await self.db.equipment.find_one({'id':'v'})
        self.assertEqual(row['warehouse_id'],'QLD')
        self.assertEqual(len(row['allocation_history']),2)
    async def test_explicit_missing_asset_creation_stays_out_of_service(self):
        from pymongo import MongoClient
        from maintenance.allocate_vehicle import prepare_missing, apply_plan
        client=MongoClient(os.environ['ORDER_TEST_MONGO_URL'])
        db=client[self.db.name]
        row={'identifier':'V18','name':'Range Rover','registration':'979NY2','group':'National','row':107,'status':'missing'}
        try:
            plan=prepare_missing(db,[dict(row)],[], 'QLD')
            self.assertEqual(plan[0]['status'],'missing')
            plan=prepare_missing(db,[dict(row)],['V18'], 'QLD')
            result=apply_plan(db,plan,'source-hash')
            self.assertEqual(result['created'],1)
            asset=db.equipment.find_one({'identifier':'V18'})
            self.assertEqual(asset['code'],'LGN118')
            self.assertIsNone(asset['serial_number'])
            self.assertEqual(asset['registry_status'],'Needs inspection')
            self.assertEqual(asset['status'],'maintenance')
            self.assertEqual(asset['allocation']['label'],'National')
            self.assertEqual(asset['warehouse_id'],'QLD')
        finally:client.close()

    async def test_import_replay_and_stale_versions(self):
        from pymongo import MongoClient
        from maintenance.allocate_vehicle import apply_plan
        client=MongoClient(os.environ['ORDER_TEST_MONGO_URL'])
        db=client[self.db.name]
        plan=[{'equipment_id':'v','expected_version':0,'identifier':'V57','kind':'state','group':'NSW','label':'NSW','row':145}]
        try:
            self.assertEqual(apply_plan(db,plan,'source-hash')['changed'],1)
            current=db.equipment.find_one({'id':'v'})
            self.assertEqual(current['status'],'checked_out')
            with self.assertRaises(RuntimeError):apply_plan(db,plan,'source-hash')
            plan[0].update(expected_version=1,previous=current['allocation'])
            self.assertEqual(apply_plan(db,plan,'source-hash')['unchanged'],1)
            self.assertEqual(db.equipment.find_one({'id':'v'})['allocation_version'],1)
        finally:client.close()

    async def test_location_preferences_user_state_and_inactive_safety(self):
        self.assertEqual((await self.client.put('/location-preference',json={'warehouse_id':'QLD','bin_id':'nbin'})).status_code,422)
        self.assertEqual((await self.client.put('/location-preference',json={'warehouse_id':'QLD','bin_id':'qbin'})).status_code,200)
        self.assertEqual((await self.client.get('/location-preference?warehouse_id=QLD')).json()['id'],'qbin')
        self.user={'id':'other','name':'Other','role':'admin'}
        self.assertIsNone((await self.client.get('/location-preference?warehouse_id=QLD')).json())
        self.user={'id':'admin','name':'Admin','role':'admin'}
        await self.db.bins.update_one({'id':'qbin'},{'$set':{'active':False}})
        self.assertIsNone((await self.client.get('/location-preference?warehouse_id=QLD')).json())
