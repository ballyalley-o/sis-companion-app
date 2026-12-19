"""Current consumable balances and warehouse changes use disposable local data."""
import asyncio
from uuid import uuid4
from unittest.mock import patch
from tests.test_rig_contents import RigContentsTest

class RigConsumableTest(RigContentsTest):
    def movement(self,action='allocate',quantity=4,source='warehouse',ref=None):
        return {'product_id':'p','bin_id':'b' if source=='warehouse' or action=='return' else '', 'action':action,'source':source,'quantity':quantity,'note':'Confirmed physical rig balance','client_ref':ref or uuid4().hex,'confirm':True}
    async def post(self,body):return await self.client.post('/api/rig-accounts/r21/consumables/movement',json=body)
    async def summary(self):return (await self.client.get('/api/rig-accounts/r21/consumables')).json()
    async def stock(self):return (await self.db.stock.find_one({'id':'stock'}))['qty']

    async def test_direct_allocate_use_return_and_retry(self):
        body=self.movement()
        for _ in range(2):self.assertEqual((await self.post(body)).status_code,200)
        self.assertEqual(await self.stock(),6)
        self.assertEqual((await self.summary())['items'][0]['quantity'],4)
        self.assertEqual(await self.db.rig_pickups.count_documents({}),0)
        self.assertEqual((await self.post(self.movement('use',1))).status_code,200)
        self.assertEqual(await self.stock(),6)
        returned=self.movement('return',2)
        for _ in range(2):self.assertEqual((await self.post(returned)).status_code,200)
        self.assertEqual(await self.stock(),8)
        result=await self.summary()
        self.assertEqual(result['items'][0]['quantity'],1)
        self.assertEqual(len(result['history']),3)
        self.assertEqual(await self.db.audit_logs.count_documents({'entity':'rig','entity_id':'r21'}),3)
        self.assertEqual((await self.post({**body,'quantity':1})).status_code,409)
        self.assertEqual((await self.post(self.movement('use',2))).status_code,409)

    async def test_existing_balance_does_not_deduct_warehouse_again(self):
        opening=self.movement(quantity=5,source='existing')
        for _ in range(2):self.assertEqual((await self.post(opening)).status_code,200)
        self.assertEqual(await self.stock(),10)
        self.assertEqual((await self.summary())['items'][0]['quantity'],5)
        self.assertEqual((await self.post(self.movement('use',2,'existing'))).status_code,200)
        self.assertEqual(await self.stock(),10)
        returned=self.movement('return',1,'existing')
        for _ in range(2):self.assertEqual((await self.post(returned)).status_code,200)
        self.assertEqual(await self.stock(),11)
        self.assertEqual((await self.summary())['items'][0]['quantity'],2)

    async def test_concurrent_allocations_and_use_respect_available_balance(self):
        await self.db.stock.update_one({'id':'stock'},{'$set':{'transfer_reserved':3}})
        responses=await asyncio.gather(*(self.post(self.movement(quantity=5)) for _ in range(2)))
        self.assertEqual(sorted(r.status_code for r in responses),[200,409])
        self.assertEqual(await self.stock(),5)
        responses=await asyncio.gather(*(self.post(self.movement('use',4)) for _ in range(2)))
        self.assertEqual(sorted(r.status_code for r in responses),[200,409])
        self.assertEqual((await self.summary())['items'][0]['quantity'],1)
        self.assertEqual(await self.stock(),5)

    async def test_batch_immediate_allocation_partial_result_and_retry(self):
        body={'items':[{'product_id':'p','bin_id':'b','quantity':4,'note':'Given to rig'},{'product_id':'missing','bin_id':'b','quantity':1}],'client_ref':uuid4().hex,'confirm':True}
        for _ in range(2):
            response=await self.client.post('/api/rig-accounts/r21/consumables/batch',json=body)
            self.assertEqual(response.status_code,200,response.text)
            self.assertEqual([r['status'] for r in response.json()['items']],['saved','failed'])
        self.assertEqual(await self.stock(),6)
        self.assertEqual((await self.summary())['items'][0]['quantity'],4)
        self.assertEqual(await self.db.rig_pickups.count_documents({}),0)
        self.assertEqual(await self.db.movements.count_documents({}),1)

    async def test_interrupted_return_recovers_without_double_warehouse_credit(self):
        await self.post(self.movement(quantity=4,source='existing'))
        body=self.movement('return',2,'existing')
        collection_type=type(self.db.movements);original=collection_type.update_one
        async def fail_history(collection,*args,**kwargs):
            if collection.name=='movements':raise RuntimeError('response interrupted')
            return await original(collection,*args,**kwargs)
        with patch.object(collection_type,'update_one',fail_history):
            with self.assertRaises(RuntimeError):await self.post(body)
        self.assertEqual(await self.stock(),12)
        result=await self.summary()
        self.assertEqual(result['items'][0]['quantity'],2)
        self.assertEqual(len(result['history']),2)
        self.assertEqual((await self.post(body)).status_code,200)
        self.assertEqual(await self.stock(),12)

    async def test_access_validation_and_archive_protection(self):
        from domain.rig.consumable import has_consumable_balance
        from domain.product.conflict import archive_blocker
        await self.post(self.movement(quantity=10))
        self.assertTrue(await has_consumable_balance(self.db,bin_id='b'))
        self.assertIn('rig consumable',await archive_blocker(self.db,'p'))
        for changes in ({'quantity':0},{'quantity':-1},{'confirm':False},{'bin_id':''}):
            self.assertEqual((await self.post({**self.movement(),**changes})).status_code,422)
        self.actor.update(role='manager',warehouse_id='NSW')
        self.assertEqual((await self.post(self.movement())).status_code,403)
        self.assertEqual((await self.client.get('/api/rig-accounts/r21/consumables')).status_code,403)
        self.actor.update(role='driller',warehouse_id='QLD',rig_ids=['r21'],rig_id='r21')
        self.assertEqual((await self.client.get('/api/rig-accounts/r21/consumables')).status_code,200)
        self.assertEqual((await self.post(self.movement())).status_code,403)

    async def test_use_preserves_archived_empty_product_allocation_until_return(self):
        await self.post(self.movement(quantity=10))
        await self.db.stock.update_one({'id':'stock'},{'$set':{'removed':True}})
        self.assertEqual((await self.post(self.movement('use',1))).status_code,200)
        self.assertTrue((await self.db.stock.find_one({'id':'stock'}))['removed'])
        self.assertEqual((await self.post(self.movement('return',1))).status_code,200)
        self.assertFalse((await self.db.stock.find_one({'id':'stock'}))['removed'])
        self.assertEqual(await self.stock(),1)

    async def test_historical_issues_are_not_assumed_to_be_current_stock(self):
        await self.db.movements.insert_one({'id':'old','type':'request_take','rig_id':'r21','warehouse_id':'QLD','product_id':'p','delta':-3,'at':self.iso()})
        self.assertEqual((await self.summary())['items'],[])

    async def test_unassigned_rig_has_empty_balance_and_cannot_allocate(self):
        await self.db.rigs.insert_one({'id':'unassigned','number':'RIG-00'})
        response=await self.client.get('/api/rig-accounts/unassigned/consumables')
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(response.json(),{'items':[],'history':[]})
        response=await self.client.post('/api/rig-accounts/unassigned/consumables/movement',json=self.movement())
        self.assertEqual(response.status_code,422)
