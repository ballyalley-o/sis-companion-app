"""Pickup reservation and rig contents checks use disposable local Mongo only."""
import asyncio
import os
import unittest
from uuid import uuid4
from urllib.parse import urlparse
from unittest.mock import AsyncMock
import httpx
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from account_policy import role_allowed
from domain.rig.route import register_rig_content
from domain.transfer.stock import available_filter,available_quantity
from location_nickname import register_bin_detail,register_bin_nickname

class RigContentsTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        uri=os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo','localhost','127.0.0.1')
        self.mongo=AsyncIOMotorClient(uri)
        self.db=self.mongo['test_rig_contents_'+uuid4().hex]
        self.actor={'id':'a','name':'Admin','role':'admin'}
        self.audit=AsyncMock()
        self.iso=lambda:'2026-12-15T01:00:00Z'
        await self.db.rigs.insert_many([{'id':'r21','number':'RIG-21','warehouse_id':'QLD'},{'id':'r09','number':'RIG-09','warehouse_id':'NSW'}])
        await self.db.bins.insert_one({'id':'b','code':'SEC1-L1-B01','warehouse_id':'QLD','active':True})
        await self.db.products.insert_one({'id':'p','sku':'PVC','name':'PVC 50mm','unit':'ea'})
        await self.db.stock.insert_one({'id':'stock','product_id':'p','bin_id':'b','warehouse_id':'QLD','qty':10})
        await self.db.stock.create_index([('product_id',1),('bin_id',1),('warehouse_id',1)],unique=True)
        async def current_user():return self.actor
        def roles(*allowed):
            async def dependency(user=Depends(current_user)):
                if not role_allowed(user['role'],allowed):raise HTTPException(403)
                return user
            return dependency
        def access(user,wh):
            if user['role']=='manager' and user.get('warehouse_id')!=wh:raise HTTPException(403)
        router=APIRouter(prefix='/api')
        register_rig_content(router,self.db,current_user,roles,access,self.audit,self.iso)
        register_bin_detail(router,self.db,roles,access,self.audit,self.iso)
        register_bin_nickname(router,self.db,roles,access,self.audit,self.iso)
        app=FastAPI();app.include_router(router)
        self.client=httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test')

    async def asyncTearDown(self):
        await self.client.aclose()
        await self.mongo.drop_database(self.db.name)
        self.mongo.close()

    def body(self,quantity=4,client_ref=None):
        return {'product_id':'p','bin_id':'b','quantity':quantity,'note':'Packed for crew','client_ref':client_ref or uuid4().hex,'confirm':True}

    async def allocate(self,quantity=4):
        response=await self.client.post('/api/rig-accounts/r21/pickup',json=self.body(quantity))
        self.assertEqual(response.status_code,200,response.text)
        return response.json()

    async def action(self,row,kind):
        return await self.client.post('/api/rig-accounts/r21/pickup/'+row['id']+'/'+kind,json={'collector':'Crew member','note':'Confirmed warehouse handover','confirm':True})

    async def test_reserve_collect_retry_return_and_usage_balance(self):
        body=self.body()
        first=await self.client.post('/api/rig-accounts/r21/pickup',json=body)
        self.assertEqual(first.status_code,200,first.text)
        await self.client.post('/api/rig-accounts/r21/pickup',json=body)
        stock=await self.db.stock.find_one({'id':'stock'})
        self.assertEqual((stock['qty'],stock['transfer_reserved'],available_quantity(stock)),(10,4,6))
        self.assertIsNone(await self.db.stock.find_one({'id':'stock',**available_filter(7)}))
        before=(await self.client.get('/api/rig-accounts/r21/contents')).json()
        self.assertEqual(before['products'],[])
        self.assertEqual(before['pickup'][0]['status'],'reserved')
        for _ in range(2):
            collected=await self.action(first.json(),'collect')
            self.assertEqual(collected.status_code,200,collected.text)
        stock=await self.db.stock.find_one({'id':'stock'})
        self.assertEqual((stock['qty'],stock['transfer_reserved']),(6,0))
        self.assertEqual(await self.db.movements.count_documents({}),1)
        content=(await self.client.get('/api/rig-accounts/r21/contents')).json()
        self.assertEqual(content['products'][0]['net'],4)
        await self.db.stock_requests.insert_one({'id':'returned','rig_id':'r21','rig_number':'RIG-21','warehouse_id':'QLD','type':'return','status':'approved','decided_at':self.iso(),'items':[{'product_id':'p','sku':'PVC','name':'PVC 50mm','unit':'ea','qty':1}]})
        content=(await self.client.get('/api/rig-accounts/r21/contents')).json()
        self.assertEqual(content['products'][0]['net'],3)
        self.assertEqual(content['products'][0]['returned'],1)

    async def test_cancel_releases_reservation_without_deducting_stock(self):
        row=await self.allocate()
        for _ in range(2):self.assertEqual((await self.action(row,'cancel')).status_code,200)
        stock=await self.db.stock.find_one({'id':'stock'})
        self.assertEqual((stock['qty'],stock['transfer_reserved']),(10,0))
        self.assertEqual(await self.db.movements.count_documents({}),0)
        self.assertEqual((await self.action(row,'collect')).status_code,409)

    async def test_concurrent_allocations_cannot_overbook_and_failed_cancel_keeps_other_hold(self):
        results=await asyncio.gather(*(self.client.post('/api/rig-accounts/r21/pickup',json=self.body(7)) for _ in range(2)))
        self.assertEqual(sorted(row.status_code for row in results),[200,409])
        failed=await self.db.rig_pickups.find_one({'status':'failed'})
        self.assertEqual((await self.action(failed,'cancel')).status_code,200)
        stock=await self.db.stock.find_one({'id':'stock'})
        self.assertEqual((stock['qty'],stock['transfer_reserved']),(10,7))

    async def test_collection_and_cancellation_race_is_one_terminal_change(self):
        row=await self.allocate()
        await asyncio.gather(self.action(row,'collect'),self.action(row,'cancel'))
        saved=await self.db.rig_pickups.find_one({'id':row['id']})
        stock=await self.db.stock.find_one({'id':'stock'})
        self.assertIn(saved['status'],['collected','cancelled'])
        self.assertEqual(stock['transfer_reserved'],0)
        self.assertEqual(stock['qty'],6 if saved['status']=='collected' else 10)
        self.assertEqual(await self.db.movements.count_documents({}),1 if saved['status']=='collected' else 0)

    async def test_pickup_batch_partial_retry_and_collection_keep_stock_correct(self):
        await self.db.products.insert_one({'id':'q','sku':'HOSE','name':'Hose','unit':'m'})
        await self.db.stock.insert_one({'id':'hose','product_id':'q','bin_id':'b','warehouse_id':'QLD','qty':1})
        body={'client_ref':'pickup-list-reference','confirm':True,'items':[{'product_id':'p','bin_id':'b','quantity':3},{'product_id':'q','bin_id':'b','quantity':2.5,'note':'Hose for crew'}]}
        path='/api/rig-accounts/r21/pickup/batch'
        response=await self.client.post(path,json=body)
        self.assertEqual(response.status_code,200,response.text)
        result=response.json()
        self.assertFalse(result['all_saved'])
        self.assertEqual([row['status'] for row in result['items']],['saved','failed'])
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['qty'],10)
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['transfer_reserved'],3)
        self.assertEqual(await self.db.rig_pickups.count_documents({}),2)
        changed={**body,'items':[{**body['items'][0],'quantity':4},body['items'][1]]}
        self.assertEqual((await self.client.post(path,json=changed)).status_code,409)
        await self.db.stock.update_one({'id':'hose'},{'$set':{'qty':8}})
        retry=(await self.client.post(path,json=body)).json()
        self.assertTrue(retry['all_saved'])
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['transfer_reserved'],3)
        self.assertEqual((await self.db.stock.find_one({'id':'hose'}))['transfer_reserved'],2.5)
        self.assertEqual(await self.db.rig_pickups.count_documents({}),2)
        first=retry['items'][0]['item']
        collected=await self.action(first,'collect')
        self.assertEqual(collected.status_code,200,collected.text)
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['qty'],7)
        self.assertEqual((await self.db.stock.find_one({'id':'hose'}))['qty'],8)
        await self.client.post(path,json=body)
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['qty'],7)
        self.assertEqual(await self.db.movements.count_documents({'type':'request_take'}),1)

    async def test_tool_batch_retry_after_interruption_keeps_details_and_later_edits(self):
        from unittest.mock import patch
        from domain.rig.batch import RigBatch
        original=RigBatch.tool
        failed=False
        async def interrupted(service,identity,rig,body,user):
            nonlocal failed
            result=await original(service,identity,rig,body,user)
            if body.name=='Spanners' and not failed:
                failed=True
                raise RuntimeError('Simulated lost line result')
            return result
        body={'client_ref':'tool-list-reference','confirm':True,'items':[
            {'name':'Augers','quantity':16.5,'unit':'m','category':'Auger','details':'150mm','identifier':'A17','detail_fields':[{'label':'Condition','value':'Good'}],'note':'Checked rig contents'},
            {'name':'Spanners','quantity':2,'unit':'set','note':'Checked rig contents'},
        ]}
        path='/api/rig-accounts/r21/contents/batch'
        with patch.object(RigBatch,'tool',interrupted):
            response=await self.client.post(path,json=body)
        self.assertEqual(response.status_code,200,response.text)
        self.assertFalse(response.json()['all_saved'])
        self.assertEqual(await self.db.rig_contents.count_documents({}),2)
        self.assertEqual(await self.db.audit_logs.count_documents({'action':'rig.contents_add'}),2)
        result=(await self.client.post(path,json=body)).json()
        self.assertTrue(result['all_saved'])
        first=result['items'][0]['item']
        edit={**body['items'][0],'quantity':15,'expected_version':0,'note':'Updated measurement'}
        response=await self.client.put('/api/rig-accounts/r21/contents/'+first['id'],json=edit)
        self.assertEqual(response.status_code,200,response.text)
        result=(await self.client.post(path,json=body)).json()
        self.assertEqual(result['items'][0]['item']['quantity'],15)
        self.assertEqual(result['items'][0]['item']['detail_fields'][0]['value'],'Good')
        self.assertEqual(await self.db.rig_contents.count_documents({}),2)
        self.assertEqual(await self.db.audit_logs.count_documents({'action':'rig.contents_add'}),2)
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['qty'],10)

    async def test_batch_schema_scope_and_duplicate_sources(self):
        body={'client_ref':'scope-list-reference','confirm':True,'items':[{'product_id':'p','bin_id':'b','quantity':2}]}
        path='/api/rig-accounts/r21/pickup/batch'
        self.assertEqual((await self.client.post(path,json={**body,'items':body['items']*2})).status_code,422)
        self.assertEqual((await self.client.post(path,json={**body,'items':[]})).status_code,422)
        self.assertEqual(await self.db.rig_pickups.count_documents({}),0)
        self.actor.update(role='manager',warehouse_id='NSW')
        self.assertEqual((await self.client.post(path,json=body)).status_code,403)
        self.actor.update(role='driller',rig_id='r21',warehouse_id='QLD')
        self.assertEqual((await self.client.post(path,json=body)).status_code,403)
        self.assertEqual((await self.client.post('/api/rig-accounts/r21/contents/batch',json={'client_ref':'tools-scope-reference','confirm':True,'items':[{'name':'Tool','quantity':1,'unit':'ea','note':'Checked packing list'}]})).status_code,403)

    async def test_tool_categories_measurements_custom_details_and_legacy_update(self):
        body={'name':'150mm augers','category':'Auger','quantity':16.5,'unit':'m','details':'150mm drilling auger','identifier':'AUG-17','detail_fields':[{'label':'Condition','value':'Serviceable'},{'label':'Storage','value':'Rig rack'}],'note':'Checked packing list'}
        response=await self.client.post('/api/rig-accounts/r21/contents',json=body)
        self.assertEqual(response.status_code,200,response.text)
        row=response.json()
        self.assertEqual(row['quantity'],16.5)
        path='/api/rig-accounts/r21/contents/'+row['id']
        legacy={key:body[key] for key in ('name','quantity','unit','note')}
        response=await self.client.put(path,json={**legacy,'quantity':15,'expected_version':0})
        self.assertEqual(response.status_code,200,response.text)
        stored=await self.db.rig_contents.find_one({'id':row['id']})
        self.assertEqual(stored['category'],'Auger')
        self.assertEqual(stored['detail_fields'],body['detail_fields'])
        self.assertEqual(stored['history'][0]['before']['quantity'],16.5)
        self.assertEqual(stored['history'][0]['after']['details'],body['details'])
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['qty'],10)
        invalid={**body,'detail_fields':[{'label':'','value':'Unknown'}]}
        self.assertEqual((await self.client.post('/api/rig-accounts/r21/contents',json=invalid)).status_code,422)

    async def test_tool_edits_keep_history_and_permissions(self):
        body={'name':'Spanner set','quantity':2,'unit':'set','note':'Rig contents checked'}
        response=await self.client.post('/api/rig-accounts/r21/contents',json=body)
        self.assertEqual(response.status_code,200,response.text)
        identity=response.json()['id']
        path='/api/rig-accounts/r21/contents/'+identity
        response=await self.client.put(path,json={**body,'quantity':0,'expected_version':0})
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual((await self.client.put(path,json={**body,'expected_version':0})).status_code,409)
        saved=await self.db.rig_contents.find_one({'id':identity})
        self.assertEqual(saved['history'][0]['before']['quantity'],2)
        self.assertEqual(saved['quantity'],0)
        self.actor.update(role='driller',rig_id='r21',warehouse_id='QLD')
        self.assertEqual((await self.client.get('/api/rig-accounts/r21/contents')).status_code,200)
        self.assertEqual((await self.client.get('/api/rig-accounts/r09/contents')).status_code,403)
        self.assertEqual((await self.client.post('/api/rig-accounts/r21/pickup',json=self.body())).status_code,403)
        self.assertEqual((await self.client.post('/api/rig-accounts/r21/contents',json=body)).status_code,403)

    async def test_bin_edit_preserves_identity_and_rejects_stale_or_non_admin_updates(self):
        body={'name':'Crew storage','zone':'Operations','description':'Rig pallet position','nicknames':['R21 tools'],'reason':'Identify storage','expected_version':0}
        response=await self.client.put('/api/bins/b/details',json=body)
        self.assertEqual(response.status_code,200,response.text)
        saved=await self.db.bins.find_one({'id':'b'})
        self.assertEqual(saved['code'],'SEC1-L1-B01')
        self.assertEqual(saved['metadata_history'][0]['after']['name'],'Crew storage')
        self.assertEqual((await self.client.put('/api/bins/b/details',json=body)).status_code,409)
        self.assertEqual((await self.client.patch('/api/bins/b/nickname',json={'name':'Updated alias'})).status_code,200)
        self.assertEqual((await self.client.put('/api/bins/b/details',json={**body,'expected_version':1})).status_code,409)
        self.actor['role']='general_manager'
        self.assertEqual((await self.client.put('/api/bins/b/details',json=body)).status_code,403)

    async def test_product_contents_keep_legacy_matching_unambiguous_and_include_live_loans(self):
        await self.db.movements.insert_one({'id':'legacy','warehouse_id':'QLD','type':'request_take','at':self.iso(),'rig_number':'rig-21','product_id':'p','product_name':'PVC 50mm','sku':'PVC','unit':'ea','delta':-2})
        response=await self.client.get('/api/rig-accounts/r21/contents')
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(response.json()['products'][0]['net'],2)
        await self.db.rigs.insert_one({'id':'reused','number':'RIG-21','warehouse_id':'QLD'})
        await self.db.movements.insert_one({'id':'stable','warehouse_id':'QLD','type':'request_take','at':self.iso(),'rig_id':'r21','product_id':'p','product_name':'PVC 50mm','sku':'PVC','unit':'ea','delta':-3})
        await self.db.equipment_loans.insert_one({'id':'loan','rig_id':'r21','warehouse_id':'QLD','equipment_code':'KIT1','equipment_name':'Starlink','status':'out','checkout_signature':'do-not-expose'})
        response=await self.client.get('/api/rig-accounts/r21/contents')
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(response.json()['products'][0]['net'],3)
        self.assertEqual(response.json()['loans'][0]['equipment_code'],'KIT1')
        self.assertNotIn('checkout_signature',response.json()['loans'][0])

    async def test_inactive_failed_reservation_can_still_be_cancelled(self):
        body=self.body(20)
        response=await self.client.post('/api/rig-accounts/r21/pickup',json=body)
        self.assertEqual(response.status_code,409)
        row=await self.db.rig_pickups.find_one({'status':'failed'})
        await self.db.bins.update_one({'id':'b'},{'$set':{'active':False}})
        self.assertEqual((await self.action(row,'reserve')).status_code,409)
        self.assertEqual((await self.action(row,'cancel')).status_code,200)
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['qty'],10)
