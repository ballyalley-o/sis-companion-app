from catalogue_choice import register_choices
from warehouse import WarehouseId
"""Editable equipment registry fields and administrator-managed choice options."""
from datetime import date
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from pymongo.errors import DuplicateKeyError
from inventory_workbook import equipment_status
from equipment_setup import validate_kit_links, KitContent, preview_serial, resolve_serial
from equipment_compliance import COMPLIANCE_FIELD, MAINTENANCE_STATUS

DEFAULT_OPTION = {
    "asset_status": ["Active", "Inactive"],
    "maintenance": MAINTENANCE_STATUS,
    "type": ["Plant and equipment", "Satellite communications", "Air compressor", "Cable reel"],
    "status": ["Available", "Reserved", "Signed out", "Overdue", "In transit", "Needs inspection", "Retired"],
}

class OptionIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=80)

class RegistryField(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kit_items: list[KitContent] | None = Field(default=None, max_length=100)
    track_registration: bool | None = None
    track_service: bool | None = None
    generate_serial: bool = False
    serial_reference_token: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def kit_definition(self):
        if self.kit_items is not None:
            names = [item.name for item in self.kit_items]
            if len({name.casefold() for name in names}) != len(names):
                raise ValueError("Use unique kit item names")
            self.kit_contents = names
        return self

    nickname: str = Field(default="", max_length=80)
    nicknames: list[str] | None = Field(default=None, max_length=20)

    @field_validator("nicknames")
    @classmethod
    def clean_nicknames(cls, values):
        if values is None:
            return None
        result=[]
        for value in values:
            value=value.strip()
            if not value or len(value)>80:
                raise ValueError("Use nicknames between 1 and 80 characters")
            if value.casefold() not in {item.casefold() for item in result}:
                result.append(value)
        return result

    identifier: str = Field(default="", max_length=100)
    registration_expiry: str = Field(default="", max_length=10)
    next_service_date: str = Field(default="", max_length=10)
    maintenance_status: str = Field(default="", max_length=80)
    legion_id: str = Field(default="", max_length=100)
    registration_number: str = Field(default="", max_length=100)
    storage_location_text: str = Field(default="", max_length=200)
    last_serviced: str = Field(default="", max_length=10)
    kit_contents: list[str] | None = Field(default=None, max_length=100)
    asset_status: str = Field(default="Active", min_length=1, max_length=80)

    @field_validator("kit_contents")
    @classmethod
    def contents(cls, value):
        if value is None:
            return None
        cleaned = [name.strip() for name in value]
        if any(not name or len(name) > 160 for name in cleaned) or len({name.casefold() for name in cleaned}) != len(cleaned):
            raise ValueError("Use unique kit item names of 1–160 characters")
        return cleaned

    @field_validator("asset_status")
    @classmethod
    def equipment_status_name(cls, value):
        if value is None:
            return value
        return {"active": "Active", "inactive": "Inactive"}.get(value.casefold(), value)

    @field_validator("last_serviced", "registration_expiry", "next_service_date")
    @classmethod
    def service_date(cls, value):
        if value:
            return date.fromisoformat(value).isoformat()
        return ""


class RegistryIn(RegistryField):
    confirmed_detach: list[str] = Field(default_factory=list, max_length=100)
    confirmed_attachment_loan: str | None = None
    code_reason: str = Field(default="",max_length=240)
    code: str | None = Field(default=None, min_length=1, max_length=100)
    expected_code: str | None = Field(default=None, max_length=100)
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=160)
    serial_number: str = Field(default="", max_length=100)
    equipment_type: str = Field(min_length=1, max_length=80)
    make_model: str = Field(default="", max_length=160)
    warehouse_id: WarehouseId
    home_bin_id: str | None = None
    registry_status: str = Field(min_length=1, max_length=80)
    asset_status: str | None = Field(default=None, min_length=1, max_length=80)


def register_equipment_registry(api, db, current_user, roles, audit, iso, nid, serial_secret=""):
    @api.post("/equipment/serial-reference")
    async def serial_reference(user=Depends(roles("admin", "manager"))):
        if not serial_secret:
            raise HTTPException(503, "Serial previews are not configured")
        return preview_serial(user["id"], serial_secret)

    async def option_list(kind):
        values = list(DEFAULT_OPTION[kind])
        for row in await db.equipment_options.find({"kind": kind}, {"_id": 0}).to_list(500):
            if row.get("deleted"):
                values = [v for v in values if v.casefold() != row["name"].casefold()]
            else:
                values.append(row["name"])
        # Preserve existing categories/status labels as selectable legacy choices.
        for row in await db.equipment.find({"archived": {"$ne": True}}, {"category": 1, "equipment_type": 1, "registry_status": 1, "asset_status": 1, "maintenance_status": 1}).to_list(5000):
            value = (row.get("equipment_type") or row.get("category")) if kind == "type" else row.get("maintenance_status" if kind == "maintenance" else "asset_status" if kind == "asset_status" else "registry_status")
            if value:
                values.append(value)
        unique = {}
        for value in values:
            unique.setdefault(value.casefold(), value)
        return list(unique.values())

    register_choices(api, db, current_user, roles, audit, iso, option_list)

    @api.get("/equipment-option")
    async def options(user=Depends(current_user)):
        return {kind: await option_list(kind) for kind in DEFAULT_OPTION}

    @api.post("/equipment-option/{kind}")
    async def add_option(kind: Literal["type", "status", "asset_status", "maintenance"], body: OptionIn, user=Depends(roles("admin"))):
        existing = next((name for name in await option_list(kind) if name.casefold() == body.name.casefold()), None)
        if existing:
            return {"name": existing}
        key = f"{kind}:{body.name.casefold()}"
        try:
            await db.equipment_options.update_one({"_id": key}, {"$set": {"deleted": False}, "$setOnInsert": {"kind": kind, "name": body.name, "created_by": user["id"], "created_at": iso()}}, upsert=True)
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
        if equipment.get("stock_operation_id"):
            raise HTTPException(409, "Finish the pending stock sign-out before editing equipment")
        serial = resolve_serial(body.generate_serial, body.serial_number, body.serial_reference_token, user["id"], serial_secret)
        code = body.code.upper() if body.code is not None else equipment["code"]
        legion = body.legion_id if "legion_id" in body.model_fields_set else equipment.get("legion_id","")
        if code != equipment["code"] or legion != equipment.get("legion_id",""):
            from domain.asset_code import check, confirm_legion
            if legion == equipment.get("legion_id"):
                legion = code
            await check(db,code,legion=legion)
            confirm_legion(code,body.equipment_type,body.name,body.identifier)
            body.legion_id = code
        if code != equipment["code"]:
            if not body.code_reason:
                raise HTTPException(422,"Enter a reason for changing the Kit ID")
            if body.expected_code != equipment["code"]:
                raise HTTPException(409, "Kit ID changed; refresh before saving")
            conflict = await db.equipment.find_one({"code": code})
            if conflict and conflict["id"] != eid:
                raise HTTPException(409, "This Kit ID is already used by another equipment record")
        types = await option_list("type")
        statuses = await option_list("status")
        derived_attachment = (body.registry_status == "Attached" and equipment.get("current_loan_id")
                              and (equipment.get("attached_to") or {}).get("removable"))
        if body.equipment_type not in types or (body.registry_status not in statuses and not derived_attachment):
            raise HTTPException(422, "Choose an existing option, or add it first")
        if body.maintenance_status and body.maintenance_status not in await option_list("maintenance"):
            raise HTTPException(422, "Choose a maintenance status, or add it first")
        if body.asset_status is not None and body.asset_status not in await option_list("asset_status"):
            raise HTTPException(422, "Choose an equipment status, or add it first")
        if body.home_bin_id and not await db.bins.find_one({"id": body.home_bin_id, "warehouse_id": body.warehouse_id, "active": True}):
            raise HTTPException(422, "Storage location must be an active bin in the home warehouse")
        loan = await db.equipment_loans.find_one({"id": equipment["current_loan_id"]}) if equipment.get("current_loan_id") else None
        active_loan = equipment.get("status") == "checked_out" or equipment.get("current_loan_id")
        if active_loan:
            expected_status = equipment_status(equipment, loan, iso())
            if body.registry_status != expected_status or body.warehouse_id != equipment.get("warehouse_id") or body.home_bin_id != equipment.get("home_bin_id") or ("storage_location_text" in body.model_fields_set and body.storage_location_text != equipment.get("storage_location_text", "")) or (body.asset_status is not None and body.asset_status != equipment.get("asset_status", "Active")):
                raise HTTPException(409, "Return the kit before changing its loan status, home base or storage location")
        elif body.registry_status in ("Signed out", "Overdue"):
            raise HTTPException(422, "Sign out the kit with a collector signature; these statuses are automatic")
        changes = {"code": code, "name": body.name, "serial_number": body.serial_number or None, "equipment_type": body.equipment_type, "category": body.equipment_type, "make_model": body.make_model, "warehouse_id": body.warehouse_id, "home_bin_id": body.home_bin_id, "updated_at": iso()}
        changes.update({key: getattr(body, key) for key in ("nickname", "legion_id", "registration_number", "storage_location_text", "last_serviced", *COMPLIANCE_FIELD) if key in body.model_fields_set})
        if body.nicknames is not None:
            changes.update(nicknames=body.nicknames, nickname=body.nicknames[0] if body.nicknames else "")
        elif "nickname" in body.model_fields_set:
            previous_names=equipment.get("nicknames")
            if previous_names is not None:
                remaining=[value for value in previous_names if value.casefold() != (equipment.get("nickname") or "").casefold() and value.casefold() != body.nickname.casefold()]
                names=([body.nickname] if body.nickname else [])+remaining
                changes.update(nicknames=names,nickname=names[0] if names else "")
        if body.kit_items is not None:
            await validate_kit_links(db, body.kit_items, body.warehouse_id, eid)
            previous = {item["name"].casefold(): item for item in equipment.get("kit_items") or []}
            changes["kit_items"] = []
            for item in body.kit_items:
                record = item.record()
                if not {"quantity_mode", "measurement_value", "measurement_unit"} & item.model_fields_set:
                    record.update({key: value for key, value in previous.get(item.name.casefold(), {}).items() if key in ("quantity_mode", "measurement_value", "measurement_unit")})
                changes["kit_items"].append(record)
        for field in ("track_registration", "track_service"):
            if getattr(body, field) is not None:
                changes[field] = getattr(body, field)
        if body.generate_serial:
            changes.update(serial_number=serial, serial_source="internal")
        elif body.serial_number != (equipment.get("serial_number") or ""):
            changes["serial_source"] = "manual"
        if "registration_expiry" in body.model_fields_set and body.registration_expiry:
            changes["registration_expiry_note"] = ""
        if body.kit_contents is not None:
            changes["kit_contents"] = body.kit_contents
            if body.kit_items is None and equipment.get("kit_items") is not None:
                existing = {item["name"].casefold(): item for item in equipment["kit_items"]}
                changes["kit_items"] = [{**existing.get(name.casefold(), {"quantity": 1}), "name": name} for name in body.kit_contents]
        if "kit_items" in changes and changes["kit_items"] != equipment.get("kit_items"):
            changes["kit_updated_at"] = iso()
        if body.asset_status is not None:
            changes["asset_status"] = body.asset_status
        asset_status = changes.get("asset_status", equipment.get("asset_status", "Active"))
        if not active_loan:
            changes.update({"registry_status": body.registry_status, "status": "available" if body.registry_status == "Available" and asset_status == "Active" else "maintenance"})
        version=equipment.get("registry_version",0)
        version_guard={"registry_version":version} if version else {"$or":[{"registry_version":0},{"registry_version":{"$exists":False}}]}
        from equipment_events import registry_event
        changed={key:value for key,value in changes.items() if key not in ('updated_at','kit_updated_at') and value!=equipment.get(key)}
        event=await registry_event(db,{**equipment,**changes},'Registry updated',user,changes['updated_at'],before={key:equipment.get(key) for key in changed},after=changed,reason='Updated: '+', '.join(changed)) if changed else None
        try:
            from equipment_attachment import attached_ids, save_links
            if attached_ids(equipment) - attached_ids({**equipment, **changes}) != set(body.confirmed_detach):
                raise HTTPException(409, "Refresh and confirm the equipment being detached")
            async def persist(**options):
                return await db.equipment.update_one({"archived":{"$ne":True}, "stock_operation_id": None, "id": eid, "code": equipment["code"], "status": equipment.get("status"), "current_loan_id": equipment.get("current_loan_id"), **version_guard}, {"$set": changes, **({"$addToSet":{"previous_codes":equipment["code"]}} if code != equipment["code"] else {}), "$inc":{"registry_version":1}, **({"$push":{"registry_events":event}} if event else {})}, **options)
            result = await save_links(db, equipment, {**equipment, **changes}, user, changes["updated_at"], persist, body.confirmed_attachment_loan)
        except DuplicateKeyError:
            raise HTTPException(409, "This Kit ID is already used by another equipment record")
        if not result.matched_count:
            raise HTTPException(409, "Equipment changed; refresh before saving")
        await audit(user, "equipment.registry_update", "equipment", eid, {"fields": list(changes), "code_reason":body.code_reason, "previous_code": equipment["code"], "code": code, **({"kit_before": equipment.get("kit_items") or equipment.get("kit_contents"), "kit_after": changes["kit_items"]} if "kit_items" in changes else {})})
        return {"ok": True}
