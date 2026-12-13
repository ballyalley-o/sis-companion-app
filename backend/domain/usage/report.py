"""Read-only rig issue/return analytics; never equates warehouse issue with site consumption."""
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo
from fastapi import HTTPException
from rig_identity import rig_numbers

BRISBANE = ZoneInfo('Australia/Brisbane')


def period_window(period, anchor):
    if period == 'week':
        start = anchor - timedelta(days=anchor.weekday())
        end = start + timedelta(days=7)
    elif period == 'month':
        start = anchor.replace(day=1)
        end = date(start.year + (start.month == 12), 1 if start.month == 12 else start.month + 1, 1)
    else:
        start, end = date(anchor.year, 1, 1), date(anchor.year + 1, 1, 1)
    return start, end


def bucket_dates(period, start, end):
    cursor = start
    while cursor < end:
        yield cursor.isoformat()[:7] if period == 'year' else cursor.isoformat()
        cursor = date(cursor.year + (cursor.month == 12), 1 if cursor.month == 12 else cursor.month + 1, 1) if period == 'year' else cursor + timedelta(days=1)


class UsageReport:
    def __init__(self, db, scope_wh):
        self.db, self.scope_wh = db, scope_wh

    async def build(self, user, period, anchor, warehouse=None, product_id=None, rig_id=None):
        wh = self.scope_wh(user, warehouse)
        start, end = period_window(period, anchor)
        lower = datetime.combine(start, time.min, BRISBANE).astimezone(timezone.utc)
        upper = datetime.combine(end, time.min, BRISBANE).astimezone(timezone.utc)
        match = {'warehouse_id': wh} if wh else {}
        fmt = '%Y-%m' if period == 'year' else '%Y-%m-%d'
        # Filter actual stock movements. Trips issue through request_take, never counted twice.
        pipeline = [
            {'$match': {**match, 'type': {'$in': ['request_take', 'request_return']}, '$or': [{'ref.type': {'$ne': 'request'}}, {'ref.id': {'$exists': False}}]}},
            {'$set': {'event_at': {'$convert': {'input': '$at', 'to': 'date', 'onError': None, 'onNull': None}}}},
            {'$match': {'event_at': {'$gte': lower, '$lt': upper}}},
            {'$project': {'product_id': 1, 'rig_id': 1, 'rig_number': 1, 'sku': 1, 'product_name': 1, 'unit': 1, 'event_at': 1,
                          'issued': {'$cond': [{'$and': [{'$eq': ['$type', 'request_take']}, {'$lt': ['$delta', 0]}]}, {'$multiply': ['$delta', -1]}, 0]},
                          'returned': {'$cond': [{'$and': [{'$eq': ['$type', 'request_return']}, {'$gt': ['$delta', 0]}]}, '$delta', 0]}}},
        ]
        request_pipeline = [
            {'$match': {**match, 'status': 'approved', 'type': {'$in': ['take', 'return']}}},
            {'$set': {'event_at': {'$convert': {'input': '$decided_at', 'to': 'date', 'onError': None, 'onNull': None}}}},
            {'$match': {'event_at': {'$gte': lower, '$lt': upper}}},
            {'$unwind': '$items'},
            {'$project': {'_id': 0, 'product_id': '$items.product_id', 'rig_id': 1, 'rig_number': 1, 'sku': '$items.sku', 'product_name': '$items.name', 'unit': '$items.unit', 'event_at': 1,
                          'issued': {'$cond': [{'$eq': ['$type', 'take']}, '$items.qty', 0]},
                          'returned': {'$cond': [{'$eq': ['$type', 'return']}, '$items.qty', 0]}}},
        ]
        order_pipeline = [
            {'$match': {**match, 'recipient_type': 'rig', 'status': {'$in': ['dispatched', 'completed']}}},
            {'$set': {'event_at': {'$convert': {'input': '$dispatched_at', 'to': 'date', 'onError': None, 'onNull': None}}}},
            {'$match': {'event_at': {'$gte': lower, '$lt': upper}}},
            {'$unwind': '$items'},
            {'$project': {'_id': 0, 'product_id': '$items.product_id', 'rig_id': 1, 'rig_number': 1, 'sku': '$items.sku', 'product_name': '$items.name', 'unit': '$items.unit', 'event_at': 1, 'issued': '$items.qty', 'returned': {'$literal': 0}}},
        ]
        pipeline += [{'$unionWith': {'coll': 'stock_requests', 'pipeline': request_pipeline}}, {'$unionWith': {'coll': 'orders', 'pipeline': order_pipeline}},
                     {'$match': {'$or': [{'issued': {'$gt': 0}}, {'returned': {'$gt': 0}}]}},
                     {'$group': {'_id': {'product': '$product_id', 'rig': '$rig_id', 'number': '$rig_number', 'unit': '$unit', 'bucket': {'$dateToString': {'format': fmt, 'date': '$event_at', 'timezone': 'Australia/Brisbane'}}}, 'issued': {'$sum': '$issued'}, 'returned': {'$sum': '$returned'}, 'lines': {'$sum': 1}, 'sku': {'$first': '$sku'}, 'name': {'$first': '$product_name'}}},
                     {'$limit': 20001}]
        raw = await self.db.movements.aggregate(pipeline, allowDiskUse=True).to_list(20001)
        if len(raw) > 20000:
            raise HTTPException(422, 'This period has too much detail. Choose a shorter period or a warehouse')
        rigs = await self.db.rigs.find({}, {'_id': 0}).to_list(None)
        equipment_ids = [r.get('equipment_id') for r in rigs if r.get('equipment_id')]
        equipment_rows = await self.db.equipment.find({'$or': [{'id': {'$in': equipment_ids}}, {'rig_id': {'$in': [r['id'] for r in rigs]}}]}, {'_id': 0}).to_list(None)
        equipment = {e.get('rig_id'): e for e in equipment_rows if e.get('rig_id')}
        equipment_by_id = {e['id']: e for e in equipment_rows}
        by_id = {r['id']: r for r in rigs}
        aliases = defaultdict(set)
        for rig in rigs:
            for alias in rig_numbers(rig, equipment.get(rig['id']) or equipment_by_id.get(rig.get('equipment_id'), {})):
                aliases[alias.casefold()].add(rig['id'])
        products = {p['id']: p for p in await self.db.products.find({'id': {'$in': list({r['_id'].get('product') for r in raw})}}, {'_id': 0, 'id': 1, 'name': 1, 'sku': 1, 'unit': 1}).to_list(None)}
        rows, excluded = {}, 0
        rig_options = {}
        for source in raw:
            identity = source['_id']
            rid, number = identity.get('rig'), (identity.get('number') or '').strip()
            if not rid:
                known = aliases.get(number.casefold(), set())
                rid = next(iter(known)) if len(known) == 1 else f'legacy:{number}' if number else None
            if not rid:
                excluded += source['lines']
                continue
            rig = by_id.get(rid, {})
            rig_options[rid] = rig.get('number') or number or rid
            if rig_id and rid != rig_id:
                continue
            pid = identity.get('product') or 'unknown-product'
            product = products.get(pid, {})
            unit = identity.get('unit') or product.get('unit') or 'unit not recorded'
            key = (rid, pid, unit)
            row = rows.setdefault(key, {'rig_id': rid, 'rig': rig.get('number') or number or rid, 'product_id': pid, 'name': source.get('name') or product.get('name') or 'Unknown material', 'sku': source.get('sku') or product.get('sku') or '', 'unit': unit, 'issued': 0, 'returned': 0, 'lines': 0, 'buckets': defaultdict(lambda: {'issued': 0, 'returned': 0})})
            for field in ('issued', 'returned', 'lines'):
                row[field] += source[field]
            for field in ('issued', 'returned'):
                row['buckets'][identity['bucket']][field] += source[field]
        values = list(rows.values())
        materials = {}
        for row in values:
            key = (row['product_id'], row['unit'])
            item = materials.setdefault(key, {'product_id': row['product_id'], 'name': row['name'], 'sku': row['sku'], 'unit': row['unit'], 'issued': 0, 'returned': 0, 'lines': 0})
            for field in ('issued', 'returned', 'lines'):
                item[field] += row[field]
        material_options = sorted(materials.values(), key=lambda r: (-r['lines'], r['name'], r['unit']))
        selected = product_id or (material_options[0]['product_id'] if material_options else None)
        # A product can retain multiple historical units; do not combine those quantities.
        selected_rows = [r for r in values if r['product_id'] == selected]
        units = sorted({r['unit'] for r in selected_rows})
        selected_unit = units[0] if len(units) == 1 else None
        ranked = sorted([{'rig_id': r['rig_id'], 'rig': r['rig'], 'unit': r['unit'], 'issued': r['issued'], 'returned': r['returned'], 'net': r['issued'] - r['returned']} for r in selected_rows], key=lambda r: (-r['net'], r['rig'])) if selected_unit else []
        trend = []
        for bucket in bucket_dates(period, start, end):
            issued = sum(r['buckets'].get(bucket, {}).get('issued', 0) for r in selected_rows) if selected_unit else 0
            returned = sum(r['buckets'].get(bucket, {}).get('returned', 0) for r in selected_rows) if selected_unit else 0
            trend.append({'period': bucket, 'issued': issued, 'returned': returned, 'net': issued - returned})
        detail = [{k: v for k, v in r.items() if k != 'buckets'} | {'net': r['issued'] - r['returned']} for r in values]
        return {'period': period, 'start': start.isoformat(), 'end_exclusive': end.isoformat(), 'timezone': 'Australia/Brisbane', 'warehouse_id': wh, 'selected_product_id': selected, 'unit': selected_unit, 'mixed_units': len(units) > 1,
                'summary': {'rig_count': len({r['rig_id'] for r in values}), 'material_count': len({r['product_id'] for r in values}), 'movement_lines': sum(r['lines'] for r in values), 'unassigned_lines': excluded},
                'materials': material_options, 'rigs': sorted([{'id': rid, 'number': number} for rid, number in rig_options.items()], key=lambda r: r['number']),
                'ranking': ranked, 'trend': trend, 'detail': sorted(detail, key=lambda r: (r['rig'], r['name'], r['unit'])), 'pricing': {'available': False, 'message': 'Costs are not configured. Future valuation needs a price snapshot at issue time; current prices must not rewrite historical usage.'},
                'basis': 'Net issued = issued materials minus returns recorded in this period. This is not measured consumption on site. Includes approved take/return requests, standalone legacy issue movements and dispatched rig orders; excludes reservations, customer orders and warehouse transfers.'}
