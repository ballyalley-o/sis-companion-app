"""Storage moves use an explicitly disposable local Mongo database."""
import asyncio
import os
import unittest
from uuid import uuid4
from urllib.parse import urlparse
from unittest.mock import AsyncMock
from fastapi import HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import ValidationError
from domain.storage.schema import StorageCreate, StorageMove
from domain.storage.service import StorageService

class StorageTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        uri=os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo','localhost','127.0.0.1')
        self.client = AsyncIOMotorClient(uri)
        self.db = self.client['test_storage_' + uuid4().hex]
        self.user = {'id':'admin','name':'Test Admin','role':'admin'}
        self.audit = AsyncMock()
        def access(user, warehouse):
            if user['role']=='manager' and user.get('warehouse_id')!=warehouse:raise HTTPException(403)
        self.service = StorageService(self.db,access,self.audit,lambda:'2026-12-15T05:00:00Z')
        await self.db.bins.insert_many([{'id':identity,'code':f'SEC1-L1-B0{index}','warehouse_id':'QLD','active':True} for index,identity in enumerate(['a','b','c'],1)])

    async def asyncTearDown(self):
        await self.client.drop_database(self.db.name)
        self.client.close()

    def create_body(self,**kwargs):
        return StorageCreate(warehouse_id='QLD',reference=kwargs.pop('reference','TOOLS-01'),bin_id=kwargs.pop('bin_id','a'),confirm=True,**kwargs)

    def move_body(self,**kwargs):
        return StorageMove(action=kwargs.pop('action','move'),bin_id=kwargs.pop('bin_id','b'),expected_version=kwargs.pop('expected_version',0),reason='Pallet physically relocated',confirm=True,**kwargs)

    async def test_rig_storage_accepts_all_location_types_and_preserves_guards(self):
        await self.db.rigs.insert_one({'id':'rig','number':'RIG-21','warehouse_id':'QLD','active':True})
        codes=['SEC4-L1-B06','YARD-P01','GPC07-L1-B01','STOREROOM-SHELF']
        for index,code in enumerate(codes):
            await self.db.bins.insert_one({'id':f'any-{index}','code':code,'warehouse_id':'QLD','active':True})
        row=await self.service.create(self.create_body(rig_id='rig',bin_id='any-0'),self.user)
        for index in range(1,len(codes)):
            row=await self.service.move(row['id'],self.move_body(bin_id=f'any-{index}',expected_version=row.get('version',0)),self.user)
            self.assertEqual(row['bin_code'],codes[index])
        self.assertEqual(row['rig_id'],'rig')
        self.assertEqual(len(row['history']),4)
        await self.db.bins.insert_many([{'id':'inactive','code':'C10','warehouse_id':'QLD','active':False},{'id':'wrong-state','code':'YARD','warehouse_id':'NSW','active':True}])
        for identity in ['inactive','wrong-state']:
            with self.assertRaises(HTTPException) as caught:
                await self.service.move(row['id'],self.move_body(bin_id=identity,expected_version=row['version']),self.user)
            self.assertEqual(caught.exception.status_code,422)
        await self.db.stock.insert_one({'bin_id':'any-0','qty':3})
        with self.assertRaises(HTTPException) as caught:
            await self.service.move(row['id'],self.move_body(bin_id='any-0',expected_version=row['version']),self.user)
        self.assertEqual(caught.exception.status_code,409)
        self.assertEqual((await self.db.pallet_allocations.find_one({'id':row['id']}))['bin_code'],codes[-1])

    async def test_store_move_release_and_restore_preserve_history_without_products(self):
        row=await self.service.create(self.create_body(nicknames=['Drill tools']),self.user)
        self.assertEqual(await self.db.products.count_documents({}),0)
        moved=await self.service.move(row['id'],self.move_body(),self.user)
        self.assertEqual((moved['bin_code'],moved['version']),('SEC1-L1-B02',1))
        self.assertIsNone(await self.db.storage_bin_claims.find_one({'_id':'a'}))
        signed=await self.service.move(row['id'],self.move_body(action='release',bin_id=None,expected_version=1,collected_by='R21 crew'),self.user)
        self.assertEqual(signed['status'],'released')
        self.assertIsNone(signed['bin_id'])
        self.assertIsNone(await self.db.storage_bin_claims.find_one({'pallet_id':row['id']}))
        restored=await self.service.move(row['id'],self.move_body(action='store',bin_id='c',expected_version=2),self.user)
        self.assertEqual([event['action'] for event in restored['history']],['store','move','release','store'])
        self.assertEqual(restored['history'][1]['from_bin'],'SEC1-L1-B01')
        self.assertEqual(restored['history'][2]['collected_by'],'R21 crew')
        self.assertEqual(await self.db.stock.count_documents({}),0)
        self.assertEqual(self.audit.await_count,4)

    async def test_occupied_bin_checks_stock_equipment_pallet_and_transfer(self):
        cases=[('stock',{'bin_id':'a','qty':2}),('stock',{'bin_id':'a','qty':0,'transfer_reserved':1}),('equipment',{'home_bin_id':'a','status':'available'}),('pallet_allocations',{'id':'other','bin_id':'a','status':'stored'}),('warehouse_transfers',{'destination_bin':'a','status':'in_transit'}),('warehouse_transfers',{'destination_bin':'a','status':'ready'})]
        for collection,document in cases:
            with self.subTest(collection=collection,document=document):
                await self.db[collection].insert_one(dict(document))
                with self.assertRaises(HTTPException) as caught:await self.service.create(self.create_body(),self.user)
                self.assertEqual(caught.exception.status_code,409)
                self.assertEqual(await self.db.storage_bin_claims.count_documents({}),0)
                await self.db[collection].delete_many({})

    async def test_two_moves_to_one_bin_only_one_succeeds(self):
        first=await self.service.create(self.create_body(),self.user)
        second=await self.service.create(self.create_body(reference='TOOLS-02',bin_id='c'),self.user)
        result=await asyncio.gather(*(self.service.move(row['id'],self.move_body(),self.user) for row in [first,second]),return_exceptions=True)
        self.assertEqual(sum(isinstance(row,dict) for row in result),1)
        self.assertEqual(sum(isinstance(row,HTTPException) and row.status_code==409 for row in result),1)
        self.assertEqual(await self.db.pallet_allocations.count_documents({'bin_id':'b','status':'stored'}),1)

    async def test_stale_version_and_cross_state_are_rejected(self):
        row=await self.service.create(self.create_body(),self.user)
        await self.service.move(row['id'],self.move_body(),self.user)
        with self.assertRaises(HTTPException) as caught:await self.service.move(row['id'],self.move_body(bin_id='c'),self.user)
        self.assertEqual(caught.exception.status_code,409)
        with self.assertRaises(HTTPException) as caught:await self.service.move(row['id'],self.move_body(bin_id='c',expected_version=1),{'role':'manager','name':'NSW','warehouse_id':'NSW'})
        self.assertEqual(caught.exception.status_code,403)
        self.assertIsNone(await self.db.storage_bin_claims.find_one({'_id':'c'}))

    async def test_inactive_bin_cannot_be_used_and_confirm_is_required(self):
        await self.db.bins.update_one({'id':'a'},{'$set':{'active':False}})
        with self.assertRaises(HTTPException) as caught:await self.service.create(self.create_body(),self.user)
        self.assertEqual(caught.exception.status_code,422)
        with self.assertRaises(ValidationError):StorageCreate(warehouse_id='QLD',reference='NO-CONFIRM',bin_id='a')
        with self.assertRaises(ValidationError):self.move_body(action='release',bin_id=None,collected_by='')

    async def test_legacy_pallet_without_version_can_move(self):
        await self.db.pallet_allocations.insert_one({'id':'legacy','reference':'OLD','warehouse_id':'QLD','bin_id':'a','bin_code':'SEC1-L1-B01','status':'stored'})
        moved=await self.service.move('legacy',self.move_body(),self.user)
        self.assertEqual(moved['version'],1)
        self.assertEqual(moved['history'][0]['from_bin'],'SEC1-L1-B01')

    async def test_duplicate_create_is_idempotent_and_released_reference_requires_store_action(self):
        body=self.create_body()
        first=await self.service.create(body,self.user)
        again=await self.service.create(body,self.user)
        self.assertEqual(first['id'],again['id'])
        self.assertEqual(await self.db.pallet_allocations.count_documents({}),1)
        await self.service.move(first['id'],self.move_body(action='release',bin_id=None,collected_by='Crew'),self.user)
        with self.assertRaises(HTTPException):await self.service.create(body,self.user)

    async def test_two_identical_moves_keep_the_winning_bin_claim(self):
        first=await self.service.create(self.create_body(),self.user)
        results=await asyncio.gather(*(self.service.move(first['id'],self.move_body(),self.user) for _ in range(2)),return_exceptions=True)
        self.assertEqual(sum(isinstance(row,dict) for row in results),1)
        self.assertIsNotNone(await self.db.storage_bin_claims.find_one({'_id':'b','pallet_id':first['id']}))
        self.assertIsNone(await self.db.storage_bin_claims.find_one({'_id':'a'}))

    async def test_routes_enforce_confirmation_roles_and_rig_read_scope(self):
        import httpx
        from fastapi import FastAPI, APIRouter, Depends
        from account_policy import role_allowed
        from domain.storage.route import register_storage
        actor=dict(self.user)
        async def current_user():return actor
        def roles(*allowed):
            async def dependency(user=Depends(current_user)):
                if not role_allowed(user['role'],allowed):raise HTTPException(403)
                return user
            return dependency
        router=APIRouter(prefix='/api')
        register_storage(router,self.db,current_user,roles,self.service.access,self.audit,self.service.iso)
        app=FastAPI();app.include_router(router)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test') as client:
            body=self.create_body().model_dump()
            self.assertEqual((await client.post('/api/storage',json={k:v for k,v in body.items() if k!='confirm'})).status_code,422)
            response=await client.post('/api/storage',json=body)
            self.assertEqual(response.status_code,200,response.text)
            actor.update(role='driller',warehouse_id='QLD',rig_ids=['r1'])
            self.assertEqual((await client.get('/api/storage?warehouse_id=QLD')).json(),[])
            self.assertEqual((await client.post('/api/storage',json=body)).status_code,403)
            self.assertEqual((await client.post('/api/storage/'+response.json()['id']+'/move',json=self.move_body().model_dump())).status_code,403)

    async def test_photo_ownership_and_optional_allocation(self):
        from domain.storage.schema import StorageEdit
        await self.db.files.insert_many([{'storage_path':'mine.jpg','owner_id':'admin','is_deleted':False,'content_type':'image/jpeg'},{'storage_path':'other.jpg','owner_id':'someone-else','is_deleted':False,'content_type':'image/jpeg'}])
        await self.db.rigs.insert_many([{'id':'r21','number':'RIG-21','warehouse_id':'QLD'},{'id':'nsw','number':'RIG-09','warehouse_id':'NSW'}])
        with self.assertRaises(HTTPException):await self.service.create(self.create_body(photos=['other.jpg']),self.user)
        self.assertEqual(await self.db.pallet_allocations.count_documents({}),0)
        row=await self.service.create(self.create_body(photos=['mine.jpg'],department='maintenance'),self.user)
        self.assertEqual(row['department'],'Maintenance')
        self.assertEqual(row['photos'],['mine.jpg'])
        with self.assertRaises(ValidationError):self.create_body(rig_id='r21',department='Maintenance')
        with self.assertRaises(HTTPException):await self.service.edit(row['id'],StorageEdit(rig_id='nsw',photos=['mine.jpg'],expected_version=0,reason='Rig assignment',confirm=True),self.user)
        edited=await self.service.edit(row['id'],StorageEdit(rig_id='r21',photos=['mine.jpg'],expected_version=0,reason='Allocated to R21',confirm=True),self.user)
        self.assertEqual(edited['rig_number'],'RIG-21')
        self.assertIsNone(edited['department'])
        self.assertEqual(edited['bin_id'],'a')
        self.assertEqual(edited['history'][-1]['before']['department'],'Maintenance')
        self.assertEqual(edited['history'][-1]['after']['rig_id'],'r21')
        self.assertEqual(len(await self.service.records(self.user,'QLD','r21')),1)
        with self.assertRaises(HTTPException):await self.service.edit(row['id'],StorageEdit(expected_version=0,reason='Stale change',confirm=True),self.user)
        with self.assertRaises(HTTPException):await self.service.edit(row['id'],StorageEdit(department='Unknown department',photos=['mine.jpg'],expected_version=1,reason='Invalid owner',confirm=True),self.user)
        self.assertEqual(await self.db.stock.count_documents({}),0)

    async def test_shared_bin_records_move_and_release_independently(self):
        await self.db.bins.update_one({'id':'a'},{'$set':{'allow_multiple_storage':True}})
        first=await self.service.create(self.create_body(reference='ONE'),self.user)
        second=await self.service.create(self.create_body(reference='TWO'),self.user)
        self.assertEqual(await self.db.pallet_allocations.count_documents({'bin_id':'a','status':'stored'}),2)
        await self.service.move(first['id'],self.move_body(),self.user)
        self.assertEqual(await self.db.storage_bin_claims.count_documents({'pallet_id':first['id']}),1)
        self.assertEqual((await self.db.pallet_allocations.find_one({'id':second['id']}))['bin_id'],'a')
        with self.assertRaises(HTTPException):
            await self.service.create(self.create_body(reference='BLOCKED',bin_id='b'),self.user)
        await self.db.stock.insert_one({'bin_id':'a','qty':1})
        with self.assertRaises(HTTPException):
            await self.service.create(self.create_body(reference='STOCK-CONFLICT'),self.user)
