from warehouse import WarehouseId, WAREHOUSE_IDS
"""Validate the three-list relationships before importing historical tracking data."""
import csv
import hashlib
import io
import json
import re
import uuid
from datetime import datetime, timezone
from typing import Literal
from zoneinfo import ZoneInfo
from fastapi import Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from equipment_schema import HANDOVER_HEADER, TRACKER_HEADER, handover_values, tracker_values
from equipment_csv import csv_value, normalize_header
from equipment_handover import EquipmentHandover, location_label, reserve_record, tracker_row

ZONE = ZoneInfo("Australia/Brisbane")
LIMIT = 1000

class LinkedCsvIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    handover_csv: str = Field(min_length=1, max_length=2000000)
    tracker_csv: str = Field(min_length=1, max_length=2000000)
    resolutions: dict[str, Literal["returned", "keep_tracker"]] = Field(default_factory=dict)
    preview_hash: str | None = Field(default=None, min_length=64, max_length=64)


def source_date(raw):
    raw = raw.strip()
    if not raw:
        return ""
    for pattern in ("%m/%d/%Y %I:%M %p", "%m/%d/%Y %H:%M", "%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%dT%H:%M:%S.%f%z", "%m/%d/%Y", "%Y-%m-%d"):
        try:
            value = datetime.strptime(raw, pattern)
            if pattern in ("%m/%d/%Y", "%Y-%m-%d"):
                return value.date().isoformat()
            return (value if value.tzinfo else value.replace(tzinfo=ZONE)).isoformat()
        except ValueError:
            pass
    raise ValueError("Use the Microsoft export's MM/DD/YYYY dates (optionally with time), or ISO dates")


def newer_confirmation(previous, incoming):
    if len(previous) == 10 or len(incoming) == 10:
        return previous[:10] > incoming[:10]
    return datetime.fromisoformat(previous) > datetime.fromisoformat(incoming)


def number(raw):
    raw = raw.strip()
    if not raw.isdecimal() or not 1 <= int(raw) <= 99999999:
        raise ValueError("Record numbers must be positive digits; leading zeroes are retained")
    return str(int(raw)).zfill(4)


def read_table(text, headings):
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff"), newline=""), strict=True)
    if not reader.fieldnames or len(set(reader.fieldnames)) != len(headings) or {normalize_header(v) for v in reader.fieldnames} != {normalize_header(v) for v in headings}:
        raise ValueError("Expected columns: " + ", ".join(headings))
    names = {normalize_header(v): v for v in headings}
    rows = []
    for row in reader:
        if None in row or any(value is None for value in row.values()):
            raise ValueError(f"Line {reader.line_num}: cells do not match the header")
        if not any(value.strip() for value in row.values()):
            continue
        if len(rows) >= LIMIT:
            raise ValueError("Import at most 1,000 rows per file")
        def clean(value):
            value = value.strip()
            return value[1:] if len(value) > 1 and value[0] == "'" and value[1] in "=+-@\t\r" else value
        rows.append({names[normalize_header(key)]: clean(value) for key, value in row.items()})
    if not rows:
        raise ValueError("The file has no records")
    return rows


def csv_export(headings, values):
    stream = io.StringIO(newline="")
    writer = csv.writer(stream, quoting=csv.QUOTE_ALL, lineterminator="\r\n")
    writer.writerow(headings)
    for row in values:
        writer.writerow([csv_value(value) for value in row])
    return ("\ufeff" + stream.getvalue()).encode("utf-8")


class LinkedEquipmentImport:
    def __init__(self, db, audit, iso):
        self.db, self.audit, self.iso = db, audit, iso

    async def preview(self, body, user):
        try:
            logs = read_table(body.handover_csv, HANDOVER_HEADER)
            trackers = read_table(body.tracker_csv, TRACKER_HEADER)
        except (ValueError, csv.Error) as exc:
            raise HTTPException(422, str(exc))
        codes = sorted({row["Kit ID"].upper() for row in [*logs, *trackers]})
        equipment = {row["code"].upper(): row for row in await self.db.equipment.find({"code": {"$in": codes}, "archived": {"$ne": True}}, {"_id": 0}).to_list(2000)}
        errors, conflicts, events, snapshots, seen = [], [], [], [], set()
        for row in logs:
            code = row["Kit ID"].upper()
            try:
                kit = equipment.get(code)
                if not kit:
                    raise ValueError("Kit ID does not match an active Equipment Register record")
                rn = number(row["Record no. (RN)"])
                if rn in seen:
                    raise ValueError("Record number is repeated in this file")
                seen.add(rn)
                if row["Warehouse"].upper() not in WAREHOUSE_IDS:
                    raise ValueError("Warehouse must be QLD, NSW or TOWNSVILLE")
                when = source_date(row["Event time"])
                if not when or not row["Action"]:
                    raise ValueError("Action and Event time are required")
                identity = uuid.uuid5(uuid.NAMESPACE_URL, f"sis-equipment-handover:{rn}").hex
                event = {"id": identity, "record_number": rn, "equipment_id": kit["id"], "equipment_code": code, "equipment_name": kit["name"], "action": row["Action"], "event_time": when, "at": when, "handed_over_by": row["Handed over by"], "received_by": row["Received by"], "rig_number": row["Rig no."], "destination_raw": row["Destination"], "destination": location_label(row["Destination"]), "warehouse_id": row["Warehouse"].upper(), "due_back": source_date(row["Due back"]), "condition": row["Condition"], "accessory_check": row["Accessory check"], "missing_items_damage": row["Missing items or damage"], "photo_reference": row["Photo reference"], "notes": row["Notes"], "photos": [], "collector_signed": False, "source": "microsoft_lists_csv", "date_precision": "date" if len(when) == 10 else "datetime", "source_row": row}
                existing = await self.db.equipment_handovers.find_one({"record_number": rn}, {"_id": 0})
                reserved = await self.db.equipment_record_numbers.find_one({"_id": rn})
                if reserved and reserved.get("event_id") != identity:
                    raise ValueError("RN is already assigned to a different app record; it will not be overwritten")
                if existing and any(existing.get(key) != event[key] for key in ("equipment_id", "action", "event_time", "handed_over_by", "received_by", "rig_number", "destination_raw", "warehouse_id", "due_back", "condition", "accessory_check", "missing_items_damage", "photo_reference", "notes")):
                    raise ValueError("RN already exists with different contents; historical records cannot be overwritten")
                events.append({**event, "import_action": "skip" if existing else "create"})
            except ValueError as exc:
                errors.append({"kit_id": code, "record_number": row["Record no. (RN)"], "message": str(exc)})
        by_number = {event["record_number"]: event for event in events}
        tracker_codes = set()
        recent = await latest_loans(self.db, [kit["id"] for kit in equipment.values()])
        for row in trackers:
            code = row["Kit ID"].upper()
            try:
                kit = equipment.get(code)
                if not kit:
                    raise ValueError("Kit ID does not match the Equipment Register")
                if code in tracker_codes:
                    raise ValueError("Loan Tracker has multiple rows for this kit")
                tracker_codes.add(code)
                rn = number(row["Latest Record no. (RN)"])
                event = by_number.get(rn) or await self.db.equipment_handovers.find_one({"record_number": rn}, {"_id": 0})
                if not event or event["equipment_id"] != kit["id"]:
                    raise ValueError("Latest RN must link to a handover record for this same Kit ID")
                status = row["Status"]
                if status not in ("Available", "Reserved", "Signed out", "Overdue", "In transit", "Needs inspection"):
                    raise ValueError("Choose an existing loan tracker status")
                confirmed = source_date(row["Last confirmed at"])
                snapshot = {"tracker_status": status, "current_holder": row["Current holder"], "last_confirmed_location_raw": row["Last confirmed location"], "last_confirmed_location": location_label(row["Last confirmed location"]), "due_back": source_date(row["Due back"]), "condition": row["Condition"], "missing_items": row["Missing items"], "latest_record_number": rn, "latest_handover_id": event["id"], "last_confirmed_at": confirmed, "source_row": row}
                conflict = status in ("Signed out", "Overdue") and event["action"].casefold() in ("return", "returned")
                resolution = body.resolutions.get(code)
                if conflict:
                    conflicts.append({"kit_id": code, "record_number": rn, "tracker_status": status, "handover_action": event["action"], "resolution": resolution})
                    if resolution == "returned":
                        snapshot.update({"tracker_status": "Available" if event["condition"].casefold() in ("good", "fair") else "Needs inspection", "current_holder": "", "due_back": "", "condition": event["condition"], "missing_items": event["missing_items_damage"], "resolution": "Confirmed returned by administrator; original tracker row retained"})
                    elif resolution != "keep_tracker":
                        raise ValueError("Tracker says Signed out but its linked handover is Returned. Choose a resolution before importing.")
                if snapshot["tracker_status"] in ("Signed out", "Overdue") and not snapshot["current_holder"]:
                    raise ValueError("Signed-out equipment needs a current holder")
                latest = recent.get(kit["id"]) or {}
                native_seq = max(int(latest.get("checkout_record_number") or 0), int(latest.get("return_record_number") or 0))
                if native_seq > int(rn):
                    raise ValueError("A newer app handover exists; this older tracker cannot replace it")
                loan = await self.db.equipment_loans.find_one({"id": kit.get("current_loan_id")}, {"_id": 0}) if kit.get("current_loan_id") else None
                if loan and not loan.get("tracking_import"):
                    raise ValueError("This kit has a live app loan. CSV import cannot replace it")
                existing = kit.get("loan_tracker") or {}
                if existing.get("last_confirmed_at") and confirmed and newer_confirmation(existing["last_confirmed_at"], confirmed):
                    raise ValueError("This kit has a newer confirmation; older CSV data cannot replace it")
                if int(existing.get("latest_record_number") or 0) > int(rn):
                    raise ValueError("This kit has a newer tracking record; older CSV data cannot replace it")
                snapshots.append({"code": code, "equipment_id": kit["id"], "warehouse_id": kit["warehouse_id"], "snapshot": snapshot, "event": {"rig_number": event["rig_number"]}, "previous_status": kit.get("status"), "previous_loan_id": kit.get("current_loan_id"), "import_action": "skip" if existing == snapshot else "update"})
            except ValueError as exc:
                errors.append({"kit_id": code, "message": str(exc)})
        digest = hashlib.sha256(json.dumps({"user": user["id"], "logs": events, "trackers": snapshots, "resolutions": body.resolutions}, sort_keys=True).encode()).hexdigest()
        return {"preview_hash": digest, "events": events, "trackers": snapshots, "errors": errors, "conflicts": conflicts, "handover_count": len(events), "tracker_count": len(snapshots)}

    async def commit(self, body, user):
        plan = await self.preview(body, user)
        if plan["errors"]:
            raise HTTPException(422, "Resolve all unmatched Kit IDs, RN links and status conflicts before importing")
        if not body.preview_hash or body.preview_hash != plan["preview_hash"]:
            raise HTTPException(409, "Source files or app records changed. Preview the files again.")
        maximum = max((int(row["record_number"]) for row in plan["events"]), default=0)
        await self.db.counters.update_one({"_id": "equipment_handover"}, {"$max": {"seq": maximum}}, upsert=True)
        for event in plan["events"]:
            await reserve_record(self.db, event["record_number"], event["id"], event["equipment_id"])
        created, updated = [], []
        for event in plan["events"]:
            doc = {k: v for k, v in event.items() if k != "import_action"}
            await self.db.equipment_handovers.update_one({"id": doc["id"]}, {"$setOnInsert": doc}, upsert=True)
            if event["import_action"] == "create":
                created.append(doc["record_number"])
        for row in plan["trackers"]:
            if row["import_action"] == "skip":
                current = await self.db.equipment.find_one({"id": row["equipment_id"]})
                if current and current.get("current_loan_id"):
                    await self.db.equipment_loans.update_one({"id": current["current_loan_id"], "tracking_import": True, "status": "import_pending"}, {"$set": {"status": "out"}})
                continue
            snapshot = row["snapshot"]
            out = snapshot["tracker_status"] in ("Signed out", "Overdue")
            kit = await self.db.equipment.find_one({"id": row["equipment_id"]}, {"_id": 0})
            if not kit or kit.get("archived"):
                raise HTTPException(409, "The equipment was archived during import. Preview again.")
            if kit.get("current_loan_id") != row["previous_loan_id"] or kit.get("status") != row["previous_status"]:
                raise HTTPException(409, "A kit changed during import. Preview again; imported RN records are safe to retry.")
            loan_id = uuid.uuid5(uuid.NAMESPACE_URL, f"sis-imported-tracking:{kit['id']}:{snapshot['latest_record_number']}").hex if out else None
            if out:
                due = snapshot["due_back"]
                due_at = datetime.fromisoformat(due + "T23:59:59+10:00" if len(due) == 10 else due).astimezone(timezone.utc).isoformat() if due else None
                await self.db.equipment_loans.update_one({"id": loan_id}, {"$setOnInsert": {"id": loan_id, "equipment_id": kit["id"], "equipment_code": kit["code"], "equipment_name": kit["name"], "warehouse_id": kit["warehouse_id"], "driller_id": None, "driller_name": snapshot["current_holder"], "rig_number": row["event"]["rig_number"], "status": "import_pending", "checkout_at": None, "confirmed_at": snapshot["last_confirmed_at"], "due_at": due_at, "checkout_condition": None, "confirmed_condition": snapshot["condition"], "checkout_notes": "Imported confirmed tracking. Original collection time and signature were not supplied.", "checkout_photos": [], "return_at": None, "return_photos": [], "collector_signature": None, "tracking_import": True}}, upsert=True)
            availability = "maintenance" if kit.get("asset_status", "Active") != "Active" or snapshot["tracker_status"] not in ("Available", "Signed out", "Overdue") else "available"
            result = await self.db.equipment.update_one({"id": kit["id"], "attached_to": None, "kit_items.permanent":{"$ne":True}, "kit_items.removable":{"$ne":True}, "archived": {"$ne": True}, "status": row["previous_status"], "current_loan_id": row["previous_loan_id"]}, {"$set": {"loan_tracker": snapshot, "status": "checked_out" if out else availability, "current_loan_id": loan_id, "registry_status": "Available" if snapshot["tracker_status"] in ("Signed out", "Overdue", "Available") else snapshot["tracker_status"], "updated_at": self.iso()}})
            if not result.matched_count:
                if loan_id:
                    current = await self.db.equipment.find_one({"id": kit["id"]})
                    if current.get("current_loan_id") != loan_id:
                        await self.db.equipment_loans.delete_one({"id": loan_id, "status": "import_pending"})
                raise HTTPException(409, "Tracking changed during import. Preview again before retrying.")
            if loan_id:
                await self.db.equipment_loans.update_one({"id": loan_id, "tracking_import": True, "status": {"$in": ["import_pending", "out"]}}, {"$set": {"status": "out", "driller_name": snapshot["current_holder"], "rig_number": row["event"]["rig_number"], "confirmed_condition": snapshot["condition"], "confirmed_at": snapshot["last_confirmed_at"], "due_at": due_at}})
            updated.append(row["code"])
        await self.audit(user, "equipment.linked_csv_import", "equipment", "linked", {"handovers": created, "trackers": updated, "resolutions": body.resolutions})
        return {"handovers_created": created, "trackers_updated": updated, "complete": True}


def register_equipment_link_csv(api, db, roles, scope_wh, audit, iso):
    service = LinkedEquipmentImport(db, audit, iso)
    @api.post("/equipment-linked-csv/preview")
    async def preview(body: LinkedCsvIn, user=Depends(roles("admin"))):
        return await service.preview(body, user)
    @api.post("/equipment-linked-csv/import")
    async def commit(body: LinkedCsvIn, user=Depends(roles("admin"))):
        return await service.commit(body, user)
    @api.get("/equipment-linked-csv/export/{view}")
    async def export(view: Literal["loan", "handover"], warehouse_id: WarehouseId | None = None, user=Depends(roles("admin", "manager"))):
        wh = scope_wh(user, warehouse_id)
        if view == "handover":
            result = await EquipmentHandover(db).list(wh, size=5001)
            if result["total"] > 5000:
                raise HTTPException(413, "Choose a warehouse to export at most 5,000 records")
            content = csv_export(HANDOVER_HEADER, [handover_values(row) for row in result["items"]])
        else:
            equipment = await db.equipment.find({"archived": {"$ne": True}, **({"warehouse_id": wh} if wh else {})}, {"_id": 0}).sort("code", 1).to_list(5001)
            if len(equipment) > 5000:
                raise HTTPException(413, "Choose a warehouse to export at most 5,000 kits")
            loans = await latest_loans(db, [e["id"] for e in equipment])
            content = csv_export(TRACKER_HEADER, [tracker_values({**e, **tracker_row(e, loans.get(e["id"]), iso())}) for e in equipment if e.get("loan_tracker") or e.get("registry_events") or e["id"] in loans])
        return Response(content, media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="SIS Equipment {"Handover Log" if view == "handover" else "Loan Tracker"}.csv"', "Cache-Control": "no-store"})


async def latest_loans(db, ids):
    rows = await db.equipment_loans.aggregate([{"$match": {"equipment_id": {"$in": ids}}}, {"$addFields": {"_seq": {"$max": [{"$convert": {"input": "$checkout_record_number", "to": "int", "onError": 0, "onNull": 0}}, {"$convert": {"input": "$return_record_number", "to": "int", "onError": 0, "onNull": 0}}]}}}, {"$sort": {"_seq": -1, "checkout_at": -1, "id": -1}}, {"$group": {"_id": "$equipment_id", "loan": {"$first": "$$ROOT"}}}]).to_list(len(ids) or 1)
    return {row["_id"]: row["loan"] for row in rows}
