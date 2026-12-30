"""Review live catalogue links before changing shared choices."""
import hashlib
import json
import re
from typing import Literal

from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

Kind = Literal["type", "identifier", "tool_category"]


class ChoiceChange(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=100)
    review: str
    action: Literal["reassign", "delete"]
    replacement: str = Field(default="", max_length=100)


def register_choices(api, db, current_user, roles, audit, iso, option_list):
    def source(kind):
        if kind == "tool_category":
            return db.tools, "category"
        return db.equipment, "equipment_type" if kind == "type" else "identifier"

    @api.get("/catalogue-choice/{kind}")
    async def choices(kind: Kind, user=Depends(current_user)):
        if kind == "type":
            return await option_list(kind)
        collection, field = source(kind)
        values = await collection.distinct(field, {"archived": {"$ne": True}})
        values += await db.equipment_options.distinct("name", {"kind": kind, "deleted": {"$ne": True}})
        return sorted({v.strip().casefold(): v.strip() for v in values if isinstance(v, str) and v.strip()}.values(), key=str.casefold)

    async def review(kind, name):
        collection, field = source(kind)
        pattern = re.compile(r"^\s*" + re.escape(name.strip()) + r"\s*$", re.I)
        match = {field: pattern}
        if kind == "type":
            match = {"$or": [match, {field: {"$in": [None, ""]}, "category": pattern}]}
        match["archived"] = {"$ne": True}
        rows = await collection.find(match, {"_id": 0, "id": 1, "code": 1, "name": 1}).sort("id", 1).to_list(None)
        token = hashlib.sha256(json.dumps([kind, name, rows], sort_keys=True).encode()).hexdigest()
        return match, rows, {"count": len(rows), "sample": rows[:5], "review": token}

    @api.get("/catalogue-choice/{kind}/impact")
    async def impact(kind: Kind, name: str, user=Depends(roles("admin"))):
        return (await review(kind, name))[2]

    @api.post("/catalogue-choice/{kind}/manage")
    async def manage(kind: Kind, body: ChoiceChange, user=Depends(roles("admin"))):
        match, rows, preview = await review(kind, body.name)
        if preview["review"] != body.review:
            raise HTTPException(409, "Affected records changed. Review the choice again.")
        names = {v.casefold(): v for v in await choices(kind, user)}
        key = body.name.casefold()
        if key not in names:
            raise HTTPException(404, "Choice no longer exists")
        deleting = body.action == "delete"
        if deleting and rows:
            raise HTTPException(409, "Reassign all affected records before deleting this choice")
        replacement = names.get(body.replacement.casefold(), body.replacement)
        if not deleting and (not rows or not replacement or replacement.casefold() == key
                             or (kind == "type" and replacement not in names.values())
                             or (kind != "identifier" and len(replacement) > 80)):
            raise HTTPException(422, "Choose a different valid replacement")
        option_id = f"{kind}:{key}"
        await db.equipment_options.update_one({"_id": option_id}, {"$set": {
            "kind": kind, "name": names[key], "deleted": deleting, "updated_at": iso(), "updated_by": user["id"]
        }}, upsert=True)
        ids = [row["id"] for row in rows]
        if not deleting:
            collection, field = source(kind)
            changes = {field: replacement, "updated_at": iso()}
            if kind == "type":
                changes["category"] = replacement
            match["id"] = {"$in": ids}
            result = await collection.update_many(match, {"$set": changes})
            if result.matched_count != len(ids):
                await audit(user, "catalogue.partial_reassign", "equipment_option", option_id,
                            {"reviewed": ids, "matched": result.matched_count, "replacement": replacement})
                raise HTTPException(409, "Some records changed during reassignment. Review remaining records.")
        await audit(user, "catalogue." + body.action, "equipment_option", option_id,
                    {"name": body.name, "replacement": replacement, "ids": ids})
        return {"count": len(ids)}
