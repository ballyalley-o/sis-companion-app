"""Pure, read-only mapping of the asset compliance workbook."""
import re
from datetime import date, datetime
from openpyxl import load_workbook
from equipment_compliance import legion_code, name_code

def text(value):
    return "" if value is None or str(value).strip().casefold() in ("n/a", "na", "none") else str(value).strip()


def day(value):
    if not text(value):
        return ""
    if isinstance(value, (date, datetime)):
        return value.date().isoformat() if isinstance(value, datetime) else value.isoformat()
    return date.fromisoformat(text(value)).isoformat()


def read_asset(path, warehouse, overrides=None):
    overrides = overrides or {}
    book = load_workbook(path, read_only=True, data_only=True)
    rows, warnings, seen, codes = [], [], {}, set()
    for sheet in book:
        values = iter(sheet.values)
        headers = [text(v) for v in next(values)]
        if "Identifier" not in headers or "Plant and Equipment Type" not in headers:
            continue
        for number, values in enumerate(values, 2):
            raw = dict(zip(headers, values))
            identifier = text(raw.get("Identifier")).upper()
            if not identifier:
                continue
            if identifier in seen:
                warnings.append(f"{sheet.title}:{number}: duplicate {identifier}; authoritative register row retained")
                continue
            seen[identifier] = True
            name = text(raw.get("Plant and Equipment Type"))
            category = text(raw.get("Compliance")) or name
            # The workbook uses named rig models without 'rig' in the name.
            classification = "rig" if re.fullmatch(r"R\d+", identifier) else category + " " + name
            try:
                code = overrides.get(identifier) or legion_code(classification, identifier)
            except ValueError:
                code = identifier
                warnings.append(f"{identifier}: Legion code requires confirmation; original identifier retained")
            code = code or f"{name_code(name)}-{identifier}"
            if code in codes:
                raise ValueError(f"Duplicate generated Kit ID: {code}")
            codes.add(code)
            maintenance = text(raw.get("Maintenance Status")) or "Not recorded"
            if maintenance == "Fit for use - Due for service":
                maintenance = "Due for service - Fit for use"
            def source_date(column):
                try:
                    return day(raw.get(column))
                except ValueError:
                    warnings.append(f"{identifier}: {column} contains {text(raw.get(column))!r}; original value retained in source record")
                    return ""
            record = {"code": code, "legion_id": code if code.startswith("LGN") else "", "identifier": identifier,
                "name": name, "category": "Plant and equipment", "equipment_type": "Plant and equipment",
                "asset_kind": category, "make_model": " / ".join(v for v in [text(raw.get("Make")), text(raw.get("Model"))] if v),
                "serial_number": text(raw.get("Engine No,  VIN/Chassis #")),
                "registration_number": text(raw.get("Rego")), "registration_expiry": source_date("Rego Expiry"), "registration_expiry_note": text(raw.get("Rego Expiry")) if text(raw.get("Rego Expiry")).casefold() == "expired" else "",
                "last_serviced": source_date("Last Maintenance Date"), "next_service_date": source_date("Next Expected Maintenance Date"),
                "maintenance_status": maintenance, "asset_status": text(raw.get("Status")) or "Active",
                "warehouse_id": warehouse, "home_bin_id": None, "storage_location_text": "",
                "source_asset": {"sheet": sheet.title, "row": number, "values": {k: v.isoformat() if isinstance(v, (date, datetime)) else v for k, v in raw.items()}},
                "source_key": f"compliance:{identifier}", "rig_asset": classification == "rig"}
            rows.append(record)
    serials = {}
    for record in rows:
        if record["serial_number"]:
            serials.setdefault(record["serial_number"], []).append(record["identifier"])
    for identifiers in serials.values():
        if len(identifiers) > 1:
            warnings.append("Shared engine/VIN retained as separate assets: " + ", ".join(identifiers))
    return rows, warnings


