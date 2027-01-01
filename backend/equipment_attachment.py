"""Attach independently registered assets without changing their ownership."""
from uuid import uuid4
from fastapi import HTTPException
from equipment_events import registry_event
from equipment_group import atomic, eligible
from equipment_handover import next_record_number
from equipment_setup import configured_contents


def attached_ids(asset):
    return {r['equipment_id'] for r in asset.get('kit_items') or [] if r.get('permanent') or r.get('removable')}


def removable_ids(asset):
    return {r['equipment_id'] for r in asset.get('kit_items') or [] if r.get('removable')}


async def save_links(db, before, parent, user, at, persist, confirmed=None):
    old, new = attached_ids(before), attached_ids(parent)
    moved = before and parent['warehouse_id'] != before['warehouse_id']
    if (before.get('attached_to') and (configured_contents(parent) or moved)) or (old and moved):
        raise HTTPException(409, 'Detach equipment before changing warehouse or nesting kits')
    renamed = before and before['code'] != parent['code']
    removable = removable_ids(parent)
    if old & new & (removable ^ removable_ids(before)):
        raise HTTPException(409, "Detach and save before changing an attachment mode")
    if old == new and not (new and renamed):
        return await persist()
    loan = before.get('current_loan_id')
    if loan and old - new:
        raise HTTPException(409, 'Return the parent and attachments before detaching')
    if loan and new - old and confirmed != loan:
        raise HTTPException(409, 'Confirm the attachment is with the current holder')
    events, loans = {}, {}
    for eid in old ^ new:
        child = await db.equipment.find_one({'id': eid, 'warehouse_id': parent['warehouse_id']})
        if not child:
            raise HTTPException(409, 'Attachment unavailable')
        action = 'Attached' if eid in new else 'Detached'
        events[eid] = await registry_event(db, child, action, user, at,
            before={'parent_id': parent['id'] if eid in old else None},
            after={'parent_id': parent['id'] if eid in new else None},
            reason=action + (' to ' if eid in new else ' from ') + parent['code'])
        if loan:
            lid = uuid4().hex
            loans[eid] = (lid, await next_record_number(db, lid + ':Sign out', eid))

    async def commit(session):
        result = await persist(session=session)
        if not getattr(result, 'matched_count', 1):
            raise HTTPException(409, 'Parent changed. Refresh and retry.')
        for eid in sorted((old | new) if renamed else (old ^ new)):
            asset = await db.equipment.find_one({'id': eid, 'archived': {'$ne': True},
                'warehouse_id': parent['warehouse_id'], 'stock_operation_id': None}, session=session)
            owner = (asset or {}).get('attached_to') or {}
            if not asset or (eid in old and owner.get('id') != parent['id']):
                raise HTTPException(409, 'Attachment changed. Refresh before saving.')
            if eid not in old and (owner or not eligible(asset) or eid == parent['id']):
                raise HTTPException(409, 'Choose available equipment without a parent or its own checklist')
            values = {'attached_to': {'id': parent['id'], 'code': parent['code'], **({'removable': True} if eid in removable else {})} if eid in new else None}
            if eid in loans:
                lid, number = loans[eid]
                await join_loan(db, session, parent, asset, user, at, lid, number)
                values.update(status='checked_out', current_loan_id=lid)
            update = {'$set': {**values, 'updated_at': at}, '$inc': {'registry_version': 1}}
            if eid in events:
                update['$push'] = {'registry_events': events[eid]}
            await db.equipment.update_one({'id': eid}, update, session=session)
        return result
    return await atomic(db, commit)


async def join_loan(db, session, parent, asset, user, at, lid, number):
    link = {'equipment_id': asset['id'], 'loan_id': lid, **({'removable': True} if asset['id'] in removable_ids(parent) else {'permanent': True}),
            'name': asset['code'] + ' · ' + asset['name']}
    current = await db.equipment_loans.find_one_and_update(
        {'id': parent['current_loan_id'], 'equipment_id': parent['id'], 'status': 'out'},
        {'$push': {'kit_loans': link}}, session=session)
    if not current:
        raise HTTPException(409, 'Parent loan changed. Refresh and retry.')
    custody = {key: current.get(key) for key in ('driller_id', 'driller_name', 'rig_id', 'rig_number',
        'due_at', 'indefinite', 'checkout_destination', 'checkout_received_by')}
    await db.equipment_loans.insert_one({**custody, 'id': lid, 'equipment_id': asset['id'],
        'equipment_code': asset['code'], 'equipment_name': asset['name'], 'warehouse_id': parent['warehouse_id'],
        'status': 'out', 'parent_loan_id': current['id'], 'parent_equipment_id': parent['id'],
        'checkout_at': at, 'checked_out_by': user['name'], 'checkout_record_number': number,
        'checkout_condition': 'Not checked', 'checkout_notes': 'Admin confirmed with ' + parent['code'],
        'collector_signature': [], 'signature_waived': True, 'checkout_kit_checklist': []}, session=session)


async def show_parent_locations(db, rows):
    """Resolve live parent locations without changing the child's saved home bin."""
    if not rows:
        return
    ids = {r['attached_to']['id'] for r in rows if r.get('attached_to')}
    children = {(r['warehouse_id'], r['id']): r for r in rows}
    query = {'archived': {'$ne': True}, 'warehouse_id': {'$in': list({r['warehouse_id'] for r in rows})},
             '$or': [{'id': {'$in': list(ids)}}, {'kit_items.equipment_id': {'$in': [r['id'] for r in rows]}}]}
    fields = ('id', 'warehouse_id', 'home_bin_id', 'storage_location_text', 'code',
              'current_loan_id', 'kit_items.equipment_id', 'kit_items.permanent', 'kit_items.removable')
    parents = {r['id']: r async for r in db.equipment.find(query, dict.fromkeys(fields, 1))}
    if not parents:
        return
    loan_ids = [p['current_loan_id'] for p in parents.values() if p.get('current_loan_id')]
    loans = {l['id']: l async for l in db.equipment_loans.find(
        {'id': {'$in': loan_ids}, 'status': 'out'},
        {'id': 1, 'equipment_id': 1, 'rig_number': 1, 'checkout_destination': 1, 'driller_name': 1})} if loan_ids else {}
    for parent in sorted(parents.values(), key=lambda p: p['code']):
        for item in parent.get('kit_items') or []:
            child = children.get((parent['warehouse_id'], item.get('equipment_id')))
            if child and not (item.get("permanent") or item.get("removable")):
                child.setdefault('optional_for', []).append(parent['code'])
    if not ids:
        return
    bins = [p['home_bin_id'] for p in parents.values() if p.get('home_bin_id')]
    codes = {b['id']: b['code'] async for b in db.bins.find({'id': {'$in': bins}}, {'id': 1, 'code': 1})}
    for row in rows:
        parent = parents.get((row.get('attached_to') or {}).get('id'))
        if not parent or parent['warehouse_id'] != row['warehouse_id']:
            continue
        loan = loans.get(parent.get('current_loan_id'), {})
        if loan.get('equipment_id') != parent['id']:
            loan = {}
        row['attached_to'] = {**row['attached_to'], 'id': parent['id'], 'code': parent['code'], 'rig_number': loan.get('rig_number')}
        place = (loan.get('checkout_destination') or loan.get('rig_number') or loan.get('driller_name')
                 or codes.get(parent.get('home_bin_id')) or parent.get('storage_location_text'))
        row['storage_location'] = ' · '.join(filter(None, [parent['code'], place]))
        row['last_confirmed_location'] = row['storage_location']
