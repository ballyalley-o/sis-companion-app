"""Unused SKU suggestions; saving still enforces the catalogue unique index."""
import secrets
from fastapi import HTTPException


async def generate_sku(db):
    for _ in range(10):
        sku = f"SIS-{secrets.token_hex(6).upper()}"
        # Include archived identities so suggestions never reuse a historical SKU.
        if not await db.products.find_one({"sku": sku}, {"_id": 1}):
            return {"sku": sku}
    raise HTTPException(503, "Could not generate an unused SKU. Please try again.")
