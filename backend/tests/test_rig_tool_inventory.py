"""Tool movements use a disposable local database, never app/deployment data."""
import asyncio
from uuid import uuid4
from unittest.mock import patch
from tests.test_rig_contents import RigContentsTest

class ToolInventoryTest(RigContentsTest):
    def movement(self, action='allocate', quantity=4, ref=None):
        return {'product_id':'p','bin_id':'b','action':action,'quantity':quantity,'note':'Tools complete and checked','client_ref':ref or uuid4().hex,'confirm':True}

    async def post(self, body):
        return await self.client.post('/api/rig-accounts/r21/tools/movement',json=body)

    async def test_allocate_partial_return_totals_and_retry(self):
        body=self.movement()
        for _ in range(2): self.assertEqual((await self.post(body)).status_code,200)
        summary=(await self.client.get('/api/rig-accounts/r21/tools')).json()
        row=summary['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['rig_quantity'],row['total_quantity']),(6,4,10))
        self.assertEqual(len(summary['history']),1)
        returned=self.movement('return',2)
        for _ in range(2): self.assertEqual((await self.post(returned)).status_code,200)
        row=(await self.client.get('/api/rig-accounts/r21/tools')).json()['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['rig_quantity'],row['total_quantity']),(8,2,10))
        self.assertEqual((await self.post(self.movement('return',3))).status_code,409)
        self.assertEqual(await self.db.movements.count_documents({}),2)
        self.assertEqual((await self.post({**body,'quantity':1})).status_code,409)

    async def test_concurrency_and_reservations(self):
        await self.db.stock.update_one({'id':'stock'},{'$set':{'transfer_reserved':3}})
        result=await asyncio.gather(*(self.post(self.movement(quantity=5)) for _ in range(2)))
        self.assertEqual(sorted(r.status_code for r in result),[200,409])
        row=(await self.client.get('/api/rig-accounts/r21/tools')).json()['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['available_quantity'],row['total_quantity']),(5,2,10))

    async def test_no_cross_rig_return_or_state_access(self):
        await self.post(self.movement())
        await self.db.rigs.insert_one({'id':'other','number':'RIG-20','warehouse_id':'QLD'})
        response=await self.client.post('/api/rig-accounts/other/tools/movement',json=self.movement('return',1))
        self.assertEqual(response.status_code,409)
        self.actor.update(role='manager',warehouse_id='NSW')
        self.assertEqual((await self.post(self.movement())).status_code,403)
        self.assertEqual((await self.client.get('/api/rig-accounts/r21/tools')).status_code,403)
        self.actor.update(role='driller',warehouse_id='QLD',rig_id='r21',rig_ids=['r21'])
        self.assertEqual((await self.client.get('/api/rig-accounts/r21/tools')).status_code,200)
        self.assertEqual((await self.post(self.movement())).status_code,403)

    async def test_history_failure_retry_does_not_double_move(self):
        body=self.movement()
        collection_type=type(self.db.movements)
        original=collection_type.update_one
        async def fail_history(collection,*args,**kwargs):
            if collection.name=='movements': raise RuntimeError('interrupted')
            return await original(collection,*args,**kwargs)
        with patch.object(collection_type,'update_one',fail_history):
            with self.assertRaises(RuntimeError): await self.post(body)
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['qty'],6)
        recovered=(await self.client.get('/api/rig-accounts/r21/tools')).json()
        self.assertEqual(len(recovered['history']),1)
        self.assertEqual((await self.post(body)).status_code,200)
        row=(await self.client.get('/api/rig-accounts/r21/tools')).json()['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['rig_quantity']),(6,4))
        self.assertEqual(await self.db.movements.count_documents({}),1)

    async def test_invalid_input_and_inactive_source(self):
        for changes in ({'quantity':0},{'quantity':-1},{'confirm':False},{'note':''}):
            self.assertEqual((await self.post({**self.movement(),**changes})).status_code,422)
        await self.db.bins.update_one({'id':'b'},{'$set':{'active':False}})
        self.assertEqual((await self.post(self.movement())).status_code,422)

    async def test_other_rig_holdings_and_archive_blocker(self):
        from domain.product.conflict import archive_blocker
        await self.post(self.movement(quantity=10))
        self.assertIn('rig-held tools',await archive_blocker(self.db,'p'))
        await self.post(self.movement('return',6))
        await self.db.rigs.insert_one({'id':'other','number':'RIG-20','warehouse_id':'QLD'})
        response=await self.client.post('/api/rig-accounts/other/tools/movement',json=self.movement(quantity=2))
        self.assertEqual(response.status_code,200)
        row=(await self.client.get('/api/rig-accounts/r21/tools')).json()['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['rig_quantity'],row['all_rig_quantity'],row['total_quantity']),(4,4,6,10))

    async def test_concurrent_return_cannot_exceed_holding(self):
        body=self.movement()
        responses=await asyncio.gather(self.post(body),self.post(body))
        self.assertEqual([r.status_code for r in responses],[200,200])
        result=await asyncio.gather(*(self.post(self.movement('return',3)) for _ in range(2)))
        self.assertEqual(sorted(r.status_code for r in result),[200,409])
        row=(await self.client.get('/api/rig-accounts/r21/tools')).json()['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['rig_quantity'],row['total_quantity']),(9,1,10))
