"""Expiring ownership of one transfer command across API workers."""
import asyncio
from datetime import datetime, timedelta, timezone
from functools import wraps
import uuid
from fastapi import HTTPException
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError


def serialized(command):
    @wraps(command)
    async def run(self, identity, *args, **kwargs):
        owner = uuid.uuid4().hex
        for _ in range(100):
            now = datetime.now(timezone.utc)
            try:
                lock = await self.db.warehouse_transfer_locks.find_one_and_update(
                    {"_id": identity, "expires": {"$lte": now}},
                    {"$set": {"owner": owner, "expires": now + timedelta(minutes=5)}},
                    upsert=True, return_document=ReturnDocument.AFTER,
                )
                if lock:
                    break
            except DuplicateKeyError:
                pass
            await asyncio.sleep(0.03)
        else:
            raise HTTPException(409, "This transfer is being updated. Refresh and retry")
        try:
            return await command(self, identity, *args, **kwargs)
        finally:
            await self.db.warehouse_transfer_locks.delete_one({"_id": identity, "owner": owner})
    return run
