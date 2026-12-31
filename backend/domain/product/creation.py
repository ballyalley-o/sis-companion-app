"""Replayable product creation and exactly-once opening balances."""

import hashlib
import json
from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError
from inventory_mode import INTERNAL
from .schema import OpeningIn, ProductIn
from .conflict import sku_conflict


class ProductCreation:
    def __init__(self, db, ensure_wh_access, audit, iso, nid):
        self.db, self.ensure_wh_access, self.audit, self.iso, self.nid = (
            db,
            ensure_wh_access,
            audit,
            iso,
            nid,
        )

    async def create(self, body, user):
        if not body.sku or not body.name or not body.unit:
            raise HTTPException(422, "SKU, name and unit cannot be blank")
        raw = body.model_dump(exclude={"client_ref", "opening_locations"})
        if not body.terms:
            raw.pop("terms", None)
        if body.opening_locations is not None:
            raw["opening_locations"] = [row.model_dump() for row in body.opening_locations]
        raw["sku"] = raw["sku"].upper()
        fingerprint = hashlib.sha256(json.dumps(raw, sort_keys=True).encode()).hexdigest()
        reference = f"{user['id']}:{body.client_ref}" if body.client_ref else None
        existing = (
            await self.db.products.find_one({"creation_ref": reference}, {"_id": 0})
            if reference
            else None
        )
        if existing and existing.get("archived"):
            raise HTTPException(
                409, "This product was archived; it cannot be recreated by retrying."
            )
        if existing and not body.terms:
            expanded = {**raw, "terms": []}
            if hashlib.sha256(json.dumps(expanded, sort_keys=True).encode()).hexdigest() == existing.get("creation_fingerprint"):
                fingerprint = existing["creation_fingerprint"]
        if existing and existing.get("creation_fingerprint") != fingerprint:
            raise HTTPException(
                409,
                "This creation request already saved different details. Refresh before adding another product.",
            )
        opening = body.opening_stock
        balances = (
            body.opening_locations
            if body.opening_locations is not None
            else ([opening] if opening else [])
        )
        if balances:
            if not INTERNAL:
                raise HTTPException(
                    409, "Starting stock is available in internal inventory mode only"
                )
            for balance in balances:
                self.ensure_wh_access(user, balance.warehouse_id)
                if (
                    not existing
                    and balance.quantity
                    and not await self.db.bins.find_one(
                        {"id": balance.bin_id, "warehouse_id": balance.warehouse_id, "active": True}
                    )
                ):
                    raise HTTPException(422, "Choose an active bin in the starting warehouse")
        doc = existing
        if not doc:
            doc = {
                "id": self.nid(),
                **{k: v for k, v in raw.items() if k not in {"opening_stock", "opening_locations"}},
                "created_at": self.iso(),
                "opening_stock": opening.model_dump() if opening else None,
                "opening_stock_state": (
                    "pending" if any(balance.quantity for balance in balances) else "complete"
                ),
            }
            if body.opening_locations is not None:
                doc["opening_locations"] = raw["opening_locations"]
            if reference:
                doc.update({"creation_ref": reference, "creation_fingerprint": fingerprint})
            if await self.db.products.find_one({"previous_skus":raw["sku"]}):
                raise HTTPException(409,"This SKU belongs to a previous label. Choose another SKU.")
            try:
                await self.db.products.insert_one(dict(doc))
            except DuplicateKeyError:
                doc = (
                    await self.db.products.find_one({"creation_ref": reference}, {"_id": 0})
                    if reference
                    else None
                )
                if not doc or doc.get("creation_fingerprint") != fingerprint:
                    conflict = await self.db.products.find_one({"sku": raw["sku"]})
                    raise HTTPException(409, sku_conflict(conflict) if conflict else "SKU already exists")
        if doc.get("opening_stock_state") == "pending":
            saved_balances = doc.get("opening_locations")
            for balance in saved_balances if saved_balances is not None else [doc["opening_stock"]]:
                if not balance["quantity"]:
                    continue
                marker = (
                    f"opening:{doc['id']}"
                    if saved_balances is None
                    else f"opening:{doc['id']}:{balance['warehouse_id']}:{balance['bin_id']}"
                )
                await self._apply_balance(doc, balance, user, marker)
            await self.db.products.update_one(
                {"id": doc["id"]}, {"$set": {"opening_stock_state": "complete"}}
            )
            doc["opening_stock_state"] = "complete"
        await self.audit(
            user,
            "product.create",
            "product",
            doc["id"],
            {
                "sku": doc["sku"],
                "starting_stock": doc.get("opening_stock"),
                **(
                    {"starting_locations": doc["opening_locations"]}
                    if doc.get("opening_locations") is not None
                    else {}
                ),
            },
        )
        return doc

    async def _apply_balance(self, doc, balance, user, marker):
        key = {
            "product_id": doc["id"],
            "bin_id": balance["bin_id"],
            "warehouse_id": balance["warehouse_id"],
        }
        try:
            await self.db.stock.update_one(
                {**key, "opening_ref": {"$ne": marker}},
                {
                    "$inc": {"qty": balance["quantity"]},
                    "$set": {"opening_ref": marker},
                    "$setOnInsert": {"id": self.nid()},
                },
                upsert=True,
            )
        except DuplicateKeyError:
            if not await self.db.stock.find_one({**key, "opening_ref": marker}):
                raise HTTPException(
                    409,
                    "Stock changed while creating the opening balance. Retry the same creation request.",
                )
        bin_ = await self.db.bins.find_one({"id": balance["bin_id"]})
        await self.db.movements.update_one(
            {"id": marker},
            {
                "$setOnInsert": {
                    "id": marker,
                    "at": doc["created_at"],
                    "type": "opening_balance",
                    **key,
                    "bin_code": (bin_ or {}).get("code", ""),
                    "sku": doc["sku"],
                    "product_name": doc["name"],
                    "delta": balance["quantity"],
                    "ref": {"type": "product", "id": doc["id"]},
                    "user_name": user["name"],
                    "note": "Starting stock recorded during product creation",
                }
            },
            upsert=True,
        )
