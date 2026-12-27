"""Request edits and stock protection use disposable local Mongo databases only."""
import asyncio
import os
import unittest
from contextlib import ExitStack
from urllib.parse import urlparse
from uuid import uuid4
from unittest.mock import AsyncMock, patch
import httpx
from motor.motor_asyncio import AsyncIOMotorClient

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'), 'Requires disposable local Mongo')
class RequestEditTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        import server
        self.server=server
        uri=os.environ.get('REQUEST_EDIT_TEST_MONGO_URL') or os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo','localhost','127.0.0.1') or urlparse(uri).hostname.startswith('sis-request-test-')
        self.mongo=AsyncIOMotorClient(uri)
        self.db=self.mongo['test_request_edit_'+uuid4().hex]
        self.actor={'id':'d','name':'Driller','role':'driller','warehouse_id':'QLD','rig_id':'q1','rig_ids':['q1']}
        await self.db.rigs.insert_many([{'id':'q1','number':'R01','warehouse_id':'QLD'},{'id':'q2','number':'R02','warehouse_id':'QLD'}])
        await self.db.products.insert_many([{'id':'p','name':'PVC','sku':'PVC1','unit':'ea'},{'id':'p2','name':'Cement','sku':'C1','unit':'bag'}])
        await self.db.bins.insert_many([{'id':'b','code':'SEC4-L1-B06','warehouse_id':'QLD','active':True},{'id':'b2','code':'YARD','warehouse_id':'QLD','active':True}])
        await self.db.stock.insert_one({'product_id':'p','bin_id':'b','warehouse_id':'QLD','qty':10})
        async def current_user():return self.actor
        server.app.dependency_overrides[server.current_user]=current_user
        self.stack=ExitStack()
        for key,value in {'db':self.db,'notify':AsyncMock(),'audit':AsyncMock(),'check_low_stock':AsyncMock(),'zoho_adjust':AsyncMock(return_value={'txn_id':'test','mode':'internal'})}.items():self.stack.enter_context(patch.object(server,key,value))
        self.client=httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app),base_url='http://test')

    async def asyncTearDown(self):
        await self.client.aclose()
        self.stack.close()
        self.server.app.dependency_overrides.clear()
        await self.mongo.drop_database(self.db.name)
        self.mongo.close()

    async def create(self, kind='take'):
        body={'type':kind,'warehouse_id':'QLD','assignment_type':'rig','rig_id':'q1','rig_number':'R01','driller_name':'Driller','items':[{'product_id':'p','bin_id':'b','qty':2}],'notes':'Original notes','client_ref':uuid4().hex,'request_date':'2026-12-27'}
        response=await self.client.post('/api/requests',json=body)
        self.assertEqual(response.status_code,200,response.text)
        return response.json(),{**body,'items':[{'product_id':'p','bin_id':'b','qty':4}],'notes':'Updated notes','client_ref':uuid4().hex,'expected_revision':0,'reason':'Correct quantity requested','confirm':True}

    async def edit(self,request,body):return await self.client.patch('/api/requests/'+request['id'],json=body)

    async def test_take_return_edit_retry_preserves_stock_identity_and_history(self):
        for kind in ('take','return'):
            request,body=await self.create(kind)
            for _ in range(2):
                response=await self.edit(request,body)
                self.assertEqual(response.status_code,200,response.text)
            saved=response.json()
            self.assertEqual(saved['id'],request['id'])
            self.assertEqual(saved['number'],request['number'])
            self.assertEqual(saved['client_ref'],request['client_ref'])
            self.assertEqual(saved['status'],'pending')
            self.assertEqual(saved['revision'],1)
            self.assertEqual(saved['history'][-1]['before']['items'][0]['qty'],2)
            self.assertEqual(saved['history'][-1]['after']['items'][0]['qty'],4)
            self.assertEqual(len(saved['history']),2)
            self.assertEqual((await self.edit(request,{**body,'notes':'Changed retry'})).status_code,409)
        self.assertEqual((await self.db.stock.find_one({'product_id':'p'}))['qty'],10)
        self.assertEqual(await self.db.movements.count_documents({}),0)
        self.assertEqual(await self.db.audit_logs.count_documents({'action':'request.edit'}),2)

    async def test_concurrent_edits_and_approval_require_reviewed_version(self):
        request,body=await self.create()
        responses=await asyncio.gather(self.edit(request,body),self.edit(request,{**body,'client_ref':uuid4().hex,'notes':'Concurrent edit'}))
        self.assertEqual(sorted(row.status_code for row in responses),[200,409])
        self.actor.update(id='a',name='Admin',role='admin')
        stale=await self.client.post('/api/requests/'+request['id']+'/approve',json={'expected_revision':0})
        self.assertEqual(stale.status_code,409,stale.text)
        self.assertEqual((await self.db.stock.find_one({'product_id':'p'}))['qty'],10)
        latest=await self.client.post('/api/requests/'+request['id']+'/approve',json={'expected_revision':1})
        self.assertEqual(latest.status_code,200,latest.text)
        self.assertEqual((await self.db.stock.find_one({'product_id':'p'}))['qty'],6)
        self.assertEqual((await self.edit(request,{**body,'expected_revision':1,'client_ref':uuid4().hex})).status_code,409)

    async def test_permissions_and_assignment_changes(self):
        request,body=await self.create()
        self.actor.update(id='other')
        self.assertEqual((await self.edit(request,body)).status_code,403)
        self.actor.update(role='manager',warehouse_id='NSW')
        self.assertEqual((await self.edit(request,body)).status_code,403)
        self.actor.update(id='m',role='manager',warehouse_id='QLD')
        updated=await self.edit(request,{**body,'rig_id':'q2','rig_number':'R02','driller_name':'Other collector','items':[{'product_id':'p2','bin_id':'b2','qty':3}]})
        self.assertEqual(updated.status_code,200,updated.text)
        self.assertEqual(updated.json()['rig_id'],'q2')
        self.assertEqual(updated.json()['items'][0]['bin_code'],'YARD')
        self.assertEqual(updated.json()['submitted_by_id'],'d')
        self.actor.update(role='maintenance_manager')
        self.assertEqual((await self.edit(request,body)).status_code,403)

    async def test_validation_legacy_revision_and_terminal_states(self):
        request,body=await self.create()
        for patch_ in ({'reason':'x'},{'confirm':False},{'items':[]},{'items':[{'product_id':'p','bin_id':'b','qty':0}]},{'items':[{'product_id':'p','bin_id':'b','qty':2}]*2},{'type':'return'},{'warehouse_id':'NSW'},{'items':[{'product_id':'p','bin_id':'missing','qty':2}]}):
            self.assertIn((await self.edit(request,{**body,**patch_})).status_code,(403,422))
        await self.db.stock_requests.update_one({'id':request['id']},{'$unset':{'revision':''}})
        self.assertEqual((await self.edit(request,body)).status_code,200)
        for status in ('processing','awaiting_purchase','approved','rejected','cancelled'):
            await self.db.stock_requests.update_one({'id':request['id']},{'$set':{'status':status}})
            self.assertEqual((await self.edit(request,{**body,'expected_revision':1,'client_ref':uuid4().hex})).status_code,403 if status=='approved' else 409)

    async def test_status_change_during_edit_prevents_write(self):
        request,body=await self.create()
        original=self.server.resolve_recipient
        async def processing(*args):
            await self.db.stock_requests.update_one({'id':request['id']},{'$set':{'status':'processing'}})
            return await original(*args)
        with patch.object(self.server,'resolve_recipient',processing):
            response=await self.edit(request,body)
        self.assertEqual(response.status_code,409,response.text)
        self.assertEqual((await self.db.stock_requests.find_one({'id':request['id']}))['items'][0]['qty'],2)
        self.assertEqual(await self.db.audit_logs.count_documents({'action':'request.edit'}),0)

    @unittest.skipIf(os.environ.get('REQUEST_EDIT_TEST_MONGO_URL'), 'Standalone safety check')
    async def test_standalone_refuses_approved_adjustment_without_any_changes(self):
        request,body=await self.create()
        self.actor.update(id='a',role='admin')
        approved=await self.client.post('/api/requests/'+request['id']+'/approve',json={'expected_revision':0})
        self.assertEqual(approved.status_code,200,approved.text)
        preview=await self.client.post('/api/requests/'+request['id']+'/adjustment/preview',json=body)
        self.assertEqual(preview.status_code,200,preview.text)
        response=await self.edit(request,{**body,'preview_hash':preview.json()['preview_hash']})
        self.assertEqual(response.status_code,503,response.text)
        self.assertEqual((await self.db.stock.find_one({'product_id':'p'}))['qty'],8)
        self.assertEqual((await self.db.stock_requests.find_one({'id':request['id']}))['revision'],0)
        self.assertEqual(await self.db.movements.count_documents({'type':'request_adjustment'}),0)

    async def test_pending_edit_retry_after_approval_does_not_post_adjustment(self):
        request,body=await self.create()
        self.assertEqual((await self.edit(request,body)).status_code,200)
        self.actor.update(id='a',role='admin')
        approved=await self.client.post('/api/requests/'+request['id']+'/approve',json={'expected_revision':1})
        self.assertEqual(approved.status_code,200,approved.text)
        self.actor.update(id='d',role='driller')
        retry=await self.edit(request,body)
        self.assertEqual(retry.status_code,200,retry.text)
        self.assertEqual(retry.json()['status'],'approved')
        self.assertEqual((await self.db.stock.find_one({'product_id':'p'}))['qty'],6)
        self.assertEqual(await self.db.movements.count_documents({'type':'request_adjustment'}),0)
