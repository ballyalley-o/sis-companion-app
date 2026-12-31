"""Atomic conversion tests run only on a disposable local replica set."""
import asyncio
import os
import unittest
import uuid
from urllib.parse import urlparse
from unittest.mock import patch
from fastapi import FastAPI, Depends, HTTPException
from httpx import AsyncClient, ASGITransport
from domain.conversion.schema import ConversionIn
from domain.conversion.service import InventoryConversion, digest_rig
from domain.conversion.route import register_conversion

@unittest.skipUnless(os.environ.get('CONVERSION_TEST_MONGO_URL'), 'Requires disposable local replica set')
class ConversionTest(unittest.IsolatedAsyncioTestCase):

    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri = os.environ['CONVERSION_TEST_MONGO_URL']
        assert urlparse(uri).hostname.startswith('sis-conversion-test-')
        self.client = AsyncIOMotorClient(uri)
        self.db = self.client['test_sis_conversion_' + uuid.uuid4().hex]
        self.user = {'id': 'admin', 'name': 'Admin', 'role': 'admin'}
        self.service = InventoryConversion(self.db, lambda *args: None, lambda: '2026-12-24T01:00:00+00:00')
        for coll, field in [('products', 'sku'), ('equipment', 'code'), ('tools', 'code'), ('equipment_loans', 'id')]:
            await self.db[coll].create_index(field, unique=True)
        await self.db.stock.create_index([('product_id', 1), ('bin_id', 1)], unique=True)
        await self.db.equipment_record_numbers.create_index('event_id', unique=True)
        await self.db.bins.insert_many([{'id': 'b', 'code': 'SEC1-L1-B01', 'warehouse_id': 'QLD', 'active': True}, {'id': 'c', 'code': 'YARD', 'warehouse_id': 'QLD', 'active': True}])
        await self.db.rigs.insert_one({'id': 'rig', 'number': 'R21', 'warehouse_id': 'QLD', 'active': True})
        await self.db.products.insert_one({'id': 'p', 'name': 'Pump', 'sku': 'P1', 'unit': 'ea', 'reorder_level': 1})
        await self.db.stock.insert_one({'id': 'stock', 'product_id': 'p', 'bin_id': 'b', 'warehouse_id': 'QLD', 'qty': 10, 'transfer_reserved': 2})
        await self.db.tools.insert_one({'_id': 'TL-005', 'id': 't', 'name': 'Pump tool', 'code': 'TL-005', 'unit': 'ea', 'warehouse_id': 'QLD', 'created_at': '2026-12-01'})
        await self.db.tool_stock.insert_one({'id': 'ts', 'tool_id': 't', 'bin_id': 'b', 'warehouse_id': 'QLD', 'qty': 5})
        await self.db.equipment.insert_one({'id': 'e', 'code': 'EQ1', 'name': 'Pump asset', 'serial_number': 'ORIGINAL-SERIAL', 'warehouse_id': 'QLD', 'status': 'maintenance', 'registry_status': 'Needs inspection', 'asset_status': 'Active', 'current_loan_id': None, 'allocation': {'kind': 'rig', 'tenure': 'permanent', 'rig_id': 'rig', 'label': 'R21'}, 'registry_events': []})
        await self.db.movements.insert_one({'id': 'original', 'product_id': 'p', 'warehouse_id': 'QLD', 'delta': 10, 'at': '2026-12-01T00:00:00Z', 'type': 'opening', 'user_name': 'Original creator', 'note': 'Original history'})

    async def asyncTearDown(self):
        assert self.db.name.startswith('test_sis_conversion_')
        await self.client.drop_database(self.db.name)
        self.client.close()

    def body(self, **changes):
        return ConversionIn(**{'source_kind': 'stock', 'source_id': 'p', 'target_kind': 'equipment', 'quantity': 2, 'source_warehouse': 'QLD', 'source_bin_id': 'b', 'target_warehouse': 'QLD', 'target_bin_id': 'c', 'name': 'Pump', 'reason': 'Track individually as equipment', 'client_ref': uuid.uuid4().hex, **changes})

    async def convert(self, body):
        preview = await self.service.preview(body, self.user)
        return await self.service.commit(body.model_copy(update={'preview_hash': preview['preview_hash'], 'confirm': True}), self.user)

    async def test_stock_tool_round_trip(self):
        result = await self.convert(self.body(target_kind="tool", target_id="t", target_bin_id="b"))
        self.assertEqual((await self.db.stock.find_one({"id":"stock"}))["qty"], 8)
        self.assertEqual((await self.db.tool_stock.find_one({"id":"ts"}))["qty"], 7)
        for collection, delta in [("movements", -2), ("tool_movements", 2)]:
            event = await self.db[collection].find_one({"ref.id":result["id"]})
            self.assertEqual(event["delta"], delta)
        await self.convert(self.body(source_kind="tool", source_id="t", target_kind="stock", target_id="p", target_bin_id="b"))
        self.assertEqual((await self.db.stock.find_one({"id":"stock"}))["qty"], 10)
        self.assertEqual((await self.db.tool_stock.find_one({"id":"ts"}))["qty"], 5)
        self.assertEqual(await self.db.equipment_record_numbers.count_documents({}), 0)

    async def test_new_tool_and_stock(self):
        result = await self.convert(self.body(target_kind="tool"))
        tool = result["targets"][0]
        self.assertTrue(tool["code"].startswith("PK-GEN-"))
        result = await self.convert(self.body(source_kind="tool", source_id=tool["id"], source_bin_id="c", target_kind="stock"))
        self.assertEqual((await self.db.stock.find_one({"product_id":result["targets"][0]["id"]}))["qty"], 2)

    async def test_numbered_gazebo(self):
        result = await self.convert(self.body(quantity=3, name="Portable 3X3m Gazebo Kit 01", code="EQ-GAZ-3X3-001"))
        for number, item in enumerate(result["targets"], 1):
            saved = await self.db.equipment.find_one({"id": item["id"]})
            self.assertEqual(saved["name"], f"Portable 3X3m Gazebo Kit {number:02d}")
            self.assertEqual(saved["code"], f"EQ-GAZ-3X3-{number:03d}")
            self.assertEqual(saved["serial_number"], item["serial_number"])

    async def test_stock_to_individual_equipment_is_atomic_and_preserves_history(self):
        result = await self.convert(self.body(quantity=3))
        self.assertEqual((await self.db.stock.find_one({'id': 'stock'}))['qty'], 7)
        self.assertEqual(len(result['targets']), 3)
        assets = await self.db.equipment.find({'conversion_id': result['id']}).to_list(None)
        self.assertEqual(len({e['code'] for e in assets}), 3)
        self.assertEqual(len({e['serial_number'] for e in assets}), 3)
        self.assertTrue(all((e['registry_status'] == 'Needs inspection' for e in assets)))
        self.assertIsNotNone(await self.db.movements.find_one({'id': 'original'}))
        self.assertEqual(await self.db.inventory_conversions.count_documents({}), 1)
        self.assertEqual(await self.db.equipment_record_numbers.count_documents({}), 3)

    async def test_tool_to_equipment_and_rig_allocation(self):
        result = await self.convert(self.body(source_kind='tool', source_id='t', target_bin_id='', target_rig_id='rig'))
        self.assertEqual((await self.db.tool_stock.find_one({'id': 'ts'}))['qty'], 3)
        for item in result['targets']:
            asset = await self.db.equipment.find_one({'id': item['id']})
            self.assertEqual(asset['allocation']['rig_id'], 'rig')
            self.assertIsNone(asset['current_loan_id'])
        self.assertEqual((await self.db.stock.find_one({'id': 'stock'}))['qty'], 10)

    async def test_equipment_to_existing_stock_at_warehouse_or_rig(self):
        await self.convert(self.body(source_kind='equipment', source_id='e', target_kind='stock', target_id='p', quantity=1))
        self.assertEqual((await self.db.stock.find_one({'product_id': 'p', 'bin_id': 'c'}))['qty'], 1)
        old = await self.db.equipment.find_one({'id': 'e'})
        self.assertTrue(old['archived'])
        self.assertEqual(old['serial_number'], 'ORIGINAL-SERIAL')
        self.assertEqual(old['allocation']['rig_id'], 'rig')
        await self.db.equipment.insert_one({**{k: v for k, v in old.items() if k not in ('_id', 'archived', 'conversion_history', 'conversion_id', 'registry_events')}, 'id': 'e2', 'code': 'EQ2', 'archived': False, 'registry_events': []})
        await self.convert(self.body(source_kind='equipment', source_id='e2', target_kind='stock', target_id='p', quantity=1, target_bin_id='', target_rig_id='rig'))
        self.assertEqual((await self.db.rig_consumable_opening.find_one({'rig_id': 'rig', 'product_id': 'p'}))['quantity'], 1)
        self.assertEqual((await self.db.stock.find_one({'id': 'stock'}))['qty'], 10)

    async def test_equipment_to_tool_credits_rig_not_warehouse(self):
        await self.convert(self.body(source_kind='equipment', source_id='e', target_kind='tool', target_id='t', quantity=1, target_bin_id='', target_rig_id='rig'))
        holding = await self.db.tool_stock.find_one({'tool_id': 't', 'bin_id': ''})
        self.assertEqual(holding['qty'], 0)
        self.assertEqual(holding['rig_tool_holdings'][digest_rig('rig')], 1)
        self.assertEqual((await self.db.tool_stock.find_one({'id': 'ts'}))['qty'], 5)

    async def test_shortage_active_loan_and_manager_are_blocked(self):
        with self.assertRaises(HTTPException):
            await self.service.preview(self.body(quantity=9), self.user)
        with self.assertRaises(HTTPException):
            await self.service.preview(self.body(), {**self.user, 'role': 'manager'})
        await self.db.equipment.update_one({'id': 'e'}, {'$set': {'current_loan_id': 'active', 'status': 'checked_out'}})
        with self.assertRaises(HTTPException):
            await self.service.preview(self.body(source_kind='equipment', source_id='e', target_kind='stock', quantity=1), self.user)
        self.assertEqual(await self.db.inventory_conversions.count_documents({}), 0)

    async def test_mid_transaction_failure_rolls_back_debits_and_targets(self):
        body = self.body()
        preview = await self.service.preview(body, self.user)
        cls = type(self.db.equipment)
        original = cls.insert_many

        async def interrupted(collection, *args, **kwargs):
            if collection.name == 'equipment':
                raise RuntimeError('simulated target creation failure')
            return await original(collection, *args, **kwargs)
        with patch.object(cls, 'insert_many', interrupted):
            with self.assertRaises(RuntimeError):
                await self.service.commit(body.model_copy(update={'preview_hash': preview['preview_hash'], 'confirm': True}), self.user)
        self.assertEqual((await self.db.stock.find_one({'id': 'stock'}))['qty'], 10)
        self.assertEqual(await self.db.equipment.count_documents({}), 1)
        self.assertEqual(await self.db.inventory_conversions.count_documents({}), 0)
        self.assertEqual(await self.db.equipment_record_numbers.count_documents({}), 0)

    async def test_retry_and_concurrent_retry_debit_only_once(self):
        body = self.body()
        preview = await self.service.preview(body, self.user)
        request = body.model_copy(update={'preview_hash': preview['preview_hash'], 'confirm': True})
        first, second = await asyncio.gather(self.service.commit(request, self.user), self.service.commit(request, self.user))
        self.assertEqual(first['id'], second['id'])
        self.assertEqual((await self.db.stock.find_one({'id': 'stock'}))['qty'], 8)
        third = await self.service.commit(request, self.user)
        self.assertEqual(first['id'], third['id'])
        with self.assertRaises(HTTPException):
            await self.service.commit(request.model_copy(update={'reason': 'Changed intent'}), self.user)

    async def test_stale_preview_and_rig_source(self):
        body = self.body()
        preview = await self.service.preview(body, self.user)
        await self.db.stock.update_one({'id': 'stock'}, {'$inc': {'qty': 1}})
        with self.assertRaises(HTTPException):
            await self.service.commit(body.model_copy(update={'preview_hash': preview['preview_hash'], 'confirm': True}), self.user)
        await self.db.rig_consumable_opening.insert_one({'rig_id': 'rig', 'product_id': 'p', 'warehouse_id': 'QLD', 'quantity': 3})
        await self.convert(self.body(quantity=2, source_rig_id='rig', source_bin_id='', target_rig_id='rig', target_bin_id=''))
        self.assertEqual((await self.db.rig_consumable_opening.find_one({'rig_id': 'rig'}))['quantity'], 1)
        self.assertEqual((await self.db.stock.find_one({'id': 'stock'}))['qty'], 11)

    async def test_reverse_conversion_keeps_upstream_history(self):
        first = await self.convert(self.body(quantity=1))
        asset_id = first['targets'][0]['id']
        second = await self.convert(self.body(source_kind='equipment', source_id=asset_id, target_kind='tool', quantity=1, target_bin_id='', target_rig_id='rig'))
        record = await self.db.inventory_conversions.find_one({'id': second['id']})
        self.assertIn(first['id'], record['source_snapshot']['conversion_history'])
        source = await self.db.equipment.find_one({'id': asset_id})
        self.assertEqual(len(source['registry_events']), 2)
        self.assertTrue(source['archived'])
        self.assertIsNotNone(await self.db.movements.find_one({'id': 'original'}))

    async def test_legion_boundaries_and_legacy_numbers_are_preserved(self):
        with self.assertRaises(HTTPException):
            await self.service.preview(self.body(name='Vehicle'), self.user)
        with self.assertRaises(HTTPException):
            await self.service.preview(self.body(name='Vehicle', code='LGN199', quantity=2), self.user)
        await self.db.equipment_loans.insert_one({'id': 'legacy', 'equipment_id': 'other', 'status': 'returned', 'checkout_record_number': '0100'})
        result = await self.convert(self.body(name='Vehicle', code='LGN157', quantity=3))
        self.assertEqual([row['code'] for row in result['targets']], ['LGN157', 'LGN158', 'LGN159'])
        numbers = await self.db.equipment_record_numbers.distinct('_id')
        self.assertEqual(sorted(numbers), ['0101', '0102', '0103'])

    async def test_measured_units_and_interstate_transfer_bypass_are_rejected(self):
        with self.assertRaises(HTTPException):
            await self.service.preview(self.body(target_warehouse='NSW'), self.user)
        await self.db.products.update_one({'id': 'p'}, {'$set': {'unit': 'm'}})
        with self.assertRaises(HTTPException):
            await self.service.preview(self.body(), self.user)
        self.assertEqual((await self.db.stock.find_one({'id': 'stock'}))['qty'], 10)

    async def test_rig_tool_conversion_does_not_take_warehouse_quantity_again(self):
        await self.db.tool_stock.update_one({'id': 'ts'}, {'$set': {'rig_tool_holdings.' + digest_rig('rig'): 2}})
        await self.convert(self.body(source_kind='tool', source_id='t', quantity=1, source_rig_id='rig', source_bin_id='', target_rig_id='rig', target_bin_id=''))
        row = await self.db.tool_stock.find_one({'id': 'ts'})
        self.assertEqual(row['qty'], 5)
        self.assertEqual(row['rig_tool_holdings'][digest_rig('rig')], 1)

    async def test_detail_retains_original_source_events_and_lineage(self):
        result = await self.convert(self.body())
        app = FastAPI()

        async def current():
            return self.user

        def roles(*allowed):
            return current
        register_conversion(app, self.db, roles, lambda *args: None, self.service.iso)
        async with AsyncClient(transport=ASGITransport(app=app), base_url='http://test') as client:
            detail = (await client.get('/inventory-conversion/' + result['id'])).json()
            self.assertEqual(detail['source_snapshot']['sku'], 'P1')
            self.assertIn('original', [row['id'] for row in detail['source_history']['items']])
            listing = (await client.get('/inventory-conversion', params={'kind': 'equipment', 'source_id': result['targets'][0]['id']})).json()
            self.assertEqual(len(listing['items']), 1)
