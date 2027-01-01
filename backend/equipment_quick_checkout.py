"""Audited, replay-safe admin custody confirmation for allocated rigs."""
import hashlib
from datetime import datetime, time, timezone
from zoneinfo import ZoneInfo
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from equipment_handover import next_record_number
from equipment_reference import reference_paths

class QuickCheckoutIn(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    expected_allocation_version: int = Field(ge=0)
    reason: str = Field(min_length=3, max_length=1000)
    confirm_unchecked: Literal[True]
    client_ref: str = Field(min_length=8, max_length=100)

async def quick_checkout(db, eid, body, user, ensure_access, iso):
    if user.get('role') != 'admin':
        raise HTTPException(403, 'Only an administrator can confirm an unchecked sign-out')
    asset = await db.equipment.find_one({'id': eid, 'archived': {'$ne': True}})
    if not asset:
        raise HTTPException(404, 'Equipment not found')
    ensure_access(user, asset['warehouse_id'])
    identity = 'admin-quick:' + hashlib.sha256(f"{user['id']}:{eid}:{body.client_ref}".encode()).hexdigest()
    request = body.model_dump(mode='json')
    existing = await db.equipment_loans.find_one({'id': identity}, {'_id': 0})
    pending = asset.get('quick_checkout') or {}
    replay = existing or (pending.get('loan') if pending.get('id') == identity else None)
    if replay and replay.get('quick_checkout_request') != request:
        raise HTTPException(409, 'Sign-out reference already used with different details')
    if replay:
        loan = replay
    else:
        allocation = asset.get('allocation') or {}
        if allocation.get('kind') != 'rig' or allocation.get('tenure', 'permanent') not in ('permanent', 'temporary'):
            raise HTTPException(422, 'Quick sign-out requires an allocation to a rig')
        if asset.get('allocation_version', 0) != body.expected_allocation_version:
            raise HTTPException(409, 'Allocation changed; refresh before signing out')
        if asset.get('attached_to') or asset.get('status') != 'available' or asset.get('current_loan_id') or asset.get('stock_operation_id') or (asset.get('asset_status') or 'Active') != 'Active' or (asset.get('registry_status') or 'Available') != 'Available':
            raise HTTPException(409, 'Equipment is already on loan or held out of service')
        if await db.equipment_loans.find_one({'equipment_id': eid, 'status': 'out'}):
            raise HTTPException(409, 'An existing loan must be returned before signing out again')
        rig = await db.rigs.find_one({'id': allocation.get('rig_id'), 'active': {'$ne': False}})
        if not rig:
            raise HTTPException(422, 'The allocated rig is unavailable; update the allocation first')
        ensure_access(user, rig['warehouse_id'])
        at = iso()
        due = None
        if allocation.get('tenure') == 'temporary' and allocation.get('until'):
            zone = ZoneInfo('Australia/Sydney' if rig['warehouse_id'] == 'NSW' else 'Australia/Brisbane')
            end = datetime.fromisoformat(allocation['until']).date()
            deadline = datetime.combine(end, time.max, zone).astimezone(timezone.utc)
            if deadline < datetime.fromisoformat(at):
                raise HTTPException(409, 'Update the expired allocation before signing out')
            due = deadline.isoformat()
        note = 'Admin custody confirmation. No collector signature obtained. Equipment and kit contents were not checked; condition and missing items are to be determined. No stock has been issued. ' + body.reason
        number = await next_record_number(db, identity + ':Sign out', eid)
        loan = {'id': identity, 'equipment_id': eid, 'equipment_code': asset['code'],
                'equipment_name': asset['name'], 'warehouse_id': asset['warehouse_id'],
                'driller_id': None, 'driller_name': 'Rig ' + rig['number'], 'rig_number': rig['number'], 'rig_id': rig['id'],
                'status': 'out', 'checkout_at': at, 'due_at': due, 'indefinite': due is None,
                'checkout_condition': 'To be determined', 'checkout_notes': note, 'checkout_photos': [],
                'reference_photos_at_checkout': reference_paths(asset), 'return_at': None,
                'return_condition': None, 'return_notes': None, 'return_photos': [],
                'checked_out_by': user['name'], 'collector_signature': [], 'signature_waived': True,
                'verification_status': 'Not checked', 'handover_mode': 'admin_quick',
                'checkout_record_number': number, 'checkout_handed_over_by': '',
                'checkout_received_by': 'Rig ' + rig['number'], 'checkout_destination': '',
                'checkout_contents_confirmed': False, 'checkout_kit_checklist': [],
                'checkout_accessory_check': 'Not checked', 'checkout_missing_items_damage': 'To be determined — contents not checked',
                'quick_checkout_request': request, 'allocation_version_at_checkout': body.expected_allocation_version}
        # Persist recovery intent together with custody. A retry completes the
        # same loan after interruption, without creating another handover.
        guard = {'id': eid, 'attached_to': None, 'kit_items': asset.get('kit_items'), 'status': 'available', 'current_loan_id': None, 'stock_operation_id': None,
                 'allocation': allocation, 'archived': {'$ne': True}, 'asset_status': asset.get('asset_status'),
                 'registry_status': asset.get('registry_status')}
        guard.update({'allocation_version': body.expected_allocation_version} if body.expected_allocation_version else {'$or': [{'allocation_version': 0}, {'allocation_version': {'$exists': False}}]})
        from equipment_attachment import attached_ids
        if attached_ids(asset):
            from equipment_group import group_checkout
            from types import SimpleNamespace
            selection = SimpleNamespace(kit_equipment_ids=sorted(attached_ids(asset)), stock_takes=[], allocation_guard=guard)
            return await group_checkout(db, selection, user, asset, loan, None)
        result = await db.equipment.update_one(guard, {'$set': {'status': 'checked_out', 'current_loan_id': identity, 'quick_checkout': {'id': identity, 'loan': loan}}})
        if not result.matched_count:
            current = await db.equipment.find_one({'id': eid, 'quick_checkout.id': identity})
            if not current or current['quick_checkout']['loan'].get('quick_checkout_request') != request:
                raise HTTPException(409, 'Equipment or allocation changed; refresh before signing out')
            loan = current['quick_checkout']['loan']
    await db.equipment_loans.update_one({'id': identity}, {'$setOnInsert': dict(loan)}, upsert=True)
    await db.audit_logs.update_one({'_id': identity}, {'$setOnInsert': {'id': identity, 'at': loan['checkout_at'],
        'user_id': user['id'], 'user_name': user['name'], 'role': user['role'], 'action': 'equipment.quick_checkout',
        'entity': 'equipment', 'entity_id': eid, 'details': {'loan_id': identity, 'rig_id': loan['rig_id'],
        'reason': body.reason, 'signature_waived': True, 'verification_status': 'Not checked', 'due_at': loan['due_at']}}}, upsert=True)
    return await db.equipment_loans.find_one({'id': identity}, {'_id': 0})

def register_quick_checkout(api, db, roles, ensure_access, iso):
    @api.post('/equipment/{eid}/quick-checkout')
    async def confirm(eid: str, body: QuickCheckoutIn, user=Depends(roles('admin'))):
        return await quick_checkout(db, eid, body, user, ensure_access, iso)
