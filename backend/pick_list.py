from warehouse import WarehouseId
"""Personal printable worksheets. Saving never changes inventory or equipment loans."""
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

class PickLine(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=200)
    reference: str = Field(default="", max_length=100)
    unit: str = Field(default="ea", min_length=1, max_length=30)
    quantity: float | None = Field(default=None, gt=0, le=1000000, allow_inf_nan=False)
    note: str = Field(default="", max_length=300)

class PickTemplate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(default=0, ge=0)
    blank_rows: int = Field(default=6, ge=0, le=20)
    lines: list[PickLine] = Field(default_factory=list, max_length=100)

def register_pick_list(api, db, current_user, scope_wh):
    @api.get("/pick-list-template")
    async def get_template(warehouse_id: WarehouseId, user=Depends(current_user)):
        warehouse = scope_wh(user, warehouse_id)
        saved = await db.pick_list_templates.find_one({"_id": f"{user['id']}:{warehouse}"}, {"_id": 0})
        return saved or {"revision": 0, "lines": [], "customized": False, "blank_rows":6}

    @api.get("/pick-list-suggestions")
    async def suggestions(warehouse_id: WarehouseId, user=Depends(current_user)):
        warehouse=scope_wh(user,warehouse_id)
        rows=await db.stock_requests.aggregate([
            {"$match":{"warehouse_id":warehouse,"type":"take","status":"approved"}},
            {"$unwind":"$items"},
            {"$match":{"items.qty":{"$gt":0}}},
            {"$group":{"_id":{"product":"$items.product_id","request":"$id"}}},
            {"$group":{"_id":"$_id.product","uses":{"$sum":1}}},
            {"$sort":{"uses":-1,"_id":1}},
        ]).to_list(None)
        products={row['id']:row for row in await db.products.find({'id':{'$in':[row['_id'] for row in rows]},'archived':{'$ne':True}},{'_id':0,'id':1,'sku':1,'name':1,'unit':1}).to_list(None)}
        return [{**products[row['_id']],'uses':row['uses']} for row in rows if row['_id'] in products][:20]

    @api.put("/pick-list-template")
    async def save_template(body: PickTemplate, warehouse_id: WarehouseId, user=Depends(current_user)):
        warehouse = scope_wh(user, warehouse_id)
        key = f"{user['id']}:{warehouse}"
        # Establish a revision before CAS so simultaneous first saves cannot overwrite one another.
        from pymongo.errors import DuplicateKeyError
        try:
            await db.pick_list_templates.update_one({"_id": key}, {"$setOnInsert": {"revision": 0, "lines": [], "customized": False, "blank_rows":6}}, upsert=True)
        except DuplicateKeyError:
            pass
        result = await db.pick_list_templates.update_one({"_id": key, "revision": body.revision}, {"$set": {"lines": [line.model_dump() for line in body.lines], "customized": True, "blank_rows":body.blank_rows}, "$inc": {"revision": 1}})
        if not result.modified_count:
            raise HTTPException(409, "This pick list changed. Reload before saving")
        return {"revision": body.revision + 1, "lines": body.model_dump()["lines"], "customized": True, "blank_rows":body.blank_rows}
