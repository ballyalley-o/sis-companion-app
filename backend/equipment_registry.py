"""Editable equipment registry fields and administrator-managed choice options."""
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError
from inventory_workbook import equipment_status

DEFAULT_OPTION = {
    "type": ["Satellite communications", "Air compressor", "Cable reel"],
    "status": ["Available", "Reserved", "Signed out", "Overdue", "In transit", "Needs inspection", "Retired"],
}

class OptionIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=80)

class RegistryIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=160)
    serial_number: str = Field(default="", max_length=100)
    equipment_type: str = Field(min_length=1, max_length=80)
    make_model: str = Field(default="", max_length=160)
    warehouse_id: Literal["QLD", "NSW"]
    home_bin_id: str | None = None
    registry_status: str = Field(min_length=1, max_length=80)


def register_equipment_registry(api, db, current_user, roles, audit, iso, nid):
    async def option_list(kind):
        values = list(DEFAULT_OPTION[kind])
        for row in await db.equipment_options.find({"kind": kind}, {"_id": 0}).to_list(500):
            values.append(row["name"])
        # Preserve existing categories/status labels as selectable legacy choices.
        for row in await db.equipment.find({}, {"category": 1, "equipment_type": 1, "registry_status": 1}).to_list(5000):
            value = (row.get("equipment_type") or row.get("category")) if kind == "type" else row.get("registry_status")
            if value:
                values.append(value)
        unique = {}
        for value in values:
            unique.setdefault(value.casefold(), value)
        return list(unique.values())

    @api.get("/equipment-option")
    async def options(user=Depends(current_user)):
        return {kind: await option_list(kind) for kind in DEFAULT_OPTION}

    @api.post("/equipment-option/{kind}")
    async def add_option(kind: Literal["type", "status"], body: OptionIn, user=Depends(roles("admin"))):
        existing = next((name for name in await option_list(kind) if name.casefold() == body.name.casefold()), None)
        if existing:
            return {"name": existing}
        key = f"{kind}:{body.name.casefold()}"
        try:
            await db.equipment_options.update_one({"_id": key}, {"$setOnInsert": {"kind": kind, "name": body.name, "created_by": user["id"], "created_at": iso()}}, upsert=True)
        except DuplicateKeyError:
            pass
        row = await db.equipment_options.find_one({"_id": key})
        await audit(user, "equipment.option_add", "equipment_option", key, {"kind": kind, "name": row["name"]})
        return {"name": row["name"]}

    @api.patch("/equipment/{eid}/registry")
    async def edit_registry(eid: str, body: RegistryIn, user=Depends(roles("admin"))):
        equipment = await db.equipment.find_one({"id": eid, "archived": {"$ne": True}})
        if not equipment:
            raise HTTPException(404, "Equipment not found")
        types = await option_list("type")
        statuses = await option_list("status")
        if body.equipment_type not in types or body.registry_status not in statuses:
            raise HTTPException(422, "Choose an existing option, or add it first")
        if body.home_bin_id and not await db.bins.find_one({"id": body.home_bin_id, "warehouse_id": body.warehouse_id, "active": True}):
            raise HTTPException(422, "Storage location must be an active bin in the home warehouse")
        loan = await db.equipment_loans.find_one({"id": equipment["current_loan_id"]}) if equipment.get("current_loan_id") else None
        active_loan = equipment.get("status") == "checked_out" or equipment.get("current_loan_id")
        if active_loan:
            expected_status = equipment_status(equipment, loan, iso())
            if body.registry_status != expected_status or body.warehouse_id != equipment.get("warehouse_id") or body.home_bin_id != equipment.get("home_bin_id"):
                raise HTTPException(409, "Return the kit before changing its loan status, home base or storage location")
        elif body.registry_status in ("Signed out", "Overdue"):
            raise HTTPException(422, "Sign out the kit with a collector signature; these statuses are automatic")
        changes = {"name": body.name, "serial_number": body.serial_number or None, "equipment_type": body.equipment_type, "category": body.equipment_type, "make_model": body.make_model, "warehouse_id": body.warehouse_id, "home_bin_id": body.home_bin_id, "updated_at": iso()}
        if not active_loan:
            changes.update({"registry_status": body.registry_status, "status": "available" if body.registry_status == "Available" else "maintenance"})
        result = await db.equipment.update_one({"id": eid, "status": equipment.get("status"), "current_loan_id": equipment.get("current_loan_id")}, {"$set": changes})
        if not result.matched_count:
            raise HTTPException(409, "Equipment changed; refresh before saving")
        await audit(user, "equipment.registry_update", "equipment", eid, {"fields": list(changes)})
        return {"ok": True}
