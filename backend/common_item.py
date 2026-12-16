from warehouse import WarehouseId
"""Personal common-product shortcuts, isolated by user, warehouse and workflow."""
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field


class CommonItemIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    product_ids: list[str] | None = Field(default=None, max_length=20)


def preference_key(user, warehouse, kind):
    return f"{user['id']}:{warehouse}:{kind}"


async def preferred_products(db, user, warehouse, kind, with_stock):
    saved = await db.common_item_preferences.find_one({"_id": preference_key(user, warehouse, kind)})
    if saved is None:
        return None
    ids = saved["product_ids"]
    products = {row["id"]: row for row in await db.products.find({"id": {"$in": ids}, "archived": {"$ne": True}}, {"_id": 0}).to_list(20)}
    return [await with_stock(products[pid], warehouse) for pid in ids if pid in products]


def register_common_items(api, db, current_user, scope_wh, with_stock):
    @api.get("/common-item-preferences")
    async def get_preferences(warehouse_id: WarehouseId, kind: Literal["request", "receive"] = "request", user=Depends(current_user)):
        warehouse = scope_wh(user, warehouse_id)
        products = await preferred_products(db, user, warehouse, kind, with_stock)
        return {"customized": products is not None, "products": products or []}

    @api.put("/common-item-preferences")
    async def save_preferences(body: CommonItemIn, warehouse_id: WarehouseId, kind: Literal["request", "receive"] = "request", user=Depends(current_user)):
        warehouse = scope_wh(user, warehouse_id)
        key = preference_key(user, warehouse, kind)
        if body.product_ids is None:
            await db.common_item_preferences.delete_one({"_id": key})
        else:
            ids = list(dict.fromkeys(body.product_ids))
            if await db.products.count_documents({"id": {"$in": ids}, "archived": {"$ne": True}}) != len(ids):
                raise HTTPException(422, "A selected product no longer exists. Refresh and choose again")
            await db.common_item_preferences.update_one({"_id": key}, {"$set": {"product_ids": ids}}, upsert=True)
        return {"ok": True}
