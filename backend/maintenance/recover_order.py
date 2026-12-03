"""Recover one interrupted order only after all API workers have been stopped."""
import argparse
import asyncio
import os
from pathlib import Path
import re
import sys
import uuid
from datetime import datetime, timezone
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from motor.motor_asyncio import AsyncIOMotorClient
from order_api import OrderService, FINAL

async def main(args):
    if not args.api_stopped or args.confirm_db != os.environ.get('DB_NAME') or not re.fullmatch(r'[a-f0-9]{32}', args.order_id):
        raise SystemExit('Stop all API workers, supply --api-stopped, an exact --confirm-db, and the order ID')
    client = AsyncIOMotorClient(os.environ['MONGO_URL'])
    db = client[os.environ['DB_NAME']]
    def at(): return datetime.now(timezone.utc).isoformat()
    actor = {'id': 'maintenance', 'name': 'SIS maintenance'}
    async def audit(user, action, entity, identity, details):
        await db.audit_logs.insert_one({'id': uuid.uuid4().hex, 'at': at(), 'role': 'maintenance', 'user_name': user['name'], 'action': action, 'entity': entity, 'entity_id': identity, 'details': details})
    service = OrderService(db, audit, at)
    try:
        order = await service.record(args.order_id)
        lock = await db.order_locks.find_one({'_id': args.order_id})
        if lock:
            await db.order_locks.delete_one({'_id': args.order_id, 'owner': lock['owner']})
        pending = order.get('pending_operation')
        if pending:
            result = await service.operate(order['id'], pending['id'], pending['kind'], actor, pending['allow_waiting'])
            print('Recovered manifest', result.get('manifest_id'), 'status:', result['status'])
        else:
            if order['status'] in FINAL or order['status'] == 'dispatched':
                await service.clean(order['id'])
            print('No pending stock operation. Stale lock cleared; manifest', order.get('manifest_id'), 'status:', order['status'])
        await audit(actor, 'order.recover', 'order', order['id'], {'previous_lock': bool(lock)})
    finally:
        client.close()

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--order-id', required=True)
    parser.add_argument('--confirm-db', required=True)
    parser.add_argument('--api-stopped', action='store_true')
    asyncio.run(main(parser.parse_args()))
