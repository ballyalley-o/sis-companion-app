"""Reference photos describe the registered kit, separately from loan condition evidence."""
from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field, field_validator


def reference_paths(equipment):
    return equipment.get("reference_photos") or ([equipment["photo_path"]] if equipment.get("photo_path") else [])

class ReferencePhotoIn(BaseModel):
    paths: list[str] = Field(default_factory=list, max_length=12)
    expected_paths: list[str] | None = None

    @field_validator("paths")
    @classmethod
    def valid_paths(cls, values):
        if any(not path or len(path) > 512 for path in values) or len(set(values)) != len(values):
            raise ValueError("Choose up to 12 unique uploaded photos")
        return values

async def validate_reference_photos(db, paths, user, existing=()):
    for path in paths:
        if path in existing:
            continue
        if not await db.files.find_one({"storage_path": path, "owner_id": user["id"], "is_deleted": False, "content_type": {"$regex": "^image/"}}):
            raise HTTPException(422, "Upload each reference photo before attaching it to equipment")


def register_reference_photos(api, db, roles, ensure_wh_access, audit, iso):
    @api.put("/equipment/{eid}/reference-photos")
    async def save_photos(eid: str, body: ReferencePhotoIn, user=Depends(roles("admin"))):
        equipment = await db.equipment.find_one({"id": eid, "archived": {"$ne": True}})
        if not equipment:
            raise HTTPException(404, "Equipment not found")
        ensure_wh_access(user, equipment["warehouse_id"])
        existing = reference_paths(equipment)
        if body.expected_paths is not None and existing != body.expected_paths:
            raise HTTPException(409, "Reference photos changed. Refresh before editing")
        await validate_reference_photos(db, body.paths, user, existing)
        result = await db.equipment.update_one({"id": eid, "archived": {"$ne": True}, "reference_photos": equipment.get("reference_photos"), "photo_path": equipment.get("photo_path")}, {"$set": {"reference_photos": body.paths, "photo_path": body.paths[0] if body.paths else None, "updated_at": iso()}})
        if not result.matched_count:
            raise HTTPException(409, "Reference photos changed. Refresh before editing")
        await audit(user, "equipment.reference_photos", "equipment", eid, {"before": existing, "after": body.paths})
        return {"reference_photos": body.paths}
