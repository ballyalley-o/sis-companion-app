"""Admin-only location changes and explicit destructive confirmations."""
import os
import unittest
import uuid
from unittest.mock import AsyncMock, patch
from fastapi import APIRouter, FastAPI, Depends, HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
import httpx
import server
from account_policy import role_allowed
from domain.warehouse.route import register_warehouse_layout
from domain.warehouse.service import WarehouseLayout
from domain.warehouse.schema import LayoutIn
from domain.warehouse.reference import DEFAULT_SECTIONS
from location_nickname import register_bin_nickname

class LocationProtectionTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        uri=os.environ['MONGO_URL']
        from urllib.parse import urlparse
        assert urlparse(uri).hostname in ('mongo','localhost','127.0.0.1')
        self.mongo=AsyncIOMotorClient(uri);self.db=self.mongo['test_location_protection_'+uuid.uuid4().hex]
        self.actor={'id':'admin','name':'Admin','role':'admin','warehouse_id':'QLD'}
        self.audit=AsyncMock()
        self.patches=[patch.object(server,'db',self.db),patch.object(server,'audit',self.audit)]
        for p in self.patches:p.start()
        self.app=FastAPI()
        async def current():return self.actor
        def roles(*allowed):
            async def check(user=Depends(current)):
                if not role_allowed(user['role'],allowed):raise HTTPException(403)
                return user
            return check
        self.app.dependency_overrides[server.current_user]=current
        self.app.add_api_route('/bins',server.create_bin,methods=['POST'])
        self.app.add_api_route('/bins/{bid}',server.archive_bin,methods=['DELETE'])
        router=APIRouter()
        register_warehouse_layout(router,self.db,current,roles,server.ensure_wh_access,self.audit,server.iso,server.nid)
        register_bin_nickname(router,self.db,roles,server.ensure_wh_access,self.audit,server.iso)
        self.app.include_router(router)
        self.client=httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app),base_url='http://test')
        await self.db.bins.insert_one({'id':'b','code':'TEMP','warehouse_id':'QLD','active':True})
    async def asyncTearDown(self):
        await self.client.aclose();await self.mongo.drop_database(self.db.name);self.mongo.close()
        for p in reversed(self.patches):p.stop()
    async def test_only_admin_can_mutate_locations(self):
        for role in ['manager','general_manager','administrator_2','senior_drilling_manager','senior_driller','maintenance_manager','fitter','driller']:
            self.actor['role']=role
            calls=[('POST','/bins',{'code':'NEW','warehouse_id':'QLD'}),('DELETE','/bins/b',{'expected_code':'TEMP','warehouse_id':'QLD','reason':'Unused bin'}),('PATCH','/bins/b/nickname',{'name':'Changed'}),('PUT','/warehouse-layout/QLD',{'title':'Changed','expected_revision':0,'sections':DEFAULT_SECTIONS}),('POST','/warehouse-layout/QLD/setup',{'expected_revision':0})]
            for method,url,body in calls:
                result=await self.client.request(method,url,json=body)
                self.assertEqual(result.status_code,403,(role,url,result.text))
        self.assertEqual(await self.db.bins.count_documents({}),1)
        self.assertEqual(await self.db.warehouse_layouts.count_documents({}),0)
    async def test_bin_archive_needs_exact_confirmation_and_keeps_history(self):
        self.assertEqual((await self.client.delete('/bins/b')).status_code,422)
        body={'expected_code':'WRONG','warehouse_id':'QLD','reason':'Unused location'}
        self.assertEqual((await self.client.request('DELETE','/bins/b',json=body)).status_code,409)
        body['expected_code']='TEMP'
        self.assertEqual((await self.client.request('DELETE','/bins/b',json={**body,'reason':''})).status_code,422)
        await self.db.stock.insert_one({'bin_id':'b','warehouse_id':'QLD','product_id':'p','qty':1})
        await self.db.products.insert_one({'id':'p','archived':False})
        self.assertEqual((await self.client.request('DELETE','/bins/b',json=body)).status_code,400)
        await self.db.stock.delete_many({})
        self.assertEqual((await self.client.request('DELETE','/bins/b',json=body)).status_code,200)
        record=await self.db.bins.find_one({'id':'b'})
        self.assertFalse(record['active']);self.assertEqual(record['archive_reason'],'Unused location')
        self.assertEqual(self.audit.await_args.args[-1]['confirmed_code'],'TEMP')
        self.assertEqual((await self.client.post('/bins',json={'code':'TEMP','warehouse_id':'QLD'})).status_code,409)
    async def test_map_removal_requires_confirmation_and_does_not_reactivate_archives(self):
        service=WarehouseLayout(self.db,self.audit,server.iso,server.nid)
        section={**DEFAULT_SECTIONS[0],'code':'SEC9','bays_per_level':[2]}
        first=await service.apply('QLD',LayoutIn(title='Plan',expected_revision=0,sections=[section]),self.actor)
        old=await self.db.bins.find_one({'code':'SEC9-L1-B02'})
        await self.db.bins.update_one({'id':old['id']},{'$set':{'active':False}})
        await service.apply('QLD',LayoutIn(title='Moved',expected_revision=first['revision'],sections=[{**section,'x':section['x']+1}]),self.actor)
        self.assertFalse((await self.db.bins.find_one({'id':old['id']}))['active'])
        shrink={**section,'bays_per_level':[1]}
        with self.assertRaises(HTTPException) as error:
            await service.apply('QLD',LayoutIn(title='Shrink',expected_revision=2,sections=[shrink]),self.actor)
        self.assertEqual(error.exception.status_code,409)
        self.assertEqual((await self.db.warehouse_layouts.find_one({'_id':'QLD'}))['revision'],2)
        await service.apply('QLD',LayoutIn(title='Shrink',expected_revision=2,sections=[shrink],confirmed_removed_bins=['SEC9-L1-B02'],removal_reason='Rack reduced'),self.actor)
        self.assertEqual((await self.db.bins.find_one({'id':old['id']}))['id'],old['id'])
        self.assertEqual(self.audit.await_args.args[-1]['removed_map_locations'],['SEC9-L1-B02'])

    async def test_incoming_transfer_protects_empty_destination_bin(self):
        await self.db.warehouse_transfers.insert_one({'id':'transfer1','status':'in_transit','source_bin':'other','destination_bin':'b'})
        response=await self.client.request('DELETE','/bins/b',json={'expected_code':'TEMP','warehouse_id':'QLD','reason':'Remove empty bin'})
        self.assertEqual(response.status_code,409)
        self.assertTrue((await self.db.bins.find_one({'id':'b'}))['active'])
