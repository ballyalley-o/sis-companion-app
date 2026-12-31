"""Build a reviewable new-unit draft without copying unit-specific identity or history."""
import re
from fastapi import Depends, HTTPException
from equipment_setup import equipment_profile, preview_serial

def increment(value, offset, limit, separator='-'):
    match=re.search(r'(\d+)$',value)
    if match:
        suffix=str(int(match[1])+offset).zfill(len(match[1]))
        prefix=value[:match.start()]
    else:
        suffix=str(offset+1)
        prefix=value+separator
    return prefix[:max(0,limit-len(suffix))]+suffix

async def duplicate_draft(db, source, user, secret):
    if not secret: raise HTTPException(503,'Serial generation is not configured')
    original=source['code']
    legion=re.fullmatch(r'LGN[0-5](\d{2})',original)
    previous = (source.get("legion_id") or "").strip().upper()
    if legion and not re.search(r"\d+$", previous):
        previous = original
    category = re.fullmatch(r"LGN[0-5](\d{2})", previous)
    for offset in range(1,1001):
        if any(match and int(match[1]) + offset > 99 for match in (legion, category)):
            raise HTTPException(409,'No further asset numbers remain in this Legion category. Add equipment with a confirmed Kit ID instead')
        code=increment(original,offset,100)
        name=increment(source['name'],offset,160,' ')
        legion_id = increment(previous, offset, 100) if previous else ""
        conflicts = [{"code": code}, {"name": re.compile("^" + re.escape(name) + "$", re.I)}]
        if legion_id:
            conflicts.extend([{"legion_id": re.compile("^" + re.escape(legion_id) + "$", re.I)}, {"code": legion_id}])
        if not await db.equipment.find_one({"$or": conflicts}):
            break
    else:raise HTTPException(409,'No unused equipment ID was found. Add equipment with a manual ID')
    from domain.asset_code import generate, LEGION
    if LEGION.fullmatch(legion_id):
        code = legion_id
    elif not legion:
        stem = original[3:].rsplit('-',1)[0] if re.fullmatch(r'EQ-[A-Z]{3}(?:-[A-Z0-9]{1,6}){0,2}-[0-9]{3}',original) else ''
        code = await generate(db,source['name'],stem=stem)
        legion_id = code
    for _ in range(10):
        serial=preview_serial(user['id'],secret)
        if not await db.equipment.find_one({'serial_number':serial['serial_number']}): break
    else: raise HTTPException(503,'Could not generate a fresh serial number; retry the duplicate preview')
    profile=equipment_profile(source)
    rows=source.get('kit_items')
    if rows is None: rows=[{'name':name,'quantity':1} for name in source.get('kit_contents') or []]
    fields=('name','quantity','quantity_mode','measurement_value','measurement_unit','stock_product_id','stock_sku','tool_id')
    return {'source_id':source['id'],'draft':{'code':code,'name':name,'category':source.get('equipment_type') or source.get('category') or '', 'make_model':source.get('make_model') or '', 'warehouse_id':source['warehouse_id'],'asset_status':'Active','legion_id':legion_id, 'identifier':'' if LEGION.fullmatch(legion_id) else source.get('identifier') or '', 'serial_number':serial['serial_number'],'serial_reference_token':serial['serial_reference_token'],'generate_serial':'yes','track_registration':'yes' if profile['track_registration'] else 'no','track_service':'yes' if profile['track_service'] else 'no','duplicate_source_id':source['id']},'kit_items':[{key:row[key] for key in fields if row.get(key) is not None} | ({"register_state":"unchecked"} if row.get("register_state") else {}) for row in rows if not row.get("equipment_id")],'nicknames':source.get('nicknames') if source.get('nicknames') is not None else ([source['nickname']] if source.get('nickname') else [])}

def register_equipment_duplicate(api,db,roles,ensure_wh_access,secret):
    @api.post('/equipment/{eid}/duplicate-preview')
    async def duplicate(eid: str,user=Depends(roles('admin','manager'))):
        source=await db.equipment.find_one({'id':eid,'archived':{'$ne':True}})
        if not source:raise HTTPException(404,'Equipment not found')
        ensure_wh_access(user,source['warehouse_id'])
        return await duplicate_draft(db,source,user,secret)
