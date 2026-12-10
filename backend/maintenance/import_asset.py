"""Review asset workbook, then back up the whole selected DB before create-only import.

Run with --warehouse QLD/NSW. Default is dry-run. --apply additionally requires
--confirm-db matching DB_NAME. Never overwrites existing equipment or rig identity.
The first register sheet is authoritative; supplementary duplicate rows are reported.
"""
import argparse
from collections import Counter
from datetime import datetime, timezone
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import uuid

from bson import json_util
from pymongo import MongoClient
from equipment_asset import read_asset
from equipment_compliance import legion_code


def backup_database(db, directory):
    """Lossless BSON extended JSON, including collection options and index definitions."""
    root = Path(directory)
    root.mkdir(parents=True, exist_ok=False, mode=0o700)
    manifest = {"database": db.name, "created_at": datetime.now(timezone.utc).isoformat(), "collections": {}}
    for name in sorted(db.list_collection_names()):
        if name.startswith("system."):
            continue
        documents = list(db[name].find({}))
        payload = {"name": name, "options": db[name].options(), "indexes": list(db[name].list_indexes()), "documents": documents}
        target = root / f"{len(manifest['collections']):03d}.bson.json.gz"
        target.write_bytes(gzip.compress(json_util.dumps(payload).encode()))
        target.chmod(0o600)
        restored = json_util.loads(gzip.decompress(target.read_bytes()).decode())
        if restored != payload:
            raise RuntimeError(f"Backup read-back failed: {name}")
        manifest["collections"][name] = {"file": target.name, "count": len(documents), "sha256": hashlib.sha256(target.read_bytes()).hexdigest()}
    destination = root / "manifest.json"
    destination.write_text(json.dumps(manifest, indent=2))
    destination.chmod(0o600)
    return manifest


def restore_backup(client, directory, target_name):
    """Restore into an empty rehearsal DB only; never replace a live database."""
    if not target_name.startswith("test_asset_restore_"):
        raise ValueError("Use an isolated test_asset_restore_ database")
    target = client[target_name]
    if target.list_collection_names():
        raise ValueError("Restore target must be empty")
    root = Path(directory)
    manifest = json.loads((root / "manifest.json").read_text())
    payloads = []
    for name, entry in manifest["collections"].items():
        data = (root / entry["file"]).read_bytes()
        if hashlib.sha256(data).hexdigest() != entry["sha256"]:
            raise ValueError("Backup checksum mismatch")
        payload = json_util.loads(gzip.decompress(data).decode())
        if payload["name"] != name or len(payload["documents"]) != entry["count"]:
            raise ValueError("Backup manifest mismatch")
        payloads.append(payload)
    for payload in payloads:
        collection = target.create_collection(payload["name"], **payload["options"])
        if payload["documents"]:
            collection.insert_many(payload["documents"])
        for definition in payload["indexes"]:
            options = {k: v for k, v in definition.items() if k not in ("key", "v", "ns")}
            if options.get("name") != "_id_":
                collection.create_index(list(definition["key"].items()), **options)
    return target


def plan_import(db, rows):
    plan = []
    all_rigs = list(db.rigs.find({}))
    for row in rows:
        if row.get("rig_asset"):
            number = int(re.search(r"\d+$", row["identifier"])[0])
            rigs = [rig for rig in all_rigs if re.fullmatch(r"(?:RIG[- ]*|R|LGN0)?0*" + str(number), rig.get("number", ""), re.I)]
            if len(rigs) > 1 or any(rig.get("legion_id") and rig["legion_id"] != row["code"] for rig in rigs):
                raise ValueError(f"Rig identity conflict: {row['identifier']}")
        identity = [{"source_key": row["source_key"]}, {"code": {"$in": [row["code"], row["identifier"]]}}, {"identifier": row["identifier"]}]
        found = list(db.equipment.find({"$or": identity}).limit(2))
        if not found and row.get("serial_number"):
            # Several distinct source assets share an engine/VIN (e.g. truck-mounted plant).
            # Only an unrelated pre-existing record requires manual reconciliation.
            unrelated = db.equipment.find_one({"serial_number": row["serial_number"], "source_key": {"$not": {"$regex": "^compliance:"}}})
            if unrelated:
                raise ValueError(f"Existing serial match for {row['identifier']} needs manual reconciliation")
        if len(found) > 1:
            raise ValueError(f"Conflicting equipment matches for {row['identifier']}")
        if found and found[0].get("source_key") != row["source_key"]:
            raise ValueError(f"Existing asset {row['identifier']} needs manual reconciliation; no overwrite performed")
        plan.append((row, bool(found)))
    return plan


def apply_import(db, plan, source_hash):
    at = datetime.now(timezone.utc).isoformat()
    added = skipped = rigs = 0
    prefixed = 0
    for rig in db.rigs.find({}):
        try:
            code = legion_code("rig", rig.get("number", ""))
        except ValueError:
            continue
        if not rig.get("legion_id"):
            db.rigs.update_one({"id": rig["id"], "legion_id": {"$exists": False}}, {"$set": {"legion_id": code}})
            prefixed += 1
    for source, exists in plan:
        if exists:
            skipped += 1
            continue
        row = dict(source)
        rig_asset = row.pop("rig_asset")
        can_issue = row["asset_status"] == "Active" and row["maintenance_status"] in ("Fit for use", "Due for service - Fit for use")
        row.update(id=uuid.uuid4().hex, status="available" if can_issue else "maintenance", registry_status="Available" if can_issue else "Needs inspection", archived=False, current_loan_id=None, reference_photos=[], kit_contents=[], created_at=at, created_by="Asset compliance import", import_sha256=source_hash)
        # Retain existing rig IDs and numbers used by crew, trips and historical loans.
        if rig_asset:
            number = int(re.search(r"\d+$", row["identifier"])[0])
            candidates = list(db.rigs.find({}))
            matches = [rig for rig in candidates if re.fullmatch(r"(?:RIG[- ]*|R|LGN0)?0*" + str(number), rig.get("number", ""), re.I)]
            if len(matches) > 1:
                raise ValueError(f"Multiple rig records for {row['identifier']}")
            if matches:
                rig = matches[0]
                if rig.get("legion_id") and rig["legion_id"] != row["code"]:
                    raise ValueError("Rig already has a different Legion ID")
                row["rig_id"] = rig["id"]
                row["warehouse_id"] = rig.get("warehouse_id") or row["warehouse_id"]
                db.rigs.update_one({"id": rig["id"]}, {"$set": {"legion_id": row["code"]}})
            else:
                row["rig_id"] = uuid.uuid4().hex
                db.rigs.insert_one({"id": row["rig_id"], "number": f"RIG-{number:02d}", "legion_id": row["code"], "warehouse_id": row["warehouse_id"], "created_at": at})
            rigs += 1
        db.equipment.insert_one(row)
        for kind, value in (("maintenance", row["maintenance_status"]), ("type", row["equipment_type"])):
            db.equipment_options.update_one({"_id": f"{kind}:{value.casefold()}"}, {"$setOnInsert": {"kind": kind, "name": value, "created_at": at}}, upsert=True)
        added += 1
    db.audit_logs.insert_one({"id": uuid.uuid4().hex, "at": at, "action": "equipment.compliance_import", "user_name": "Authorised asset import", "details": {"added": added, "skipped": skipped, "rigs": rigs, "source_sha256": source_hash, "rigs_prefixed": prefixed}})
    return {"added": added, "skipped": skipped, "rigs": rigs, "rigs_prefixed": prefixed}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook")
    parser.add_argument("--warehouse", required=True, choices=["QLD", "NSW"])
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--confirm-db")
    parser.add_argument("--backup-dir")
    parser.add_argument("--override", action="append", default=[], help="Confirmed identifier=KitID mapping")
    args = parser.parse_args()
    rows, warnings = read_asset(args.workbook, args.warehouse, dict(v.split("=", 1) for v in args.override))
    db = MongoClient(os.environ["MONGO_URL"], serverSelectionTimeoutMS=15000)[os.environ["DB_NAME"]]
    plan = plan_import(db, rows)
    print(json.dumps({"assets": len(rows), "new": sum(not exists for _, exists in plan), "maintenance": dict(Counter(r["maintenance_status"] for r in rows)), "warnings": warnings}, indent=2))
    if args.apply:
        if args.confirm_db != db.name or not args.backup_dir:
            raise SystemExit("--confirm-db and a new private --backup-dir are required")
        backup = backup_database(db, args.backup_dir)
        print(f"Verified backup: {len(backup['collections'])} collections")
        print(json.dumps(apply_import(db, plan, hashlib.sha256(Path(args.workbook).read_bytes()).hexdigest())))


if __name__ == "__main__":
    main()
