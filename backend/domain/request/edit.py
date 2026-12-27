"""Reviewed request edits never rewrite approved stock movements."""
import hashlib
from fastapi import HTTPException
from account_policy import role_allowed


def revision_filter(request):
    version = (request.get('revision') or 0)
    return {'revision': {'$in': [None, 0]} if version == 0 else version}


async def edit_request(db, request, body, user, resolve_recipient, iso):
    if request['submitted_by_id'] != user['id'] and not role_allowed(user['role'], ('manager', 'admin', 'maintenance_manager')):
        raise HTTPException(403, 'Only the requester or an authorised reviewer can edit this request')
    change_id = hashlib.sha256(f"{user['id']}:{body.client_ref}".encode()).hexdigest()
    payload = body.model_dump()
    event = next((row for row in request.get('history', []) if row.get('change_id') == change_id), None)
    if event:
        if event['request'] != payload: raise HTTPException(409, 'Retry the original edit without changing its details')
    else:
        if request['status'] != 'pending': raise HTTPException(409, 'Only requests awaiting approval can be edited; completed stock movements cannot be rewritten')
        if body.expected_revision != (request.get('revision') or 0): raise HTTPException(409, 'Request changed; reopen it and review the latest details')
        before, updated = await prepare_change(db, request, body, user, resolve_recipient)
        at = iso()
        event = {'at': at, 'status': 'pending', 'action': 'edited', 'by': user['name'], 'user_id': user['id'], 'role': user['role'], 'note': body.reason, 'change_id': change_id, 'revision': body.expected_revision + 1, 'before': before, 'after': updated, 'request': payload}
        result = await db.stock_requests.update_one({'id': request['id'], 'status': 'pending', **revision_filter(request)}, {'$set': {**updated, 'updated_at': at, 'revision': body.expected_revision + 1}, '$push': {'history': event}})
        if not result.modified_count: raise HTTPException(409, 'Request changed or is being approved; reopen it before editing')
    audit_id = 'request-edit:' + request['id'] + ':' + change_id
    await db.audit_logs.update_one({'_id': audit_id}, {'$setOnInsert': {'id': audit_id, 'at': event['at'], 'user_id': user['id'], 'user_name': user['name'], 'role': user['role'], 'action': 'request.edit', 'entity': 'stock_request', 'entity_id': request['id'], 'details': {'reason': event['note'], 'revision': event['revision'], 'before': event['before'], 'after': event['after']}}}, upsert=True)
    return await db.stock_requests.find_one({'id': request['id']}, {'_id': 0})


async def prepare_change(db, request, body, user, resolve_recipient, session=None):
    if body.type != request['type'] or body.warehouse_id != request['warehouse_id']: raise HTTPException(422, 'Keep the original request type and warehouse')
    recipient = await resolve_recipient(db, user, body)
    if len({(line.product_id, line.bin_id) for line in body.items}) != len(body.items): raise HTTPException(422, 'Combine repeated product and bin lines')
    items = []
    for line in body.items:
        product = await db.products.find_one({'id': line.product_id, 'archived': {'$ne': True}}, session=session)
        bin_ = await db.bins.find_one({'id': line.bin_id, 'warehouse_id': body.warehouse_id, 'active': True}, session=session)
        if not product or not bin_: raise HTTPException(422, 'Choose an active product and bin in this warehouse')
        items.append({'product_id': product['id'], 'sku': product['sku'], 'name': product['name'], 'unit': product.get('unit', 'ea'), 'bin_id': bin_['id'], 'bin_code': bin_['code'], 'qty': line.qty})
    updated = {**recipient, 'items': items, 'driller_name': body.driller_name.strip(), 'request_date': body.request_date, 'notes': body.notes}
    before = {key: request.get(key) for key in updated}
    if before == updated: raise HTTPException(422, 'Change the request before saving')
    return before, updated
