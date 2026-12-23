"""SKU suggestions do not create or rename catalogue identities."""
import unittest
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from fastapi import FastAPI, Header, HTTPException
from domain.product.sku import generate_sku
from domain.product.route import register_product_routes


class SkuGenerationTests(unittest.IsolatedAsyncioTestCase):
    async def test_format_and_no_catalogue_mutation(self):
        db = SimpleNamespace(products=SimpleNamespace(find_one=AsyncMock(return_value=None)))
        with patch("domain.product.sku.secrets.token_hex", return_value="7f92a4c108bd"):
            result = await generate_sku(db)
        self.assertEqual(result, {"sku": "SIS-7F92A4C108BD"})
        db.products.find_one.assert_awaited_once_with({"sku": result["sku"]}, {"_id": 1})

    async def test_existing_including_archived_codes_are_skipped(self):
        db = SimpleNamespace(products=SimpleNamespace(find_one=AsyncMock(side_effect=[{"archived": True}, None])))
        with patch("domain.product.sku.secrets.token_hex", side_effect=["aaaaaaaaaaaa", "bbbbbbbbbbbb"]):
            self.assertEqual(await generate_sku(db), {"sku": "SIS-BBBBBBBBBBBB"})
        self.assertEqual(db.products.find_one.await_count, 2)

    async def test_collision_retries_are_bounded(self):
        db = SimpleNamespace(products=SimpleNamespace(find_one=AsyncMock(return_value={"_id": "existing"})))
        with self.assertRaises(HTTPException) as raised:
            await generate_sku(db)
        self.assertEqual(raised.exception.status_code, 503)
        self.assertEqual(db.products.find_one.await_count, 10)


class SkuGenerationRouteTests(unittest.IsolatedAsyncioTestCase):
    async def test_requires_login_and_returns_an_uncached_suggestion(self):
        db = SimpleNamespace(products=SimpleNamespace(find_one=AsyncMock(return_value=None)))
        async def current_user(authorization: str | None = Header(default=None)):
            if authorization != "Bearer signed-in":
                raise HTTPException(401, "Sign in")
            return {"id": "order-user", "role": "driller"}
        app = FastAPI()
        register_product_routes(app, db, current_user, lambda *roles: current_user, None, None, None, None, None)
        async def get(authorization=None):
            messages = []
            async def receive():
                return {"type": "http.request", "body": b"", "more_body": False}
            async def send(message):
                messages.append(message)
            scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "GET", "scheme": "http", "path": "/product-sku/generate", "raw_path": b"/product-sku/generate", "root_path": "", "query_string": b"", "headers": [(b"authorization", authorization.encode())] if authorization else [], "server": ("test", 80), "client": ("test", 1)}
            await app(scope, receive, send)
            return messages[0], json.loads(b"".join(m.get("body", b"") for m in messages[1:]))
        anonymous, _ = await get()
        self.assertEqual(anonymous["status"], 401)
        db.products.find_one.assert_not_awaited()
        response, body = await get("Bearer signed-in")
        self.assertEqual(response["status"], 200)
        self.assertIn((b"cache-control", b"no-store"), response["headers"])
        self.assertRegex(body["sku"], r"^SIS-[A-F0-9]{12}$")
