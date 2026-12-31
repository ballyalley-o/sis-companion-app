"""Independent tool balances, including items already carried by a rig."""
import hashlib
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pymongo.errors import DuplicateKeyError
from domain.transfer.stock import available_filter, available_quantity

class ToolMovementLine(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    tool_id:str=Field(min_length=1,max_length=100)
    bin_id:str=Field(default='',max_length=100)
    action:Literal['allocate','return']
    source:Literal['warehouse','existing']='warehouse'
    quantity:float=Field(gt=0,le=1e9,allow_inf_nan=False)
    note:str=Field(min_length=3,max_length=500)
    @model_validator(mode='after')
    def bin_required(self):
        if (self.source=='warehouse' or self.action=='return') and not self.bin_id:raise ValueError('Choose a warehouse bin')
        return self

class ToolMovement(ToolMovementLine):
    client_ref:str=Field(min_length=8,max_length=100)
    confirm:Literal[True]

class ToolInventory:
    def __init__(self,db,iso):self.db,self.iso=db,iso
    def stock_key(self,request):
        return {'warehouse_id':request['warehouse_id'],'tool_id':request['tool_id'],'bin_id':'' if request.get('source','warehouse')=='existing' else request['bin_id']}
    async def move(self,rig,body,user):
        identity=hashlib.sha256(f"{user['id']}:{body.client_ref}".encode()).hexdigest()
        request={**body.model_dump(),'rig_id':rig['id'],'warehouse_id':rig['warehouse_id']}
        operation=await self.db.tool_operations.find_one({'_id':identity})
        if not operation:
            tool=await self.db.tools.find_one({'id':body.tool_id,'archived':{'$ne':True}})
            bin_=await self.db.bins.find_one({'id':body.bin_id,'warehouse_id':rig['warehouse_id'],'active':True}) if body.bin_id else None
            if not tool or ((body.source=='warehouse' or body.action=='return') and not bin_):raise HTTPException(422,'Choose an active catalogue item and warehouse bin')
            operation={'_id':identity,'request':request,'at':self.iso(),'tool_name':tool['name'],'code':tool['code'],'unit':tool.get('unit','ea'),'bin_code':bin_['code'] if bin_ else 'Existing rig balance','user_name':user['name'],'rig_number':rig['number']}
            try:await self.db.tool_operations.insert_one(dict(operation))
            except DuplicateKeyError:operation=await self.db.tool_operations.find_one({'_id':identity})
        if {**operation['request'],'source':operation['request'].get('source','warehouse')}!=request:raise HTTPException(409,'This movement reference already has different details; retry the original movement')
        key=self.stock_key(request)
        stock=await self.db.tool_stock.find_one(key) or {}
        if not stock.get('rig_tool_operations',{}).get(identity):
            if not await self.db.tools.find_one({'id':body.tool_id,'archived':{'$ne':True}}):raise HTTPException(409,'Catalogue item changed; refresh before assigning')
            if (body.source=='warehouse' or body.action=='return') and not await self.db.bins.find_one({'id':body.bin_id,'warehouse_id':rig['warehouse_id'],'active':True}):raise HTTPException(409,'Warehouse bin changed; refresh before continuing')
        return await self.apply(operation)
    async def apply(self,operation):
        request,identity=operation['request'],operation['_id']
        existing=request.get('source','warehouse')=='existing'
        key=self.stock_key(request)
        holding='rig_tool_holdings.'+hashlib.sha256(request['rig_id'].encode()).hexdigest()
        marker='rig_tool_operations.'+identity
        quantity=request['quantity']
        delta=-quantity if request['action']=='allocate' else quantity
        if existing:
            stock_id=hashlib.sha256(f"{request['tool_id']}:{request['warehouse_id']}:".encode()).hexdigest()
            await self.db.tool_stock.update_one({'_id':stock_id},{'$setOnInsert':{**key,'id':stock_id,'qty':0}},upsert=True)
        guard=available_filter(quantity) if request['action']=='allocate' and not existing else {holding:{'$gte':quantity}} if request['action']=='return' else {}
        await self.db.tool_stock.update_one({**key,**guard,marker:{'$exists':False}},{'$inc':{'qty':0 if existing else delta,holding:-delta},'$set':{marker:True,'removed':False}})
        stock=await self.db.tool_stock.find_one(key) or {}
        if not stock.get('rig_tool_operations',{}).get(identity):raise HTTPException(409,'Not enough warehouse or rig-held quantity; refresh balances')
        if existing and request['action']=='return':
            destination={**key,'bin_id':request['bin_id']}
            stock_id=hashlib.sha256(f"{request['tool_id']}:{request['warehouse_id']}:{request['bin_id']}".encode()).hexdigest()
            await self.db.tool_stock.update_one({'_id':stock_id},{'$setOnInsert':{**destination,'id':stock_id,'qty':0}},upsert=True)
            credit='rig_tool_return_refs.'+identity
            await self.db.tool_stock.update_one({**destination,credit:{'$exists':False}},{'$inc':{'qty':quantity},'$set':{credit:True,'removed':False}})
        return await self.record(operation)
    async def record(self,operation):
        request,identity=operation['request'],operation['_id']
        existing=request.get('source','warehouse')=='existing'
        quantity=request['quantity']
        delta=-quantity if request['action']=='allocate' else quantity
        kind='rig_tool_existing' if existing and request['action']=='allocate' else 'rig_tool_'+request['action']
        event={'id':'rig-tool:'+identity,'at':operation['at'],'type':kind,**{key:request[key] for key in ('warehouse_id','bin_id','tool_id','rig_id')},'bin_code':operation['bin_code'],'tool_name':operation['tool_name'],'code':operation['code'],'unit':operation['unit'],'delta':0 if kind=='rig_tool_existing' else delta,'rig_delta':-delta,'quantity':quantity,'source':request.get('source','warehouse'),'rig_number':operation['rig_number'],'user_name':operation['user_name'],'note':request['note'],'ref':{'type':'rig_tool','id':identity}}
        await self.db.tool_movements.update_one({'_id':event['id']},{'$setOnInsert':event},upsert=True)
        await self.db.tool_operations.update_one({'_id':identity},{'$set':{'completed':True}})
        return {'ok':True,'movement_id':event['id']}
    async def summary(self,rig):
        if not rig.get('warehouse_id'):return {'items':[],'history':[],'warehouse_id':None}
        holding=hashlib.sha256(rig['id'].encode()).hexdigest()
        for operation in await self.db.tool_operations.find({**({'request.rig_id':rig['id']} if rig['id'] else {'request.warehouse_id':rig['warehouse_id']}),'completed':{'$ne':True}}).to_list(None):
            source=await self.db.tool_stock.find_one(self.stock_key(operation['request'])) or {}
            if source.get('rig_tool_operations',{}).get(operation['_id']):await self.apply(operation)
        stock=await self.db.tool_stock.find({'warehouse_id':rig['warehouse_id']},{'_id':0}).to_list(None)
        tools={tool['id']:tool for tool in await self.db.tools.find({},{'_id':0}).to_list(None)}
        bins={b['id']:b for b in await self.db.bins.find({},{'_id':0}).to_list(None)}
        def empty(tool):
            return {'created_at':tool.get('created_at'),'updated_at':tool.get('updated_at'),'tool_id':tool['id'],'name':tool['name'],'code':tool['code'],'unit':tool.get('unit','ea'),'kind':tool.get('kind','tool'),'category':tool.get('category',''),'previous_codes':tool.get('previous_codes',[]),'aliases':tool.get('aliases',[]),'source_sections':tool.get('source_sections',[]),'suggested_quantity':tool.get('suggested_quantity'),'note':tool.get('note',''),'quantity_recorded':False,'home_warehouse_id':tool.get('warehouse_id'),'minimum_quantity':tool.get('minimum_quantity',0),'warehouse_quantity':0,'available_quantity':0,'rig_quantity':0,'all_rig_quantity':0,'total_quantity':0,'locations':[]}
        totals={tool['id']:empty(tool) for tool in tools.values() if not tool.get('archived')}
        for row in stock:
            tool=tools.get(row['tool_id'])
            if not tool or tool.get('archived'):continue
            item=totals.setdefault(tool['id'],empty(tool));item['quantity_recorded']=True;held=row.get('rig_tool_holdings',{});own=held.get(holding,0)
            item['warehouse_quantity']+=row.get('qty',0);item['available_quantity']+=available_quantity(row);item['rig_quantity']+=own;item['all_rig_quantity']+=sum(held.values())
            existing=not row['bin_id'];bin_=bins.get(row['bin_id'],{})
            item['locations'].append({'source':'existing' if existing else 'warehouse','bin_id':row['bin_id'],'bin_code':'Existing rig balance' if existing else bin_.get('code',row['bin_id']),'warehouse_quantity':row.get('qty',0),'available_quantity':available_quantity(row),'rig_quantity':own,'active':(existing or bin_.get('active') is True) and not tool.get('archived',False)})
        for item in totals.values():item['total_quantity']=item['warehouse_quantity']+item['all_rig_quantity']
        history=await self.db.tool_movements.find({**({'rig_id':rig['id']} if rig['id'] else {'warehouse_id':rig['warehouse_id']}),'type':{'$in':['rig_tool_allocate','rig_tool_return','rig_tool_existing','rig_tool_correction','inventory_conversion']}},{'_id':0}).sort('at',-1).limit(100).to_list(100)
        return {'items':sorted(totals.values(),key=lambda x:x['name'].casefold()),'history':history,'warehouse_id':rig['warehouse_id']}

def register_tool_inventory(api,db,current_user,roles,rig_for,ensure_wh_access,iso):
    from .batch import ToolBatch, ToolMovementBatch
    from .correction import register_tool_correction
    register_tool_correction(api,db,roles,rig_for,ensure_wh_access,iso)
    service=ToolInventory(db,iso)
    batch=ToolMovementBatch(db,service,iso)
    @api.post('/rig-accounts/{identity}/tools/batch')
    async def movements(identity:str,body:ToolBatch,user=Depends(roles('manager','admin'))):
        rig=await rig_for(identity,user)
        if not rig.get('warehouse_id') or rig.get('active') is False:raise HTTPException(422,'Choose an active rig with a warehouse')
        ensure_wh_access(user,rig['warehouse_id'])
        return await batch.submit(rig,body,user)
    @api.get('/rig-accounts/{identity}/tools')
    async def summary(identity:str,user=Depends(current_user)):
        return await service.summary(await rig_for(identity,user))
    @api.post('/rig-accounts/{identity}/tools/movement')
    async def movement(identity:str,body:ToolMovement,user=Depends(roles('manager','admin'))):
        rig=await rig_for(identity,user)
        if not rig.get('warehouse_id') or rig.get('active') is False:raise HTTPException(422,'Choose an active rig with a warehouse')
        ensure_wh_access(user,rig['warehouse_id'])
        return await service.move(rig,body,user)
