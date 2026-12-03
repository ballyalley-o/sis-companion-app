"""Explicit, transaction-based reset of the deployed catalogue. Dry-run by default.

Use an ignored env file containing MONGO_URL and DB_NAME. Credentials are never printed.
The matching deployed API must run the catalogue reset write guard before --apply.
"""
import argparse
from datetime import datetime, timezone
import gzip
import hashlib
import json
import os
from pathlib import Path
import time
from urllib.request import urlopen
from urllib.parse import urlparse
import uuid

from bson import json_util
from dotenv import dotenv_values
from pymongo import MongoClient
from pymongo.write_concern import WriteConcern

CLEAR_COLLECTION = (
    "products", "equipment", "stock", "equipment_loans", "equipment_handovers", "equipment_record_numbers", "movements",
    "stock_requests", "receipts", "reorders", "counts", "discrepancies",
    "rig_kits", "pallet_allocations", "purchase_order_receiving_locks", "orders", "order_locks",
)
PRESERVE_COLLECTION = ("users", "rigs", "warehouses", "bins", "files", "equipment_options", "join_requests")
NOTIFICATION_FILTER = {"ref.type": {"$in": ["product", "equipment", "stock_request", "request", "receipt", "reorder", "count", "kit", "purchase_order", "order"]}}


def reset_in_transaction(db, session, at, counts):
    deleted = {}
    for name in CLEAR_COLLECTION:
        deleted[name] = db[name].delete_many({}, session=session).deleted_count
    # Preserve bookings/crew/dates; remove their stale product lines and stock-request link.
    db.trips.update_many({}, {"$set": {"items": [], "issued_request_id": None, "catalogue_reset_at": at}, "$push": {"history": {"at": at, "by": "Catalogue reset", "note": "Product allocations cleared during the authorised catalogue reset"}}}, session=session)
    db.notifications.delete_many(NOTIFICATION_FILTER, session=session)
    db.system_settings.update_one({"_id": "catalogue_seed"}, {"$set": {"disabled": True, "at": at}}, upsert=True, session=session)
    db.audit_logs.insert_one({"id": uuid.uuid4().hex, "at": at, "user_name": "Authorised maintenance", "action": "catalogue.reset", "entity": "catalogue", "details": {"deleted": deleted, "preserved_before": counts}}, session=session)
    return deleted


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--env-file', required=True)
    parser.add_argument('--api-origin', default='https://sis-companion-app.onrender.com')
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--confirm-db')
    parser.add_argument('--confirm-host')
    parser.add_argument('--backup-dir', default='.maintenance-backup')
    args = parser.parse_args()
    config = dotenv_values(args.env_file)
    uri, name = config.get('MONGO_URL'), config.get('DB_NAME')
    if not uri or not name:
        raise SystemExit('The private env file must contain MONGO_URL and DB_NAME')
    host = urlparse(uri).hostname
    if not host or host in ('mongo', 'localhost', '127.0.0.1', '::1'):
        raise SystemExit('This command is for the explicitly selected deployed database; local database targets are refused')
    client = MongoClient(uri, serverSelectionTimeoutMS=15000)
    db = client[name]
    client.admin.command('ping')
    target = {'host': host, 'database': name}
    preview = {collection: db[collection].count_documents({}) for collection in CLEAR_COLLECTION}
    keep = {collection: db[collection].count_documents({}) for collection in PRESERVE_COLLECTION}
    print(json.dumps({'target': target, 'delete': preview, 'preserve': keep, 'trip_bookings_preserved': db.trips.count_documents({}), 'trip_product_lines': 'will be cleared', 'object_storage': 'preserved', 'audit_history': 'preserved'}, indent=2))
    if not args.apply:
        print('DRY RUN ONLY: no data changed')
        client.close()
        return
    if args.confirm_db != name or args.confirm_host != host:
        raise SystemExit('--apply requires --confirm-db and --confirm-host matching the displayed target')
    ready = args.api_origin.rstrip('/') + '/api/health/ready'
    if not ready.startswith('https://'):
        raise SystemExit('The deployed API origin must use HTTPS')
    with urlopen(ready, timeout=60) as response:
        capability = json.load(response)
    if capability.get('catalogue_reset_guard') != 1:
        raise SystemExit('Deploy the catalogue-reset write guard to the matching API before applying the reset')
    with urlopen(args.api_origin.rstrip('/') + '/api/maintenance-target', timeout=60) as response:
        identity = json.load(response)
    fingerprint = hashlib.sha256(f'{host}/{name}'.encode()).hexdigest()
    if identity.get('fingerprint') != fingerprint:
        raise SystemExit('The API database fingerprint does not match the selected reset target')
    hello = client.admin.command('hello')
    if not (hello.get('setName') or hello.get('msg') == 'isdbgrid'):
        raise SystemExit('A replica set supporting transactions is required; no standalone fallback is allowed')
    at = datetime.now(timezone.utc).isoformat()
    lock_id = uuid.uuid4().hex
    # A unique lease rejects overlapping maintenance runs.
    try:
        db.maintenance_lock.insert_one({'_id': 'catalogue_reset', 'owner': lock_id, 'at': at})
    except Exception as error:
        raise SystemExit('Could not acquire catalogue maintenance lock; check for another reset or stale lock') from error
    complete = False
    try:
        db.system_settings.update_one({'_id': 'catalogue_reset'}, {'$set': {'active': True, 'owner': lock_id, 'at': at}}, upsert=True)
        time.sleep(5)
        backup_dir = Path(args.backup_dir) / at.replace(':', '-')
        backup_dir.mkdir(parents=True, mode=0o700)
        os.chmod(backup_dir, 0o700)
        # Back up only affected data, excluding user passwords and provider secrets.
        for collection in (*CLEAR_COLLECTION, 'trips', 'notifications'):
            query = NOTIFICATION_FILTER if collection == 'notifications' else {}
            target_file = backup_dir / f'{collection}.jsonl.gz'
            descriptor = os.open(target_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(descriptor, 'wb') as output, gzip.GzipFile(fileobj=output, mode='wb') as packed:
                for doc in db[collection].find(query):
                    packed.write((json_util.dumps(doc) + '\n').encode())
        with client.start_session() as session:
            with session.start_transaction(write_concern=WriteConcern('majority')):
                deleted = reset_in_transaction(db, session, at, keep)
        remaining = {collection: db[collection].count_documents({}) for collection in CLEAR_COLLECTION}
        preserved = {collection: db[collection].count_documents({}) for collection in PRESERVE_COLLECTION}
        if any(remaining.values()) or preserved != keep:
            raise RuntimeError('Post-reset verification failed; maintenance remains enabled for investigation')
        db.system_settings.update_one({'_id': 'catalogue_reset', 'owner': lock_id}, {'$set': {'active': False, 'completed_at': datetime.now(timezone.utc).isoformat()}})
        complete = True
        print(json.dumps({'complete': True, 'deleted': deleted, 'remaining': remaining, 'preserved': preserved, 'private_backup': str(backup_dir)}, indent=2))
    finally:
        if complete:
            db.maintenance_lock.delete_one({'_id': 'catalogue_reset', 'owner': lock_id})
        else:
            print('Reset did not complete. The maintenance guard/lock are retained; investigate before reopening writes.')
        client.close()

if __name__ == '__main__':
    main()
