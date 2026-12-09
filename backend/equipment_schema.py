"""Shared Microsoft Lists registry column order for CSV and Excel exports."""
HEADER = ["Kit ID", "Legion ID", "Home Base", "Serial no.", "Equipment Type", "Make / Model", "Equipment Name", "Status", "Storage Location", "Registration no.", "Attachments", "Last Serviced"]


def registry_values(equipment, bins):
    count = max(equipment.get("csv_attachment_count", 0), len(equipment.get("reference_photos") or []) or int(bool(equipment.get("photo_path"))))
    return [equipment["code"], equipment.get("legion_id", ""), equipment.get("warehouse_id", ""), equipment.get("serial_number", ""), equipment.get("equipment_type") or equipment.get("category", ""), equipment.get("make_model", ""), equipment.get("name", ""), equipment.get("asset_status", "Active"), bins.get(equipment.get("home_bin_id"), {}).get("code") or equipment.get("storage_location_text", ""), equipment.get("registration_number", ""), count, equipment.get("last_serviced", "")]

TRACKER_HEADER = ["Kit ID", "Status", "Current holder", "Last confirmed location", "Due back", "Condition", "Missing items", "Latest Record no. (RN)", "Last confirmed at"]
HANDOVER_HEADER = ["Record no. (RN)", "Kit ID", "Action", "Event time", "Handed over by", "Received by", "Rig no.", "Destination", "Warehouse", "Due back", "Condition", "Accessory check", "Missing items or damage", "Photo reference", "Notes"]


def tracker_values(row):
    return [row.get(key, "") for key in ("code", "tracker_status", "current_holder", "last_confirmed_location_raw", "due_back", "condition", "missing_items", "latest_record_number", "last_confirmed_at")]


def handover_values(row):
    return [row.get(key, "") for key in ("record_number", "equipment_code", "action", "event_time", "handed_over_by", "received_by", "rig_number", "destination_raw", "warehouse_id", "due_back", "condition", "accessory_check", "missing_items_damage", "photo_reference", "notes")]
