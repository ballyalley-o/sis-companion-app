"""Read-only, warehouse-scoped breakdown of the authoritative tool ledger."""
import hashlib
from fastapi import HTTPException
from account_policy import can_view_rig

async def tool_holdings(db,tid,warehouse,user,iso):
    tool=await db.tools.find_one({'id':tid},{'_id':0,'id':1,'code':1,'name':1,'unit':1})
    if not tool:raise HTTPException(404,'Tool not found')
    buckets=await db.tool_stock.find({'tool_id':tid,'warehouse_id':warehouse},{'_id':0,'qty':1,'rig_tool_holdings':1}).to_list(None)
    rigs={hashlib.sha256(row['id'].encode()).hexdigest():row for row in await db.rigs.find({}, {'_id':0,'id':1,'number':1,'legion_id':1,'warehouse_id':1}).to_list(None)}
    warehouse_quantity=sum(row.get('qty',0) for row in buckets)
    held={}
    for bucket in buckets:
        for identity,quantity in bucket.get('rig_tool_holdings',{}).items():held[identity]=held.get(identity,0)+quantity
    rows=[];restricted=0;unlinked=0
    for identity,quantity in held.items():
        if not quantity:continue
        rig=rigs.get(identity)
        if not rig:unlinked+=quantity
        elif not can_view_rig(user,rig):restricted+=quantity
        else:rows.append({'rig_id':rig['id'],'rig_number':rig.get('number') or rig.get('legion_id') or 'Rig','quantity':quantity})
    return {'tool_id':tid,'code':tool.get('code',''),'name':tool['name'],'unit':tool.get('unit') or 'ea','warehouse_id':warehouse,'recorded':bool(buckets),'warehouse_quantity':warehouse_quantity,'rig_quantity':sum(held.values()),'total_quantity':warehouse_quantity+sum(held.values()),'rigs':rows,'restricted_quantity':restricted,'unlinked_quantity':unlinked,'recorded_at':iso()}
