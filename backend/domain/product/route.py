"""Product detail and creation endpoints with injected stock and access services."""

from fastapi import Depends, HTTPException, Query
from fastapi.responses import JSONResponse
from .sku import generate_sku
from .schema import ProductIn
from .creation import ProductCreation
from .variant import ProductVariant
from .variant_schema import VariantGroupIn
from .conflict import ProductConflict, ArchiveReplacementIn, VariantLinkIn


def register_product_routes(
    api, db, current_user, roles, product_with_stock, ensure_wh_access, audit, iso, nid
):
    conflict = ProductConflict(db, audit, iso, ensure_wh_access)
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
            .to_list(200)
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

    @api.get("/product-sku/generate")
    async def suggest_sku(name: str = Query(min_length=1, max_length=200), variant: str = Query(default='', max_length=200), user=Depends(current_user)):
        # Also used by authenticated manual-order entry, which creates no stock.
        return JSONResponse(await generate_sku(db, name, variant), headers={"Cache-Control": "no-store"})

    @api.get("/product-sku")
    async def review_sku(
        sku: str, exclude_product_id: str | None = None, user=Depends(roles("admin", "manager"))
    ):
        return await conflict.review(sku, user, exclude_product_id)

    @api.post("/products/{pid}/archive-for-replacement")
    async def archive_sku(pid: str, body: ArchiveReplacementIn, user=Depends(roles("admin"))):
        return await conflict.archive(pid, body, user)

    @api.post("/products/{pid}/variant-link")
    async def link_variant(pid: str, body: VariantLinkIn, user=Depends(roles("admin", "manager"))):
        return await conflict.link(pid, body, user)
