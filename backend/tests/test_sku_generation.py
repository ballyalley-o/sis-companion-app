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
        self.assertEqual(await generate_sku(SimpleNamespace(products=collection), '50mm PVC screen', '1.5m'), {'sku': '50MM-PVC-SCREEN-1-5M'})
        self.assertNotIn('archived', str(collection.distinct.call_args))

    async def test_existing_including_archived_codes_are_skipped(self):
        db = SimpleNamespace(products=SimpleNamespace(distinct=AsyncMock(return_value=['SCREEN', 'SCREEN-2', 'SCREEN-4'])))
        self.assertEqual(await generate_sku(db, 'Screen'), {'sku': 'SCREEN-3'})

    async def test_blank_names_are_rejected_and_long_names_fit(self):
        db = SimpleNamespace(products=SimpleNamespace(distinct=AsyncMock(return_value=[])))
        with self.assertRaises(HTTPException): await generate_sku(db, '   ')
        db.products.distinct.assert_not_awaited()
        result = await generate_sku(db, 'A' * 200, '3m')
        self.assertLessEqual(len(result['sku']), 80)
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
            self.assertEqual(result.json(), {'sku':'PVC-SCREEN-HQ'})
            self.assertEqual(result.headers['cache-control'], 'no-store')
            self.assertEqual((await client.get('/product-sku/generate', headers={'Authorization':'Bearer signed-in'})).status_code, 422)
