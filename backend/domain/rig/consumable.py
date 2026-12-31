"""Current rig consumables, independent of pickup reservations and issue totals."""
import hashlib
from uuid import uuid4
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pymongo.errors import DuplicateKeyError
from domain.transfer.stock import available_filter

class ConsumableMovement(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    product_id:str=Field(min_length=1,max_length=100)
    bin_id:str=Field(default='',max_length=100)
    action:Literal['allocate','use','return']
    source:Literal['warehouse','existing']='warehouse'
    quantity:float=Field(gt=0,le=1e9,allow_inf_nan=False)
    note:str=Field(default='',max_length=500)
    client_ref:str=Field(min_length=8,max_length=100)
    confirm:Literal[True]
    @model_validator(mode='after')
    def details(self):
        if (self.source=='warehouse' or self.action=='return') and not self.bin_id: raise ValueError('Choose a warehouse bin')
        if (self.action!='allocate' or self.source=='existing') and len(self.note)<3: raise ValueError('Provide a reason or condition note')
        return self

class RigConsumable:
    def __init__(self,db,iso): self.db,self.iso=db,iso
    def balance_key(self,request):
        return hashlib.sha256(f"{request['warehouse_id']}:{request['rig_id']}:{request['product_id']}".encode()).hexdigest()
    def stock_key(self,request):
        return {key:request[key] for key in ('warehouse_id','bin_id','product_id')}
    async def marker(self,operation):
        request,identity=operation['request'],operation['_id']
        if request['source']=='existing':
            row=await self.db.rig_consumable_opening.find_one({'_id':self.balance_key(request)}) or {}
        else: row=await self.db.stock.find_one(self.stock_key(request)) or {}
        return row.get('rig_consumable_refs',{}).get(identity,False)
    async def move(self,rig,body,user):
        identity=hashlib.sha256(f"{user['id']}:{body.client_ref}".encode()).hexdigest()
        request={**body.model_dump(),'rig_id':rig['id'],'warehouse_id':rig['warehouse_id']}
        old=await self.db.rig_consumable_operations.find_one({'_id':identity})
        if not old:
            product=await self.db.products.find_one({'id':body.product_id})
            bin_=await self.db.bins.find_one({'id':body.bin_id,'warehouse_id':rig['warehouse_id'],'active':True}) if body.bin_id else None
            if not product or (body.action=='allocate' and product.get('archived')) or ((body.source=='warehouse' or body.action=='return') and not bin_): raise HTTPException(422,'Choose a valid product and active warehouse bin')
            old={'_id':identity,'request':request,'at':self.iso(),'sku':product['sku'],'product_name':product['name'],'unit':product.get('unit','ea'),'bin_code':bin_['code'] if bin_ else 'Existing rig balance','rig_number':rig['number'],'user_id':user['id'],'user_name':user['name'],'role':user['role']}
            try:await self.db.rig_consumable_operations.insert_one(dict(old))
            except DuplicateKeyError:old=await self.db.rig_consumable_operations.find_one({'_id':identity})
        if old['request']!=request:raise HTTPException(409,'This reference already has different details; retry the original movement')
        if not await self.marker(old):
            if body.action=='allocate' and not await self.db.products.find_one({'id':body.product_id,'archived':{'$ne':True}}):raise HTTPException(409,'Product changed; refresh before allocating')
            if (body.source=='warehouse' or body.action=='return') and not await self.db.bins.find_one({'id':body.bin_id,'warehouse_id':rig['warehouse_id'],'active':True}):raise HTTPException(409,'Bin changed; refresh before continuing')
        return await self.apply(old)
    async def apply(self,operation):
        request,identity=operation['request'],operation['_id']
        qty=request['quantity']
        rig_delta=qty if request['action']=='allocate' else -qty
        marker='rig_consumable_refs.'+identity
        key=self.stock_key(request)
        if request['source']=='warehouse':
            holding='rig_consumable_holdings.'+hashlib.sha256(request['rig_id'].encode()).hexdigest()
            delta=-qty if request['action']=='allocate' else qty if request['action']=='return' else 0
            guard=available_filter(qty) if request['action']=='allocate' else {holding:{'$gte':qty}}
            await self.db.stock.update_one({**key,**guard,marker:{'$exists':False}},{'$inc':{'qty':delta,holding:rig_delta},'$set':{marker:True,'rig_consumable_hidden.'+hashlib.sha256(request['rig_id'].encode()).hexdigest():False,**({'removed':False} if request['action']=='return' else {})}})
        else:
            balance=self.balance_key(request)
            await self.db.rig_consumable_opening.update_one({'_id':balance},{'$setOnInsert':{'rig_id':request['rig_id'],'warehouse_id':request['warehouse_id'],'product_id':request['product_id'],'quantity':0}},upsert=True)
            guard={'quantity':{'$gte':qty}} if rig_delta<0 else {}
            await self.db.rig_consumable_opening.update_one({'_id':balance,**guard,marker:{'$exists':False}},{'$inc':{'quantity':rig_delta},'$set':{marker:True,'hidden':False}})
        if not await self.marker(operation):raise HTTPException(409,'Not enough available warehouse stock or current rig balance; refresh quantities')
        if request['source']=='existing' and request['action']=='return':
            await self.db.stock.update_one(key,{'$setOnInsert':{'id':uuid4().hex,'qty':0}},upsert=True)
            credit='rig_consumable_return_refs.'+identity
            await self.db.stock.update_one({**key,credit:{'$exists':False}},{'$inc':{'qty':qty},'$set':{credit:True,'removed':False}})
        action=request['action']
        warehouse_delta=-qty if action=='allocate' and request['source']=='warehouse' else qty if action=='return' else 0
        kind='request_take' if warehouse_delta<0 else 'request_return' if warehouse_delta>0 else 'rig_consumable_'+('opening' if action=='allocate' else action)
        event={'id':'rig-consumable:'+identity,'at':operation['at'],'type':kind,**key,'rig_id':request['rig_id'],'rig_number':operation['rig_number'],'sku':operation['sku'],'product_name':operation['product_name'],'unit':operation['unit'],'bin_code':operation['bin_code'],'delta':warehouse_delta,'rig_delta':rig_delta,'source':request['source'],'user_name':operation['user_name'],'note':request['note'] or 'Allocated to rig possession','ref':{'type':'rig_consumable','id':identity}}
        await self.db.movements.update_one({'_id':event['id']},{'$setOnInsert':event},upsert=True)
        await self.db.audit_logs.update_one({'_id':event['id']},{'$setOnInsert':{'id':event['id'],'at':operation['at'],'user_id':operation['user_id'],'user_name':operation['user_name'],'role':operation['role'],'action':'rig.consumable_'+action,'entity':'rig','entity_id':request['rig_id'],'details':event}},upsert=True)
        await self.db.rig_consumable_operations.update_one({'_id':identity},{'$set':{'completed':True}})
        return {'id':identity,'status':'allocated' if action=='allocate' else action,'quantity':qty}
    async def summary(self,rig):
        if not rig.get('warehouse_id'):return {'items':[],'history':[]}
        for op in await self.db.rig_consumable_operations.find({'request.rig_id':rig['id'],'completed':{'$ne':True}}).to_list(None):
            if await self.marker(op):await self.apply(op)
        holding=hashlib.sha256(rig['id'].encode()).hexdigest()
        stock=await self.db.stock.find({'warehouse_id':rig['warehouse_id'],'rig_consumable_holdings.'+holding:{'$gte':0},'rig_consumable_hidden.'+holding:{'$ne':True}},{'_id':0}).to_list(None)
        opening=await self.db.rig_consumable_opening.find({'rig_id':rig['id'],'quantity':{'$gte':0},'hidden':{'$ne':True},'$or':[{'quantity':{'$gt':0}},{'rig_consumable_refs':{'$exists':True}},{'rig_consumable_corrections':{'$exists':True}}]},{'_id':0}).to_list(None)
        products={p['id']:p for p in await self.db.products.find({'id':{'$in':list({row['product_id'] for row in stock+opening})}},{'_id':0}).to_list(None)}
        bins={b['id']:b for b in await self.db.bins.find({'warehouse_id':rig['warehouse_id']},{'_id':0}).to_list(None)}
        totals={}
        for row in stock+opening:
            product=products.get(row['product_id'])
            if not product:continue
            item=totals.setdefault(product['id'],{'created_at':product.get('created_at'),'updated_at':product.get('updated_at'),'product_id':product['id'],'name':product['name'],'sku':product['sku'],'unit':product.get('unit','ea'),'quantity':0,'locations':[]})
            existing='quantity' in row
            quantity=row['quantity'] if existing else row['rig_consumable_holdings'][holding]
            item['quantity']+=quantity
            item['locations'].append({'source':'existing' if existing else 'warehouse','bin_id':'' if existing else row['bin_id'],'bin_code':'Existing rig balance' if existing else bins.get(row['bin_id'],{}).get('code',row['bin_id']),'quantity':quantity})
        history=await self.db.movements.find({'rig_id':rig['id'],'ref.type':{'$in':['rig_consumable','conversion']}},{'_id':0}).sort('at',-1).limit(100).to_list(100)
        return {'items':sorted(totals.values(),key=lambda x:x['name'].casefold()),'history':history}

def register_consumable(api,db,current_user,roles,rig_for,ensure_wh_access,iso):
    service=RigConsumable(db,iso)
    from .consumable_correction import register_consumable_correction
    register_consumable_correction(api,db,roles,rig_for,ensure_wh_access,iso,service)
    @api.get('/rig-accounts/{identity}/consumables')
    async def summary(identity:str,user=Depends(current_user)):
        return await service.summary(await rig_for(identity,user))
    @api.post('/rig-accounts/{identity}/consumables/movement')
    async def movement(identity:str,body:ConsumableMovement,user=Depends(roles('manager','admin'))):
        rig=await rig_for(identity,user)
        if not rig.get('warehouse_id') or rig.get('active') is False:raise HTTPException(422,'Choose an active rig with a warehouse')
        ensure_wh_access(user,rig['warehouse_id'])
        return await service.move(rig,body,user)
    return service

async def has_consumable_balance(db, *, product_id=None, bin_id=None):
    query={**({'product_id':product_id} if product_id else {}),**({'bin_id':bin_id} if bin_id else {}),'rig_consumable_holdings':{'$exists':True}}
    rows=await db.stock.find(query).to_list(None)
    if any(any(quantity>0 for quantity in row.get('rig_consumable_holdings',{}).values()) for row in rows):return True
    return bool(not bin_id and product_id and await db.rig_consumable_opening.find_one({'product_id':product_id,'quantity':{'$gt':0}}))
