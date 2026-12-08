"""Personal shortcut preferences verified only in disposable local databases."""
import os
import unittest
import uuid
from urllib.parse import urlparse
from fastapi import APIRouter, FastAPI, HTTPException
from common_item import preferred_products, register_common_items


@unittest.skipUnless(os.environ.get("ORDER_TEST_MONGO_URL"), "Requires isolated local Mongo")
class CommonItemTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        import httpx
        uri = os.environ["ORDER_TEST_MONGO_URL"]
        assert urlparse(uri).hostname in ("mongo", "localhost", "127.0.0.1")
        self.mongo = AsyncIOMotorClient(uri)
        self.db = self.mongo["test_sis_common_" + uuid.uuid4().hex]
        await self.db.products.insert_many([{"id":"p1", "name":"Cable"}, {"id":"p2", "name":"PVC"}, {"id":"old", "name":"Old product", "archived":True}])
        self.actor = {"id":"a", "role":"admin"}
        async def actor(): return self.actor
        async def with_stock(product, warehouse): return {**product, "totals":{warehouse:7}}
        self.with_stock = with_stock
        def scope(user, warehouse):
            if user["role"] == "manager" and warehouse != user["warehouse_id"]:
                raise HTTPException(403)
            return warehouse
        router = APIRouter()
        register_common_items(router, self.db, actor, scope, with_stock)
        app = FastAPI(); app.include_router(router)
        self.http = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
        self.path = "/common-item-preferences?warehouse_id=QLD&kind=request"

    async def asyncTearDown(self):
        await self.http.aclose()
        assert self.db.name.startswith("test_sis_common_")
        await self.mongo.drop_database(self.db.name)
        self.mongo.close()

    async def test_personal_state_and_workflow_isolation(self):
        response = await self.http.put(self.path, json={"product_ids":["p2", "p1"]})
        self.assertEqual(response.status_code, 200)
        result = await preferred_products(self.db, self.actor, "QLD", "request", self.with_stock)
        self.assertEqual([row["id"] for row in result], ["p2", "p1"])
        self.assertIsNone(await preferred_products(self.db, {"id":"b"}, "QLD", "request", self.with_stock))
        self.assertIsNone(await preferred_products(self.db, self.actor, "NSW", "request", self.with_stock))
        self.assertIsNone(await preferred_products(self.db, self.actor, "QLD", "receive", self.with_stock))
        saved = await self.http.get(self.path)
        self.assertTrue(saved.json()["customized"])
        self.assertEqual(saved.json()["products"][0]["id"], "p2")

    async def test_empty_is_distinct_from_automatic_and_invalid_products_are_rejected(self):
        await self.http.put(self.path, json={"product_ids":[]})
        self.assertEqual(await preferred_products(self.db, self.actor, "QLD", "request", self.with_stock), [])
        await self.http.put(self.path, json={"product_ids":None})
        self.assertIsNone(await preferred_products(self.db, self.actor, "QLD", "request", self.with_stock))
        for ids in [["missing"], ["old"], ["p1"] * 21]:
            self.assertEqual((await self.http.put(self.path, json={"product_ids":ids})).status_code, 422)
        self.actor.update(role="manager", warehouse_id="QLD")
        self.assertEqual((await self.http.put(self.path.replace("QLD", "NSW"), json={"product_ids":[]})).status_code, 403)
