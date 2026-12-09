"""Add a discovered product to an open count without changing inventory."""
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

class FoundItemIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    product_id: str
    bin_id: str
    counted: int = Field(ge=0, le=1000000)
    note: str = Field(default="", max_length=2000)


def register_count_extra(api, db, roles, ensure_wh_access, audit, iso, nid):
    @api.post("/counts/{cid}/found")
    async def add_found(cid: str, body: FoundItemIn, user=Depends(roles("manager", "admin"))):
        count = await db.counts.find_one({"id": cid}, {"_id": 0})
        if not count:
            raise HTTPException(404, "Count not found")
        ensure_wh_access(user, count["warehouse_id"])
        if count["status"] != "open":
            raise HTTPException(409, "Only open counts can record found items")
        allowed = count.get("bin_ids") or list({line["bin_id"] for line in count["lines"]})
        if count["type"] == "cycle" and body.bin_id not in allowed:
            raise HTTPException(422, "Choose a bin included in this cycle count")
        product = await db.products.find_one({"id": body.product_id, "archived": {"$ne": True}}, {"_id": 0})
        bin_ = await db.bins.find_one({"id": body.bin_id, "warehouse_id": count["warehouse_id"], "active": {"$ne": False}}, {"_id": 0})
        if not product or not bin_:
            raise HTTPException(422, "Choose an existing product and an active bin in this warehouse")
        stock = await db.stock.find_one({"product_id": body.product_id, "bin_id": body.bin_id, "warehouse_id": count["warehouse_id"]})
        line = {"id": nid(), "product_id": product["id"], "sku": product["sku"], "name": product["name"], "bin_id": bin_["id"], "bin_code": bin_["code"], "expected": (stock or {}).get("qty", 0), "counted": body.counted, "note": body.note, "found": True, "counted_by": user["name"], "counted_at": iso()}
        result = await db.counts.update_one({"id": cid, "status": "open", "lines": {"$not": {"$elemMatch": {"product_id": body.product_id, "bin_id": body.bin_id}}}}, {"$push": {"lines": line}})
        if not result.modified_count:
            raise HTTPException(409, "This product/bin is already listed, or the count is closed. Refresh and edit its existing line")
        await audit(user, "count.found_item", "count", cid, {"line_id": line["id"], "product_id": product["id"], "bin_id": bin_["id"]})
        return line
