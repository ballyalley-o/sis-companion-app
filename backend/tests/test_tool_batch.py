"""Bulk tool entries retain per-line idempotency and explicit partial outcomes."""
from uuid import uuid4
from unittest.mock import patch
from tests.test_rig_tool_inventory import ToolInventoryTest

class ToolBatchTest(ToolInventoryTest):
    def batch(self):
        return {'client_ref':uuid4().hex,'confirm':True,'items':[
            {'tool_id':'t','bin_id':'b','source':'warehouse','action':'allocate','quantity':3,'note':'Issued to rig'},
            {'tool_id':'new','source':'existing','action':'allocate','quantity':2,'note':'Already carried; counted'},
        ]}
    async def add_second(self):
        await self.db.tools.insert_one({'id':'new','code':'TOOL02','name':'New tool','unit':'m','warehouse_id':'QLD'})
    async def test_batch_retry_keeps_saved_lines_and_balances(self):
        await self.add_second();body=self.batch()
        for _ in range(2):
            response=await self.client.post('/api/rig-accounts/r21/tools/batch',json=body)
            self.assertEqual(response.status_code,200,response.text)
            self.assertTrue(response.json()['all_saved'])
        self.assertEqual((await self.db.tool_stock.find_one({'tool_id':'t'}))['qty'],7)
        existing=await self.db.tool_stock.find_one({'tool_id':'new'})
        self.assertEqual(existing['qty'],0)
        self.assertEqual(sum(existing['rig_tool_holdings'].values()),2)
        self.assertEqual(await self.db.tool_movements.count_documents({}),2)
        changed={**body,'items':[{**body['items'][0],'quantity':4},body['items'][1]]}
        self.assertEqual((await self.client.post('/api/rig-accounts/r21/tools/batch',json=changed)).status_code,409)
    async def test_partial_shortage_is_not_reapplied_on_retry(self):
        await self.add_second();body=self.batch();body['items'][0]['quantity']=11
        first=(await self.client.post('/api/rig-accounts/r21/tools/batch',json=body)).json()
        self.assertFalse(first['all_saved']);self.assertEqual([item['status'] for item in first['items']],['failed','saved'])
        await self.db.tool_stock.update_one({'tool_id':'t'},{'$set':{'qty':12}})
        again=(await self.client.post('/api/rig-accounts/r21/tools/batch',json=body)).json()
        self.assertTrue(again['all_saved'])
        self.assertEqual((await self.db.tool_stock.find_one({'tool_id':'t'}))['qty'],1)
        self.assertEqual(await self.db.tool_movements.count_documents({}),2)
        self.assertEqual(sum((await self.db.tool_stock.find_one({'tool_id':'new'}))['rig_tool_holdings'].values()),2)
    async def test_interrupted_history_is_repaired_without_double_quantity(self):
        await self.add_second();body=self.batch();collection_type=type(self.db.tool_movements);original=collection_type.update_one
        async def fail(collection,*args,**kwargs):
            if collection.name=='tool_movements':raise RuntimeError('interrupted after balance write')
            return await original(collection,*args,**kwargs)
        with patch.object(collection_type,'update_one',fail):
            first=(await self.client.post('/api/rig-accounts/r21/tools/batch',json=body)).json()
        self.assertFalse(first['all_saved'])
        again=(await self.client.post('/api/rig-accounts/r21/tools/batch',json=body)).json()
        self.assertTrue(again['all_saved'])
        self.assertEqual((await self.db.tool_stock.find_one({'tool_id':'t'}))['qty'],7)
        self.assertEqual(await self.db.tool_movements.count_documents({}),2)
    async def test_batch_permissions_and_duplicate_rows(self):
        body=self.batch();body['items']=[body['items'][0],body['items'][0]]
        self.assertEqual((await self.client.post('/api/rig-accounts/r21/tools/batch',json=body)).status_code,422)
        self.actor.update(role='driller',warehouse_id='QLD',rig_id='r21',rig_ids=['r21'])
        self.assertEqual((await self.client.post('/api/rig-accounts/r21/tools/batch',json=self.batch())).status_code,403)
        self.actor.update(role='manager',warehouse_id='NSW')
        self.assertEqual((await self.client.post('/api/rig-accounts/r21/tools/batch',json=self.batch())).status_code,403)
