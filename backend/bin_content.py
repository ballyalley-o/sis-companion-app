"""Recorded physical bin occupancy; home assignments alone are not contents."""


def stored_equipment_query(bin_ids):
    return {"home_bin_id": {"$in": bin_ids}, "archived": {"$ne": True}, "status": {"$in": ["available", "maintenance"]}, "current_loan_id": None, "registry_status": {"$ne": "In transit"}}


async def bin_content_counts(db, bins):
    ids = [b["id"] for b in bins]
    stock = await db.stock.aggregate([
        {"$match": {"bin_id": {"$in": ids}, "qty": {"$gt": 0}}},
        {"$lookup": {"from": "products", "localField": "product_id", "foreignField": "id", "as": "product"}},
        {"$unwind": "$product"}, {"$match": {"product.archived": {"$ne": True}}},
        {"$group": {"_id": "$bin_id", "count": {"$sum": 1}}},
    ]).to_list(len(ids) or 1)
    tool_rows = await db.tool_stock.aggregate([{"$match": {"bin_id": {"$in": ids}, "qty": {"$gt": 0}}}, {"$group": {"_id": "$bin_id", "count": {"$sum": 1}}}]).to_list(len(ids) or 1)
    tool_count = {row["_id"]: row["count"] for row in tool_rows}
    equipment = await db.equipment.aggregate([{"$match": stored_equipment_query(ids)}, {"$group": {"_id": "$home_bin_id", "count": {"$sum": 1}}}]).to_list(len(ids) or 1)
    pallets = await db.pallet_allocations.aggregate([{"$match": {"bin_id": {"$in": ids}, "status": "stored"}}, {"$group": {"_id": "$bin_id", "count": {"$sum": 1}}}]).to_list(len(ids) or 1)
    stock_count, equipment_count, pallet_count = ({row["_id"]: row["count"] for row in rows} for rows in (stock, equipment, pallets))
    return {b["id"]: {"tool_count": tool_count.get(b["id"], 0), "sku_count": stock_count.get(b["id"], 0), "equipment_count": equipment_count.get(b["id"], 0), "pallet_count": pallet_count.get(b["id"], 0), "content_count": tool_count.get(b["id"], 0) + stock_count.get(b["id"], 0) + equipment_count.get(b["id"], 0) + pallet_count.get(b["id"], 0)} for b in bins}
