"""Offer to archive an empty product allocation without editing its physical bin."""
async def empty_source_allocation(db, product_id, warehouse_id, bin_id):
    key = {"product_id": product_id, "warehouse_id": warehouse_id, "bin_id": bin_id}
    stock = await db.stock.find_one({**key, "qty": 0, "removed": {"$ne": True}})
    if not stock or stock.get("transfer_reserved", 0):
        return None
    location = await db.bins.find_one({"id": bin_id, "warehouse_id": warehouse_id, "active": True})
    if not location:
        return None
    return {**key, "bin_code": location["code"]}
