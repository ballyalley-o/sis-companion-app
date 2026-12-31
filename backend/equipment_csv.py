from warehouse import WarehouseId
"""Microsoft Lists-compatible registry CSV, with a preview and create-only import."""
import csv
import hashlib
import io
import json
import re
from datetime import datetime
from typing import Literal
from fastapi import Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from pymongo.errors import DuplicateKeyError
from equipment_registry import RegistryIn
from equipment_schema import HEADER, registry_values

MAX_ROWS = 1000
MAX_EXPORT = 5000

class CsvIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    csv_text: str = Field(min_length=1, max_length=2000000)
    filename: str = Field(default="registry.csv", max_length=200)
    preview_hash: str | None = Field(default=None, min_length=64, max_length=64)


def normalize_header(value):
    return re.sub(r"[\s./_]", "", value).casefold()


def service_date(value):
    if not value:
        return ""
    for pattern in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(value, pattern).date().isoformat()
        except ValueError:
            pass
    raise ValueError("Last Serviced must be YYYY-MM-DD or DD/MM/YYYY")


def parse_registry_csv(text):
    if "\x00" in text:
        raise ValueError("Save the CSV as UTF-8 before importing")
    reader = csv.reader(io.StringIO(text.lstrip("\ufeff"), newline=""), strict=True)
    try:
        header = next(reader)
    except (StopIteration, csv.Error):
        raise ValueError("The CSV needs a header row")
    normalized = [normalize_header(value) for value in header]
    expected = [normalize_header(value) for value in HEADER]
    if len(set(normalized)) != len(normalized) or set(normalized) != set(expected):
        raise ValueError("Use these 12 CSV columns: " + ", ".join(HEADER))
    rows, errors, seen = [], [], set()
    try:
        for values in reader:
            number = reader.line_num
            if not any(value.strip() for value in values):
                continue
            if len(rows) + len(errors) >= MAX_ROWS:
                raise ValueError(f"Import at most {MAX_ROWS} equipment rows at a time")
            if len(values) != len(header):
                errors.append({"row": number, "message": "The number of cells does not match the header"})
                continue
            source = {key: value.strip() for key, value in zip(normalized, values)}
            def value(name):
                raw = source[normalize_header(name)]
                # Undo the spreadsheet-formula guard used by our own CSV export.
                return raw[1:] if len(raw) > 1 and raw[0] == "'" and raw[1] in "=+-@\t\r" else raw
            code = value("Kit ID").upper()
            try:
                if not code or len(code) > 100:
                    raise ValueError("Kit ID is required and must be at most 100 characters")
                if code in seen:
                    raise ValueError("Kit ID is repeated in this file")
                seen.add(code)
                count = value("Attachments") or "0"
                if not count.isdecimal() or not 0 <= int(count) <= 10000:
                    raise ValueError("Attachments must be a count from 0 to 10000, not a photo or URL")
                record = RegistryIn(
                    name=value("Equipment Name"), serial_number=value("Serial no."), equipment_type=value("Equipment Type"),
                    make_model=value("Make / Model"), warehouse_id=value("Home Base").upper(), registry_status="Available",
                    asset_status=value("Status"), legion_id=value("Legion ID"), registration_number=value("Registration no."),
                    storage_location_text=value("Storage Location"), last_serviced=service_date(value("Last Serviced")),
                ).model_dump()
                rows.append({**record, "row": number, "code": code, "csv_attachment_count": int(count)})
            except (ValueError, ValidationError) as exc:
                message = "; ".join(f"{'.'.join(map(str, error['loc']))}: {error['msg']}" for error in exc.errors()) if isinstance(exc, ValidationError) else str(exc)
                errors.append({"row": number, "kit_id": code, "message": message})
    except csv.Error as exc:
        raise ValueError(f"CSV could not be read at line {reader.line_num}: {exc}")
    if not rows and not errors:
        raise ValueError("The CSV has no equipment rows")
    return rows, errors


def csv_value(value):
    value = "" if value is None else str(value)
    return "'" + value if value.lstrip().startswith(("=", "+", "-", "@")) or value.startswith(("\t", "\r")) else value


def registry_csv(equipment, bins):
    by_bin = {b["id"]: b for b in bins}
    stream = io.StringIO(newline="")
    writer = csv.writer(stream, quoting=csv.QUOTE_ALL, lineterminator="\r\n")
    writer.writerow(HEADER)
    for e in equipment:
        writer.writerow([csv_value(value) for value in registry_values(e, by_bin)])
    return ("\ufeff" + stream.getvalue()).encode("utf-8")


class EquipmentCsvService:
    def __init__(self, db, audit, iso, nid):
        self.db, self.audit, self.iso, self.nid = db, audit, iso, nid

    async def preview(self, body, user):
        try:
            rows, errors = parse_registry_csv(body.csv_text)
        except ValueError as exc:
            raise HTTPException(422, str(exc))
        bins = await self.db.bins.find({"active": True}, {"_id": 0}).to_list(10000)
        locations = {(b["warehouse_id"], b["code"].casefold()): b["id"] for b in bins}
        plan = []
        for row in rows:
            existing = await self.db.equipment.find_one({"code": {"$regex": "^" + re.escape(row["code"]) + "$", "$options": "i"}}, {"_id": 0, "id": 1, "code": 1})
            if not existing:
                from domain.asset_code import check, confirm_legion
                try:
                    await check(self.db,row["code"],legion=row.get("legion_id",""))
                    confirm_legion(row["code"],row.get("equipment_type",""),row["name"])
                    if row["code"].startswith("LGN"):
                        row["legion_id"] = row["code"]
                except HTTPException as exc:
                    errors.append({"row":row["row"],"kit_id":row["code"],"message":exc.detail})
                    continue
            plan.append({**row, "home_bin_id": locations.get((row["warehouse_id"], row["storage_location_text"].casefold())), "action": "skip" if existing else "create", "existing_id": existing.get("id") if existing else None})
        digest = hashlib.sha256(json.dumps({"user": user["id"], "text": body.csv_text, "plan": plan}, sort_keys=True).encode()).hexdigest()
        return {"preview_hash": digest, "items": plan, "errors": errors, "create_count": sum(r["action"] == "create" for r in plan), "skip_count": sum(r["action"] == "skip" for r in plan), "attachment_note": "Attachments are counts only. The CSV does not contain photo files; upload those separately."}

    async def commit(self, body, user):
        plan = await self.preview(body, user)
        if plan["errors"]:
            raise HTTPException(422, {"message": "Fix all CSV row errors before importing", "errors": plan["errors"]})
        if not body.preview_hash or body.preview_hash != plan["preview_hash"]:
            raise HTTPException(409, "The file or register changed. Preview the CSV again before importing.")
        created, skipped, failed = [], [], []
        for row in plan["items"]:
            if row["action"] == "skip":
                skipped.append(row["code"])
                continue
            stamp = self.iso()
            doc = {k: v for k, v in row.items() if k not in {"row", "action", "existing_id"}}
            doc.update({"id": self.nid(), "category": row["equipment_type"], "status": "available" if row["asset_status"] == "Active" else "maintenance", "current_loan_id": None, "created_at": stamp, "updated_at": stamp, "created_by": user["name"], "created_by_id": user["id"], "notes": "", "import_source": "registry_csv"})
            try:
                await self.db.equipment.insert_one(doc)
                created.append(row["code"])
            except DuplicateKeyError:
                # The unique code index also protects simultaneous imports/manual creation.
                skipped.append(row["code"])
            except Exception:
                failed.append({"kit_id": row["code"], "message": "Could not finish this row. Preview the same file again; existing kits will be skipped."})
                break
        await self.audit(user, "equipment.csv_import", "equipment_import", self.nid(), {"created": created, "skipped": skipped, "failed": failed, "file_sha256": hashlib.sha256(body.csv_text.encode()).hexdigest()})
        return {"created": created, "skipped": skipped, "failed": failed, "complete": not failed}


def register_equipment_csv(api, db, roles, scope_wh, audit, iso, nid):
    service = EquipmentCsvService(db, audit, iso, nid)
    @api.post("/equipment-csv/preview")
    async def preview(body: CsvIn, user=Depends(roles("admin"))):
        return await service.preview(body, user)

    @api.post("/equipment-csv/import")
    async def commit(body: CsvIn, user=Depends(roles("admin"))):
        return await service.commit(body, user)

    @api.get("/equipment-csv/export")
    async def export(warehouse_id: WarehouseId | None = None, user=Depends(roles("admin", "manager"))):
        wh = scope_wh(user, warehouse_id)
        scope = {"warehouse_id": wh} if wh else {}
        equipment = await db.equipment.find({**scope, "archived": {"$ne": True}}, {"_id": 0}).sort("code", 1).to_list(MAX_EXPORT + 1)
        if len(equipment) > MAX_EXPORT:
            raise HTTPException(413, "Export at most 5,000 equipment records; choose a warehouse")
        bins = await db.bins.find(scope, {"_id": 0}).to_list(10000)
        await audit(user, "equipment.csv_export", "equipment_export", nid(), {"warehouse_id": wh, "count": len(equipment)})
        return Response(registry_csv(equipment, bins), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": 'attachment; filename="SIS Equipment Registry.csv"', "Cache-Control": "no-store"})
