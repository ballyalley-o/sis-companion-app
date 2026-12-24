"""Backfill equipment history from evidence; preview by default, verified backup before apply.

PYTHONPATH=backend python backend/maintenance/backfill_equipment.py \
  --env-file .env.deployed-reset --report /private/path/report.json
Apply additionally requires --apply --confirm-db DB_NAME --backup-dir NEW_PRIVATE_PATH.
Original loans, signatures, audit entries, equipment identity and ownership are preserved.
"""
import argparse
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
from urllib.parse import urlparse
from uuid import uuid4

from dotenv import dotenv_values
from pymongo import MongoClient, ReturnDocument, UpdateOne
from equipment_history_backfill import fingerprint, plan_history, current_tracker
from maintenance.import_asset import backup_database


def read_source(db, session=None):
    return {
        'equipment': list(db.equipment.find({}, session=session)),
        'audits': list(db.audit_logs.find({'entity': 'equipment'}, session=session)),
        'loans': list(db.equipment_loans.find({}, session=session)),
        'handovers': list(db.equipment_handovers.find({}, session=session)),
    }


def reserve_numbers(db, events, session):
    reservations = list(db.equipment_record_numbers.find({}, session=session))
    by_event = {row['event_id']: row for row in reservations}
    pending = [event for event in events if event['id'] not in by_event]
    used = [row['_id'] for row in reservations]
    used += db.equipment_handovers.distinct('record_number', session=session)
    used += db.equipment_loans.distinct('checkout_record_number', session=session)
    used += db.equipment_loans.distinct('return_record_number', session=session)
    # Reserve a contiguous range once rather than making hundreds of WAN calls
    # inside Atlas's transaction lifetime. Existing record numbers are untouched.
    highest = max((int(value) for value in used if str(value).isdecimal()), default=0)
    if pending:
        db.counters.update_one({'_id': 'equipment_handover'}, {'$max': {'seq': highest}}, upsert=True, session=session)
        counter = db.counters.find_one_and_update({'_id': 'equipment_handover'}, {'$inc': {'seq': len(pending)}}, return_document=ReturnDocument.AFTER, session=session)
        start = counter['seq'] - len(pending) + 1
        additions = [{'_id': str(start + index).zfill(4), 'event_id': event['id'], 'equipment_id': event['equipment_id']} for index, event in enumerate(pending)]
        db.equipment_record_numbers.insert_many(additions, session=session)
        by_event.update({row['event_id']: row for row in additions})
    for event in events:
        reservation = by_event[event['id']]
        if reservation['equipment_id'] != event['equipment_id']:
            raise RuntimeError('Record number belongs to different equipment; no backfill committed')
        event['record_number'] = reservation['_id']


def apply_history(db, source, plan, at):
    expected = fingerprint(source)
    run_id = 'equipment-backfill:' + uuid4().hex
    def commit(session):
        if fingerprint(read_source(db, session)) != expected:
            raise RuntimeError('Equipment history changed after preview/backup. No backfill committed; run again.')
        additions = [{**planned, 'backfilled_at': at, 'backfill_run_id': run_id} for planned in plan['events']]
        reserve_numbers(db, additions, session)
        db.equipment_handovers.insert_many([dict(event) for event in additions], session=session)
        grouped = {}
        for event in additions:
            grouped.setdefault(event['equipment_id'], []).append(event)
        updates = []
        for asset in source['equipment']:
            if asset['id'] not in grouped or asset.get('archived'):
                continue
            row = current_tracker(asset, source['loans'], grouped[asset['id']], at)
            updates.append(UpdateOne({'_id': asset['_id']}, {'$set': {'loan_tracker': row}}))
        if updates and db.equipment.bulk_write(updates, session=session).matched_count != len(updates):
            raise RuntimeError('Equipment disappeared during backfill; transaction aborted')
        db.audit_logs.insert_one({'id': run_id, 'at': at, 'user_name': 'Authorised equipment history backfill',
            'action': 'equipment.history_backfill', 'entity': 'maintenance', 'entity_id': run_id,
            'details': {'events_added': len(additions), 'equipment_tracked': len(grouped),
                        'source_sha256': expected, 'by_action': plan['by_action']}}, session=session)
        return {'run_id': run_id, 'events_added': len(additions), 'equipment_tracked': len(grouped), 'by_action': plan['by_action']}
    with db.client.start_session() as session:
        return session.with_transaction(commit)


def verify_history(db, original, result):
    after = read_source(db)
    def protected(rows):
        return sorted(({k: v for k, v in row.items() if k != 'loan_tracker'} for row in rows), key=lambda row: row['id'])
    if fingerprint(protected(original['equipment'])) != fingerprint(protected(after['equipment'])):
        raise RuntimeError('Equipment fields outside the tracker changed; inspect the backup/report')
    for field, identity in (('loans', 'id'), ('audits', 'id'), ('handovers', 'id')):
        current = {row[identity]: row for row in after[field]}
        if any(fingerprint(row) != fingerprint(current.get(row[identity])) for row in original[field]):
            raise RuntimeError(f'Original {field} changed; inspect the backup/report')
    added = list(db.equipment_handovers.find({'backfill_run_id': result['run_id']}))
    if len(added) != result['events_added']:
        raise RuntimeError('Backfilled event count does not match')
    reservations = {row['_id']: row for row in db.equipment_record_numbers.find({'_id': {'$in': [event['record_number'] for event in added]}})}
    for row in added:
        reservation = reservations.get(row['record_number'])
        if not reservation or reservation['event_id'] != row['id']:
            raise RuntimeError('Record-number linkage failed')
    remaining = plan_history(**after)
    if remaining['events']:
        raise RuntimeError('Idempotency verification found additional pending events')
    return {'original_equipment_fields_preserved': True, 'original_loans_preserved': True,
            'original_logs_preserved': True, 'record_numbers_verified': len(added), 'repeat_run_additions': 0}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--env-file', required=True)
    parser.add_argument('--report', required=True)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--confirm-db')
    parser.add_argument('--backup-dir')
    parser.add_argument('--preview-hash')
    args = parser.parse_args()
    config = dotenv_values(args.env_file)
    uri = config.get('MONGO_URL') or config.get('BACKUP_MONGO_URL')
    name = config.get('DB_NAME') or config.get('BACKUP_DB_NAME')
    if not uri or not name:
        raise SystemExit('Save the deployed connection in the private env file first')
    if urlparse(uri).hostname in ('mongo', 'localhost', '127.0.0.1', '::1'):
        raise SystemExit('This maintenance command targets the explicitly authorised deployed database only')
    client = MongoClient(uri, serverSelectionTimeoutMS=20000)
    try:
        db = client[name]
        source = read_source(db)
        plan = plan_history(**source)
        report = {'equipment': len(source['equipment']), 'events_to_add': len(plan['events']),
                  'duplicates_skipped': plan['duplicates_skipped'], 'by_action': plan['by_action'],
                  'gaps': plan['gaps'], 'source_sha256': fingerprint(source), 'events': plan['events']}
        target = Path(args.report)
        target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        def save():
            target.write_text(json.dumps(report, indent=2, default=str))
            target.chmod(0o600)
        save()
        print(json.dumps({k: report[k] for k in ('equipment', 'events_to_add', 'duplicates_skipped', 'by_action')}))
        print('Unrecoverable or unsupported evidence entries:', len(plan['gaps']))
        if not args.apply or not plan['events']:
            print('No database changes made')
            return
        if args.confirm_db != name or not args.backup_dir or args.preview_hash != report['source_sha256']:
            raise SystemExit('Apply requires exact database confirmation, matching reviewed --preview-hash and a new private backup directory')
        manifest = backup_database(db, args.backup_dir)
        report['backup'] = {'directory': args.backup_dir, 'collections': len(manifest['collections']), 'read_back_verified': True}
        save()
        print('Backup read-back verified:', len(manifest['collections']), 'collections', flush=True)
        at = datetime.now(timezone.utc).isoformat()
        report['applied'] = apply_history(db, source, plan, at)
        save()
        report['verification'] = verify_history(db, source, report['applied'])
        save()
        print(json.dumps({'applied': report['applied'], 'verification': report['verification']}))
    finally:
        client.close()

if __name__ == '__main__':
    main()
