"""Remove individual catalogue entries without discarding transaction evidence."""
from fastapi import Depends, HTTPException
from inventory_mode import INTERNAL
from domain.rig.consumable import has_consumable_balance
from pydantic import BaseModel
from typing import Literal

class ProductDeleteIn(BaseModel):
    confirm: Literal[True]



def register_delete_routes(api, db, roles, audit, iso):
    @api.delete("/products/{pid}")
    async def delete_product(pid: str, body: ProductDeleteIn, user=Depends(roles("admin"))):
        if not INTERNAL:
            raise HTTPException(409, "Catalogue deletion is available in internal mode only")
        product = await db.products.find_one({"id": pid, "archived": {"$ne": True}})
        if not product:
            raise HTTPException(404, "Product not found")
        if await db.stock.find_one({"product_id": pid, "qty": {"$gt": 0}}):
            raise HTTPException(409, "Record the removal or correction of remaining stock in every bin before deleting this product")
        holding_rows = await db.stock.find({"product_id": pid, "rig_tool_holdings": {"$exists": True}}).to_list(None)
        if any(any(qty > 0 for qty in row.get("rig_tool_holdings", {}).values()) for row in holding_rows):
            raise HTTPException(409, "Return all rig-held tools before deleting this product")
        if await has_consumable_balance(db,product_id=pid):
            raise HTTPException(409, "Use or return current rig consumable balances before deleting this product")
        if await db.stock_requests.find_one({"items.product_id": pid, "status": {"$in": ["pending", "awaiting_purchase", "processing"]}}):
            raise HTTPException(409, "Resolve this product's open stock requests before deleting it")
        if await db.orders.find_one({"items.product_id": pid, "status": {"$in": ["draft", "preparing", "processing", "ready", "on_hold", "waiting_for_stock"]}}):
            raise HTTPException(409, "Complete or cancel this product's active dispatch orders before deleting it")
        if await db.warehouse_transfers.find_one({"product_id": pid, "status": {"$in": ["draft", "preparing", "ready", "dispatching", "in_transit", "cancelling"]}}):
            raise HTTPException(409, "Complete or cancel this product's warehouse transfers before deleting it")
        if await db.trips.find_one({"items.product_id": pid, "status": {"$in": ["pending", "approved", "prepared"]}}):
            raise HTTPException(409, "Remove this product from upcoming trip allocations before deleting it")
        await db.products.update_one({"id": pid}, {"$set": {"archived": True, "deleted_at": iso(), "deleted_by": user["id"]}})
        await audit(user, "product.delete", "product", pid, {"sku": product["sku"], "history_preserved": True})
        return {"ok": True, "history_preserved": True}

    @api.delete("/equipment/{eid}")
    async def delete_equipment(eid: str, user=Depends(roles("admin"))):
        equipment = await db.equipment.find_one({"id": eid, "archived": {"$ne": True}})
        if not equipment:
            raise HTTPException(404, "Equipment not found")
        if equipment.get("attached_to") or any(r.get("permanent") for r in equipment.get("kit_items") or []):
            raise HTTPException(409, "Detach linked equipment before archiving")
        if equipment.get("stock_operation_id"):
            raise HTTPException(409, "Finish the pending stock sign-out before deleting equipment")
        if equipment.get("current_loan_id") or equipment.get("status") == "checked_out":
            raise HTTPException(409, "Return the equipment before deleting it")
        result = await db.equipment.update_one({"attached_to":None,"kit_items.permanent":{"$ne":True}, "kit_items.removable":{"$ne":True},"stock_operation_id": None, "id": eid, "status": {"$ne": "checked_out"}, "current_loan_id": None}, {"$set": {"archived": True, "deleted_at": iso(), "deleted_by": user["id"]}})
        if not result.matched_count:
            raise HTTPException(409, "Equipment changed; refresh before deleting")
        await audit(user, "equipment.delete", "equipment", eid, {"code": equipment["code"], "history_preserved": True})
        return {"ok": True, "history_preserved": True}
