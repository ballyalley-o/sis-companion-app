"""Persistence for variant preflight, submission ownership and group metadata."""

from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError


class ProductVariantRepository:
    def __init__(self, db):
        self.db = db

    async def batch(self, key):
        return await self.db.product_variant_batches.find_one({"_id": key})

    async def group(self, group_id):
        # Preflight must include legacy values even beyond the detail read limit.
        return await self.db.products.find(
            {"variant_group_id": group_id, "archived": {"$ne": True}}, {"_id": 0}
        ).to_list(None)

    async def active_bin(self, identity, warehouse):
        return await self.db.bins.find_one(
            {"id": identity, "warehouse_id": warehouse, "active": True}
        )

    async def existing_sku(self, skus):
        records = await self.db.products.find({"sku": {"$in": skus}}).to_list(None)
        return {record["sku"]: record for record in records}

    async def reserve(self, document):
        try:
            await self.db.product_variant_batches.insert_one(document)
            return document
        except DuplicateKeyError:
            return await self.batch(document["_id"])

    async def link(self, identity, metadata):
        return await self.link_parent(identity, metadata)

    async def complete(self, key):
        await self.db.product_variant_batches.update_one(
            {"_id": key}, {"$set": {"status": "complete"}}
        )

    async def product(self, identity):
        return await self.db.products.find_one(
            {"id": identity, "archived": {"$ne": True}}, {"_id": 0}
        )

    async def batch_products(self, references):
        return await self.db.products.find(
            {"creation_ref": {"$in": references}, "archived": {"$ne": True}},
            {"_id": 0},
        ).to_list(None)

    async def parent_warehouses(self, identity):
        return await self.db.stock.distinct("warehouse_id", {"product_id": identity})

    async def link_parent(self, identity, metadata):
        try:
            return await self._link(identity, metadata)
        except DuplicateKeyError:
            raise HTTPException(409, "Variant value already exists in this group")

    async def _link(self, identity, metadata):
        result = await self.db.products.update_one(
            {
                "id": identity,
                "archived": {"$ne": True},
                "$or": [
                    {"variant_group_id": {"$exists": False}},
                    {"variant_group_id": None},
                    {
                        "variant_group_id": metadata["variant_group_id"],
                        "variant_value": metadata["variant_value"],
                        "variant_group_name": metadata["variant_group_name"],
                        "variant_option": metadata["variant_option"],
                    },
                ],
            },
            {"$set": {**metadata, "archived": False}},
        )
        return bool(result.matched_count)
