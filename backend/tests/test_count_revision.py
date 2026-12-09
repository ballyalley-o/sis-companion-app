"""Disposable Mongo checks for count notes and found-item posting."""
import os
import unittest
import uuid
from unittest.mock import AsyncMock, patch
from fastapi import APIRouter, HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from count_extra import FoundItemIn, register_count_extra
import server

class CountRevision(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = AsyncIOMotorClient(os.environ['MONGO_URL'])
        self.db = self.client['test_count_revision_' + uuid.uuid4().hex]
        self.user = {'id':'test', 'name':'Test operator', 'role':'admin', 'warehouse_id':None}
        self.patches = [patch.object(server,'db',self.db), patch.object(server,'audit',AsyncMock()), patch.object(server,'notify',AsyncMock()), patch.object(server,'check_low_stock',AsyncMock()), patch.object(server,'zoho_adjust',AsyncMock(return_value={'txn_id':'internal-test'}))]
        for item in self.patches: item.start()
        await self.db.products.insert_one({'id':'p','sku':'TEST','name':'Test product'})
        await self.db.bins.insert_many([{'id':'b','code':'SEC4-L2-B06','warehouse_id':'QLD','active':True}, {'id':'other','code':'YARD','warehouse_id':'NSW','active':True}])
        await self.db.counts.insert_one({'id':'c','number':'CC-TEST','type':'cycle','warehouse_id':'QLD','status':'open','bin_ids':['b'],'lines':[]})
        router = APIRouter()
        register_count_extra(router,self.db,server.roles,server.ensure_wh_access,AsyncMock(),server.iso,server.nid)
        self.found = router.routes[0].endpoint
    async def asyncTearDown(self):
        await self.client.drop_database(self.db.name)
        self.client.close()
        for item in reversed(self.patches): item.stop()
    async def test_found_notes_and_post(self):
        line = await self.found('c',FoundItemIn(product_id='p',bin_id='b',counted=3,note='Found in wrong bin'),self.user)
        self.assertEqual(await self.db.stock.count_documents({}),0)
        with self.assertRaises(HTTPException) as error: await self.found('c',FoundItemIn(product_id='p',bin_id='b',counted=2),self.user)
        self.assertEqual(error.exception.status_code,409)
        await server.record_count('c',server.CountLineIn(line_id=line['id'],counted=4,note='Verified four',expected_counted=3),self.user)
        with self.assertRaises(HTTPException): await server.record_count('c',server.CountLineIn(line_id=line['id'],counted=5,expected_counted=3),self.user)
        result = await server.complete_count('c',self.user)
        self.assertEqual(result['status'],'completed')
        self.assertEqual((await self.db.stock.find_one({}))['qty'],4)
        move = await self.db.movements.find_one({})
        self.assertEqual(move['note'],'Verified four')
        self.assertTrue(move['found'])
        with self.assertRaises(HTTPException): await server.record_count('c',server.CountLineIn(line_id=line['id'],counted=6),self.user)
    async def test_bin_scope_and_quantity(self):
        with self.assertRaises(HTTPException): await self.found('c',FoundItemIn(product_id='p',bin_id='other',counted=2),self.user)
        with self.assertRaises(ValueError): FoundItemIn(product_id='p',bin_id='b',counted=-1)

    async def test_family_rename_and_po_reference(self):
        from internal_inventory import register_inventory_routes, FamilyEdit
        await self.db.products.update_one({'id':'p'},{'$set':{'variant_group_id':'g','variant_value':'1m'}})
        await self.db.products.insert_one({'id':'p2','sku':'TEST-3','name':'Old 3m','variant_group_id':'g','variant_value':'3m'})
        router = APIRouter()
        register_inventory_routes(router,self.db,server.current_user,server.roles,server.scope_wh,server.ensure_wh_access,AsyncMock(),server.iso,server.nid)
        endpoint = next(route.endpoint for route in router.routes if route.path == '/products/{pid}/family')
        await endpoint('p',FamilyEdit(name='PVC screen'),self.user)
        rows = await self.db.products.find({}).sort('id',1).to_list(10)
        self.assertEqual([row['sku'] for row in rows],['TEST','TEST-3'])
        self.assertEqual([row['name'] for row in rows],['PVC screen — 1m','PVC screen — 3m'])
        for value in ['123','PO-123','po-PO-123']:
            receipt = server.ReceiptIn(warehouse_id='QLD',reference=value,client_ref='test',items=[{'product_id':'p','bin_id':'b','qty':1}])
            self.assertEqual(receipt.reference,'PO-123')

    async def test_rig_location_and_senior_assignment(self):
        from account_api import register_account_routes, RigProfileIn
        await self.db.rigs.insert_one({'id':'r','number':'Rig 1','warehouse_id':'QLD'})
        await self.db.users.insert_one({'id':'senior','name':'Senior','role':'senior_driller','active':True,'warehouse_id':'QLD','rig_ids':['r']})
        router = APIRouter()
        register_account_routes(router,self.db,server.current_user,server.roles,lambda value:value,AsyncMock(),lambda value:'test',server.iso,server.nid)
        endpoint = next(route.endpoint for route in router.routes if route.path == '/rig-accounts/{rig_id}' and 'PATCH' in route.methods)
        result = await endpoint('r',RigProfileIn(warehouse_id='QLD',current_location='Site A',senior_driller_id='senior'),self.user)
        self.assertEqual(result['current_location'],'Site A')
        self.assertTrue(result['location_updated_at'])
        with self.assertRaises(HTTPException): await endpoint('r',RigProfileIn(warehouse_id='QLD',senior_driller_id='missing'),self.user)
