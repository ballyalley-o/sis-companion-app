"""Rig creation validation and duplicate safety in disposable local Mongo only."""
import asyncio
import os
import unittest
import uuid
from unittest.mock import AsyncMock, patch
from urllib.parse import urlparse
from domain.request.recipient import request_options


@unittest.skipUnless(os.environ.get("ORDER_TEST_MONGO_URL"), "Requires isolated local Mongo")
class RigCreationTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri = os.environ["ORDER_TEST_MONGO_URL"]
        assert urlparse(uri).hostname in ("mongo", "localhost", "127.0.0.1")
        self.mongo = AsyncIOMotorClient(uri)
        self.db = self.mongo["test_sis_rig_" + uuid.uuid4().hex]

    async def asyncTearDown(self):
        assert self.db.name.startswith("test_sis_rig_")
        await self.mongo.drop_database(self.db.name)
        self.mongo.close()

    async def test_create_normalizes_and_appears_in_home_state_request_options(self):
        import httpx
        import server
        actor = {"id":"admin", "name":"Admin", "role":"admin"}
        async def current_user(): return actor
        server.app.dependency_overrides[server.current_user] = current_user
        try:
            with patch.object(server, "db", self.db), patch.object(server, "audit", AsyncMock()):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url="http://test") as client:
                    result = await client.post("/api/rigs", json={"number":" rig 77 ", "warehouse_id":"NSW", "base_area":" Sydney "})
                    self.assertEqual(result.status_code, 200, result.text)
                    rig = result.json()
                    self.assertEqual(rig["number"], "RIG 77")
                    self.assertEqual(rig["base_area"], "Sydney")
                    self.assertNotIn("_id", rig)
                    self.assertEqual([row["id"] for row in (await request_options(self.db, actor, "NSW"))["rigs"]], [rig["id"]])
                    self.assertEqual((await request_options(self.db, actor, "QLD"))["rigs"], [])
                    for invalid in [{"number":"  ", "warehouse_id":"QLD"}, {"number":"RIG 88"}]:
                        self.assertEqual((await client.post("/api/rigs", json=invalid)).status_code, 422)
                    actor["role"] = "driller"
                    self.assertEqual((await client.post("/api/rigs", json={"number":"RIG 88", "warehouse_id":"QLD"})).status_code, 403)
        finally:
            server.app.dependency_overrides.clear()

    async def test_concurrent_and_legacy_duplicates_are_rejected(self):
        import httpx
        import server
        async def current_user(): return {"id":"admin", "name":"Admin", "role":"admin"}
        server.app.dependency_overrides[server.current_user] = current_user
        try:
            with patch.object(server, "db", self.db), patch.object(server, "audit", AsyncMock()):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url="http://test") as client:
                    results = await asyncio.gather(*(client.post("/api/rigs", json={"number":number, "warehouse_id":"QLD"}) for number in ["Rig 88", "RIG 88"]))
                    self.assertEqual(sorted(result.status_code for result in results), [200, 409])
                    self.assertEqual(await self.db.rigs.count_documents({}), 1)
                    await self.db.rigs.insert_one({"id":"legacy", "number":"Rig Legacy", "warehouse_id":"QLD"})
                    self.assertEqual((await client.post("/api/rigs", json={"number":"RIG LEGACY", "warehouse_id":"NSW"})).status_code, 409)
        finally:
            server.app.dependency_overrides.clear()
