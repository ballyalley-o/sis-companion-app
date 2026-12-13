"""Read-only Mongo adapter; injected into report orchestration."""
from typing import Protocol
from .query import usage_pipeline

class UsageReader(Protocol):
    async def activity(self, warehouse, lower, upper, period): ...
    async def references(self, raw): ...

class MongoUsageRepository:
    def __init__(self, db):
        self.db = db

    async def activity(self, warehouse, lower, upper, period):
        return await self.db.movements.aggregate(usage_pipeline(warehouse, lower, upper, period), allowDiskUse=True).to_list(20001)

    async def references(self, raw):
        rigs = await self.db.rigs.find({}, {"_id": 0}).to_list(None)
        equipment_ids = [r["equipment_id"] for r in rigs if r.get("equipment_id")]
        equipment = await self.db.equipment.find({"$or": [{"id": {"$in": equipment_ids}}, {"rig_id": {"$in": [r["id"] for r in rigs]}}]}, {"_id": 0}).to_list(None)
        product_ids = list({row["_id"].get("product") for row in raw})
        products = {p["id"]: p for p in await self.db.products.find({"id": {"$in": product_ids}}, {"_id": 0, "id": 1, "name": 1, "sku": 1, "unit": 1}).to_list(None)}
        return rigs, equipment, products
