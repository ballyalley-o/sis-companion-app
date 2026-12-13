"""Pure usage aggregation; no database, HTTP or navigation dependencies."""
from collections import defaultdict
from rig_identity import rig_numbers
from .period import bucket_dates

def summarise_usage(raw, rigs, equipment_rows, products, *, period, start, end, warehouse, product_id=None, rig_id=None):
    equipment = {e.get('rig_id'): e for e in equipment_rows if e.get('rig_id')}
    equipment_by_id = {e['id']: e for e in equipment_rows}
    by_id = {r['id']: r for r in rigs}
    aliases = defaultdict(set)
    for rig in rigs:
        for alias in rig_numbers(rig, equipment.get(rig['id']) or equipment_by_id.get(rig.get('equipment_id'), {})):
            aliases[alias.casefold()].add(rig['id'])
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
    return {'period': period, 'start': start.isoformat(), 'end_exclusive': end.isoformat(), 'timezone': 'Australia/Brisbane', 'warehouse_id': warehouse, 'selected_product_id': selected, 'unit': selected_unit, 'mixed_units': len(units) > 1,
            'summary': {'rig_count': len({r['rig_id'] for r in values}), 'material_count': len({r['product_id'] for r in values}), 'movement_lines': sum(r['lines'] for r in values), 'unassigned_lines': excluded},
            'materials': material_options, 'rigs': sorted([{'id': rid, 'number': number} for rid, number in rig_options.items()], key=lambda r: r['number']),
            'ranking': ranked, 'trend': trend, 'detail': sorted(detail, key=lambda r: (r['rig'], r['name'], r['unit'])), 'pricing': {'available': False, 'message': 'Costs are not configured. Future valuation needs a price snapshot at issue time; current prices must not rewrite historical usage.'},
            'basis': 'Net issued = issued materials minus returns recorded in this period. This is not measured consumption on site. Includes approved take/return requests, standalone legacy issue movements and dispatched rig orders; excludes reservations, customer orders and warehouse transfers.'}
