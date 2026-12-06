"""Product detail and creation endpoints with injected stock and access services."""

from fastapi import Depends, HTTPException
from .schema import ProductIn
from .creation import ProductCreation
from .variant import ProductVariant
from .variant_schema import VariantGroupIn


def register_product_routes(
    api, db, current_user, roles, product_with_stock, ensure_wh_access, audit, iso, nid
):
    creation = ProductCreation(db, ensure_wh_access, audit, iso, nid)
    variant = ProductVariant(db, ensure_wh_access, audit, iso, nid, product_service=creation)

    @api.get("/products/{pid}")
    async def get_product(pid: str, user=Depends(current_user)):
        p = await db.products.find_one({"id": pid, "archived": {"$ne": True}}, {"_id": 0})
        if not p:
            raise HTTPException(404, "Product not found")
        result = await product_with_stock(p)
        result["variants"] = (
            await db.products.find(
                {"variant_group_id": p["variant_group_id"], "archived": {"$ne": True}},
                {"_id": 0, "id": 1, "sku": 1, "name": 1, "variant_value": 1},
            )
            .sort("sku", 1)
            .to_list(30)
            if p.get("variant_group_id")
            else []
        )
        return result

    @api.post("/product-variant")
    async def create_product_variant(body: VariantGroupIn, user=Depends(roles("admin", "manager"))):
        return await variant.create(body, user)

    @api.post("/products")
    async def create_product(body: ProductIn, user=Depends(roles("admin", "manager"))):
        return await creation.create(body, user)
