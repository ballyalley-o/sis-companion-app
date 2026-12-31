from datetime import date, datetime, timedelta, timezone
from uuid import uuid4
import re
from rig_identity import rig_numbers
from domain.usage.summary import summarise_usage
from typing import Literal
from fastapi import Depends, HTTPException
from account_policy import can_view_rig
from domain.usage.query import usage_pipeline
from .pickup import RigPickup
from domain.tool.inventory import register_tool_inventory
from .schema import PickupIn,PickupAction,ToolIn,PickupBatch,ToolBatch
from .batch import RigBatch
from .consumable import register_consumable

def register_rig_content(api,db,current_user,roles,ensure_wh_access,audit,iso):
    from .allocation_report import register_allocation_report
    register_allocation_report(api,db,current_user,iso)
    from .report_history import register_report_history
    register_report_history(api,db,current_user,iso)
    pickup=RigPickup(db,iso,audit)
    async def rig_for(identity,user):
        rig=await db.rigs.find_one({'id':identity},{'_id':0})
        if not rig:raise HTTPException(404,'Rig not found')
        if not can_view_rig(user,rig):raise HTTPException(403,'Rig outside your account access')
        return rig

    register_tool_inventory(api, db, current_user, roles, rig_for, ensure_wh_access, iso)
    consumable=register_consumable(api,db,current_user,roles,rig_for,ensure_wh_access,iso)
    batch=RigBatch(db,pickup,iso,consumable)

    @api.get('/rig-accounts/{identity}/contents')
    async def contents(identity:str,user=Depends(current_user)):
        rig=await rig_for(identity,user)
        # Share reporting rules so requests, dispatched orders and pickup issues never double count.
        end=datetime.now(timezone.utc).date()+timedelta(days=1)
        pipeline=usage_pipeline(rig.get('warehouse_id'),datetime(1970,1,1,tzinfo=timezone.utc),datetime.combine(end,datetime.min.time(),tzinfo=timezone.utc),'year')
        rigs=await db.rigs.find({},{'_id':0}).to_list(None)
        equipment=await db.equipment.find({'rig_id':{'$in':[row['id'] for row in rigs]}},{'_id':0}).to_list(None)
        by_rig={item.get('rig_id'):item for item in equipment}
        aliases={}
        for item in rigs:
            for number in rig_numbers(item,by_rig.get(item['id'],{})):
                aliases.setdefault(number.casefold(),set()).add(item['id'])
        legacy=[value for value,owners in aliases.items() if owners=={identity}]
        scope={'$or':[{'rig_id':identity},{'rig_id':{'$in':[None,'']},'rig_number':{'$regex':'^(?:'+'|'.join(re.escape(value) for value in legacy)+')$','$options':'i'}}]} if legacy else {'rig_id':identity}
        pipeline[0]['$match']['$and']=[scope]
        for stage in pipeline:
            if '$unionWith' in stage:stage['$unionWith']['pipeline'][0]['$match']['$and']=[scope]
        raw=await db.movements.aggregate(pipeline,allowDiskUse=True).to_list(20001)
        if len(raw)>20000:raise HTTPException(422,'Rig history is too large for this view; contact an administrator')
        report=summarise_usage(raw,rigs,equipment,{},period='year',start=date(1970,1,1),end=end,warehouse=rig.get('warehouse_id'),rig_id=identity)
        return {'products':report['detail'],'loans':await db.equipment_loans.find({'$and':[scope,{'warehouse_id':rig.get('warehouse_id'),'status':'out'}]},{'_id':0,'id':1,'equipment_id':1,'equipment_code':1,'equipment_name':1,'driller_name':1,'status':1,'due_at':1}).to_list(1000),'tools':await db.rig_contents.find({'rig_id':identity},{'_id':0,'creation_fingerprint':0}).sort('name',1).to_list(1000),'pickup':await db.rig_pickups.find({'rig_id':identity},{'_id':0,'request':0}).sort('created_at',-1).to_list(1000)}

    @api.post('/rig-accounts/{identity}/pickup')
    async def allocate(identity:str,body:PickupIn,user=Depends(roles('manager','admin'))):
        rig=await rig_for(identity,user)
        if not rig.get('warehouse_id') or rig.get('active') is False:raise HTTPException(422,'Choose an active rig with a warehouse')
        ensure_wh_access(user,rig['warehouse_id'])
        return await pickup.create(rig,body,user)

    @api.post('/rig-accounts/{identity}/consumables/batch')
    async def allocate_consumable(identity:str,body:PickupBatch,user=Depends(roles('manager','admin'))):
        rig=await rig_for(identity,user)
        if not rig.get('warehouse_id') or rig.get('active') is False:raise HTTPException(422,'Choose an active rig with a warehouse')
        ensure_wh_access(user,rig['warehouse_id'])
        return await batch.submit('consumable',rig,body,user)

    @api.post('/rig-accounts/{identity}/pickup/batch')
    async def allocate_batch(identity:str,body:PickupBatch,user=Depends(roles('manager','admin'))):
        rig=await rig_for(identity,user)
        if not rig.get('warehouse_id') or rig.get('active') is False:raise HTTPException(422,'Choose an active rig with a warehouse')
        ensure_wh_access(user,rig['warehouse_id'])
        return await batch.submit('pickup',rig,body,user)

    @api.post('/rig-accounts/{identity}/contents/batch')
    async def add_tool_batch(identity:str,body:ToolBatch,user=Depends(roles('manager','admin'))):
        rig=await rig_for(identity,user)
        return await batch.submit('tool',rig,body,user)

    @api.post('/rig-accounts/{identity}/pickup/{allocation}/{action}')
    async def act(identity:str,allocation:str,action:Literal['collect','cancel','reserve'],body:PickupAction,user=Depends(roles('manager','admin'))):
        await rig_for(identity,user)
        row=await db.rig_pickups.find_one({'id':allocation,'rig_id':identity})
        if not row:raise HTTPException(404,'Allocation not found')
        ensure_wh_access(user,row['warehouse_id'])
        return await pickup.action(row,action,body,user)

    @api.post('/rig-accounts/{identity}/contents')
    async def add_tool(identity:str,body:ToolIn,user=Depends(roles('manager','admin'))):
        await rig_for(identity,user)
        doc={'id':uuid4().hex,'rig_id':identity,**body.model_dump(exclude={'expected_version'}),'version':0,'updated_at':iso(),'updated_by':user['name']}
        await db.rig_contents.insert_one(dict(doc))
        await audit(user,'rig.contents_add','rig',identity,doc)
        return doc

    @api.put('/rig-accounts/{identity}/contents/{item}')
    async def update_tool(identity:str,item:str,body:ToolIn,user=Depends(roles('manager','admin'))):
        await rig_for(identity,user)
        old=await db.rig_contents.find_one({'id':item,'rig_id':identity},{'_id':0})
        if not old:raise HTTPException(404,'Rig item not found')
        values=body.model_dump(exclude={'expected_version'})
        for field in ('category','details','identifier','detail_fields'):
            if field not in body.model_fields_set:
                values.pop(field,None)
        event={'at':iso(),'by':user['name'],'reason':body.note,'before':{key:old.get(key) for key in ('name','quantity','unit','category','details','identifier','detail_fields')},'after':{**{key:old.get(key) for key in ('name','quantity','unit','category','details','identifier','detail_fields')},**values}}
        result=await db.rig_contents.update_one({'id':item,'rig_id':identity,'version':body.expected_version},{'$set':{**values,'updated_at':event['at'],'updated_by':user['name']},'$inc':{'version':1},'$push':{'history':event}})
        if not result.matched_count:raise HTTPException(409,'Rig contents changed; reopen before editing')
        await audit(user,'rig.contents_update','rig',identity,event)
        return {'ok':True}
