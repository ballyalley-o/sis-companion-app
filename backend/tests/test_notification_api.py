"""Verify per-user read receipts in an isolated local test database."""
import os
import unittest
import uuid
from urllib.parse import urlparse
from fastapi import APIRouter, HTTPException
from notification_api import register_notification_routes


@unittest.skipUnless(os.environ.get("ORDER_TEST_MONGO_URL"), "Requires local Mongo test runner")
class NotificationTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri = os.environ["ORDER_TEST_MONGO_URL"]
        assert urlparse(uri).hostname in ("mongo", "localhost", "127.0.0.1")
        self.client = AsyncIOMotorClient(uri)
        self.db = self.client["test_sis_notification_" + uuid.uuid4().hex]
        await self.db.notifications.insert_many([
            {"id": "mine", "user_id": "a", "read_by": [], "at": "1"},
            {"id": "other", "user_id": "b", "read_by": [], "at": "2"},
            {"id": "shared", "user_id": None, "read_by": [], "at": "3"},
        ])
        router = APIRouter()
        register_notification_routes(router, self.db, lambda: None,
                                     lambda user: {"user_id": {"$in": [user["id"], None]}})
        self.endpoint = {route.path: route.endpoint for route in router.routes}
        self.user = {"id": "a"}

    async def asyncTearDown(self):
        assert self.db.name.startswith("test_sis_notification_")
        await self.client.drop_database(self.db.name)
        self.client.close()

    async def test_read_is_idempotent_and_scoped(self):
        read = self.endpoint["/notifications/{notification_id}/read"]
        await read("shared", self.user)
        await read("shared", self.user)
        shared = await self.db.notifications.find_one({"id": "shared"})
        self.assertEqual(shared["read_by"], ["a"])
        self.assertEqual((await self.endpoint["/notifications/unread-count"](self.user))["count"], 1)
        self.assertEqual((await self.endpoint["/notifications/unread-count"]({"id": "b"}))["count"], 2)
        with self.assertRaises(HTTPException) as error:
            await read("other", self.user)
        self.assertEqual(error.exception.status_code, 404)

    async def test_read_all_does_not_mark_another_users_private_notification(self):
        await self.endpoint["/notifications/read-all"](self.user)
        self.assertEqual((await self.endpoint["/notifications/unread-count"](self.user))["count"], 0)
        other = await self.db.notifications.find_one({"id": "other"})
        self.assertEqual(other["read_by"], [])
        rows = await self.endpoint["/notifications"](self.user)
        self.assertTrue(all(row["read"] for row in rows))
        self.assertTrue(all("read_by" not in row for row in rows))
