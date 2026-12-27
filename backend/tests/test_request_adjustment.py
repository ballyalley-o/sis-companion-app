import asyncio
import os
from uuid import uuid4
from unittest.mock import patch
from tests.test_request_edit import RequestEditTest
import unittest

@unittest.skipUnless(os.environ.get('REQUEST_EDIT_TEST_MONGO_URL'), 'Requires disposable replica-set Mongo')
class RequestAdjustmentTest(RequestEditTest):
    async def approved(self,kind='take'):
        request,body=await self.create(kind)
        self.actor.update(id='a',name='Admin',role='admin')
        approved=await self.client.post('/api/requests/'+request['id']+'/approve',json={'expected_revision':0})
        self.assertEqual(approved.status_code,200,approved.text)
        return approved.json(),body

    async def preview(self,request,body):
        result=await self.client.post('/api/requests/'+request['id']+'/adjustment/preview',json=body)
        self.assertEqual(result.status_code,200,result.text)
        return result.json()

    async def test_approved_take_difference_retry_and_original_history(self):
        request,body=await self.approved()
        self.assertEqual((await self.db.stock.find_one({'product_id':'p'}))['qty'],8)
        plan=await self.preview(request,body)
        self.assertEqual([(row['before'],row['delta'],row['after']) for row in plan['effects']],[(8,-2,6)])
        body={**body,'preview_hash':plan['preview_hash']}
        for _ in range(2):
            response=await self.edit(request,body)
            self.assertEqual(response.status_code,200,response.text)
        saved=response.json()
        self.assertEqual(saved['status'],'approved')
        self.assertEqual(saved['original_approval']['items'][0]['qty'],2)
        self.assertEqual(saved['items'][0]['qty'],4)
        self.assertEqual(saved['zoho_txn_id'],request['zoho_txn_id'])
        self.assertEqual(saved['decided_at'],request['decided_at'])
        self.assertEqual(saved['history'][-1]['action'],'adjusted')
        self.assertEqual((await self.db.stock.find_one({'product_id':'p'}))['qty'],6)
        self.assertEqual(await self.db.movements.count_documents({'type':'request_adjustment'}),1)
        self.assertEqual(await self.db.audit_logs.count_documents({'action':'request.adjust'}),1)
        from domain.usage.query import usage_pipeline
        from datetime import datetime,timezone,timedelta
        now=datetime.now(timezone.utc)
        usage=await self.db.movements.aggregate(usage_pipeline('QLD',now-timedelta(days=1),now+timedelta(days=1),'month')).to_list(None)
        self.assertEqual(sum(row['issued'] for row in usage),4,'Usage must count the corrected request once, not add its adjustment movement again')

    async def test_return_adjustment_and_bin_move(self):
        request,body=await self.approved('return')
        body['items']=[{'product_id':'p','bin_id':'b2','qty':3}]
        plan=await self.preview(request,body)
        result=await self.edit(request,{**body,'preview_hash':plan['preview_hash']})
        self.assertEqual(result.status_code,200,result.text)
        self.assertEqual((await self.db.stock.find_one({'product_id':'p','bin_id':'b'}))['qty'],10)
        self.assertEqual((await self.db.stock.find_one({'product_id':'p','bin_id':'b2'}))['qty'],3)
        self.assertEqual(await self.db.movements.count_documents({'type':'request_adjustment'}),2)

    async def test_shortage_reservations_stale_preview_and_permissions(self):
        request,body=await self.approved()
        body['items'][0]['qty']=20
        result=await self.client.post('/api/requests/'+request['id']+'/adjustment/preview',json=body)
        self.assertEqual(result.status_code,409)
        body['items'][0]['qty']=4
        plan=await self.preview(request,body)
        await self.db.stock.update_one({'product_id':'p'},{'$set':{'transfer_reserved':7}})
        self.assertEqual((await self.edit(request,{**body,'preview_hash':plan['preview_hash']})).status_code,409)
        self.assertEqual((await self.db.stock.find_one({'product_id':'p'}))['qty'],8)
        self.actor.update(id='d',role='driller',rig_id='q1',rig_ids=['q1'])
        self.assertEqual((await self.edit(request,{**body,'preview_hash':plan['preview_hash']})).status_code,403)
        self.actor.update(id='a',role='admin')
        with patch.object(self.server,'INTERNAL',False):
            self.assertEqual((await self.edit(request,{**body,'preview_hash':plan['preview_hash']})).status_code,409)

    async def test_transaction_rolls_back_request_stock_and_audit_on_failure(self):
        request,body=await self.approved()
        plan=await self.preview(request,body)
        original=type(self.db.movements).insert_one
        async def fail_movement(collection,*args,**kwargs):
            if collection.name=='movements':raise RuntimeError('Simulated movement write failure')
            return await original(collection,*args,**kwargs)
        with patch.object(type(self.db.movements),'insert_one',fail_movement):
            with self.assertRaises(RuntimeError):await self.edit(request,{**body,'preview_hash':plan['preview_hash']})
        self.assertEqual((await self.db.stock_requests.find_one({'id':request['id']}))['revision'],0)
        self.assertEqual((await self.db.stock.find_one({'product_id':'p'}))['qty'],8)
        self.assertEqual(await self.db.audit_logs.count_documents({'action':'request.adjust'}),0)
        response=await self.edit(request,{**body,'preview_hash':plan['preview_hash']})
        self.assertEqual(response.status_code,200,response.text)

    async def test_concurrent_approved_adjustments_apply_once(self):
        request,body=await self.approved()
        plan=await self.preview(request,body)
        first={**body,'preview_hash':plan['preview_hash']}
        second={**first,'client_ref':uuid4().hex}
        result=await asyncio.gather(self.edit(request,first),self.edit(request,second))
        self.assertEqual(sorted(row.status_code for row in result),[200,409])
        self.assertEqual((await self.db.stock.find_one({'product_id':'p'}))['qty'],6)
        self.assertEqual(await self.db.movements.count_documents({'type':'request_adjustment'}),1)
