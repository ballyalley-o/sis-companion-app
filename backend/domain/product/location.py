from warehouse import WarehouseId
"""Reasoned, replayable removal of one product/location allocation."""

import hashlib
import json
from typing import Literal
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError
from inventory_mode import INTERNAL


class LocationRemovalIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    warehouse_id: WarehouseId
    bin_id: str = Field(min_length=1)
    expected_quantity: int = Field(ge=0, le=100000000)
    reason: str = Field(min_length=3, max_length=500)
    client_ref: str = Field(min_length=8, max_length=100)


def visible_stock(rows):
    # Receiving/returns can legitimately replenish an allocation after removal.
    return [row for row in rows if not (row.get("removed") and row.get("qty", 0) == 0)]


class LocationRemoval:
    def __init__(self, db, ensure_wh_access, audit, iso):
        self.db, self.ensure_wh_access, self.audit, self.iso = db, ensure_wh_access, audit, iso

    async def remove(self, pid, body, user):
        if not INTERNAL:
            raise HTTPException(
                409, "Location removal is available in internal inventory mode only"
            )
        self.ensure_wh_access(user, body.warehouse_id)
        identity = hashlib.sha256(f"{user['id']}:{body.client_ref}".encode()).hexdigest()
        fingerprint = hashlib.sha256(
            json.dumps({"product_id": pid, **body.model_dump()}, sort_keys=True).encode()
        ).hexdigest()
        operation = await self.db.stock_location_removals.find_one({"_id": identity})
        if operation:
            if operation["fingerprint"] != fingerprint:
                raise HTTPException(
                    409,
                    "This removal already saved different details. Refresh before trying again.",
                )
            if operation["status"] == "complete":
                return {"ok": True, "removed_quantity": operation["quantity"]}
            if operation["status"] == "rejected":
                raise HTTPException(409, "Stock changed; refresh before removing the location")
        key = {"product_id": pid, "bin_id": body.bin_id, "warehouse_id": body.warehouse_id}
        stock = await self.db.stock.find_one(key)
        if not operation:
            product = await self.db.products.find_one({"id": pid, "archived": {"$ne": True}})
            location = await self.db.bins.find_one(
                {"id": body.bin_id, "warehouse_id": body.warehouse_id, "active": True}
            )
            if (
                not product
                or not location
                or not stock
                or (stock.get("removed") and stock.get("qty", 0) == 0)
            ):
                raise HTTPException(404, "This product is not assigned to that active bin")
            if stock["qty"] != body.expected_quantity:
                raise HTTPException(409, "Stock changed; refresh before removing the location")
            operation = {
                "_id": identity,
                "fingerprint": fingerprint,
                "status": "pending",
                **key,
                "quantity": stock["qty"],
                "reason": body.reason,
                "at": self.iso(),
                "user_id": user["id"],
                "user_name": user["name"],
                "sku": product["sku"],
                "product_name": product["name"],
                "bin_code": location["code"],
            }
            try:
                await self.db.stock_location_removals.insert_one(dict(operation))
            except DuplicateKeyError:
                operation = await self.db.stock_location_removals.find_one({"_id": identity})
                if operation["fingerprint"] != fingerprint:
                    raise HTTPException(
                        409,
                        "This removal already saved different details. Refresh before trying again.",
                    )
        # Keep a durable applied marker even if stock is replenished before a retry.
        if identity not in (stock or {}).get("location_removal_refs", []):
            conditions = {**key, "qty": operation["quantity"], "transfer_reserved": {"$in": [None, 0]}}
            if operation["quantity"] == 0:
                conditions["removed"] = {"$ne": True}
            result = await self.db.stock.update_one(
                conditions,
                {
                    "$set": {"qty": 0, "removed": True},
                    "$addToSet": {"location_removal_refs": identity},
                },
            )
            if not result.modified_count:
                stock = await self.db.stock.find_one(key)
                if identity not in (stock or {}).get("location_removal_refs", []):
                    await self.db.stock_location_removals.update_one(
                        {"_id": identity, "status": "pending"}, {"$set": {"status": "rejected"}}
                    )
                    raise HTTPException(409, "Stock changed; refresh before removing the location")
        marker = f"location-remove:{identity}"
        await self.db.movements.update_one(
            {"id": marker},
            {
                "$setOnInsert": {
                    "id": marker,
                    "at": operation["at"],
                    "type": "stock_location_removed",
                    **key,
                    "bin_code": operation["bin_code"],
                    "sku": operation["sku"],
                    "product_name": operation["product_name"],
                    "delta": -operation["quantity"],
                    "ref": {"type": "stock_location_removal", "id": identity},
                    "user_name": operation["user_name"],
                    "user_id": operation["user_id"],
                    "note": operation["reason"],
                }
            },
            upsert=True,
        )
        await self.audit(
            user,
            "stock.location_remove",
            "product",
            pid,
            {
                "bin_id": body.bin_id,
                "bin_code": operation["bin_code"],
                "before": operation["quantity"],
                "after": 0,
                "reason": operation["reason"],
                "operation_id": identity,
            },
        )
        await self.db.stock_location_removals.update_one(
            {"_id": identity}, {"$set": {"status": "complete"}}
        )
        return {"ok": True, "removed_quantity": operation["quantity"]}
