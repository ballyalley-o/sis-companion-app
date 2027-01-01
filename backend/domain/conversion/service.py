"""Atomic reclassification with immutable history links; quantities are never duplicated."""
import hashlib
import json
import re
from uuid import NAMESPACE_URL, uuid5
from datetime import datetime, timezone
from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError, OperationFailure
from domain.product.sku import generate_sku
from domain.asset_code import asset_class, check, generate, confirm_legion
from domain.transfer.stock import available_filter, available_quantity
from equipment_handover import EquipmentHandover
COLLECTION = {'stock': 'products', 'tool': 'tools', 'equipment': 'equipment'}
COUNT_UNITS = {'ea', 'each', 'unit', 'units', 'pc', 'pcs', 'piece', 'pieces', 'set', 'sets', 'kit', 'kits', 'no', 'nos'}

def numbered(value, index, limit, separator):
    match = re.search(r'(\d+)$', value)
    if match:
        result = value[:match.start()] + str(int(match[1]) + index).zfill(len(match[1]))
    else:
        result = f"{value}{separator}{index+1:02d}"
    if len(result) > limit:
        raise HTTPException(422, "Shorten the first Kit ID or name to leave room for numbering")
    return result


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, default=str).encode()).hexdigest()

def stable(value):
    return uuid5(NAMESPACE_URL, value).hex

class InventoryConversion:

    def __init__(self, db, access, iso):
        self.db, self.access, self.iso = (db, access, iso)

    async def read(self, collection, query, session=None):
        return await self.db[collection].find_one(query, **{'session': session} if session else {})

    async def rows(self, collection, query, session=None):
        return await self.db[collection].find(query, **{'session': session} if session else {}).sort('_id', 1).to_list(None)

    async def prepare(self, body, user, session=None):
        from inventory_mode import INTERNAL
        if not INTERNAL:
            raise HTTPException(409, 'Conversions require internal inventory mode')
        if user.get('role') != 'admin':
            raise HTTPException(403, 'Only an administrator can convert inventory')
        self.access(user, body.source_warehouse)
        self.access(user, body.target_warehouse)
        if body.source_warehouse != body.target_warehouse:
            raise HTTPException(422, 'Complete the warehouse transfer first, then convert in the receiving warehouse')
        source = await self.read(COLLECTION[body.source_kind], {'id': body.source_id, 'archived': {'$ne': True}}, session)
        if not source:
            raise HTTPException(404, 'Source item is unavailable')
        if body.source_kind == 'equipment':
            if source['warehouse_id'] != body.source_warehouse:
                raise HTTPException(409, 'Equipment home base changed; refresh before converting')
            if source.get('attached_to') or any(r.get('permanent') for r in source.get('kit_items') or []) or source.get('current_loan_id') or source.get('status') == 'checked_out' or source.get('stock_operation_id') or await self.read('equipment_loans', {'equipment_id': source['id'], 'status': 'out'}, session):
                raise HTTPException(409, 'Return the active loan and finish any stock issue before converting equipment')
        elif source.get('unit', 'ea').lower().strip() not in COUNT_UNITS:
            raise HTTPException(422, 'Only whole countable units can be converted')
        target_rig = await self.read('rigs', {'id': body.target_rig_id, 'warehouse_id': body.target_warehouse, 'active': {'$ne': False}}, session) if body.target_rig_id else None
        target_bin = await self.read('bins', {'id': body.target_bin_id, 'warehouse_id': body.target_warehouse, 'active': True}, session) if body.target_bin_id else None
        if not (target_rig or target_bin):
            raise HTTPException(422, 'Choose an active destination rig or bin in the selected warehouse')
        source_bin = None
        if body.source_kind == 'equipment' and source.get('home_bin_id'):
            source_bin = await self.read('bins', {'id': source['home_bin_id']}, session)
        source_rig = await self.read('rigs', {'id': body.source_rig_id, 'warehouse_id': body.source_warehouse, 'active': {'$ne': False}}, session) if body.source_rig_id else None
        if body.source_rig_id and (not source_rig):
            raise HTTPException(422, 'Choose an existing source rig in this warehouse')
        debits = []
        available_total = 1
        if body.source_kind != 'equipment':
            collection = 'stock' if body.source_kind == 'stock' else 'tool_stock'
            field = 'product_id' if body.source_kind == 'stock' else 'tool_id'
            query = {field: source['id'], 'warehouse_id': body.source_warehouse}
            if source_rig:
                holding = ('rig_consumable_holdings.' if body.source_kind == 'stock' else 'rig_tool_holdings.') + digest_rig(source_rig['id'])
                options = [(collection, row, holding, row.get(holding.split('.')[0], {}).get(holding.split('.')[1], 0)) for row in await self.rows(collection, {**query, holding: {'$gt': 0}}, session)]
                if body.source_kind == 'stock':
                    options = [('rig_consumable_opening', row, 'quantity', row.get('quantity', 0)) for row in await self.rows('rig_consumable_opening', {'product_id': source['id'], 'rig_id': source_rig['id'], 'warehouse_id': body.source_warehouse}, session)] + options
            else:
                source_bin = await self.read('bins', {'id': body.source_bin_id, 'warehouse_id': body.source_warehouse, 'active': True}, session)
                if not source_bin:
                    raise HTTPException(422, 'Choose an active source bin')
                options = [(collection, row, 'qty', available_quantity(row)) for row in await self.rows(collection, {**query, 'bin_id': body.source_bin_id, 'removed': {'$ne': True}}, session)]
            available_total = sum(available for _, _, _, available in options)
            remaining = body.quantity
            for coll, row, path, available in options:
                if available and (not float(available).is_integer()):
                    raise HTTPException(422, 'Correct fractional countable balances before converting')
                take = min(remaining, available)
                if take > 0:
                    debits.append({'collection': coll, 'key': row['_id'], 'path': path, 'take': take, 'before': row.get('qty') if path == 'qty' else available, 'reserved': row.get('transfer_reserved', 0)})
                remaining -= take
                if remaining <= 0:
                    break
            if remaining > 0:
                raise HTTPException(409, 'Not enough unreserved quantity at the selected source')
        target = None
        if body.target_id:
            target = await self.read(COLLECTION[body.target_kind], {'id': body.target_id, 'archived': {'$ne': True}}, session)
            if not target:
                raise HTTPException(404, 'Destination catalogue item is unavailable')
            if target.get('unit', 'ea').lower().strip() not in COUNT_UNITS:
                raise HTTPException(422, 'Destination item must use countable units')
        if body.target_kind == 'equipment':
            from equipment_registry import DEFAULT_OPTION
            allowed = set(DEFAULT_OPTION['type']) | {row['name'] for row in await self.rows('equipment_options', {'kind': 'type'}, session)}
            allowed.update(await self.db.equipment.distinct('equipment_type', **{'session': session} if session else {}))
            allowed.update(await self.db.equipment.distinct('category', **{'session': session} if session else {}))
            removed = {row["name"].casefold() for row in await self.rows("equipment_options", {"kind": "type", "deleted": True}, session)}
            if body.equipment_type not in allowed or body.equipment_type.casefold() in removed:
                raise HTTPException(422, 'Choose an existing equipment type')
            from equipment_compliance import legion_code
            if not body.code:
                try:
                    legion_code(asset_class(body.equipment_type,body.name), '')
                except ValueError:
                    raise HTTPException(422, 'Enter a confirmed first Legion Kit ID for this asset category')
        identity = digest([user['id'], body.client_ref])
        targets = []
        family = body.tool_family if body.target_kind == 'tool' else ''
        base = body.code.upper() if body.code else ''
        if not target and body.target_kind == 'stock':
            if not base:
                base = (await generate_sku(self.db,body.name,session=session))['sku']
            elif await self.db.products.find_one({'previous_skus':base},session=session):
                raise HTTPException(409,'This SKU belongs to a previous label. Choose another SKU.')
        if not target and body.target_kind != 'stock' and not body.code:
            base = await generate(self.db,body.name,family,category=body.equipment_type or '',session=session)
        field = 'sku' if body.target_kind == 'stock' else 'code'
        used = set(await self.db[COLLECTION[body.target_kind]].distinct(field, **{'session': session} if session else {}))
        legion = re.fullmatch('LGN[0-5](\\d{2})', base) if body.target_kind == 'equipment' else None
        if legion and int(legion[1]) + body.quantity - 1 > 99:
            raise HTTPException(422, 'The Legion category has no room for this many sequential asset numbers')
        used = {str(value).upper() for value in used}
        sequence = 0
        for index in range(body.quantity if body.target_kind == 'equipment' else 1):
            tid = target['id'] if target else stable(f'conversion:{identity}:{index}')
            name = target['name'] if target else body.name
            if body.target_kind == 'equipment' and body.quantity > 1:
                while True:
                    code = numbered(base, sequence, 80, '-')
                    name = numbered(body.name, sequence, 160, ' ')
                    if code not in used:
                        break
                    if legion or (body.code and not index):
                        raise HTTPException(409, f'{code} already exists. Choose another starting Kit ID.')
                    sequence += 1
                sequence += 1
                used.add(code)
            elif target:
                code = target.get('code') or target['sku']
            else:
                number = 1
                code = base[:-2] + str(int(legion[1]) + index).zfill(2) if legion else base
                while code in used:
                    if body.code and (index == 0 or legion):
                        raise HTTPException(409, 'Destination code already exists; select that item or use another code')
                    number += 1
                    suffix = f'-{number}'
                    code = base[:80 - len(suffix)] + suffix
                used.add(code)
            if not target and body.target_kind != 'stock':
                await check(self.db,code,family,session=session)
                if body.target_kind == 'equipment':
                    confirm_legion(code,body.equipment_type,body.name)
            item = {'id': tid, 'kind': body.target_kind, 'code': code, 'name': name}
            if body.target_kind == 'equipment':
                item['serial_number'] = 'SIS-EQ-' + datetime.now(timezone.utc).strftime('%Y') + '-' + stable(f'{identity}:serial:{index}')[:12].upper()
            targets.append(item)
        reviewed = {'source': {k: v for k, v in source.items() if k != '_id'}, 'debits': debits, 'targets': targets, 'target_existing': target, 'source_rig': source_rig, 'source_bin': source_bin, 'available_total': available_total, 'target_rig': target_rig, 'target_bin': target_bin}
        return {**reviewed, 'preview_hash': digest(reviewed), 'id': identity}

    async def preview(self, body, user):
        plan = await self.prepare(body, user)
        return {key: plan[key] for key in ('id', 'preview_hash', 'targets')} | {'source': {'id': body.source_id, 'kind': body.source_kind, 'name': plan['source']['name'], 'code': plan['source'].get('code') or plan['source'].get('sku')}, 'quantity': body.quantity, 'available_before': plan['available_total'], 'available_after': plan['available_total'] - body.quantity, 'from': plan['source_rig']['number'] if plan['source_rig'] else plan['source_bin']['code'] if plan['source_bin'] else body.source_warehouse, 'to': plan['target_rig']['number'] if plan['target_rig'] else plan['target_bin']['code'], 'existing_history': 'Original records are retained and linked to every converted item.'}

    async def commit(self, body, user):
        if user.get('role') != 'admin':
            raise HTTPException(403, 'Only an administrator can convert inventory')
        if not body.confirm or not body.preview_hash:
            raise HTTPException(422, 'Preview and confirm the conversion first')
        identity = digest([user['id'], body.client_ref])
        request = body.model_dump(exclude={'confirm', 'preview_hash'})

        async def transaction(session):
            prior = await self.read('inventory_conversions', {'_id': identity}, session)
            if prior:
                if prior['request'] != request:
                    raise HTTPException(409, 'This conversion reference has different details')
                return prior['result']
            plan = await self.prepare(body, user, session)
            if plan['preview_hash'] != body.preview_hash:
                raise HTTPException(409, 'Source, destination or codes changed; preview the conversion again')
            at = self.iso()
            source = plan['source']
            kwargs = {'session': session}
            bins = {row['id']: row for row in [plan['target_bin'], plan['source_bin'] if body.source_kind != 'equipment' else None] if row}
            for row in bins.values():
                changed = await self.db.bins.update_one({'id': row['id'], 'warehouse_id': row['warehouse_id'], 'active': True}, {'$inc': {'conversion_revision': 1}}, **kwargs)
                if not changed.matched_count:
                    raise HTTPException(409, 'A bin changed; preview again')
            rigs = {row['id']: row for row in [plan['source_rig'], plan['target_rig']] if row}
            for row in rigs.values():
                changed = await self.db.rigs.update_one({'id': row['id'], 'warehouse_id': row['warehouse_id'], 'active': {'$ne': False}}, {'$inc': {'conversion_revision': 1}}, **kwargs)
                if not changed.matched_count:
                    raise HTTPException(409, 'A rig changed; preview again')
            for debit in plan['debits']:
                guard = {'_id': debit['key'], debit['path']: {'$gte': debit['take']}}
                if debit['path'] == 'qty':
                    guard.update(available_filter(debit['take']))
                result = await self.db[debit['collection']].update_one(guard, {'$inc': {debit['path']: -debit['take']}}, **kwargs)
                if result.matched_count != 1:
                    raise HTTPException(409, 'Source quantity changed; preview again')
            if body.source_kind == 'equipment':
                changed = await self.db.equipment.update_one({'id': source['id'], 'attached_to': None, 'kit_items.permanent': {'$ne': True}, 'kit_items.removable': {'$ne': True}, 'archived': {'$ne': True}, 'current_loan_id': None, 'status': source['status']}, {'$set': {'archived': True, 'converted_at': at, 'converted_by': user['name'], 'conversion_id': identity}}, **kwargs)
                if not changed.matched_count:
                    raise HTTPException(409, 'Equipment changed; preview again')
            number_map = await self.record_numbers([(identity + ':' + str(index), item['id']) for index, item in enumerate(plan['targets'])] if body.target_kind == 'equipment' else [(identity + ':source', source['id'])] if body.source_kind == 'equipment' else [], session)
            new_equipment = []
            for index, item in enumerate(plan['targets']):
                if not plan['target_existing']:
                    common = {'id': item['id'], 'name': item['name'], 'warehouse_id': body.target_warehouse, 'created_at': at, 'created_by': user['name'], 'created_by_id': user['id'], 'conversion_id': identity, 'converted_from': {'kind': body.source_kind, 'id': body.source_id}, 'archived': False, 'conversion_history': [identity]}
                    if body.target_kind == 'equipment':
                        code = item['code']
                        serial = item['serial_number']
                        allocation = {'kind': 'rig', 'rig_id': plan['target_rig']['id'], 'label': plan['target_rig']['number'], 'state': body.target_warehouse, 'tenure': 'permanent'} if plan['target_rig'] else None
                        number = number_map[identity + ':' + str(index)]
                        event = self.equipment_event(identity + ':' + str(index), number, item, body, at, user, 'Converted from ' + body.source_kind)
                        new_equipment.append({**common, 'code': code, 'legion_id':code, 'equipment_type': body.equipment_type, 'category': body.equipment_type, 'make_model': source.get('make_model', ''), 'serial_number': serial, 'serial_source': 'internal', 'home_bin_id': body.target_bin_id or None, 'storage_location_text': 'Rig ' + plan['target_rig']['number'] if plan['target_rig'] else plan['target_bin']['code'], 'asset_status': 'Active', 'status': 'maintenance', 'registry_status': 'Needs inspection', 'maintenance_status': 'Not recorded', 'kit_contents': [], 'kit_items': [], 'reference_photos': [], 'current_loan_id': None, 'allocation': allocation, 'allocation_label': allocation['label'] if allocation else '', 'allocation_version': 1 if allocation else 0, 'registry_events': [event]})
                    elif body.target_kind == 'stock':
                        await self.db.products.insert_one({**common, 'sku': item['code'], 'description': ((source.get('notes') or '') + ' Converted from ' + source.get('code', '') + (f" · original serial {source.get('serial_number') or 'Not recorded'} · previous status {source.get('registry_status') or 'Not recorded'}" if body.source_kind == 'equipment' else ''))[:2000], 'unit': 'ea', 'reorder_level': 0}, **kwargs)
                    else:
                        await self.db.tools.insert_one({'_id': item['code'], **common, 'code': item['code'], 'code_family': body.tool_family, 'unit': 'ea', 'kind': 'tool', 'category': body.equipment_type if body.source_kind == 'equipment' else source.get('category') or '', 'aliases': [], 'minimum_quantity': 0}, **kwargs)
                if body.target_kind != 'equipment':
                    await self.credit(body, plan, item, session)
                if plan['target_existing']:
                    await self.db[COLLECTION[body.target_kind]].update_one({'id': item['id']}, {'$addToSet': {'conversion_history': identity}}, **kwargs)
            if new_equipment:
                await self.db.equipment.insert_many(new_equipment, **kwargs)
            await self.db[COLLECTION[body.source_kind]].update_one({'id': source['id']}, {'$addToSet': {'conversion_history': identity}}, **kwargs)
            if body.source_kind == 'equipment':
                number = number_map[identity + ':source']
                event = self.equipment_event(identity + ':source', number, {'id': source['id'], 'code': source['code'], 'name': source['name']}, body, at, user, 'Converted to ' + body.target_kind)
                await self.db.equipment.update_one({'id': source['id']}, {'$push': {'registry_events': event}}, **kwargs)
            result = {'id': identity, 'targets': plan['targets'], 'quantity': body.quantity, 'completed_at': at}
            record = {'_id': identity, 'id': identity, 'request': request, 'source_snapshot': source, 'targets': plan['targets'], 'source_kind': body.source_kind, 'source_id': body.source_id, 'source_warehouse': body.source_warehouse, 'target_warehouse': body.target_warehouse, 'quantity': body.quantity, 'reason': body.reason, 'at': at, 'user_id': user['id'], 'user_name': user['name'], 'result': result, 'source_location': plan['source_rig']['number'] if plan['source_rig'] else plan['source_bin']['code'] if plan['source_bin'] else body.source_warehouse, 'target_location': plan['target_rig']['number'] if plan['target_rig'] else plan['target_bin']['code']}
            await self.db.inventory_conversions.insert_one(record, **kwargs)
            await self.movements(body, plan, record, session)
            await self.db.audit_logs.insert_one({'id': 'conversion:' + identity, 'at': at, 'user_id': user['id'], 'user_name': user['name'], 'role': user['role'], 'action': 'inventory.convert', 'entity': 'conversion', 'entity_id': identity, 'details': {'source_kind': body.source_kind, 'source_id': body.source_id, 'targets': plan['targets'], 'quantity': body.quantity, 'reason': body.reason}}, **kwargs)
            return result
        try:
            async with await self.db.client.start_session() as session:
                return await session.with_transaction(transaction)
        except DuplicateKeyError:
            raise HTTPException(409, 'A destination code was just used; preview again. Nothing was converted.')
        except OperationFailure as error:
            if error.code in (20, 303):
                raise HTTPException(503, 'Conversion needs transaction-capable MongoDB (Atlas or a replica set). Nothing was converted.')
            raise

    async def credit(self, body, plan, item, session):
        rig = plan['target_rig']
        qty = body.quantity
        if body.target_kind == 'stock' and rig:
            key = hashlib.sha256(f'{body.target_warehouse}:{rig['id']}:{item['id']}'.encode()).hexdigest()
            await self.db.rig_consumable_opening.update_one({'_id': key}, {'$setOnInsert': {'rig_id': rig['id'], 'warehouse_id': body.target_warehouse, 'product_id': item['id']}, '$inc': {'quantity': qty}}, upsert=True, session=session)
            return
        coll = 'stock' if body.target_kind == 'stock' else 'tool_stock'
        field = 'product_id' if body.target_kind == 'stock' else 'tool_id'
        key = {field: item['id'], 'warehouse_id': body.target_warehouse, 'bin_id': '' if rig else body.target_bin_id}
        initial = {**key, 'id': stable(json.dumps(key, sort_keys=True))}
        delta = {'rig_tool_holdings.' + digest_rig(rig['id']): qty} if rig else {'qty': qty}
        if rig:
            initial['qty'] = 0
        if coll == 'tool_stock':
            current = await self.db.tool_stock.find_one(key, session=session)
            identity = current['_id'] if current else hashlib.sha256(f'{item['id']}:{body.target_warehouse}:{key['bin_id']}'.encode()).hexdigest()
            key = {'_id': identity}
            initial['id'] = str(identity)
        await self.db[coll].update_one(key, {'$setOnInsert': initial, '$inc': delta, '$set': {'removed': False}}, upsert=True, session=session)

    async def record_numbers(self, events, session):
        if not events:
            return {}
        from pymongo import ReturnDocument
        used = await self.db.equipment_record_numbers.distinct('_id', session=session)
        used += await self.db.equipment_handovers.distinct('record_number', session=session)
        used += await self.db.equipment_loans.distinct('checkout_record_number', session=session)
        used += await self.db.equipment_loans.distinct('return_record_number', session=session)
        highest = max((int(value) for value in used if str(value).isdecimal()), default=0)
        await self.db.counters.update_one({'_id': 'equipment_handover'}, {'$max': {'seq': highest}}, upsert=True, session=session)
        counter = await self.db.counters.find_one_and_update({'_id': 'equipment_handover'}, {'$inc': {'seq': len(events)}}, return_document=ReturnDocument.AFTER, session=session)
        start = counter['seq'] - len(events) + 1
        rows = [{'_id': str(start + index).zfill(4), 'event_id': 'conversion:' + event_id, 'equipment_id': equipment_id} for index, (event_id, equipment_id) in enumerate(events)]
        await self.db.equipment_record_numbers.insert_many(rows, session=session)
        return {event_id: row['_id'] for (event_id, _), row in zip(events, rows)}

    def equipment_event(self, event_id, number, item, body, at, user, action):
        return {'id': 'conversion:' + event_id, 'record_number': number, 'equipment_id': item['id'], 'equipment_code': item['code'], 'equipment_name': item['name'], 'warehouse_id': body.target_warehouse if body.target_kind == 'equipment' else body.source_warehouse, 'action': action, 'event_time': at, 'at': at, 'recorded_by': user['name'], 'handed_over_by': '', 'received_by': '', 'condition': 'Not checked', 'accessory_check': 'Not checked', 'missing_items_damage': 'To be determined', 'collector_signed': False, 'notes': body.reason + '. Classification conversion only; no inspection or signed handover inferred.', 'source': 'conversion', 'conversion_id': digest([user['id'], body.client_ref])}

    async def movements(self, body, plan, record, session):
        for kind, item, delta, rig_id, warehouse, bin_id in [(body.source_kind, plan['source'], -body.quantity, body.source_rig_id, body.source_warehouse, body.source_bin_id), *[(body.target_kind, target, body.quantity, body.target_rig_id, body.target_warehouse, body.target_bin_id) for target in plan['targets'] if body.target_kind != 'equipment']]:
            if kind == 'equipment':
                continue
            coll = 'movements' if kind == 'stock' else 'tool_movements'
            field = 'product_id' if kind == 'stock' else 'tool_id'
            await self.db[coll].insert_one({'id': 'conversion:' + record['id'] + ':' + kind + ':' + str(delta), 'at': record['at'], 'type': 'inventory_conversion', field: item['id'], 'sku': item.get('sku') or item.get('code'), 'code': item.get('code') or item.get('sku'), 'product_name': item['name'], 'tool_name': item['name'], 'name': item['name'], 'unit': item.get('unit', 'ea'), 'delta': 0 if rig_id else delta, 'rig_delta': delta if rig_id else 0, 'quantity': abs(delta), 'warehouse_id': warehouse, 'bin_id': bin_id, 'rig_id': rig_id or None, 'rig_number': (plan['source_rig'] if kind == body.source_kind else plan['target_rig'])['number'] if rig_id else '', 'user_name': record['user_name'], 'note': body.reason, 'ref': {'type': 'conversion', 'id': record['id']}}, session=session)

def digest_rig(value):
    return hashlib.sha256(value.encode()).hexdigest()
