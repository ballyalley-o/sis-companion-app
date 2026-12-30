"""Observed used units are a subset of one product's physical bin balance."""
from fastapi import HTTPException
from pydantic import BaseModel, Field


class UsedCount(BaseModel):
    expected_qty: float = Field(gt=0, allow_inf_nan=False)
    used_qty: float = Field(ge=0, allow_inf_nan=False)
    revision: int = Field(ge=0)


def condition_fields(row):
    count = row.get("used_count") or {}
    used = count.get("quantity", 0)
    return {"used_qty": used if count.get("balance") == row["qty"] else 0,
            "used_review": bool(used and row["qty"] and count.get("balance") != row["qty"]),
            "used_revision": row.get("used_revision", 0)}


async def mark_used(db, pid, bid, body, user, ensure_access, audit, iso):
    location = await db.bins.find_one({"id": bid, "active": True})
    if not location:
        raise HTTPException(404, "Active bin not found")
    ensure_access(user, location["warehouse_id"])
    if body.used_qty > body.expected_qty:
        raise HTTPException(422, "Used quantity exceeds the bin balance")
    key = {"product_id": pid, "bin_id": bid, "warehouse_id": location["warehouse_id"],
           "qty": body.expected_qty, "removed": {"$ne": True},
           "used_revision": body.revision or {"$in": [None, 0]}}
    count = {"quantity": body.used_qty, "balance": body.expected_qty, "by": user["id"], "at": iso()}
    old = await db.stock.find_one_and_update(key, {"$set": {"used_count": count}, "$inc": {"used_revision": 1}})
    if not old:
        raise HTTPException(409, "Stock or condition changed. Refresh and review the bin.")
    await audit(user, "stock.condition", "product", pid, {"bin_id": bid, "warehouse_id": location["warehouse_id"],
        "before": old.get("used_count"), "after": count})
    return condition_fields({**old, "used_count": count, "used_revision": body.revision + 1})
