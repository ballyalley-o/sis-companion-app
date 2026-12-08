"""SKU and group resolution against disposable local Mongo, never live data."""

import os
import unittest
import uuid
from unittest.mock import AsyncMock
from urllib.parse import urlparse
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from account_policy import role_allowed
from domain.product.conflict import ProductConflict, ArchiveReplacementIn, VariantLinkIn
from domain.product.route import register_product_routes
from internal_inventory import register_inventory_routes


@unittest.skipUnless(os.environ.get("ORDER_TEST_MONGO_URL"), "Requires disposable local Mongo")
class ConflictTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        import httpx
        from motor.motor_asyncio import AsyncIOMotorClient

        uri = os.environ["ORDER_TEST_MONGO_URL"]
        assert urlparse(uri).hostname in ["mongo", "localhost", "127.0.0.1"]
        self.mongo = AsyncIOMotorClient(uri)
        self.db = self.mongo["test_product_conflict_" + uuid.uuid4().hex]
        await self.db.products.create_index("sku", unique=True)
        await self.db.products.create_index(
            [("variant_group_id", 1), ("variant_value_key", 1)],
            unique=True,
            partialFilterExpression={
                "archived": False,
                "variant_group_id": {"$type": "string"},
                "variant_value_key": {"$type": "string"},
            },
        )
        self.user = {"id": "admin", "name": "Admin", "role": "admin"}
        self.audit = AsyncMock()
        self.service = ProductConflict(self.db, self.audit, lambda: "now")
        await self.db.products.insert_many(
            [
                {"id": pid, "sku": sku, "name": name, "unit": "ea", "reorder_level": 0}
                for pid, sku, name in [("p", "PVC-1", "PVC 1m"), ("q", "PVC-3", "PVC 3m")]
            ]
        )
        await self.db.movements.insert_one(
            {"id": "historical", "product_id": "p", "sku": "PVC-1", "delta": 2}
        )

        async def current_user():
            return self.user

        def roles(*allowed):
            async def check(user=Depends(current_user)):
                if not role_allowed(user["role"], allowed):
                    raise HTTPException(403, "Denied")
                return user

            return check

        def access(user, wh):
            if user.get("warehouse_id") and user["warehouse_id"] != wh:
                raise HTTPException(403, "Wrong state")

        app = FastAPI()
        api = APIRouter()
        register_inventory_routes(
            api,
            self.db,
            current_user,
            roles,
            lambda user, wh: wh,
            access,
            self.audit,
            lambda: "now",
            lambda: uuid.uuid4().hex,
        )

        async def with_stock(product):
            return product

        register_product_routes(
            api,
            self.db,
            current_user,
            roles,
            with_stock,
            access,
            self.audit,
            lambda: "now",
            lambda: uuid.uuid4().hex,
        )
        app.include_router(api)
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        )

    async def asyncTearDown(self):
        await self.client.aclose()
        assert self.db.name.startswith("test_product_conflict_")
        await self.mongo.drop_database(self.db.name)
        self.mongo.close()

    def edit(self, **values):
        return {"name": "PVC 1m", "unit": "ea", "reorder_level": 0, "sku": "PVC-NEW", **values}

    async def test_rename_confirmation_stale_and_history(self):
        self.assertEqual(
            (await self.client.patch("/products/p", json=self.edit())).status_code, 409
        )
        self.assertEqual(
            (
                await self.client.patch(
                    "/products/p", json=self.edit(confirm_sku_change=True, expected_sku="wrong")
                )
            ).status_code,
            409,
        )
        response = await self.client.patch(
            "/products/p", json=self.edit(confirm_sku_change=True, expected_sku="PVC-1")
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual((await self.db.products.find_one({"id": "p"}))["sku"], "PVC-NEW")
        self.assertEqual((await self.db.movements.find_one({}))["sku"], "PVC-1")
        self.assertEqual(self.audit.call_args.args[-1]["previous_sku"], "PVC-1")

    async def test_duplicate_review_and_no_silent_overwrite(self):
        response = await self.client.patch(
            "/products/p",
            json=self.edit(sku="PVC-3", expected_sku="PVC-1", confirm_sku_change=True),
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["detail"]["code"], "sku_conflict")
        self.assertEqual((await self.db.products.find_one({"id": "p"}))["sku"], "PVC-1")
        review = (await self.client.get("/product-sku?sku=pvc-3&exclude_product_id=p")).json()
        self.assertEqual(review["conflict"]["id"], "q")
        self.assertTrue(review["can_archive"])
        self.user["role"] = "manager"
        self.assertFalse((await self.client.get("/product-sku?sku=PVC-3")).json()["can_archive"])

    async def test_archive_frees_sku_and_keeps_identity_and_history(self):
        body = {"expected_sku": "PVC-1", "reason": "Duplicate catalogue item", "confirm": True}
        for _ in range(2):
            response = await self.client.post("/products/p/archive-for-replacement", json=body)
            self.assertEqual(response.status_code, 200, response.text)
        old = await self.db.products.find_one({"id": "p"})
        self.assertTrue(old["archived"])
        self.assertEqual(old["original_sku"], "PVC-1")
        self.assertEqual(await self.db.movements.count_documents({"product_id": "p"}), 1)
        self.assertEqual((await self.client.get("/product-sku?sku=PVC-1")).json()["conflict"], None)
        response = await self.client.post(
            "/products",
            json={"sku": "PVC-1", "name": "New product", "client_ref": "replacement-123"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertNotEqual(response.json()["id"], "p")

    async def test_archive_stock_and_open_references_guard(self):
        body = ArchiveReplacementIn(expected_sku="PVC-1", reason="Duplicate product", confirm=True)
        await self.db.stock.insert_one({"product_id": "p", "qty": 3})
        with self.assertRaises(HTTPException):
            await self.service.archive("p", body, self.user)
        await self.db.stock.delete_many({})
        for collection, status in [
            (self.db.stock_requests, "pending"),
            (self.db.orders, "ready"),
            (self.db.trips, "approved"),
        ]:
            await collection.insert_one({"items": [{"product_id": "p"}], "status": status})
            with self.assertRaises(HTTPException):
                await self.service.archive("p", body, self.user)
            await collection.delete_many({})
        self.assertFalse((await self.db.products.find_one({"id": "p"})).get("archived", False))
        self.user["role"] = "manager"
        self.assertEqual(
            (
                await self.client.post(
                    "/products/p/archive-for-replacement", json=body.model_dump()
                )
            ).status_code,
            403,
        )

    async def test_link_retains_both_skus_and_stock_replays(self):
        await self.db.stock.insert_many(
            [
                {"product_id": "p", "bin_id": "a", "qty": 5},
                {"product_id": "q", "bin_id": "b", "qty": 8},
            ]
        )
        body = {
            "other_product_id": "q",
            "option": "Length",
            "group_name": "PVC screen",
            "product_value": "1m",
            "other_value": "3m",
            "confirm": True,
        }
        for _ in range(2):
            response = await self.client.post("/products/p/variant-link", json=body)
            self.assertEqual(response.status_code, 200, response.text)
        records = await self.db.products.find({}).to_list(10)
        self.assertEqual(len({p["variant_group_id"] for p in records}), 1)
        self.assertEqual({p["sku"] for p in records}, {"PVC-1", "PVC-3"})
        self.assertEqual(sum(row["qty"] for row in await self.db.stock.find({}).to_list(10)), 13)
        self.assertEqual(await self.db.movements.count_documents({}), 1)
        body["product_value"] = "3m"
        self.assertEqual(
            (await self.client.post("/products/p/variant-link", json=body)).status_code, 422
        )

    async def test_create_duplicate_returns_reviewable_conflict(self):
        response = await self.client.post(
            "/products", json={"sku": "PVC-1", "name": "Duplicate", "client_ref": "duplicate-123"}
        )
        self.assertEqual(response.status_code, 409, response.text)
        self.assertEqual(response.json()["detail"]["product"]["id"], "p")
        self.assertEqual(await self.db.products.count_documents({}), 2)
