"""Equipment identity and maintenance indicators, separate from custody status."""
import re
from datetime import datetime
from zoneinfo import ZoneInfo

COMPLIANCE_FIELD = ("identifier", "registration_expiry", "next_service_date", "maintenance_status")
MAINTENANCE_STATUS = ["Fit for use", "Due for service - Fit for use", "Service overdue", "Deregistered", "Not recorded"]


def legion_code(category, identifier):
    kind = category.casefold()
    text = str(identifier).strip().upper()
    prefix = next((value for word, value in (("telehandler", "5"), ("vac", "4"), ("compressor", "3"), ("rod presenter", "2"), ("rig", "0"), ("vehicle", "1"), ("truck", "1")) if re.search(r"\b" + re.escape(word), kind)), None)
    if not prefix:
        return None
    digits = re.search(r"(\d+)$", text)
    if not digits:
        raise ValueError("A numeric asset identifier is required")
    number = int(digits[1])
    if prefix == "5" and re.fullmatch(r"V5\d{2}", text):
        number %= 100
    if number > 99:
        raise ValueError("Confirm the two-digit asset number before assigning a Legion ID")
    return f"LGN{prefix}{number:02d}"


def name_code(name):
    value = re.sub(r"[^A-Z0-9]+", "-", name.upper()).strip("-")[:80]
    if not value:
        raise ValueError("Enter an equipment name containing letters or numbers")
    return value


def compliance_indicator(equipment, today=None):
    today = today or datetime.now(ZoneInfo("Australia/Brisbane")).date().isoformat()
    status = equipment.get("maintenance_status", "")
    due = equipment.get("next_service_date", "")
    expiry = equipment.get("registration_expiry", "")
    from equipment_setup import equipment_profile
    profile = equipment_profile(equipment)
    return {"service_overdue": profile["track_service"] and ( "overdue" in status.casefold() or bool(due and due < today)),
            "registration_expired": profile["track_registration"] and (equipment.get("registration_expiry_note", "").casefold() == "expired" or bool(expiry and expiry < today))}
