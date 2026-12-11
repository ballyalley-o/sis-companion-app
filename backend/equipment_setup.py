"""Optional equipment records and quantity-aware kit definitions."""
import re
import uuid
from datetime import datetime, timezone
from pydantic import BaseModel, ConfigDict, Field

class KitContent(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=160)
    quantity: int = Field(default=1, ge=1, le=10000, strict=True)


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
