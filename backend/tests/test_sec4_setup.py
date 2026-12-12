"""Revision 02 identities and authenticated setup on disposable local Mongo."""
import os
import unittest
import uuid
from unittest.mock import AsyncMock
from urllib.parse import urlparse
from fastapi import FastAPI, HTTPException
from pydantic import ValidationError
from warehouse_layout import DEFAULT_SECTIONS, LayoutIn, SectionIn, WarehouseLayout, layout_codes, register_warehouse_layout

class GeometryTest(unittest.TestCase):
    def test_revision02_codes(self):
        section = next(s for s in DEFAULT_SECTIONS if s['code'] == 'SEC4')
        codes = set(layout_codes([section]))
        expected = {f'SEC4-L{level}-B{bay:02}' for level, bays in [(1, range(5,15)), (2, range(5,11)), (3, range(1,15)), (4, range(1,15))] for bay in bays}
        self.assertEqual(codes, expected)
        self.assertIn('SEC4-L2-B06', codes)
        self.assertEqual(len(codes),44)
        SectionIn(**section)
        for change in [{'bays_per_level':[10,10,14,14]}, {'first_bay_per_level':[5]}]:
            with self.assertRaises(ValidationError): SectionIn(**{**section, **change})

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'), 'Needs disposable local Mongo')
class SetupTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        import httpx
        from motor.motor_asyncio import AsyncIOMotorClient
        uri=os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ['mongo','localhost','127.0.0.1']
        self.mongo=AsyncIOMotorClient(uri)
        self.db=self.mongo['test_sec4_'+uuid.uuid4().hex]
        self.user={'id':'admin','name':'Admin','role':'admin','warehouse_id':None}
        async def current_user(): return self.user
        def roles(*allowed):
            async def check():
                if self.user['role'] not in allowed: raise HTTPException(403,'Not allowed')
                return self.user
            return check
        def access(user, wh):
            if user['role']=='manager' and user['warehouse_id'] != wh: raise HTTPException(403,'Other warehouse')
        self.audit=AsyncMock()
        self.service=WarehouseLayout(self.db,self.audit,lambda:'now',lambda:uuid.uuid4().hex)
        app=FastAPI()
        register_warehouse_layout(app,self.db,current_user,roles,access,self.audit,lambda:'now',lambda:uuid.uuid4().hex)
        self.client=httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test')
    async def asyncTearDown(self):
        await self.client.aclose()
        assert self.db.name.startswith('test_sec4_')
        await self.mongo.drop_database(self.db.name)
        self.mongo.close()
    async def test_missing_bins_and_revision_conflict(self):
        for revision in [0,1]:
            response=await self.client.post('/warehouse-layout/QLD/setup',json={'expected_revision':revision,'sec4_revision':True})
            self.assertEqual(response.status_code,200,response.text)
            target=await self.db.bins.find_one({'warehouse_id':'QLD','code':'SEC4-L2-B06'})
            if revision==0:
                identity=target['id']
                await self.db.stock.insert_one({'bin_id':identity,'qty':7})
            else: self.assertEqual(target['id'],identity)
        self.assertEqual((await self.db.stock.find_one({}))['qty'],7)
        self.assertEqual(await self.db.bins.count_documents({}),164)
        stale=await self.client.post('/warehouse-layout/QLD/setup',json={'expected_revision':0,'sec4_revision':True})
        self.assertEqual(stale.status_code,409)
    async def test_old_plan_preserves_legacy_and_other_sections(self):
        sections=[{**s,'bays_per_level':[8,8,14,14],'first_bay_per_level':[],'spanning_bays':[]} if s['code']=='SEC4' else s for s in DEFAULT_SECTIONS]
        await self.service.apply('QLD',LayoutIn(title='Existing',expected_revision=0,sections=sections),self.user)
        target=await self.db.bins.find_one({'code':'SEC4-L2-B06'})
        legacy=await self.db.bins.find_one({'code':'SEC4-L2-B01'})
        await self.db.stock.insert_one({'bin_id':legacy['id'],'qty':3})
        response=await self.client.post('/warehouse-layout/QLD/setup',json={'expected_revision':1,'sec4_revision':True})
        self.assertEqual(response.status_code,409,response.text)
        removed=sorted(set(layout_codes(sections))-set(layout_codes(DEFAULT_SECTIONS)))
        response=await self.client.post('/warehouse-layout/QLD/setup',json={'expected_revision':1,'sec4_revision':True,'confirmed_removed_bins':removed,'removal_reason':'Confirmed SEC4 layout revision'})
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual((await self.db.bins.find_one({'code':'SEC4-L2-B06'}))['id'],target['id'])
        self.assertTrue((await self.db.bins.find_one({'id':legacy['id']}))['active'])
        self.assertEqual((await self.db.stock.find_one({}))['qty'],3)
        saved=await self.db.warehouse_layouts.find_one({'_id':'QLD'})
        self.assertEqual(saved['sections'][0]['bays_per_level'],[15]*4)
    async def test_outdoor_setup_preserves_custom_locations(self):
        response=await self.client.post('/warehouse-layout/QLD/setup',json={'expected_revision':0,'include_outdoor':True})
        self.assertEqual(response.status_code,200,response.text)
        from warehouse_layout import SIS_CONTAINER_IDS
        bins={row['code']:row async for row in self.db.bins.find({})}
        for code in [*SIS_CONTAINER_IDS,'YARD']:
            self.assertIn(code,bins)
            self.assertEqual(bins[code]['location_kind'],'yard' if code=='YARD' else 'container')
        self.assertEqual(len(bins),178)
        saved=await self.db.warehouse_layouts.find_one({'_id':'QLD'})
        custom=[{**row,'name':'My container'} if row['code']=='C01' else row for row in saved['sections']]
        await self.service.apply('QLD',LayoutIn(title='Custom',expected_revision=1,sections=custom),self.user)
        again=await self.client.post('/warehouse-layout/QLD/setup',json={'expected_revision':2,'include_outdoor':True})
        self.assertEqual(again.status_code,200,again.text)
        self.assertEqual(next(row for row in again.json()['sections'] if row['code']=='C01')['name'],'My container')
        self.assertEqual((await self.db.bins.find_one({'code':'C01'}))['id'],bins['C01']['id'])
        self.assertEqual(await self.db.bins.count_documents({}),178)

    async def test_storeroom_locations_are_indoor_and_warehouse_scoped(self):
        for warehouse in ['QLD','NSW']:
            result=await self.client.post(f'/warehouse-layout/{warehouse}/setup',json={'expected_revision':0,'include_storeroom':True})
            self.assertEqual(result.status_code,200,result.text)
            rooms=[row for row in result.json()['sections'] if row['kind']=='storeroom']
            self.assertEqual({row['code'] for row in rooms},{'STOREROOM-SHELF','STOREROOM-STOCK'})
            for room in rooms:
                record=await self.db.bins.find_one({'warehouse_id':warehouse,'code':room['code']})
                self.assertEqual(record['location_kind'],'storeroom')
            if warehouse=='NSW': self.assertEqual(len(result.json()['sections']),2,'Do not copy QLD racks into an unknown NSW plan')
            again=await self.client.post(f'/warehouse-layout/{warehouse}/setup',json={'expected_revision':1,'include_storeroom':True})
            self.assertEqual(again.status_code,200,again.text)
            self.assertEqual(await self.db.bins.count_documents({'warehouse_id':warehouse,'location_kind':'storeroom'}),2)

    async def test_permissions_and_no_guessed_nsw_plan(self):
        response=await self.client.post('/warehouse-layout/NSW/setup',json={'expected_revision':0})
        self.assertEqual(response.status_code,400)
        for role in ['driller','administrator_2','general_manager']:
            self.user['role']=role
            response=await self.client.post('/warehouse-layout/QLD/setup',json={'expected_revision':0})
            self.assertEqual(response.status_code,403)
        self.user.update(role='manager',warehouse_id='NSW')
        response=await self.client.post('/warehouse-layout/QLD/setup',json={'expected_revision':0})
        self.assertEqual(response.status_code,403)
        self.assertEqual(await self.db.bins.count_documents({}),0)
