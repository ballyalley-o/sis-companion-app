"""Readable suggestions preserve existing catalogue identities and archived codes."""
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock
from fastapi import FastAPI, Header, HTTPException
from httpx import AsyncClient, ASGITransport
from domain.product.sku import generate_sku
from domain.product.route import register_product_routes

class SkuGenerationTests(unittest.IsolatedAsyncioTestCase):
    async def test_parent_and_variant_form_a_readable_code(self):
        collection = SimpleNamespace(distinct=AsyncMock(return_value=[]))
        self.assertEqual(await generate_sku(SimpleNamespace(products=collection), '50mm PVC screen', '1.5m'), {'sku': 'SCR50-1P5M'})
        self.assertNotIn('archived', str(collection.distinct.call_args))

    async def test_existing_including_archived_codes_are_skipped(self):
        db = SimpleNamespace(products=SimpleNamespace(distinct=AsyncMock(return_value=['SCREEN', 'SCREEN-2', 'SCREEN-4'])))
        self.assertEqual(await generate_sku(db, 'Screen'), {'sku': 'SCREEN-3'})

    async def test_review_style_and_old_labels(self):
        db=SimpleNamespace(products=SimpleNamespace(distinct=AsyncMock(side_effect=[[],['SGL-CLR'],[]])))
        self.assertEqual(await generate_sku(db,'Safety Glasses','Clear'),{'sku':'SGL-CLR-2'})
        from domain.product.sku import compact
        self.assertEqual(compact('HiVis Safety Vest (Orange)','XL'),'VST-O-XL')
        self.assertFalse(compact('Mud additives').startswith('M'))

    async def test_blank_names_are_rejected_and_long_names_fit(self):
        db = SimpleNamespace(products=SimpleNamespace(distinct=AsyncMock(return_value=[])))
        with self.assertRaises(HTTPException): await generate_sku(db, '   ')
        db.products.distinct.assert_not_awaited()
        result = await generate_sku(db, 'A' * 200, '3m')
        self.assertLessEqual(len(result['sku']), 10)
        self.assertTrue(result['sku'].endswith('-3M'))

class SkuGenerationRouteTests(unittest.IsolatedAsyncioTestCase):
    async def test_requires_login_and_returns_uncached_name_based_suggestion(self):
        db = SimpleNamespace(products=SimpleNamespace(distinct=AsyncMock(return_value=[])))
        async def current_user(authorization: str | None = Header(default=None)):
            if authorization != 'Bearer signed-in': raise HTTPException(401, 'Sign in')
            return {'id': 'order-user', 'role': 'driller'}
        app = FastAPI()
        register_product_routes(app, db, current_user, lambda *roles: current_user, None, None, None, None, None)
        async with AsyncClient(transport=ASGITransport(app=app), base_url='http://test') as client:
            self.assertEqual((await client.get('/product-sku/generate?name=Screen')).status_code, 401)
            db.products.distinct.assert_not_awaited()
            result = await client.get('/product-sku/generate', params={'name':'PVC screen','variant':'HQ'}, headers={'Authorization':'Bearer signed-in'})
            self.assertEqual(result.json(), {'sku':'SCR-HQ'})
            self.assertEqual(result.headers['cache-control'], 'no-store')
            self.assertEqual((await client.get('/product-sku/generate', headers={'Authorization':'Bearer signed-in'})).status_code, 422)

    async def test_scan_old_label_resolves_current_sku(self):
        from unittest.mock import patch, MagicMock
        import server
        db = MagicMock()
        db.bins.find.return_value.to_list = AsyncMock(return_value=[])
        db.equipment.find_one = AsyncMock(return_value=None)
        db.products.find_one = AsyncMock(side_effect=[None, {'id':'original','sku':'SGL-CLR'}])
        with patch.object(server,'db',db):
            result = await server.resolve_scan('sr4111','QLD',{'role':'admin'})
        self.assertEqual(result,{'type':'product','id':'original','code':'SGL-CLR'})
        self.assertEqual(db.products.find_one.await_args.args[0],{'previous_skus':'SR4111','archived':{'$ne': True}})
