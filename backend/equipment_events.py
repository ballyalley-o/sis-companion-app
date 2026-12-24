"""Registry activity is committed with the equipment, distinct from signed custody events."""
from uuid import uuid4

async def registry_event(db,equipment,action,user,at,before=None,after=None,reason='',identity=None):
    from equipment_handover import next_record_number
    event_id=identity or f"{equipment['id']}:registry:{uuid4().hex}"
    number=await next_record_number(db,event_id,equipment['id'])
    bin_=await db.bins.find_one({'id':equipment.get('home_bin_id')}) if equipment.get('home_bin_id') else None
    destination=(bin_ or {}).get('code') or equipment.get('storage_location_text') or ''
    return {'id':event_id,'record_number':number,'equipment_id':equipment['id'],'equipment_code':equipment['code'],'equipment_name':equipment.get('name') or equipment['code'],'warehouse_id':equipment['warehouse_id'],'action':action,'event_time':at,'at':at,'recorded_by':user['name'],'handed_over_by':'','received_by':'','rig_number':'','destination':destination,'destination_raw':destination,'due_back':'','condition':'Not checked','accessory_check':'Not checked','missing_items_damage':'Not checked','photo_reference':'','notes':reason or f"{action} by {user['name']}",'source':'registry','transaction_type':'registry','collector_signed':False,'date_precision':'datetime','before':before or {},'after':after or {}}
