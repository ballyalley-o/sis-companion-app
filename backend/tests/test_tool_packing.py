"""Packing definitions never manufacture stock, units or rig holdings."""
import unittest
from uuid import uuid4
from unittest.mock import patch
from fastapi import APIRouter,Depends,HTTPException
from account_policy import role_allowed
from tests.test_rig_contents import RigContentsTest
from domain.tool.packing import catalogue,import_catalogue
from domain.tool.route import register_tools

class PackingTest(unittest.IsolatedAsyncioTestCase):
    asyncSetUp=RigContentsTest.asyncSetUp
    asyncTearDown=RigContentsTest.asyncTearDown
    async def install(self):
        async def current():return self.actor
        def roles(*allowed):
            async def check(user=Depends(current)):
                if not role_allowed(user['role'],allowed):raise HTTPException(403)
                return user
            return check
        def access(user,warehouse):
            if user['role']=='manager' and user.get('warehouse_id')!=warehouse:raise HTTPException(403)
        router=APIRouter(prefix='/api');register_tools(router,self.db,current,roles,access,self.iso)
        self.client._transport.app.include_router(router)
    def movement(self,tool,action='allocate',quantity=3,ref=None):
        return {'tool_id':tool,'action':action,'source':'existing','quantity':quantity,'bin_id':'b' if action=='return' else '', 'note':'Actual item counted with rig','client_ref':ref or uuid4().hex,'confirm':True}
    async def post(self,body):return await self.client.post('/api/rig-accounts/r21/tools/movement',json=body)

    def test_definition_count_deduplication_and_uncertain_size(self):
        data=catalogue();self.assertEqual(len(data['items']),93);self.assertEqual(len(data['excluded']),47)
        self.assertEqual(sum(item['kind']=='equipment' for item in data['items']),15)
        self.assertEqual(len({item['key'] for item in data['items']}),93)
        for name in ('Rubber mallet','Rod spanner','Hose fitting','Compressor fitting'):
            self.assertEqual(sum(item['name']==name for item in data['items']),1)
        by_name={item['name']:item for item in data['items']}
        self.assertEqual(by_name['Shovel']['suggested_quantity'],2)
        self.assertEqual(by_name['Bucket']['suggested_quantity'],3)
        self.assertIsNone(by_name['Generator']['suggested_quantity'])
        self.assertTrue(any('verify size' in item['name'] and item['note'] for item in data['items']))
        self.assertFalse(any('serial_number' in item or 'quantity' in item for item in data['items']))

    async def test_import_is_catalogue_only_and_replay_safe(self):
        first=await import_catalogue(self.db,self.actor)
        self.assertEqual((first['added'],first['existing'],first['conflict']),(93,0,0))
        ids={row['catalogue_key']:row['id'] for row in await self.db.tools.find({}).to_list(None)}
        second=await import_catalogue(self.db,self.actor)
        self.assertEqual((second['added'],second['existing']),(0,93))
        self.assertEqual(ids,{row['catalogue_key']:row['id'] for row in await self.db.tools.find({}).to_list(None)})
        for collection in ('tool_stock','tool_movements','equipment','equipment_loans','rig_contents','rig_pickups'):
            self.assertEqual(await self.db[collection].count_documents({}),0,collection)
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['qty'],10)
        self.assertEqual(await self.db.products.count_documents({}),1)

    async def test_existing_catalogue_details_and_conflicting_codes_are_preserved(self):
        data=catalogue();shovel=next(row for row in data['items'] if row['name']=='Shovel')
        await self.db.tools.insert_one({'_id':'CUSTOM','id':'custom','name':'Shovel','unit':'ea','kind':'equipment','category':'User choice','minimum_quantity':9})
        result=await import_catalogue(self.db,self.actor,[shovel['key']])
        self.assertEqual(result['existing'],1)
        self.assertEqual((await self.db.tools.find_one({'id':'custom'}))['minimum_quantity'],9)
        row=data['items'][0]
        await self.db.tools.insert_one({'_id':row['code'],'id':'occupied','name':'Different tool','unit':'ea'})
        result=await import_catalogue(self.db,self.actor,[row['key']])
        self.assertEqual(result['conflict'],1)
        self.assertEqual((await self.db.tools.find_one({'id':'occupied'}))['name'],'Different tool')

    async def test_admin_preview_import_and_old_client_edit_preserve_classification(self):
        await self.install();data=catalogue();generator=next(row for row in data['items'] if row['name']=='Generator')
        body={'revision':data['revision'],'keys':[generator['key']],'confirm':True}
        self.actor.update(role='manager',warehouse_id='QLD')
        self.assertEqual((await self.client.get('/api/tool-catalogue/packing-list')).status_code,200)
        self.assertEqual((await self.client.post('/api/tool-catalogue/packing-list/import',json=body)).status_code,403)
        self.actor.update(role='admin')
        self.assertEqual((await self.client.post('/api/tool-catalogue/packing-list/import',json={**body,'revision':'0'*64})).status_code,409)
        self.assertEqual((await self.client.post('/api/tool-catalogue/packing-list/import',json=body)).status_code,200)
        row=await self.db.tools.find_one({'name':'Generator'})
        response=await self.client.put('/api/tools/'+row['id'],json={'name':'Generator','minimum_quantity':1})
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual((await self.db.tools.find_one({'id':row['id']}))['kind'],'equipment')

    async def test_record_equipment_type_with_rig_and_return_without_product_stock_changes(self):
        await self.install();data=catalogue();generator=next(row for row in data['items'] if row['name']=='Generator')
        result=await import_catalogue(self.db,self.actor,[generator['key']]);tid=result['items'][0]['id']
        before=(await self.client.get('/api/tools?warehouse_id=QLD')).json()['items'][0]
        self.assertFalse(before['quantity_recorded'])
        body=self.movement(tid)
        for _ in range(2):self.assertEqual((await self.post(body)).status_code,200)
        row=(await self.client.get('/api/rig-accounts/r21/tools')).json()['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['rig_quantity'],row['total_quantity']),(0,3,3))
        self.assertEqual(row['kind'],'equipment')
        returned=self.movement(tid,'return',2)
        for _ in range(2):self.assertEqual((await self.post(returned)).status_code,200)
        row=(await self.client.get('/api/rig-accounts/r21/tools')).json()['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['rig_quantity'],row['total_quantity']),(2,1,3))
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['qty'],10)
        self.assertEqual(await self.db.equipment.count_documents({}),0)
        self.assertEqual(await self.db.tool_movements.count_documents({}),2)

    async def test_interrupted_existing_return_recovers_once_and_cannot_over_return(self):
        result=await import_catalogue(self.db,self.actor,[catalogue()['items'][0]['key']]);tid=result['items'][0]['id']
        await self.post(self.movement(tid))
        collection_type=type(self.db.tool_movements);original=collection_type.update_one
        async def fail_history(collection,*args,**kwargs):
            if collection.name=='tool_movements':raise RuntimeError('interrupted')
            return await original(collection,*args,**kwargs)
        returned=self.movement(tid,'return',2)
        with patch.object(collection_type,'update_one',fail_history):
            with self.assertRaises(RuntimeError):await self.post(returned)
        response=await self.client.get('/api/rig-accounts/r21/tools')
        self.assertEqual(response.status_code,200,response.text)
        row=response.json()['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['rig_quantity']),(2,1))
        self.assertEqual((await self.post(returned)).status_code,200)
        self.assertEqual((await self.post(self.movement(tid,'return',2))).status_code,409)
        self.assertEqual(await self.db.tool_movements.count_documents({}),2)
