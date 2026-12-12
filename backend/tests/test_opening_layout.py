"""Opening balances and layout changes against disposable local databases."""
import asyncio
import hashlib
import json
import os
import unittest
import uuid
from urllib.parse import urlparse
from unittest.mock import AsyncMock, patch
from fastapi import HTTPException
from pydantic import ValidationError
from product_creation import ProductCreation, ProductIn
from warehouse_layout import WarehouseLayout, LayoutIn, DEFAULT_SECTIONS, canonical_bin, layout_codes

USER = {'id': 'admin', 'name': 'Admin'}
def nid(): return uuid.uuid4().hex
def stamp(): return '2026-12-04T00:00:00+00:00'
def opening(**change):
    return ProductIn(**{'sku': 'ONE', 'name': 'Product', 'client_ref': 'creation-123', 'opening_stock': {'warehouse_id': 'QLD', 'bin_id': 'b1', 'quantity': 7}, **change})

class ValidationTest(unittest.TestCase):
    def test_codes(self):
        self.assertEqual(canonical_bin(' sec12-l3-b4 '), 'SEC12-L3-B04')
        self.assertEqual(canonical_bin('SEC1-L1-B100'), 'SEC1-L1-B100')
        for code in ['SEC0-L1-B01', 'QLD-A01', 'SEC1-L1-B00']:
            with self.assertRaises(ValueError): canonical_bin(code)
    def test_validation(self):
        self.assertEqual(len(layout_codes(DEFAULT_SECTIONS)), 164)
        with self.assertRaises(ValidationError): opening(opening_locations=[{'warehouse_id':'QLD','bin_id':'b1','quantity':2}])
        with self.assertRaises(ValidationError): opening(opening_stock=None,opening_locations=[{'warehouse_id':'QLD','bin_id':'b1','quantity':2}]*2)
        with self.assertRaises(ValidationError): opening(opening_stock={'warehouse_id': 'QLD', 'quantity': 1})
        with self.assertRaises(ValidationError): LayoutIn(title='Bad', expected_revision=0, sections=[DEFAULT_SECTIONS[0], DEFAULT_SECTIONS[0]])
        with self.assertRaises(ValidationError): LayoutIn(title='Bad', expected_revision=0, sections=[{**DEFAULT_SECTIONS[0], 'x': 1000}])

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'), 'Needs local isolated Mongo runner')
class MongoTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri = os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo', 'localhost', '127.0.0.1')
        self.client = AsyncIOMotorClient(uri)
        self.db = self.client['test_sis_layout_' + nid()]
        await self.db.products.create_index('sku', unique=True)
        await self.db.products.create_index('creation_ref', unique=True, sparse=True)
        await self.db.stock.create_index([('product_id', 1), ('bin_id', 1)], unique=True)
        await self.db.movements.create_index('id', unique=True)
        await self.db.bins.create_index([('warehouse_id', 1), ('code', 1)], unique=True)
        await self.db.bins.insert_one({'id': 'b1', 'code': 'SEC1-L1-B1', 'warehouse_id': 'QLD', 'active': True})
        self.service = ProductCreation(self.db, lambda u,w: None, AsyncMock(), stamp, nid)
        self.layout = WarehouseLayout(self.db, AsyncMock(), stamp, nid)
    async def asyncTearDown(self):
        assert self.db.name.startswith('test_sis_layout_')
        await self.client.drop_database(self.db.name)
        self.client.close()
    async def test_opening_retry_and_concurrent_replay(self):
        results = await asyncio.gather(*[self.service.create(opening(), USER) for _ in range(6)])
        self.assertEqual(len({r['id'] for r in results}), 1)
        legacy={'sku':'ONE','name':'Product','description':'','unit':'ea','reorder_level':0,'zoho_item_id':'','opening_stock':{'warehouse_id':'QLD','bin_id':'b1','quantity':7}}
        self.assertEqual(results[0]['creation_fingerprint'],hashlib.sha256(json.dumps(legacy,sort_keys=True).encode()).hexdigest(),'Existing single-bin retry fingerprints must remain compatible')
        self.assertEqual((await self.db.stock.find_one({}))['qty'], 7)
        self.assertEqual(await self.db.movements.count_documents({}), 1)
        with self.assertRaises(HTTPException): await self.service.create(opening(name='Changed'), USER)
    async def test_resume_after_movement_failure(self):
        from motor.motor_asyncio import AsyncIOMotorCollection
        original = AsyncIOMotorCollection.update_one
        async def interrupt(collection, *args, **kwargs):
            if collection.name == 'movements': raise RuntimeError('Interrupted')
            return await original(collection, *args, **kwargs)
        with patch.object(AsyncIOMotorCollection, 'update_one', interrupt):
            with self.assertRaises(RuntimeError): await self.service.create(opening(), USER)
        await self.service.create(opening(), USER)
        self.assertEqual((await self.db.stock.find_one({}))['qty'], 7)
        self.assertEqual(await self.db.movements.count_documents({}), 1)
    async def test_wrong_warehouse_and_zero(self):
        with self.assertRaises(HTTPException): await self.service.create(opening(opening_stock={'warehouse_id': 'NSW', 'bin_id':'b1', 'quantity':1}), USER)
        self.assertEqual(await self.db.products.count_documents({}), 0)
        await self.service.create(opening(opening_stock={'warehouse_id': 'QLD', 'quantity':0}), USER)
        self.assertEqual(await self.db.stock.count_documents({}), 0)
    async def test_split_starting_stock_and_retry(self):
        await self.db.bins.insert_one({'id':'storage','code':'STOREROOM-STOCK','warehouse_id':'QLD','active':True})
        request=opening(opening_stock=None,opening_locations=[{'warehouse_id':'QLD','bin_id':'b1','quantity':5},{'warehouse_id':'QLD','bin_id':'storage','quantity':20}])
        saved=await self.service.create(request,USER)
        await self.service.create(request,USER)
        balances={row['bin_id']:row['qty'] async for row in self.db.stock.find({'product_id':saved['id']})}
        self.assertEqual(balances,{'b1':5,'storage':20})
        self.assertEqual(await self.db.movements.count_documents({}),2)
        self.assertEqual(await self.db.products.count_documents({}),1)

    async def test_split_preflight_and_interrupted_resume(self):
        await self.db.bins.insert_one({'id':'storage','code':'STOREROOM-STOCK','warehouse_id':'QLD','active':True})
        balances=[{'warehouse_id':'QLD','bin_id':'b1','quantity':5},{'warehouse_id':'QLD','bin_id':'missing','quantity':20}]
        with self.assertRaises(HTTPException): await self.service.create(opening(opening_stock=None,opening_locations=balances),USER)
        self.assertEqual(await self.db.products.count_documents({}),0)
        balances[1]['bin_id']='storage'
        request=opening(opening_stock=None,opening_locations=balances)
        from motor.motor_asyncio import AsyncIOMotorCollection
        original=AsyncIOMotorCollection.update_one
        async def interrupted(collection,*args,**kwargs):
            if collection.name=='movements' and args[0]['id'].endswith(':storage'): raise RuntimeError('Interrupted')
            return await original(collection,*args,**kwargs)
        with patch.object(AsyncIOMotorCollection,'update_one',interrupted):
            with self.assertRaises(RuntimeError): await self.service.create(request,USER)
        await self.service.create(request,USER)
        self.assertEqual(sum([row['qty'] async for row in self.db.stock.find({})]),25)
        self.assertEqual(await self.db.movements.count_documents({}),2)

    async def test_layout_preserves_stock_ids_and_aliases(self):
        product = await self.service.create(opening(), USER)
        result = await self.layout.apply('QLD', LayoutIn(title='QLD', expected_revision=0, sections=DEFAULT_SECTIONS), USER)
        self.assertEqual(result['created_bins'], 163)
        row = await self.db.bins.find_one({'id':'b1'})
        self.assertEqual(row['code'], 'SEC1-L1-B01')
        self.assertIn('SEC1-L1-B1', row['aliases'])
        custom = [{**DEFAULT_SECTIONS[0], 'code':'SEC9', 'bays_per_level':[2,3,4,5,6]}]
        await self.layout.apply('QLD', LayoutIn(title='New warehouse', expected_revision=1, sections=custom, confirmed_removed_bins=sorted(set(layout_codes(DEFAULT_SECTIONS))-set(layout_codes(custom))), removal_reason='Confirmed warehouse relocation'), USER)
        self.assertTrue((await self.db.bins.find_one({'id':'b1'}))['active'])
        self.assertEqual((await self.db.stock.find_one({'product_id':product['id']}))['qty'], 7)
        self.assertIsNone(await self.db.warehouse_layouts.find_one({'_id':'NSW'}))
        self.assertEqual(await self.db.warehouse_layout_history.count_documents({}), 2)
        with self.assertRaises(HTTPException): await self.layout.apply('QLD', LayoutIn(title='Stale', expected_revision=0, sections=custom), USER)
        self.assertEqual(await self.db.warehouse_layout_locks.count_documents({}), 0)
