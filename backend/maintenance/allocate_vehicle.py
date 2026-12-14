"""Preview revised vehicle allocations; apply only after a verified full backup.

PYTHONPATH=backend python backend/maintenance/allocate_vehicle.py WORKBOOK \
  --env-file .env.deployed-reset --report /tmp/vehicle-allocation.json
Add --apply --confirm-db DATABASE --backup-dir NEW_PRIVATE_DIRECTORY to apply.
Existing IDs, rigs, loans, home warehouses and stock quantities are preserved.
Missing assets can be created only with explicit --create-missing identifiers.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from uuid import uuid4
from dotenv import dotenv_values
from pymongo import MongoClient
from domain.allocation.workbook import vehicle_allocations, allocation_plan
from domain.allocation.schema import GROUP_STATE
from maintenance.import_asset import backup_database

def missing_vehicle(row, warehouse):
    code = f"LGN1{int(row['identifier'][1:]):02d}"
    at = datetime.now(timezone.utc).isoformat()
    return {'id': uuid4().hex, 'code': code, 'legion_id': code, 'identifier': row['identifier'], 'name': row['name'], 'registration_number': row['registration'], 'serial_number': None, 'equipment_type': 'Plant and equipment', 'category': 'Plant and equipment', 'asset_kind': 'Vehicle', 'make_model': '', 'warehouse_id': warehouse, 'home_bin_id': None, 'storage_location_text': 'Physical storage not confirmed', 'status': 'maintenance', 'registry_status': 'Needs inspection', 'asset_status': 'Inactive', 'maintenance_status': 'Not recorded', 'track_registration': True, 'track_service': True, 'kit_contents': [], 'reference_photos': [], 'current_loan_id': None, 'archived': False, 'created_at': at, 'created_by': 'Authorised vehicle allocation import', 'notes': 'Created from allocation workbook; serial, service and physical home require verification. Home state uses the approved new-asset default.', 'source_key': 'allocation:vehicle:' + row['identifier']}

def prepare_missing(db, plan, identifiers, warehouse):
    for row in plan:
        if row['status'] != 'missing' or row['identifier'] not in identifiers:
            continue
        asset = missing_vehicle(row, warehouse)
        if db.equipment.find_one({'$or': [{'code': asset['code']}, {'identifier': asset['identifier']}]}):
            row.update(status='conflict', error='An archived or concurrently created record requires review')
            continue
        row.update(status='ready', new_asset=asset, equipment_id=asset['id'], code=asset['code'], expected_version=0)
        if row['group'] not in GROUP_STATE and row['group'] not in ('National', 'Direct Sensing', 'Remediation', 'Business Development'):
            row.update(status='conflict', error='Review the missing asset target before creating it')
            continue
        row.update(kind='state' if row['group'] in ('QLD','NSW') else 'group', label=row['group'])
    return plan

def apply_plan(db, plan, source_hash):
    # Recheck the entire plan before the first write. Every write also uses a version guard.
    for row in plan:
        if row.get('new_asset'):
            if db.equipment.find_one({'$or': [{'code': row['code']}, {'identifier': row['identifier']}]}):
                raise RuntimeError(f"{row['identifier']}: asset appeared after preview; run a fresh preview")
            continue
        asset = db.equipment.find_one({'id': row['equipment_id'], 'archived': {'$ne': True}})
        if not asset or asset.get('allocation_version', 0) != row['expected_version']:
            raise RuntimeError(f"{row['identifier']}: allocation changed; run a fresh preview")
    changed = unchanged = created = 0
    for row in plan:
        if row.get('new_asset'):
            asset = {**row['new_asset'], 'import_sha256': source_hash}
            db.equipment.insert_one(asset)
            created += 1
            db.audit_logs.insert_one({'id': uuid4().hex, 'at': asset['created_at'], 'action': 'equipment.create_allocation_import', 'entity': 'equipment', 'entity_id': asset['id'], 'user_name': asset['created_by'], 'details': {'identifier': row['identifier'], 'source_sha256': source_hash}})
        target = {'kind': row['kind'], 'rig_id': row.get('rig_id'), 'group': '' if row['kind'] == 'rig' else row['group'], 'label': row['label'], 'state': row.get('state') or GROUP_STATE.get(row['group']), 'tenure': 'permanent', 'until': None}
        if row.get('previous') == target:
            unchanged += 1
            continue
        at = datetime.now(timezone.utc).isoformat()
        event = {'at': at, 'by': 'Authorised vehicle allocation import', 'before': row.get('previous'), 'after': target, 'reason': f"Workbook ASSETS!E{row['row']} — REVISED allocation", 'source_sha256': source_hash, 'version': row['expected_version'] + 1}
        guard = {'allocation_version': row['expected_version']} if row['expected_version'] else {'$or': [{'allocation_version': 0}, {'allocation_version': {'$exists': False}}]}
        result = db.equipment.update_one({'id': row['equipment_id'], 'archived': {'$ne': True}, **guard}, {'$set': {'allocation': target, 'allocation_label': target['label'], 'updated_at': at}, '$inc': {'allocation_version': 1}, '$push': {'allocation_history': event}})
        if not result.matched_count:
            raise RuntimeError(f"{row['identifier']}: allocation changed during import; previous successful rows remain recorded. Review the report and backup before retrying")
        db.audit_logs.insert_one({'id': uuid4().hex, 'at': at, 'action': 'equipment.allocate_import', 'entity': 'equipment', 'entity_id': row['equipment_id'], 'user_name': event['by'], 'details': event})
        changed += 1
    return {'changed': changed, 'unchanged': unchanged, 'created': created}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('workbook')
    parser.add_argument('--env-file', required=True)
    parser.add_argument('--report', required=True)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--create-missing', action='append', default=[], help='Explicitly authorised missing vehicle identifier')
    parser.add_argument('--default-home', choices=['QLD','NSW'], default='QLD')
    parser.add_argument('--confirm-db')
    parser.add_argument('--backup-dir')
    parser.add_argument('--allow-missing', action='append', default=[], help='Explicitly reviewed missing identifier to leave unchanged')
    args = parser.parse_args()
    env = dotenv_values(args.env_file)
    env['MONGO_URL'] = env.get('MONGO_URL') or env.get('BACKUP_MONGO_URL')
    env['DB_NAME'] = env.get('DB_NAME') or env.get('BACKUP_DB_NAME')
    if not env.get('MONGO_URL') or not env.get('DB_NAME'):
        raise SystemExit('Save MONGO_URL and DB_NAME in the private environment file first')
    client = MongoClient(env['MONGO_URL'], serverSelectionTimeoutMS=20000)
    try:
        db = client[env['DB_NAME']]
        rows = vehicle_allocations(args.workbook)
        plan = allocation_plan(rows, list(db.equipment.find({'archived': {'$ne': True}})), list(db.rigs.find({})))
        plan = prepare_missing(db, plan, args.create_missing, args.default_home)
        result = {'database': db.name, 'source_sha256': hashlib.sha256(Path(args.workbook).read_bytes()).hexdigest(), 'vehicles': len(rows), 'ready': sum(row['status'] == 'ready' for row in plan), 'plan': plan}
        target = Path(args.report)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(result, indent=2, default=str))
        target.chmod(0o600)
        print(json.dumps({key: value for key, value in result.items() if key != 'plan'}))
        if not args.apply:
            return
        unresolved = [row for row in plan if row['status'] != 'ready' and not (row['status'] == 'missing' and row['identifier'] in args.allow_missing)]
        if unresolved:
            raise SystemExit('Resolve missing/conflicting matches in the private report before applying; no records changed')
        plan = [row for row in plan if row['status'] == 'ready']
        if args.confirm_db != db.name or not args.backup_dir:
            raise SystemExit('Applying requires the exact --confirm-db and a new --backup-dir')
        manifest = backup_database(db, args.backup_dir)
        print(f"Verified backup: {len(manifest['collections'])} collections")
        print(json.dumps(apply_plan(db, plan, result['source_sha256'])))
    finally:
        client.close()

if __name__ == '__main__':
    main()
