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
        self.audit = audit
        self.product_service = product_service or ProductCreation(
            db, ensure_wh_access, audit, iso, nid
        )

    async def create(self, body, user):
        if not INTERNAL:
            raise HTTPException(409, "Variants are available in internal inventory mode only")
        self.ensure_wh_access(user, body.warehouse_id)
        key = f"{user['id']}:{body.client_ref}"
        # Preserve retry hashes for submissions created before parent/row-bin support.
        payload = body.model_dump(exclude={"parent_product_id", "base_value"})
        if not body.terms:
            payload.pop("terms", None)
        if body.parent_product_id is not None:
            payload["parent_product_id"] = body.parent_product_id
        if body.base_value is not None:
            payload["base_value"] = body.base_value
        payload["variants"] = [row.model_dump(exclude_none=True) for row in body.variants]
        fingerprint = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
        existing = await self.repository.batch(key)
        if existing and not body.terms:
            # Empty optional terms and an omitted field represent the same request.
            expanded = {**payload, "terms": []}
            if hashlib.sha256(json.dumps(expanded, sort_keys=True).encode()).hexdigest() == existing["fingerprint"]:
                fingerprint = existing["fingerprint"]
        if existing and existing["fingerprint"] != fingerprint:
            raise HTTPException(
                409,
                "This variant submission already saved different details. Retry with the original details or start a new group.",
            )
        references = [
            f"{user['id']}:{self.row_reference(body, i)}" for i in range(len(body.variants))
        ]
        parent = None
        group_id = existing["group_id"] if existing else hashlib.sha256(key.encode()).hexdigest()
        group_name, option, unit = body.name, body.option, body.unit
        if body.parent_product_id:
            parent = await self.repository.product(body.parent_product_id)
            if not parent:
                raise HTTPException(404, "Parent product not found")
            for warehouse in await self.repository.parent_warehouses(parent["id"]):
                self.ensure_wh_access(user, warehouse)
            if parent.get("variant_group_id"):
                if existing and parent["variant_group_id"] != group_id:
                    raise HTTPException(409, "Parent variant group changed")
                group_id = parent["variant_group_id"]
                group_name = parent["variant_group_name"]
                option = parent["variant_option"]
                unit = parent["unit"]
                if (body.name, body.option, body.unit) != (group_name, option, unit):
                    raise HTTPException(409, "Keep the existing group name, option and unit")
                if body.base_value and body.base_value != parent.get("variant_value"):
                    raise HTTPException(409, "Parent variant value cannot change")
            else:
                if not body.base_value:
                    raise HTTPException(422, "A base value is required for the parent product")
                if body.unit != parent["unit"]:
                    raise HTTPException(409, "Keep the parent product unit")
        if existing and existing.get("status") == "complete":
            products = await self.repository.batch_products(references)
            if len(products) != len(body.variants):
                raise HTTPException(409, "A variant was archived. Start a new submission.")
            by_ref = {p["creation_ref"]: p for p in products}
            return self.result(body, group_id, [by_ref[r] for r in references])

        # Validate every selected location, including zero-stock rows, before writes.
        bins = {row.bin_id or body.bin_id for row in body.variants} - {None}
        for bin_id in bins:
            if not await self.repository.active_bin(bin_id, body.warehouse_id):
                raise HTTPException(422, "Choose an active bin in the selected warehouse")
        members = await self.repository.group(group_id)
        values = {p["variant_value"].casefold(): p for p in members}
        if parent and not parent.get("variant_group_id"):
            values[body.base_value.casefold()] = parent
        for index, row in enumerate(body.variants):
            member = values.get(row.value.casefold())
            if member and member.get("creation_ref") != references[index]:
                raise HTTPException(409, "Variant value already exists in this group")

        pending_count = sum(1 for row in members if row.get("creation_ref") not in references)
        parent_count = 1 if parent and not parent.get("variant_group_id") else 0
        if pending_count + parent_count + len(body.variants) > 200:
            raise HTTPException(422, "A variant group can contain up to 200 products")

        # One query for all SKUs; per-row references still protect interrupted retries.
        existing_sku = await self.repository.existing_sku([row.sku for row in body.variants])
        for index, row in enumerate(body.variants):
            old = existing_sku.get(row.sku)
            reference = f"{user['id']}:{self.row_reference(body, index)}"
            if old and (old.get("creation_ref") != reference or old.get("archived")):
                raise HTTPException(
                    409, f"SKU {row.sku} already exists. No existing item was overwritten."
                )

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
        if parent and not parent.get("variant_group_id"):
            metadata = {
                "variant_group_id": group_id,
                "variant_group_name": group_name,
                "variant_option": option,
                "variant_value": body.base_value,
                "variant_value_key": body.base_value.casefold(),
                "archived": False,
            }
            if not await self.repository.link_parent(parent["id"], metadata):
                raise HTTPException(409, "Parent changed while linking variants; retry")
        products = []
        for index, row in enumerate(body.variants):
            request = ProductIn(
                sku=row.sku,
                name=f"{body.name} — {row.value}",
                description=body.description,
                terms=body.terms,
                unit=body.unit,
                reorder_level=body.reorder_level,
                client_ref=self.row_reference(body, index),
                opening_stock=OpeningIn(
                    warehouse_id=body.warehouse_id,
                    bin_id=row.bin_id or body.bin_id,
                    quantity=row.quantity,
                ),
            )
            product = await self.product_service.create(request, user)
            metadata = {
                "variant_group_id": group_id,
                "variant_group_name": body.name,
                "variant_option": body.option,
                "variant_value": row.value,
                "variant_value_key": row.value.casefold(),
                "archived": False,
            }
            if not await self.repository.link(product["id"], metadata):
                raise HTTPException(409, "Product changed while linking variants; retry")
            products.append({**product, **metadata})
        await self.audit(
            user,
            "product.variant_add",
            "product",
            parent["id"] if parent else products[0]["id"],
            {
                "group_id": group_id,
                "option": option,
                "product_ids": [product["id"] for product in products],
            },
        )
        await self.repository.complete(key)
        return self.result(body, group_id, products)

    @staticmethod
    def row_reference(body, index):
        return f"{body.client_ref}:variant:{index}"

    @staticmethod
    def result(body, group_id, products):
        return {"group_id": group_id, "name": body.name, "products": products}
