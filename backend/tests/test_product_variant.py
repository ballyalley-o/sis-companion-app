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
        await self.db.products.create_index(
            [('variant_group_id',1),('variant_value_key',1)], unique=True,
            name='product_variant_value', partialFilterExpression={
                'variant_group_id':{'$type':'string'},'variant_value_key':{'$type':'string'},
                'archived':False})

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

    async def parent(self):
        parent = {'id':'parent', 'sku':'BASE', 'name':'Original item', 'unit':'ea',
                  'description':'Keep this', 'reorder_level':4}
        await self.db.products.insert_one(dict(parent))
        await self.db.stock.insert_one({'product_id':'parent','bin_id':'bin',
                                       'warehouse_id':'QLD','qty':12})
        await self.db.movements.insert_one({'id':'historic','product_id':'parent','delta':12})
        return parent

    async def test_parent_link_append_and_retry_only_returns_batch(self):
        original = await self.parent()
        first = body(parent_product_id='parent', base_value='Original')
        result = await self.service.create(first, self.user)
        parent = await self.db.products.find_one({'id':'parent'}, {'_id':0})
        self.assertEqual({k:parent[k] for k in original}, original)
        self.assertEqual(parent['variant_value_key'], 'original')
        self.assertEqual((await self.db.stock.find_one({'product_id':'parent'}))['qty'],12)
        self.assertEqual(await self.db.movements.count_documents({'product_id':'parent'}),1)
        append = body(parent_product_id='parent', client_ref='append-request-2',
                      variants=[{'value':'4m','sku':'PVC50-4','quantity':0}], bin_id=None)
        added = await self.service.create(append,self.user)
        self.assertEqual(added['group_id'],result['group_id'])
        self.assertEqual([p['sku'] for p in added['products']],['PVC50-4'])
        repeat = await self.service.create(first,self.user)
        self.assertEqual([p['id'] for p in repeat['products']], [p['id'] for p in result['products']])
        self.assertEqual(await self.db.movements.count_documents({}),4)
        for product in result['products'] + added['products']:
            self.assertEqual(product['variant_value_key'],product['variant_value'].casefold())

    async def test_append_via_pq_keeps_hq_and_nq_as_siblings(self):
        await self.db.products.insert_many([
            {'id':'nq','sku':'SPLIT-NQ','name':'PVC Splits 1m — NQ','unit':'ea','variant_group_id':'splits','variant_group_name':'PVC Splits 1m','variant_option':'Size','variant_value':'NQ','variant_value_key':'nq','archived':False},
            {'id':'pq','sku':'SPLIT-PQ','name':'PVC Splits 1m — PQ','unit':'ea','variant_group_id':'splits','variant_group_name':'PVC Splits 1m','variant_option':'Size','variant_value':'PQ','variant_value_key':'pq','archived':False},
        ])
        await self.db.stock.insert_one({'product_id':'pq','bin_id':'bin','warehouse_id':'QLD','qty':12})
        request=body(name='PVC Splits 1m',option='Size',parent_product_id='pq',base_value='PQ',client_ref='hq-to-splits-family',variants=[{'value':'HQ','sku':'SPLIT-HQ','quantity':0}],bin_id=None)
        result=await self.service.create(request,self.user)
        self.assertEqual(result['group_id'],'splits')
        self.assertEqual(result['products'][0]['name'],'PVC Splits 1m — HQ')
        self.assertEqual(await self.db.products.count_documents({'variant_group_id':'splits'}),3)
        self.assertEqual((await self.db.stock.find_one({'product_id':'pq'}))['qty'],12)
        self.assertEqual(await self.db.movements.count_documents({}),0)

    async def test_all_parent_preflight_errors_leave_parent_untouched(self):
        original = await self.parent()
        failures = [
            {'base_value':None},
            {'base_value':'1M'},
            {'variants':[{'value':'new','sku':'BASE','quantity':0}]},
            {'variants':[{'value':'new','sku':'NEW','quantity':0,'bin_id':'missing'}]},
            {'variants':[{'value':'new','sku':'NEW','quantity':2},
                         {'value':'last','sku':'LAST','quantity':1,'bin_id':'missing'}]},
            {'warehouse_id':'NSW'},
        ]
        for change in failures:
            with self.subTest(change=change):
                with self.assertRaises(HTTPException):
                    await self.service.create(body(**{'parent_product_id':'parent',
                                                      'base_value':'base',**change}), self.user)
                self.assertEqual(await self.db.products.find_one({'id':'parent'},{'_id':0}),original)
                self.assertEqual(await self.db.product_variant_batches.count_documents({}),0)
                self.assertEqual(await self.db.products.count_documents({}),1)

    async def test_row_bins_override_fallback_and_zero_needs_none(self):
        await self.db.bins.insert_one({'id':'second','warehouse_id':'QLD','active':True})
        request = body(variants=[{'value':'one','sku':'ONE','quantity':2,'bin_id':'second'},
                                 {'value':'two','sku':'TWO','quantity':3}])
        products = (await self.service.create(request,self.user))['products']
        for product, bin_id, qty in zip(products,['second','bin'],[2,3]):
            stock = await self.db.stock.find_one({'product_id':product['id']})
            self.assertEqual((stock['bin_id'], stock['qty']),(bin_id,qty))
        zero = body(client_ref='zero-request',bin_id=None,
                    variants=[{'value':'zero','sku':'ZERO','quantity':0}])
        await self.service.create(zero,self.user)
        self.assertEqual(await self.db.stock.count_documents({}),2)

    async def test_legacy_values_and_group_metadata_are_immutable(self):
        await self.parent()
        await self.db.products.update_one({'id':'parent'},{'$set':{
            'variant_group_id':'legacy','variant_group_name':'50mm PVC screen',
            'variant_option':'Length','variant_value':'Legacy'}})
        for change in [{'name':'Changed'}, {'unit':'kg'}, {'option':'Size'},
                       {'base_value':'Changed'},
                       {'variants':[{'value':'LEGACY','sku':'UNIQUE','quantity':0}]}]:
            with self.subTest(change=change):
                with self.assertRaises(HTTPException):
                    await self.service.create(body(parent_product_id='parent',**change),self.user)
        self.assertEqual(await self.db.products.count_documents({}),1)
        self.assertEqual(await self.db.product_variant_batches.count_documents({}),0)
        await self.service.create(body(parent_product_id='parent'),self.user)
        parent = await self.db.products.find_one({'id':'parent'})
        self.assertNotIn('variant_value_key',parent)
        self.assertEqual(parent['name'],'Original item')

    async def test_parent_resume_after_link_and_stock_interruption(self):
        await self.parent()
        request = body(parent_product_id='parent',base_value='base')
        original = ProductCreation._apply_balance
        calls = 0
        async def interrupted(service,*args):
            nonlocal calls
            await original(service,*args)
            calls += 1
            if calls == 1:
                raise RuntimeError('Lost response after stock')
        with patch.object(ProductCreation,'_apply_balance',interrupted):
            with self.assertRaises(RuntimeError):
                await self.service.create(request,self.user)
        await self.service.create(request,self.user)
        self.assertEqual(await self.db.products.count_documents({}),4)
        self.assertEqual(await self.db.movements.count_documents({}),4)
        self.assertEqual(sum([r['qty'] async for r in self.db.stock.find({})]),33)

    async def test_unique_value_race_and_conditional_group_link(self):
        await self.parent()
        metadata = {'variant_group_id':'winner','variant_group_name':'Group',
                    'variant_option':'Length','variant_value':'A','variant_value_key':'a'}
        self.assertTrue(await self.service.repository.link('parent',metadata))
        self.assertFalse(await self.service.repository.link('parent',{
            **metadata,'variant_group_id':'loser'}))
        await self.db.products.insert_one({'id':'other','sku':'OTHER'})
        with self.assertRaises(HTTPException) as error:
            await self.service.repository.link('other',metadata)
        self.assertEqual(error.exception.status_code,409)
        self.assertNotIn('variant_group_id',await self.db.products.find_one({'id':'other'}))

    async def test_archived_option_reuse_keeps_historical_metadata_and_sku(self):
        first = await self.service.create(body(),self.user)
        removed = first['products'][0]
        parent = first['products'][1]
        await self.db.products.update_one({'id':removed['id']},{'$set':{'archived':True}})
        request = body(parent_product_id=parent['id'],client_ref='replacement-batch',
                       variants=[{'value':'1M','sku':'REPLACEMENT','quantity':0}],bin_id=None)
        result = await self.service.create(request,self.user)
        self.assertEqual(result['products'][0]['variant_value_key'],'1m')
        historical = await self.db.products.find_one({'id':removed['id']})
        self.assertTrue(historical['archived'])
        self.assertEqual(historical['variant_group_id'],first['group_id'])
        self.assertEqual(historical['variant_value_key'],'1m')
        with self.assertRaises(HTTPException):
            await self.service.create(body(parent_product_id=parent['id'],client_ref='sku-reuse-batch',
                variants=[{'value':'different','sku':removed['sku'],'quantity':0}],bin_id=None),self.user)
        with self.assertRaises(HTTPException):
            await self.service.create(body(),self.user)

    async def test_parent_state_scope_and_other_state_row_bin_preflight(self):
        original = await self.parent()
        await self.db.bins.insert_one({'id':'nsw-bin','warehouse_id':'NSW','active':True})
        request = body(parent_product_id='parent',base_value='base',
                       variants=[{'value':'new','sku':'NEW','quantity':0,'bin_id':'nsw-bin'}])
        with self.assertRaises(HTTPException) as error:
            await self.service.create(request,self.user)
        self.assertEqual(error.exception.status_code,422)
        await self.db.stock.insert_one({'product_id':'parent','bin_id':'nsw-bin',
                                       'warehouse_id':'NSW','qty':1})
        with self.assertRaises(HTTPException) as error:
            await self.service.create(body(parent_product_id='parent',base_value='base'),self.user)
        self.assertEqual(error.exception.status_code,403)
        self.assertEqual(await self.db.products.find_one({'id':'parent'},{'_id':0}),original)
        self.assertEqual(await self.db.product_variant_batches.count_documents({}),0)

    async def test_legacy_duplicate_preflight_beyond_detail_read_limit(self):
        await self.db.products.insert_many([
            {'id':f'legacy-{i}','sku':f'LEGACY-{i}','name':'Legacy','unit':'ea',
             'variant_group_id':'large','variant_group_name':'50mm PVC screen',
             'variant_option':'Length','variant_value':f'value-{i}'}
            for i in range(201)])
        with self.assertRaises(HTTPException) as error:
            await self.service.create(body(parent_product_id='legacy-0',
                variants=[{'value':'VALUE-200','sku':'NEW','quantity':0}],bin_id=None),self.user)
        self.assertEqual(error.exception.status_code,409)
        self.assertEqual(await self.db.product_variant_batches.count_documents({}),0)
        self.assertEqual(await self.db.products.count_documents({}),201)

    async def test_pre_upgrade_batch_reference_remains_replayable(self):
        import hashlib, json
        request = body()
        original = await self.service.create(request, self.user)
        legacy = request.model_dump(exclude={"parent_product_id", "base_value"})
        for row in legacy["variants"]:
            row.pop("bin_id", None)
        legacy_hash = hashlib.sha256(json.dumps(legacy, sort_keys=True).encode()).hexdigest()
        await self.db.product_variant_batches.update_one({"_id": f"admin:{request.client_ref}"}, {"$set": {"fingerprint": legacy_hash}})
        replay = await self.service.create(request, self.user)
        self.assertEqual([row["id"] for row in replay["products"]], [row["id"] for row in original["products"]])
        self.assertEqual(await self.db.products.count_documents({}), 3)
        self.assertEqual(await self.db.movements.count_documents({}), 3)
