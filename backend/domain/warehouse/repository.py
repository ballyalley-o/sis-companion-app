"""Mongo persistence and owner-scoped publication locking."""

from contextlib import asynccontextmanager
from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError
from .reference import DEFAULT_SECTIONS, SIS_CONTAINER_IDS


async def read_layout(db, warehouse):
    saved = await db.warehouse_layouts.find_one({"_id": warehouse}, {"_id": 0})
    presets = SIS_CONTAINER_IDS if warehouse == "QLD" else []
    if saved:
        return {**saved, "container_presets": presets}
    return {
        "container_presets": presets,
        "warehouse_id": warehouse,
        "title": f"{warehouse} warehouse",
        "revision": 0,
        "configured": False,
        "sections": [] if warehouse == "TOWNSVILLE" else DEFAULT_SECTIONS,
    }


class WarehouseRepository:
    def __init__(self, db):
        self.db = db

    async def read(self, warehouse):
        return await read_layout(self.db, warehouse)

    @asynccontextmanager
    async def lock(self, warehouse, owner, at):
        try:
            await self.db.warehouse_layout_locks.insert_one(
                {"_id": warehouse, "owner": owner, "at": at}
            )
        except DuplicateKeyError:
            raise HTTPException(409, "A layout save is in progress. Refresh before retrying.")
        try:
            yield
        finally:
            await self.db.warehouse_layout_locks.delete_one({"_id": warehouse, "owner": owner})

    async def bins(self, warehouse):
        return await self.db.bins.find({"warehouse_id": warehouse}, {"_id": 0}).to_list(10000)

    async def normalise(self, old, code):
        await self.db.bins.update_one(
            {"id": old["id"]}, {"$set": {"code": code}, "$addToSet": {"aliases": old["code"]}}
        )

    async def update_bin(self, identity, change):
        await self.db.bins.update_one({"id": identity}, {"$set": change})

    async def insert_bin(self, document):
        await self.db.bins.insert_one(document)

    async def publish(self, warehouse, document, history_id):
        await self.db.warehouse_layouts.replace_one(
            {"_id": warehouse}, {"_id": warehouse, **document}, upsert=True
        )
        await self.db.warehouse_layout_history.insert_one({"id": history_id, **document})
