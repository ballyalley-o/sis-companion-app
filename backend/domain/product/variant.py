"""Resumable creation of related SKUs with independent opening balances."""

import hashlib
import json
from typing import Protocol
from fastapi import HTTPException
from inventory_mode import INTERNAL
from .creation import ProductCreation
from .schema import ProductIn, OpeningIn
from .repository import ProductVariantRepository


class ProductCreator(Protocol):
    async def create(self, body: ProductIn, user: dict) -> dict: ...


class ProductVariant:
    def __init__(
        self,
        db,
        ensure_wh_access,
        audit,
        iso,
        nid,
        repository=None,
        product_service: ProductCreator | None = None,
    ):
        self.repository = repository or ProductVariantRepository(db)
        self.ensure_wh_access = ensure_wh_access
        self.iso = iso
        self.product_service = product_service or ProductCreation(
            db, ensure_wh_access, audit, iso, nid
        )

    async def create(self, body, user):
        if not INTERNAL:
            raise HTTPException(409, "Variants are available in internal inventory mode only")
        self.ensure_wh_access(user, body.warehouse_id)
        key = f"{user['id']}:{body.client_ref}"
        fingerprint = hashlib.sha256(
            json.dumps(body.model_dump(), sort_keys=True).encode()
        ).hexdigest()
        existing = await self.repository.batch(key)
        if existing and existing["fingerprint"] != fingerprint:
            raise HTTPException(
                409,
                "This variant submission already saved different details. Retry with the original details or start a new group.",
            )
        if existing and existing.get("status") == "complete":
            products = await self.repository.group(existing["group_id"])
            if len(products) != len(body.variants):
                raise HTTPException(
                    409,
                    "A variant was archived. Start a new submission rather than retrying this completed group.",
                )
            return self.result(body, existing["group_id"], products)
        if any(row.quantity for row in body.variants) and not await self.repository.active_bin(
            body.bin_id, body.warehouse_id
        ):
            raise HTTPException(422, "Choose an active bin in the selected warehouse")

        # One query for all SKUs; per-row references still protect interrupted retries.
        existing_sku = await self.repository.existing_sku([row.sku for row in body.variants])
        for index, row in enumerate(body.variants):
            old = existing_sku.get(row.sku)
            reference = f"{user['id']}:{self.row_reference(body, index)}"
            if old and (old.get("creation_ref") != reference or old.get("archived")):
                raise HTTPException(
                    409, f"SKU {row.sku} already exists. No existing item was overwritten."
                )

        group_id = hashlib.sha256(key.encode()).hexdigest()
        saved = await self.repository.reserve(
            {
                "_id": key,
                "fingerprint": fingerprint,
                "group_id": group_id,
                "at": self.iso(),
                "status": "pending",
            }
        )
        if saved["fingerprint"] != fingerprint:
            raise HTTPException(
                409, "Variant submission changed. Refresh before creating another group."
            )
        products = []
        for index, row in enumerate(body.variants):
            request = ProductIn(
                sku=row.sku,
                name=f"{body.name} — {row.value}",
                description=body.description,
                unit=body.unit,
                reorder_level=body.reorder_level,
                client_ref=self.row_reference(body, index),
                opening_stock=OpeningIn(
                    warehouse_id=body.warehouse_id, bin_id=body.bin_id, quantity=row.quantity
                ),
            )
            product = await self.product_service.create(request, user)
            metadata = {
                "variant_group_id": group_id,
                "variant_group_name": body.name,
                "variant_option": body.option,
                "variant_value": row.value,
            }
            await self.repository.link(product["id"], metadata)
            products.append({**product, **metadata})
        await self.repository.complete(key)
        return self.result(body, group_id, products)

    @staticmethod
    def row_reference(body, index):
        return f"{body.client_ref}:variant:{index}"

    @staticmethod
    def result(body, group_id, products):
        return {"group_id": group_id, "name": body.name, "products": products}
