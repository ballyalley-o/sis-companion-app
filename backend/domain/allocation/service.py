from fastapi import Depends, HTTPException
from .schema import AllocationIn, GROUPS, GROUP_STATE

async def allocation_target(db, body, user, ensure_wh_access):
    target = body.model_dump(exclude={'reason', 'expected_version'}, mode='json')
    if body.kind == 'rig':
        rig = await db.rigs.find_one({'id': body.rig_id}, {'_id': 0})
        if not rig:
            raise HTTPException(422, 'Choose an existing rig')
        ensure_wh_access(user, rig.get('warehouse_id'))
        target.update(label=rig.get('legion_id') or rig['number'], state=rig.get('warehouse_id'))
    else:
        state = GROUP_STATE.get(body.group)
        if state:
            ensure_wh_access(user, state)
        target.update(label=body.group or 'Unassigned', state=state)
    return target

async def allocate(db, eid, body, user, ensure_wh_access, audit, iso):
    asset = await db.equipment.find_one({'id': eid, 'archived': {'$ne': True}})
    if not asset:
        raise HTTPException(404, 'Equipment not found')
    ensure_wh_access(user, asset['warehouse_id'])
    target = await allocation_target(db, body, user, ensure_wh_access)
    version = asset.get('allocation_version', 0)
    if version != body.expected_version:
        raise HTTPException(409, 'Allocation changed; refresh before saving')
    before = asset.get('allocation')
    event = {'at': iso(), 'by': user['name'], 'user_id': user['id'], 'before': before, 'after': target, 'reason': body.reason, 'version': version + 1}
    from equipment_events import registry_event
    transaction=await registry_event(db,asset,'Allocation cleared' if target['kind']=='unassigned' else 'Allocated' if not before or before.get('kind')=='unassigned' else 'Allocation transferred',user,event['at'],before=before,after=target,reason=body.reason,identity=f"{eid}:allocation:{version+1}")
    guard = {'allocation_version': version} if version else {'$or': [{'allocation_version': 0}, {'allocation_version': {'$exists': False}}]}
    result = await db.equipment.update_one({'id': eid, 'archived': {'$ne': True}, **guard}, {'$set': {'allocation': target, 'allocation_label': target['label'], 'updated_at': event['at']}, '$inc': {'allocation_version': 1}, '$push': {'allocation_history': event, 'registry_events':transaction}})
    if not result.matched_count:
        raise HTTPException(409, 'Allocation changed; refresh before saving')
    await audit(user, 'equipment.allocate', 'equipment', eid, event)
    return {'allocation': target, 'allocation_version': version + 1}

def register_allocation(api, db, roles, ensure_wh_access, audit, iso):
    @api.get('/equipment-allocation/options')
    async def options(user=Depends(roles('admin', 'manager'))):
        return {'groups': list(GROUPS)}

    @api.put('/equipment/{eid}/allocation')
    async def update(eid: str, body: AllocationIn, user=Depends(roles('admin', 'manager'))):
        return await allocate(db, eid, body, user, ensure_wh_access, audit, iso)
