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
    lines: list[PickLine] = Field(default_factory=list, max_length=100)

def register_pick_list(api, db, current_user, scope_wh):
    @api.get("/pick-list-template")
    async def get_template(warehouse_id: WarehouseId, user=Depends(current_user)):
        warehouse = scope_wh(user, warehouse_id)
        saved = await db.pick_list_templates.find_one({"_id": f"{user['id']}:{warehouse}"}, {"_id": 0})
        return saved or {"revision": 0, "lines": [], "customized": False}

    @api.put("/pick-list-template")
    async def save_template(body: PickTemplate, warehouse_id: WarehouseId, user=Depends(current_user)):
        warehouse = scope_wh(user, warehouse_id)
        key = f"{user['id']}:{warehouse}"
        # Establish a revision before CAS so simultaneous first saves cannot overwrite one another.
        from pymongo.errors import DuplicateKeyError
        try:
            await db.pick_list_templates.update_one({"_id": key}, {"$setOnInsert": {"revision": 0, "lines": [], "customized": False}}, upsert=True)
        except DuplicateKeyError:
            pass
        result = await db.pick_list_templates.update_one({"_id": key, "revision": body.revision}, {"$set": {"lines": [line.model_dump() for line in body.lines], "customized": True}, "$inc": {"revision": 1}})
        if not result.modified_count:
            raise HTTPException(409, "This pick list changed. Reload before saving")
        return {"revision": body.revision + 1, "lines": body.model_dump()["lines"], "customized": True}
