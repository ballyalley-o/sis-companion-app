"""Allocation removal uses disposable local data only."""
import os
import unittest
import uuid
from unittest.mock import AsyncMock
from urllib.parse import urlparse
from fastapi import HTTPException
from pydantic import ValidationError
from domain.product.location import LocationRemoval, LocationRemovalIn, visible_stock

class SchemaTest(unittest.TestCase):
    def test_reason_required(self):
        for reason in ['', '  ', 'ab']:
            with self.assertRaises(ValidationError):
                LocationRemovalIn(warehouse_id='QLD',bin_id='a',expected_quantity=5,reason=reason,client_ref='request-123')
    def test_replenished_stock_visible(self):
        self.assertEqual(visible_stock([{'removed':True,'qty':0},{'removed':True,'qty':4},{'qty':0}]),[{'removed':True,'qty':4},{'qty':0}])

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'), 'Requires local Mongo')
class RemovalTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri=os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ['mongo','localhost','127.0.0.1']
        self.mongo=AsyncIOMotorClient(uri)
        self.db=self.mongo['test_removal_'+uuid.uuid4().hex]
        self.user={'id':'admin','name':'Admin'}
        self.audit=AsyncMock()
        self.service=LocationRemoval(self.db,lambda user,wh:None,self.audit,lambda:'2026-12-07T00:00:00Z')
        await self.db.products.insert_one({'id':'p','sku':'SKU','name':'PVC'})
        await self.db.bins.insert_one({'id':'a','code':'SEC4-L2-B06','warehouse_id':'QLD','active':True})
        await self.db.stock.insert_many([{'product_id':'p','bin_id':bin_id,'warehouse_id':'QLD','qty':qty} for bin_id,qty in [('a',5),('b',20)]])
    async def asyncTearDown(self):
        await self.mongo.drop_database(self.db.name)
        self.mongo.close()
    def body(self,**change):
        return LocationRemovalIn(**{'warehouse_id':'QLD','bin_id':'a','expected_quantity':5,'reason':'Stock written off','client_ref':'request-123',**change})
    async def test_remove_replay_and_preserve_other_bin(self):
        for _ in range(2):
            self.assertEqual((await self.service.remove('p',self.body(),self.user))['removed_quantity'],5)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'b'}))['qty'],20)
        self.assertTrue((await self.db.bins.find_one({}))['active'])
        self.assertEqual(await self.db.movements.count_documents({}),1)
        movement=await self.db.movements.find_one({})
        self.assertEqual((movement['delta'],movement['note'],movement['user_name']),(-5,'Stock written off','Admin'))
        self.assertEqual(movement['at'],'2026-12-07T00:00:00Z')
        with self.assertRaises(HTTPException):
            await self.service.remove('p',self.body(reason='Different reason'),self.user)
    async def test_stale_quantity_cannot_remove(self):
        with self.assertRaises(HTTPException) as error:
            await self.service.remove('p',self.body(expected_quantity=4),self.user)
        self.assertEqual(error.exception.status_code,409)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'a'}))['qty'],5)
        self.assertEqual(await self.db.movements.count_documents({}),0)
    async def test_retry_after_history_failure_preserves_replenishment(self):
        from unittest.mock import patch
        from types import SimpleNamespace
        real_db=self.service.db
        self.service.db=SimpleNamespace(stock=real_db.stock,products=real_db.products,bins=real_db.bins,stock_location_removals=real_db.stock_location_removals,movements=SimpleNamespace(update_one=AsyncMock(side_effect=RuntimeError('interrupted'))))
        try:
            with self.assertRaises(RuntimeError):
                await self.service.remove('p',self.body(),self.user)
        finally:
            self.service.db=real_db
        await self.db.stock.update_one({'bin_id':'a'},{'$inc':{'qty':3}})
        await self.service.remove('p',self.body(),self.user)
        self.assertEqual((await self.db.stock.find_one({'bin_id':'a'}))['qty'],3)
        self.assertEqual(await self.db.movements.count_documents({}),1)
    async def test_empty_allocation(self):
        await self.db.stock.update_one({'bin_id':'a'},{'$set':{'qty':0}})
        await self.service.remove('p',self.body(expected_quantity=0),self.user)
        self.assertEqual(len(visible_stock(await self.db.stock.find({}).to_list(10))),1)
