"""Bin creation uses a disposable local database and real route permissions."""
import os
import unittest
import uuid
from urllib.parse import urlparse
from unittest.mock import AsyncMock, patch


@unittest.skipUnless(os.environ.get("ORDER_TEST_MONGO_URL"), "Requires local test Mongo")
class BinCreateTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri = os.environ["ORDER_TEST_MONGO_URL"]
        assert urlparse(uri).hostname in ("mongo", "localhost", "127.0.0.1")
        self.mongo = AsyncIOMotorClient(uri)
        self.db = self.mongo["test_bin_create_" + uuid.uuid4().hex]
    async def asyncTearDown(self):
        assert self.db.name.startswith("test_bin_create_")
        await self.mongo.drop_database(self.db.name)
        self.mongo.close()
    async def test_normalization_duplicate_and_permission_scope(self):
        import httpx
        import server
        actor = {"id": "test", "name": "Tester", "role": "admin"}
        async def current_user(): return actor
        server.app.dependency_overrides[server.current_user] = current_user
        try:
            with patch.object(server, "db", self.db), patch.object(server, "audit", AsyncMock()):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url="http://test") as client:
                    payload = {"code": "sec9-l1-b1", "warehouse_id": "QLD", "name": "Shelf A"}
                    response = await client.post("/api/bins", json=payload)
                    self.assertEqual(response.status_code, 200, response.text)
                    self.assertEqual(response.json()["code"], "SEC9-L1-B01")
                    self.assertEqual((await client.post("/api/bins", json=payload)).status_code, 409)
                    actor.update(role="manager", warehouse_id="QLD")
                    self.assertEqual((await client.post("/api/bins", json={**payload, "warehouse_id": "NSW"})).status_code, 403)
                    for role in ["fitter", "driller", "maintenance_manager"]:
                        actor["role"] = role
                        self.assertEqual((await client.post("/api/bins", json={**payload, "code": "SEC9-L1-B02"})).status_code, 403)
                    self.assertEqual(await self.db.bins.count_documents({}), 1)
        finally:
            server.app.dependency_overrides.pop(server.current_user, None)
