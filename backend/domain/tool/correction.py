"""Compare-and-set rig corrections retain their event in the balance for safe retries."""
import hashlib
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from domain.transfer.stock import available_filter

class ToolCorrection(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    tool_id: str = Field(min_length=1, max_length=100)
    bin_id: str = Field(default='', max_length=100)
    expected_quantity: float = Field(ge=0, le=1e9, allow_inf_nan=False)
    quantity: float = Field(ge=0, le=1e9, allow_inf_nan=False)
    note: str = Field(min_length=3, max_length=500)
    client_ref: str = Field(min_length=8, max_length=100)
    confirm: Literal[True]

def register_tool_correction(api, db, roles, rig_for, access, iso):
    @api.post('/rig-accounts/{identity}/tools/correction')
    async def correct(identity: str, body: ToolCorrection, user=Depends(roles('manager','admin'))):
        rig = await rig_for(identity, user)
        if not rig.get('warehouse_id') or rig.get('active') is False: raise HTTPException(422, 'Choose an active rig with a warehouse')
        access(user, rig['warehouse_id'])
        tool = await db.tools.find_one({'id':body.tool_id, 'archived':{'$ne':True}})
        if not tool: raise HTTPException(404, 'Tool not found')
        key = {'tool_id':body.tool_id, 'warehouse_id':rig['warehouse_id'], 'bin_id':body.bin_id}
        ref = hashlib.sha256(f"{user['id']}:{rig['id']}:{body.client_ref}".encode()).hexdigest()
        holding = 'rig_tool_holdings.' + hashlib.sha256(rig['id'].encode()).hexdigest()
        marker = 'rig_tool_corrections.' + ref
        request = body.model_dump()
        delta = body.quantity - body.expected_quantity
        if not delta: raise HTTPException(422, 'Change the quantity before saving')
        event = {'id':'rig-tool-correction:'+ref, 'type':'rig_tool_correction', 'at':iso(), **key, 'rig_id':rig['id'], 'rig_number':rig['number'], 'tool_name':tool['name'], 'code':tool['code'], 'unit':tool.get('unit','ea'), 'before':body.expected_quantity, 'after':body.quantity, 'rig_delta':delta, 'delta':-delta if body.bin_id else 0, 'quantity':abs(delta), 'note':body.note, 'user_name':user['name'], 'user_id':user['id'], 'bin_code':'Existing rig balance'}
        if body.bin_id:
            bin_ = await db.bins.find_one({'id':body.bin_id,'warehouse_id':rig['warehouse_id']})
            if not bin_: raise HTTPException(422, 'Source bin not found')
            event['bin_code'] = bin_['code']
        guard = available_filter(delta) if body.bin_id and delta > 0 else {}
        await db.tool_stock.update_one({**key, holding:body.expected_quantity, marker:{'$exists':False}, **guard}, {'$set':{holding:body.quantity,marker:{'request':request,'event':event}}, '$inc':{'qty':-delta if body.bin_id else 0}})
        stock = await db.tool_stock.find_one(key) or {}
        saved = stock.get('rig_tool_corrections',{}).get(ref)
        if not saved: raise HTTPException(409,'Balance changed or warehouse availability is insufficient; reopen the correction')
        if saved['request'] != request: raise HTTPException(409,'Retry the original correction without changing its details')
        await db.tool_movements.update_one({'_id':saved['event']['id']},{'$setOnInsert':saved['event']},upsert=True)
        return {'ok':True, 'before':saved['event']['before'], 'after':saved['event']['after']}
