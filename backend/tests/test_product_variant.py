"""SKU variants keep independent quantities and resume interrupted submissions."""
import os
import unittest
import uuid
from urllib.parse import urlparse
from unittest.mock import AsyncMock, patch
from fastapi import HTTPException
from pydantic import ValidationError
from product_variant import ProductVariant, VariantGroupIn
from product_creation import ProductCreation

def body(**changes):
    return VariantGroupIn(**{'name':'50mm PVC screen','option':'Length','warehouse_id':'QLD','bin_id':'bin','client_ref':'variant-request-1','variants':[{'value':'1m','sku':'PVC50-1','quantity':5},{'value':'1.5m','sku':'PVC50-15','quantity':7},{'value':'3m','sku':'PVC50-3','quantity':9}],**changes})

class ValidationTest(unittest.TestCase):
    def test_distinct_options_skus_and_location(self):
        self.assertEqual(body().variants[1].value,'1.5m')
        for change in [
            {'variants':[{'value':'1m','sku':'one','quantity':0},{'value':'3m','sku':'ONE','quantity':0}]},
            {'variants':[{'value':'1m','sku':'one','quantity':0},{'value':'1M','sku':'two','quantity':0}]},
            {'bin_id':None},
        ]:
            with self.assertRaises(ValidationError): body(**change)

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'),'Requires disposable local Mongo')
class VariantTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri=os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ['mongo','localhost','127.0.0.1']
        self.client=AsyncIOMotorClient(uri)
        self.db=self.client['test_variant_'+uuid.uuid4().hex]
        await self.db.products.create_index('sku',unique=True)
        await self.db.products.create_index('creation_ref',unique=True,sparse=True)
        await self.db.stock.create_index([('product_id',1),('bin_id',1)],unique=True)
        await self.db.movements.create_index('id',unique=True)
        await self.db.bins.insert_one({'id':'bin','code':'SEC4-L2-B06','warehouse_id':'QLD','active':True})
        self.user={'id':'admin','name':'Admin'}
        def access(user,wh):
            if wh!='QLD': raise HTTPException(403,'Other warehouse')
        self.audit=AsyncMock()
        self.service=ProductVariant(self.db,access,self.audit,lambda:'now',lambda:uuid.uuid4().hex)
    async def asyncTearDown(self):
        assert self.db.name.startswith('test_variant_')
        await self.client.drop_database(self.db.name)
        self.client.close()
    async def test_independent_balances_and_safe_retry(self):
        with patch.object(self.service.repository, 'existing_sku', wraps=self.service.repository.existing_sku) as preflight:
            result=await self.service.create(body(),self.user)
            preflight.assert_awaited_once()
            self.assertEqual(preflight.call_args.args[0], ['PVC50-1','PVC50-15','PVC50-3'])
        self.assertEqual(await self.db.products.count_documents({}),3)
        self.assertEqual(len({p['variant_group_id'] for p in result['products']}),1)
        for product,quantity in zip(result['products'],[5,7,9]):
            self.assertEqual((await self.db.stock.find_one({'product_id':product['id']}))['qty'],quantity)
            self.assertIn(product['variant_value'],product['name'])
        await self.db.bins.update_one({'id':'bin'},{'$set':{'active':False}})
        repeat=await self.service.create(body(),self.user)
        self.assertEqual({p['id'] for p in result['products']},{p['id'] for p in repeat['products']})
        self.assertEqual(await self.db.movements.count_documents({}),3)
        with self.assertRaises(HTTPException): await self.service.create(body(name='Changed'),self.user)
    async def test_preflight_collision_and_warehouse(self):
        await self.db.products.insert_one({'id':'existing','sku':'PVC50-3','name':'Other'})
        with self.assertRaises(HTTPException): await self.service.create(body(),self.user)
        self.assertEqual(await self.db.products.count_documents({}),1)
        self.assertEqual(await self.db.stock.count_documents({}),0)
        with self.assertRaises(HTTPException): await self.service.create(body(warehouse_id='NSW'),self.user)
        self.assertEqual(await self.db.product_variant_batches.count_documents({}),0)
    async def test_resume_after_second_variant_failure(self):
        original=ProductCreation.create
        count=0
        async def interrupted(service,*args,**kwargs):
            nonlocal count
            count+=1
            if count==2: raise RuntimeError('Interrupted network')
            return await original(service,*args,**kwargs)
        with patch.object(ProductCreation,'create',interrupted):
            with self.assertRaises(RuntimeError): await self.service.create(body(),self.user)
        self.assertEqual(await self.db.products.count_documents({}),1)
        await self.service.create(body(),self.user)
        self.assertEqual(await self.db.products.count_documents({}),3)
        self.assertEqual(await self.db.movements.count_documents({}),3)
        self.assertEqual(sum([row['qty'] async for row in self.db.stock.find({})]),21)
