"""Explicit SKU changes and reviewable, history-preserving conflict resolution."""

import hashlib
from typing import Literal
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError
from inventory_mode import INTERNAL
from domain.rig.consumable import has_consumable_balance


class ArchiveReplacementIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    expected_sku: str = Field(min_length=1, max_length=80)
    reason: str = Field(min_length=3, max_length=500)
    confirm: Literal[True]


class VariantLinkIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    other_product_id: str = Field(min_length=1)
    option: str = Field(min_length=1, max_length=40)
    group_name: str = Field(min_length=1, max_length=110)
    product_value: str = Field(min_length=1, max_length=80)
    other_value: str = Field(min_length=1, max_length=80)
    confirm: Literal[True]


def sku_conflict(product):
    return {
        "code": "sku_conflict",
        "message": f"SKU {product['sku']} already belongs to another product. Review the conflict before continuing.",
        "product": {
            key: product.get(key)
            for key in (
                "id",
                "sku",
                "name",
                "unit",
                "archived",
                "variant_group_id",
                "variant_group_name",
                "variant_option",
                "variant_value",
            )
        },
    }


async def archive_blocker(db, pid):
    if await db.stock.find_one({"product_id": pid, "qty": {"$ne": 0}}):
        return "Correct or remove remaining stock in every location before archiving this product."
    tool_rows = await db.stock.find({"product_id": pid, "rig_tool_holdings": {"$exists": True}}).to_list(None)
    if any(any(qty > 0 for qty in row.get("rig_tool_holdings", {}).values()) for row in tool_rows):
        return "Return all rig-held tools before archiving this product."
    if await has_consumable_balance(db,product_id=pid):
        return "Use or return current rig consumable balances before archiving this product."
    for collection, statuses, message in [
        (
            db.stock_requests,
            ["pending", "awaiting_purchase", "processing"],
            "Resolve open stock requests first.",
        ),
        (
            db.orders,
            ["processing", "ready", "on_hold", "waiting_for_stock"],
            "Complete or cancel active dispatch orders first.",
        ),
        (db.trips, ["pending", "approved", "prepared"], "Resolve upcoming trip allocations first."),
    ]:
        if await collection.find_one({"items.product_id": pid, "status": {"$in": statuses}}):
            return message
    return None


class ProductConflict:
    def __init__(self, db, audit, iso, ensure_wh_access=None):
        self.db, self.audit, self.iso = db, audit, iso
        self.ensure_wh_access = ensure_wh_access

    async def review(self, sku, user, exclude=None):
        product = await self.db.products.find_one(
            {"sku": sku.strip().upper(), **({"id": {"$ne": exclude}} if exclude else {})},
            {"_id": 0},
        )
        if not product:
            return {"conflict": None, "can_archive": False, "archive_blocker": None}
        blocker = (
            await archive_blocker(self.db, product["id"])
            if user["role"] == "admin"
            else "Only an administrator can archive an old product."
        )
        return {
            "conflict": sku_conflict(product)["product"],
            "can_archive": blocker is None,
            "archive_blocker": blocker,
        }

    async def archive(self, pid, body, user):
        if not INTERNAL:
            raise HTTPException(409, "SKU replacement is available in internal inventory mode only")
        product = await self.db.products.find_one({"id": pid})
        if not product:
            raise HTTPException(404, "Product not found")
        sku = body.expected_sku.upper()
        if product.get("archived") and product.get("replacement_sku") == sku:
            return {"ok": True, "history_preserved": True, "released_sku": sku}
        if product["sku"] != sku:
            raise HTTPException(409, "The old product's SKU changed. Review the conflict again.")
        blocker = await archive_blocker(self.db, pid)
        if blocker:
            raise HTTPException(409, blocker)
        # Release the unique SKU, preserving the old identity and historical snapshots.
        retired = "~ARCHIVED-" + hashlib.sha256(pid.encode()).hexdigest()[:40]
        changed = await self.db.products.update_one(
            {"id": pid, "sku": sku},
            {
                "$set": {
                    "sku": retired,
                    "replacement_sku": sku,
                    "original_sku": product.get("original_sku") or sku,
                    "archived": True,
                    "deleted_at": self.iso(),
                    "deleted_by": user["id"],
                    "deletion_reason": body.reason,
                }
            },
        )
        if not changed.modified_count:
            raise HTTPException(409, "Product changed; review the conflict again.")
        await self.audit(
            user,
            "product.archive_for_replacement",
            "product",
            pid,
            {"sku": sku, "reason": body.reason, "history_preserved": True},
        )
        return {"ok": True, "history_preserved": True, "released_sku": sku}

    async def link(self, pid, body, user):
        if not INTERNAL:
            raise HTTPException(409, "Variants are available in internal inventory mode only")
        if pid == body.other_product_id:
            raise HTTPException(422, "Choose two different products")
        records = await self.db.products.find(
            {"id": {"$in": [pid, body.other_product_id]}, "archived": {"$ne": True}}, {"_id": 0}
        ).to_list(2)
        by_id = {row["id"]: row for row in records}
        if len(by_id) != 2:
            raise HTTPException(404, "Both products must still be active")
        if self.ensure_wh_access:
            for warehouse in await self.db.stock.distinct(
                "warehouse_id", {"product_id": {"$in": list(by_id)}}
            ):
                self.ensure_wh_access(user, warehouse)
        first, other = by_id[pid], by_id[body.other_product_id]
        if first["sku"] == other["sku"] or first["unit"] != other["unit"]:
            raise HTTPException(422, "Variants need distinct SKUs and the same unit")
        groups = {row["variant_group_id"] for row in records if row.get("variant_group_id")}
        if len(groups) > 1:
            raise HTTPException(
                409,
                "These products already belong to different groups. Choose an ungrouped product.",
            )
        if body.product_value.casefold() == body.other_value.casefold():
            raise HTTPException(422, "Choose distinct variant values")
        group_id = next(
            iter(groups), hashlib.sha256(("linked:" + ":".join(sorted(by_id))).encode()).hexdigest()
        )
        canonical = next((row for row in records if row.get("variant_group_id")), None)
        option, name = (
            (canonical["variant_option"], canonical["variant_group_name"])
            if canonical
            else (body.option, body.group_name)
        )
        if canonical and (body.option != option or body.group_name != name):
            raise HTTPException(
                409, "Keep the existing group's name and option when adding a product"
            )
        values = {pid: body.product_value, body.other_product_id: body.other_value}
        members = await self.db.products.find(
            {"variant_group_id": group_id, "archived": {"$ne": True}}, {"_id": 0}
        ).to_list(201)
        if len({row["id"] for row in members} | set(by_id)) > 200:
            raise HTTPException(422, "A variant group can contain up to 200 products")
        used = {
            row.get("variant_value", "").casefold() for row in members if row["id"] not in by_id
        }
        for row in records:
            value = values[row["id"]]
            if value.casefold() in used or (
                row.get("variant_group_id") and row.get("variant_value") != value
            ):
                raise HTTPException(
                    409, "A variant value already exists or changed. Refresh the products."
                )
        # Metadata only: each SKU, stock balance and transaction identity stays intact.
        try:
            for row in records:
                values_for_row = {
                    "variant_group_id": group_id,
                    "variant_group_name": name,
                    "variant_option": option,
                    "variant_value": values[row["id"]],
                    "variant_value_key": values[row["id"]].casefold(),
                    "archived": False,
                }
                changed = await self.db.products.update_one(
                    {
                        "id": row["id"],
                        "archived": {"$ne": True},
                        "sku": row["sku"],
                        "variant_group_id": row.get("variant_group_id"),
                    },
                    {"$set": values_for_row},
                )
                if not changed.matched_count:
                    raise HTTPException(409, "Product group changed; refresh before linking again")
        except DuplicateKeyError:
            raise HTTPException(
                409, "That variant option was added by someone else. Refresh before retrying."
            )
        await self.audit(
            user,
            "product.variant_link",
            "product",
            pid,
            {
                "other_product_id": other["id"],
                "group_id": group_id,
                "skus_preserved": [first["sku"], other["sku"]],
            },
        )
        return {"ok": True, "group_id": group_id, "skus_preserved": True}
