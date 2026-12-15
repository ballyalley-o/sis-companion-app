"""Durable reservation ledger; warehouse quantities change only on collection."""
import hashlib
from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError
from domain.transfer.stock import available_filter

class RigPickup:
    def __init__(self,db,iso,audit):
        self.db,self.iso,self.audit=db,iso,audit

    async def create(self,rig,body,user):
        key=hashlib.sha256(f"{user['id']}:{body.client_ref}".encode()).hexdigest()
        request={**body.model_dump(),'rig_id':rig['id']}
        old=await self.db.rig_pickups.find_one({'id':key})
        if old:
            if old['request']!=request:raise HTTPException(409,'Allocation reference already used with different details')
            return await self.reserve(old,user)
        product=await self.db.products.find_one({'id':body.product_id,'archived':{'$ne':True}})
        bin_=await self.db.bins.find_one({'id':body.bin_id,'warehouse_id':rig.get('warehouse_id'),'active':True})
        if not product or not bin_:raise HTTPException(422,'Choose an active product and bin in the rig’s warehouse')
        doc={'_id':key,'id':key,'request':request,'rig_id':rig['id'],'rig_number':rig['number'],'warehouse_id':rig['warehouse_id'],'product_id':product['id'],'name':product['name'],'sku':product['sku'],'unit':product.get('unit','ea'),'bin_id':bin_['id'],'bin_code':bin_['code'],'quantity':body.quantity,'note':body.note,'status':'preparing','created_at':self.iso(),'created_by':user['name']}
        try:await self.db.rig_pickups.insert_one(dict(doc))
        except DuplicateKeyError:
            old=await self.db.rig_pickups.find_one({'id':key})
            if old['request']!=request:raise HTTPException(409,'Allocation reference already used')
            doc=old
        return await self.reserve(doc,user)

    def stock_key(self,row):
        return {key:row[key] for key in ('warehouse_id','bin_id','product_id')}

    async def reserve(self,row,user):
        identity=row['id']
        path=f'rig_allocation.{identity}'
        if row['status'] not in ('preparing','reserving','failed'):return await self.result(identity)
        await self.db.rig_pickups.update_one({'id':identity,'status':{'$in':['preparing','failed']}},{'$set':{'status':'reserving'}})
        current=await self.db.rig_pickups.find_one({'id':identity})
        if current['status']!='reserving':return await self.result(identity)
        if not await self.db.bins.find_one({'id':row['bin_id'],'active':True}) or not await self.db.products.find_one({'id':row['product_id'],'archived':{'$ne':True}}):
            await self.db.rig_pickups.update_one({'id':identity,'status':'reserving'},{'$set':{'status':'failed'}})
            raise HTTPException(409,'Source product or bin is no longer active; cancel this allocation')
        await self.db.stock.update_one({**self.stock_key(row),**available_filter(row['quantity']),path:{'$exists':False}},{'$inc':{'transfer_reserved':row['quantity']},'$set':{path:{'status':'reserved','quantity':row['quantity']}}})
        stock=await self.db.stock.find_one(self.stock_key(row)) or {}
        marker=stock.get('rig_allocation',{}).get(identity,{})
        if marker.get('status')!='reserved':
            await self.db.rig_pickups.update_one({'id':identity,'status':'reserving'},{'$set':{'status':'failed'}})
            raise HTTPException(409,'Not enough unreserved stock; refresh and adjust the allocation')
        changed=await self.db.rig_pickups.update_one({'id':identity,'status':'reserving'},{'$set':{'status':'reserved','reserved_at':self.iso()}})
        if changed.modified_count:await self.audit(user,'rig.pickup_reserved','rig',row['rig_id'],{'allocation_id':identity,'quantity':row['quantity'],'bin_code':row['bin_code']})
        return await self.result(identity)

    async def result(self,identity):
        return await self.db.rig_pickups.find_one({'id':identity},{'_id':0,'request':0})

    async def action(self,row,action,body,user):
        identity=row['id']
        path=f'rig_allocation.{identity}'
        if action=='reserve':return await self.reserve(row,user)
        final='collected' if action=='collect' else 'cancelled'
        pending='collecting' if action=='collect' else 'cancelling'
        if row['status']==final:return await self.result(identity)
        allowed=['reserved',pending] if action=='collect' else ['preparing','failed','reserved',pending]
        if row['status'] not in allowed:raise HTTPException(409,'Allocation changed; refresh before continuing')
        if action=='collect' and not body.collector:raise HTTPException(422,'Record the person collecting this allocation')
        await self.db.rig_pickups.update_one({'id':identity,'status':{'$in':allowed[:-1]}},{'$set':{'status':pending,'operation_by':user['name'],'operation_at':self.iso(),'collector':body.collector,'operation_note':body.note}})
        current=await self.db.rig_pickups.find_one({'id':identity})
        if current['status']!=pending:
            if current['status']==final:return await self.result(identity)
            raise HTTPException(409,'Allocation changed; refresh before continuing')
        change={'transfer_reserved':-row['quantity']}
        if action=='collect':change['qty']=-row['quantity']
        await self.db.stock.update_one({**self.stock_key(row),f'{path}.status':'reserved','transfer_reserved':{'$gte':row['quantity']},**({'qty':{'$gte':row['quantity']}} if action=='collect' else {})},{'$inc':change,'$set':{f'{path}.status':final}})
        stock=await self.db.stock.find_one(self.stock_key(row)) or {}
        marker=stock.get('rig_allocation',{}).get(identity,{})
        if action=='collect' and marker.get('status')!='collected':raise HTTPException(409,'Collection stock changed; retry this operation after reviewing stock')
        if action=='cancel' and marker.get('status') not in (None,'cancelled'):raise HTTPException(409,'Reservation changed; refresh before cancelling')
        if action=='collect':
            movement={'id':f'rig-pickup:{identity}','at':current['operation_at'],'type':'request_take','warehouse_id':row['warehouse_id'],'bin_id':row['bin_id'],'bin_code':row['bin_code'],'product_id':row['product_id'],'sku':row['sku'],'product_name':row['name'],'unit':row['unit'],'delta':-row['quantity'],'ref':{'type':'rig_pickup','id':identity},'rig_id':row['rig_id'],'rig_number':row['rig_number'],'driller_name':current['collector'],'user_name':current['operation_by'],'note':current['operation_note']}
            await self.db.movements.update_one({'_id':movement['id']},{'$setOnInsert':movement},upsert=True)
        changed=await self.db.rig_pickups.update_one({'id':identity,'status':pending},{'$set':{'status':final,'updated_at':self.iso()}})
        if changed.modified_count:await self.audit(user,'rig.pickup_'+final,'rig',row['rig_id'],{'allocation_id':identity,'quantity':row['quantity'],'by':current['operation_by'],'collector':current['collector'],'note':current['operation_note']})
        return await self.result(identity)
