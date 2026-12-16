"""Transfers run against disposable MongoDB databases, never operational records."""
import asyncio
import os
import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock
from fastapi import APIRouter, HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from domain.product.transfer import TransferIn, register_transfer

class StockTransferTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = AsyncIOMotorClient(os.environ['MONGO_URL'])
        self.db = self.client['test_transfer_' + uuid.uuid4().hex]
        await self.db.stock.create_index([('product_id',1),('bin_id',1)],unique=True)
        await self.db.movements.create_index('id',unique=True)
        await self.db.audit_logs.create_index('id',unique=True)
        await self.db.products.insert_one({'id':'p','sku':'TEST','name':'Transfer product'})
        await self.db.bins.insert_many([{'id':'a','code':'SEC1-L1-B01','warehouse_id':'QLD','active':True},{'id':'b','code':'YARD','warehouse_id':'QLD','active':True},{'id':'c','code':'STOREROOM-SHELF','warehouse_id':'NSW','active':True}])
        await self.db.stock.insert_one({'id':'s','product_id':'p','bin_id':'a','warehouse_id':'QLD','qty':10})
        self.user={'id':'u','name':'Test operator','role':'admin','warehouse_id':None}
        self.reserved=AsyncMock(return_value=0)
        self.register(self.db)
    def register(self, db):
        router=APIRouter()
        def ensure(user, wh):
            if user['role']=='manager' and user['warehouse_id'] != wh: raise HTTPException(403)
        self.resume=register_transfer(router,db,lambda *args: lambda: self.user,ensure,lambda:'2026-12-09T01:00:00Z',lambda:uuid.uuid4().hex,self.reserved)
        self.endpoint=router.routes[0].endpoint
    def body(self, **values):
        return TransferIn(source_warehouse='QLD',source_bin='a',destination_warehouse=values.pop('destination_warehouse','QLD'),destination_bin=values.pop('destination_bin','b'),quantity=values.pop('quantity',3),expected_quantity=values.pop('expected_quantity',10),reason='Physical relocation',client_ref=values.pop('client_ref','test-transfer-001'),**values)
    async def asyncTearDown(self):
        await self.client.drop_database(self.db.name)
        self.client.close()
    async def test_bin_transfer_retry_and_history(self):
        body=self.body()
        first=await self.endpoint('p',body,self.user)
        self.assertIsNone(first['empty_source_allocation'])
        await self.endpoint('p',body,self.user)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'a'}))['qty'],7)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'b'}))['qty'],3)
        moves=await self.db.movements.find({}).to_list(10)
        self.assertEqual(sum(move['delta'] for move in moves),0)
        self.assertEqual(len(moves),2)
        self.assertEqual(moves[0]['ref'],moves[1]['ref'])
        self.assertIn('Physical relocation',moves[0]['note'])
        self.assertEqual(await self.db.audit_logs.count_documents({}),1)
    async def test_empty_source_offer_archives_only_allocation_and_keeps_history(self):
        from domain.product.location import LocationRemoval, LocationRemovalIn
        result = await self.endpoint('p',self.body(quantity=10),self.user)
        allocation = result['empty_source_allocation']
        self.assertEqual(allocation['bin_id'],'a')
        self.assertEqual((await self.db.stock.find_one({'bin_id':'a'}))['qty'],0)
        self.assertNotIn('removed',await self.db.stock.find_one({'bin_id':'a'}))
        audit=AsyncMock()
        body=LocationRemovalIn(warehouse_id='QLD',bin_id='a',expected_quantity=0,reason='Empty after transfer',client_ref='archive-zero-source')
        removal=LocationRemoval(self.db,lambda *args:None,audit,lambda:'2026-12-16T01:00:00Z')
        await removal.remove('p',body,self.user)
        await removal.remove('p',body,self.user)
        self.assertTrue((await self.db.stock.find_one({'bin_id':'a'}))['removed'])
        self.assertTrue((await self.db.bins.find_one({'id':'a'}))['active'])
        self.assertEqual((await self.db.stock.find_one({'bin_id':'b'}))['qty'],10)
        self.assertEqual(await self.db.movements.count_documents({'type':'stock_location_removed'}),1)
        retried=await self.endpoint('p',self.body(quantity=10),self.user)
        self.assertIsNone(retried['empty_source_allocation'])

    async def test_replenished_source_cannot_be_archived_using_zero_offer(self):
        from domain.product.location import LocationRemoval, LocationRemovalIn
        await self.endpoint('p',self.body(quantity=10),self.user)
        await self.db.stock.update_one({'bin_id':'a'},{'$inc':{'qty':2}})
        removal=LocationRemoval(self.db,lambda *args:None,AsyncMock(),lambda:'now')
        with self.assertRaises(HTTPException) as error:
            await removal.remove('p',LocationRemovalIn(warehouse_id='QLD',bin_id='a',expected_quantity=0,reason='Empty after transfer',client_ref='stale-zero-source'),self.user)
        self.assertEqual(error.exception.status_code,409)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'a'}))['qty'],2)
        self.assertTrue((await self.db.bins.find_one({'id':'a'}))['active'])

    async def test_concurrent_retry_does_not_double_post(self):
        await asyncio.gather(*[self.endpoint('p',self.body(),self.user) for _ in range(8)])
        self.assertEqual((await self.db.stock.find_one({'bin_id':'a'}))['qty'],7)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'b'}))['qty'],3)
        self.assertEqual(await self.db.movements.count_documents({}),2)
    async def test_cross_warehouse_and_scope(self):
        with self.assertRaises(HTTPException) as blocked:
            await self.endpoint('p',self.body(destination_warehouse='NSW',destination_bin='c'),self.user)
        self.assertEqual(blocked.exception.status_code,409)
        self.assertIsNone(await self.db.stock.find_one({'bin_id':'c'}))
        with self.assertRaises(HTTPException) as error:
            await self.endpoint('p',self.body(destination_warehouse='NSW',destination_bin='c'),{**self.user,'role':'manager','warehouse_id':'QLD'})
        self.assertEqual(error.exception.status_code,403)
    async def test_rejects_invalid_and_insufficient(self):
        for body in [self.body(quantity=11),self.body(expected_quantity=9),self.body(destination_bin='a'),self.body(destination_bin='c')]:
            with self.assertRaises(HTTPException): await self.endpoint('p',body,self.user)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'a'}))['qty'],10)
        self.assertEqual(await self.db.movements.count_documents({}),0)
        with self.assertRaises(ValueError): self.body(quantity=0)
    async def test_reserved_stock_cannot_leave_warehouse(self):
        self.reserved.return_value=9
        with self.assertRaises(HTTPException): await self.endpoint('p',self.body(destination_warehouse='NSW',destination_bin='c'),self.user)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'a'}))['qty'],10)
    async def test_interrupted_credit_resumes_without_second_debit(self):
        original=self.db.stock
        class BrokenStock:
            def __getattr__(self,name): return getattr(original,name)
            async def update_one(self,query,update,**kwargs):
                if query.get('bin_id')=='b': raise RuntimeError('Simulated interruption')
                return await original.update_one(query,update,**kwargs)
        proxy=SimpleNamespace(**{name:self.db[name] for name in ['stock_transfers','products','bins','movements','audit_logs']},stock=BrokenStock())
        self.register(proxy)
        with self.assertRaises(RuntimeError): await self.endpoint('p',self.body(),self.user)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'a'}))['qty'],7)
        self.register(self.db)
        await self.resume()
        self.assertEqual((await self.db.stock.find_one({'bin_id':'a'}))['qty'],7)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'b'}))['qty'],3)
        self.assertEqual((await self.db.stock_transfers.find_one({}))['status'],'completed')

    async def test_existing_destination_and_conflicting_retry(self):
        await self.db.stock.insert_one({'id':'existing','product_id':'p','bin_id':'b','warehouse_id':'QLD','qty':5})
        await self.endpoint('p',self.body(),self.user)
        destination=await self.db.stock.find_one({'bin_id':'b'})
        self.assertEqual(destination['id'],'existing')
        self.assertEqual(destination['qty'],8)
        with self.assertRaises(HTTPException): await self.endpoint('p',self.body(quantity=4),self.user)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'a'}))['qty'],7)

    async def test_competing_transfers_cannot_overdraw(self):
        result=await asyncio.gather(*[self.endpoint('p',self.body(quantity=7,client_ref=f'transfer-race-{i}'),self.user) for i in range(2)],return_exceptions=True)
        self.assertEqual(sum(isinstance(value,dict) for value in result),1)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'a'}))['qty'],3)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'b'}))['qty'],7)
