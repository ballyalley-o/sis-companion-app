"""Optional equipment records and quantity-aware kit definitions."""
import re
from typing import Literal
import uuid
from datetime import datetime, timezone, timedelta
import jwt
import hashlib
import hmac
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

class KitMeasurement(BaseModel):
    quantity_mode: Literal["quantity", "measurement"] | None = None
    measurement_value: float | None = Field(default=None, gt=0, le=1000000, allow_inf_nan=False, strict=True)
    measurement_unit: Literal["m", "cm", "mm", "in", "ft"] | None = None

    @model_validator(mode="after")
    def measurement_pair(self):
        if self.quantity_mode == "measurement":
            if not self.measurement_unit or self.measurement_value is not None:
                raise ValueError("Measured contents need a unit and an amount, not length per piece")
            return self
        if (self.measurement_value is None) != (self.measurement_unit is None):
            raise ValueError("Enter both the length and its unit")
        return self

    def measurement_record(self):
        if self.quantity_mode == "measurement":
            return {"quantity_mode": "measurement", "measurement_unit": self.measurement_unit}
        return {"measurement_value": self.measurement_value, "measurement_unit": self.measurement_unit} if self.measurement_value is not None else {}


class KitContent(KitMeasurement):
    removable: Literal[True] | None = None
    permanent: Literal[True] | None = None
    register_state: Literal["present", "unchecked"] | None = None
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    tool_id: str | None = Field(default=None, min_length=1, max_length=100)
    equipment_id: str | None = Field(default=None, min_length=1, max_length=100)
    stock_product_id: str | None = Field(default=None, min_length=1, max_length=100)
    stock_sku: str = Field(default="", max_length=160)
    stock_bin_id: str | None = Field(default=None, max_length=100)
    stock_bin_code: str | None = Field(default=None, max_length=100)
    stock_unit: str | None = Field(default=None, max_length=80)
    stock_issued_quantity: float | None = Field(default=None, gt=0, le=1000000, allow_inf_nan=False)
    name: str = Field(min_length=1, max_length=160)
    quantity: float = Field(default=1, gt=0, le=1000000, strict=True, allow_inf_nan=False)
    missing_quantity: float = Field(default=0, ge=0, le=1000000, strict=True, allow_inf_nan=False)
    missing_note: str = Field(default="", max_length=1000)

    def record(self):
        return {**self.model_dump(include={"removable", "permanent", "tool_id", "equipment_id", "register_state"}, exclude_none=True), "name": self.name, "quantity": self.quantity, **({"stock_product_id": self.stock_product_id, "stock_sku": self.stock_sku, **{key: getattr(self,key) for key in ("stock_bin_id","stock_bin_code","stock_unit","stock_issued_quantity") if getattr(self,key) is not None}} if self.stock_product_id else {}), **self.measurement_record(), **({"missing_quantity": self.missing_quantity, "missing_note": self.missing_note} if self.missing_quantity else {})}

    @model_validator(mode="after")
    def shortage(self):
        if sum(bool(key) for key in (self.tool_id, self.equipment_id, self.stock_product_id)) > 1:
            raise ValueError("Choose one catalogue source per kit item")
        if self.removable and self.permanent:
            raise ValueError("Choose one attachment mode")
        if (self.permanent or self.removable) and (not self.equipment_id or self.missing_quantity):
            raise ValueError("Attach only equipment physically present")
        if self.equipment_id and (self.quantity != 1 or self.measurement_unit):
            raise ValueError("Each equipment ID represents one asset")
        if self.quantity_mode != "measurement" and (self.quantity > 10000 or not float(self.quantity).is_integer() or not float(self.missing_quantity).is_integer()):
            raise ValueError("Quantity must use whole pieces; choose Measurement for a measured amount")
        if self.missing_quantity > self.quantity:
            raise ValueError("Missing quantity cannot exceed the kit quantity")
        if self.missing_quantity and not self.missing_note.strip():
            raise ValueError("Explain which kit contents are missing")
        return self


async def validate_kit_links(db, items, warehouse, parent_id=None):
    """Check catalogue references without changing custody or inventory."""
    if not items:
        return
    for field, collection in (("tool_id", "tools"), ("equipment_id", "equipment")):
        ids = [getattr(item, field) for item in items if getattr(item, field)]
        if not ids:
            continue
        if len(set(ids)) != len(ids):
            raise HTTPException(422, "A catalogue item can only appear once in a kit")
        query = {"id": {"$in": ids}, "archived": {"$ne": True}}
        if field == "equipment_id":
            if parent_id in ids:
                raise HTTPException(422, "A kit cannot contain itself")
            query["warehouse_id"] = warehouse
        if await db[collection].count_documents(query) != len(ids):
            raise HTTPException(422, f"Check the selected {collection} in this warehouse before saving")


def internal_serial():
    return f"SIS-EQ-{datetime.now(timezone.utc).year}-{uuid.uuid4().hex[:12].upper()}"


def equipment_profile(equipment):
    text = " ".join(str(equipment.get(k) or "") for k in ("category", "equipment_type", "name"))
    registration = equipment.get("track_registration")
    service = equipment.get("track_service")
    return {
        "track_registration": bool(registration) if registration is not None else bool(equipment.get("registration_number") or equipment.get("registration_expiry") or re.search(r"\b(vehicle|truck|ute|trailer)\b", text, re.I)),
        "track_service": bool(service) if service is not None else bool(equipment.get("last_serviced") or equipment.get("next_service_date") or equipment.get("maintenance_status") or re.search(r"\b(vehicle|truck|rig|compressor|vacuum|telehandler)\b", text, re.I)),
    }


def configured_contents(equipment):
    return equipment.get("kit_items") if equipment.get("kit_items") is not None else equipment.get("kit_contents") or []


def serial_key(secret):
    return hmac.new(secret.encode(), b"equipment-serial-reference", hashlib.sha256).digest()


def preview_serial(user_id, secret):
    serial = internal_serial()
    token = jwt.encode({"sub": user_id, "kind": "equipment_serial", "serial_number": serial, "exp": datetime.now(timezone.utc) + timedelta(hours=2)}, serial_key(secret), algorithm="HS256")
    return {"serial_number": serial, "serial_reference_token": token}


def resolve_serial(generate, serial, token, user_id, secret):
    if not generate:
        return serial or None
    if token:
        try:
            value = jwt.decode(token, serial_key(secret), algorithms=["HS256"])
            if value.get("kind") != "equipment_serial" or value.get("sub") != user_id or value.get("serial_number") != serial:
                raise ValueError()
            return serial
        except (jwt.PyJWTError, ValueError):
            raise HTTPException(422, "Serial reference expired or changed; generate it again")
    if serial:
        raise HTTPException(422, "Clear the manufacturer serial before generating an internal reference")
    return internal_serial()


def kit_shortage(equipment, loan=None):
    missing = {item["name"].casefold(): float(item.get("missing_quantity") or 0) for item in equipment.get("kit_items") or []}
    returned = bool(loan and (loan.get("status") == "returned" or loan.get("return_at")))
    reviewed_after_return = bool(returned and equipment.get("kit_updated_at") and loan.get("return_at") and equipment["kit_updated_at"] >= loan["return_at"])
    if loan and not reviewed_after_return:
        snapshot = loan.get("return_kit_checklist") if loan.get("status") == "returned" or loan.get("return_at") else loan.get("checkout_kit_checklist")
        for item in snapshot or []:
            count = max(0, (item.get("expected_quantity") or 1) - (item.get("counted_quantity") if item.get("counted_quantity") is not None else (0 if item.get("status") == "missing" else item.get("expected_quantity") or 1)))
            missing[item["name"].casefold()] = max(missing.get(item["name"].casefold(), 0), count)
    result = {"kit_missing_total": sum(missing.values()), "kit_incomplete": any(missing.values())}
    highlights = []
    for item in equipment.get("kit_items") or []:
        state = item.get("register_state")
        if state:
            shortage = missing.get(item["name"].casefold(), 0)
            highlights.append({"name": item["name"], "state": "missing" if shortage else state,
                               "quantity": shortage or item.get("quantity", 1),
                               "unit": item.get("measurement_unit") if item.get("quantity_mode") == "measurement" else None})
    if highlights:
        result["kit_highlights"] = highlights
    return result
