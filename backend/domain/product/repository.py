"""Persistence for variant preflight, submission ownership and group metadata."""

from pymongo.errors import DuplicateKeyError


class ProductVariantRepository:
    def __init__(self, db):
        self.db = db

    async def batch(self, key):
        return await self.db.product_variant_batches.find_one({"_id": key})

    async def group(self, group_id):
        return await self.db.products.find(
            {"variant_group_id": group_id, "archived": {"$ne": True}}, {"_id": 0}
        ).to_list(30)

    async def active_bin(self, identity, warehouse):
        return await self.db.bins.find_one(
            {"id": identity, "warehouse_id": warehouse, "active": True}
        )

    async def existing_sku(self, skus):
        records = await self.db.products.find({"sku": {"$in": skus}}).to_list(30)
        return {record["sku"]: record for record in records}

    async def reserve(self, document):
        try:
            await self.db.product_variant_batches.insert_one(document)
            return document
        except DuplicateKeyError:
            return await self.batch(document["_id"])

    async def link(self, identity, metadata):
        await self.db.products.update_one({"id": identity}, {"$set": metadata})

    async def complete(self, key):
        await self.db.product_variant_batches.update_one(
            {"_id": key}, {"$set": {"status": "complete"}}
        )
