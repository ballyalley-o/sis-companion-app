from warehouse import WarehouseId
"""Restore a published position without replacing its identity or publishing a new layout."""
from typing import Literal
from fastapi import Depends,HTTPException
from pydantic import BaseModel,Field,ConfigDict
from .identity import canonical_location,layout_codes
from .repository import WarehouseRepository,read_layout

class PositionRepair(BaseModel):
    model_config=ConfigDict(extra="forbid",str_strip_whitespace=True)
    warehouse_id:WarehouseId
    code:str=Field(min_length=1,max_length=80)
    expected_revision:int=Field(ge=0)
    reason:str=Field(min_length=3,max_length=500)
    confirm:Literal[True]

def register_position_repair(api,db,roles,audit,iso,nid):
    @api.post('/bins/restore-position')
    async def restore(body:PositionRepair,user=Depends(roles('admin'))):
        try:code=canonical_location(body.code)
        except ValueError as error:raise HTTPException(422,str(error))
        repository=WarehouseRepository(db)
        async with repository.lock(body.warehouse_id,user['id'],iso()):
            plan=await read_layout(db,body.warehouse_id)
            if plan['revision']!=body.expected_revision:raise HTTPException(409,'Layout changed; refresh before restoring this position')
            section=layout_codes(plan['sections']).get(code)
            if not section:raise HTTPException(422,'This position is not in the published layout. Edit the layout first.')
            rows=await db.bins.find({'warehouse_id':body.warehouse_id},{'_id':0}).to_list(10000)
            matches=[]
            for row in rows:
                try:
                    if canonical_location(row['code'])==code:matches.append(row)
                except ValueError:continue
            if len(matches)>1:raise HTTPException(409,'Multiple bin records match this code; ask an administrator to review them')
            old=matches[0] if matches else None
            if old and old.get('active') and old['code']==code:return old
            event={'at':iso(),'by':user['name'],'reason':body.reason,'code':code,'previous_active':old.get('active') if old else None}
            if old:
                update={'$set':{'active':True,'code':code,'updated_at':event['at']},'$push':{'restoration_history':event}}
                if old['code']!=code:update['$addToSet']={'aliases':old['code']}
                await db.bins.update_one({'id':old['id']},update)
                identity=old['id']
            else:
                identity=nid()
                await db.bins.insert_one({'id':identity,'code':code,'warehouse_id':body.warehouse_id,'active':True,'zone':section['area'],'name':'','description':'','restoration_history':[event]})
            await audit(user,'bin.restore','bin',identity,{'before':old,'after':event})
            return await db.bins.find_one({'id':identity},{'_id':0})
