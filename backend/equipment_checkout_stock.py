"""Journalled stock collection at equipment sign-out for standalone MongoDB. Debits and rollback are replayable."""
import hashlib
from datetime import datetime, timedelta, timezone
import uuid
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pymongo.errors import DuplicateKeyError
from domain.transfer.stock import available_filter
from inventory_mode import INTERNAL

class StockTake(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=160)
    product_id: str = Field(min_length=1, max_length=100)
    bin_id: str = Field(min_length=1, max_length=100)
    quantity: float = Field(gt=0, le=1000000, allow_inf_nan=False)

class CheckoutStockField(BaseModel):
    stock_takes: list[StockTake] = Field(default_factory=list, max_length=100)
    client_ref: str | None = Field(default=None, min_length=8, max_length=100)
    stock_takes_confirmed: bool = False

    @model_validator(mode='after')
    def confirmed_take(self):
        if self.stock_takes and (not self.client_ref or not self.stock_takes_confirmed):
            raise ValueError('Confirm the selected stock quantities and source bins before sign-out')
        if len({line.name.casefold() for line in self.stock_takes}) != len(self.stock_takes):
            raise ValueError('Use one source and quantity for each stock-linked kit item')
        return self

class EquipmentCheckoutStock:
    def __init__(self, db, iso, session=None):
        self.options = {"session": session} if session is not None else {}
        self.db, self.iso = db, iso

    def identity(self, body, user, target):
        return hashlib.sha256(f"{user['id']}:{target}:{body.client_ref}".encode()).hexdigest()

    async def resume(self, body, user, target):
        if not body.stock_takes: return None
        old = await self.db.equipment_checkout_stock.find_one({'_id':self.identity(body,user,target)}, **self.options)
        if not old: return None
        if old['request'] != body.model_dump(mode='json', exclude={'kit_equipment_ids'} if not getattr(body,'kit_equipment_ids',None) else set()):
            raise HTTPException(409,'This sign-out reference has different details. Retry its original stock selection')
        return await self.run(old)

    async def save(self, body, user, equipment, loan):
        if not INTERNAL: raise HTTPException(422,'Stock collection requires internal inventory mode')
        definitions={item['name'].casefold():item for item in equipment.get('kit_items') or []}
        checked={item.name.casefold():item for item in body.kit_checklist}
        lines=[]
        for take in body.stock_takes:
            item=definitions.get(take.name.casefold())
            check=checked.get(take.name.casefold())
            if not item or item.get('stock_product_id') != take.product_id or not check or not check.reviewed:
                raise HTTPException(422,'Stock taken must match a checked stock-linked kit item')
            present=check.counted_quantity if check.counted_quantity is not None else (1 if check.status=='present' else 0)
            if take.quantity > present:
                raise HTTPException(422,'Stock taken cannot exceed the present quantity recorded in the checklist')
            product=await self.db.products.find_one({'id':take.product_id,'archived':{'$ne':True}}, **self.options)
            bin_=await self.db.bins.find_one({'id':take.bin_id,'warehouse_id':equipment['warehouse_id'],'active':True}, **self.options)
            if not product or not bin_: raise HTTPException(422,'Select an active product and source bin in the equipment warehouse')
            unit=product.get('unit','ea').lower().strip()
            measured=item.get('quantity_mode')=='measurement'
            if (measured and item.get('measurement_unit')!=unit) or (not measured and (unit in ('m','cm','mm','in','ft') or not float(take.quantity).is_integer())):
                raise HTTPException(422,'Stock taken must use the checklist measurement unit, or whole piece quantities')
            lines.append({'name':item['name'],'product_id':product['id'],'bin_id':bin_['id'],'warehouse_id':equipment['warehouse_id'],'bin_code':bin_['code'],'sku':product['sku'],'product_name':product['name'],'unit':unit,'quantity':take.quantity})
        identity=self.identity(body,user,equipment['id'])
        loan={**loan,'checkout_stock_takes':lines,'checkout_stock_operation_id':identity}
        candidate={**{k:v for k,v in equipment.items() if k!='_id'},'status':'checked_out','current_loan_id':loan['id']}
        doc={'_id':identity,'request':body.model_dump(mode='json', exclude={'kit_equipment_ids'} if not getattr(body,'kit_equipment_ids',None) else set()),'candidate':candidate,'previous':equipment,'loan':loan,'lines':lines,'state':'applying','at':self.iso(),'user':{'id':user['id'],'name':user['name'],'role':user.get('role','')}}
        try: await self.db.equipment_checkout_stock.insert_one(dict(doc), **self.options)
        except DuplicateKeyError: return await self.resume(body,user,equipment['id'])
        return await self.run(doc)

    async def run(self, doc):
        identity=doc['_id']
        if doc['state']=='completed': return await self.db.equipment_loans.find_one({'id':doc['loan']['id']},{'_id':0}, **self.options)
        if doc['state']=='cancelled': raise HTTPException(409,{'message':doc['error'],'stock_take_cancelled':True})
        token=uuid.uuid4().hex
        now=datetime.now(timezone.utc)
        claimed=await self.db.equipment_checkout_stock.update_one({'_id':identity,'$or':[{'lease_until':{'$lte':now}},{'lease_until':{'$exists':False}}]}, {'$set':{'lease_token':token,'lease_until':now+timedelta(minutes=2)}}, **self.options)
        if not claimed.modified_count: raise HTTPException(409,'This stock issue is still being saved. Retry the same submission shortly')
        try:
            doc=await self.db.equipment_checkout_stock.find_one({'_id':identity}, **self.options)
            if doc['state']=='completed': return await self.db.equipment_loans.find_one({'id':doc['loan']['id']},{'_id':0}, **self.options)
            if doc['state']=='cancelled': raise HTTPException(409,{'message':doc['error'],'stock_take_cancelled':True})
            previous=doc.get('previous')
            if previous and doc['state']=='applying':
                locked=await self.db.equipment.update_one({'id':previous['id'],'attached_to':None,'archived':{'$ne':True},'kit_items':previous.get('kit_items'),'kit_contents':previous.get('kit_contents'),'code':previous['code'],'status':previous.get('status'),'current_loan_id':None,'stock_operation_id':{'$in':[None,identity]}},{'$set':{'stock_operation_id':identity}}, **self.options)
                if not locked.matched_count:
                    await self.fail(doc,'Equipment changed or is signed out. Reload before taking stock')
            if doc['state']=='rolling_back': return await self.rollback(doc)
            if doc['state']=='applying':
                for index,line in enumerate(doc['lines']):
                    renewed=await self.db.equipment_checkout_stock.update_one({'_id':identity,'lease_token':token},{'$set':{'lease_until':datetime.now(timezone.utc)+timedelta(minutes=2)}}, **self.options)
                    if not renewed.matched_count: raise HTTPException(409,'Stock issue changed; retry the original submission')
                    path=f'checkout_stock.{identity}_{index}'
                    source={key:line[key] for key in ('product_id','bin_id','warehouse_id')}
                    before=await self.db.stock.find_one(source, **self.options) or {}
                    already_debited=before.get('checkout_stock',{}).get(f'{identity}_{index}')=='debited'
                    if not already_debited and (not await self.db.bins.find_one({'id':line['bin_id'],'warehouse_id':line['warehouse_id'],'active':True}, **self.options) or not await self.db.products.find_one({'id':line['product_id'],'archived':{'$ne':True}}, **self.options)):
                        await self.fail(doc,'Source product or bin changed. Stock deductions were restored; refresh the selection')
                    await self.db.stock.update_one({**source,'removed':{'$ne':True},path:{'$exists':False},**available_filter(line['quantity'])},{'$inc':{'qty':-line['quantity']},'$set':{path:'debited'}}, **self.options)
                    stock=await self.db.stock.find_one(source, **self.options) or {}
                    if stock.get('checkout_stock',{}).get(f'{identity}_{index}')!='debited':
                        await self.fail(doc,f"Not enough unreserved stock for {line['sku']} in {line['bin_code']}. Sign-out was cancelled; any deductions were restored")
                    await self.movement(doc,index,line,-line['quantity'],'equipment_stock_take')
                transitioned=await self.db.equipment_checkout_stock.update_one({'_id':identity,'lease_token':token,'state':'applying'},{'$set':{'state':'committing'}}, **self.options)
                if not transitioned.matched_count: raise HTTPException(409,'Stock issue changed; retry the original submission')
            candidate=doc['candidate']
            result=await self.db.equipment.update_one({'id':candidate['id'],'stock_operation_id':identity},{'$set':{'status':'checked_out','current_loan_id':doc['loan']['id'],'stock_operation_id':None,'last_stock_operation_id':identity}}, **self.options)
            if not result.matched_count:
                saved=await self.db.equipment.find_one({'id':candidate['id'],'last_stock_operation_id':identity}, **self.options)
                if not saved: raise HTTPException(409,'Sign-out needs recovery; retry the original submission')
            await self.db.equipment_loans.update_one({'id':doc['loan']['id']},{'$setOnInsert':doc['loan']},upsert=True, **self.options)
            audit={'id':f"checkout-stock:{identity}",'at':doc['at'],'user_id':doc['user']['id'],'user_name':doc['user']['name'],'role':doc['user'].get('role',''),'action':'equipment.checkout','entity':'equipment','entity_id':candidate['id'],'details':{'code':candidate['code'],'rig':doc['loan']['rig_number'],'loan_id':doc['loan']['id'],'stock_taken':doc['lines']}}
            await self.db.audit_logs.update_one({'_id':audit['id']},{'$setOnInsert':audit},upsert=True, **self.options)
            await self.db.equipment_checkout_stock.update_one({'_id':identity},{'$set':{'state':'completed'}}, **self.options)
            return await self.db.equipment_loans.find_one({'id':doc['loan']['id']},{'_id':0}, **self.options)
        finally:
            await self.db.equipment_checkout_stock.update_one({'_id':identity,'lease_token':token},{'$unset':{'lease_token':'','lease_until':''}}, **self.options)

    async def movement(self, doc, index, line, delta, kind):
        mid=f"{kind}:{doc['_id']}:{index}"
        record={'id':mid,'at':doc['at'],'type':kind,'warehouse_id':line['warehouse_id'],'bin_id':line['bin_id'],'bin_code':line['bin_code'],'product_id':line['product_id'],'sku':line['sku'],'product_name':line['product_name'],'unit':line['unit'],'delta':delta,'ref':{'type':'equipment','id':doc['candidate']['id']},'equipment_id':doc['candidate']['id'],'equipment_code':doc['candidate']['code'],'user_name':doc['user']['name'],'loan_id':doc['loan']['id'],'rig_number':doc['loan']['rig_number'],'driller_name':doc['loan']['driller_name'],'note':f"{'Taken from stock at sign-out of' if delta<0 else 'Restored after cancelled sign-out of'} kit {doc['candidate']['code']}"}
        await self.db.movements.update_one({'_id':mid},{'$setOnInsert':record},upsert=True, **self.options)

    async def fail(self, doc, message):
        changed=await self.db.equipment_checkout_stock.update_one({'_id':doc['_id'],'lease_token':doc.get('lease_token'),'state':{'$in':['applying','committing']}},{'$set':{'state':'rolling_back','error':message}}, **self.options)
        if not changed.matched_count: raise HTTPException(409,'Stock issue changed; retry the original submission')
        doc.update(state='rolling_back',error=message)
        return await self.rollback(doc)

    async def rollback(self, doc):
        for index,line in enumerate(doc['lines']):
            source={key:line[key] for key in ('product_id','bin_id','warehouse_id')}
            path=f"checkout_stock.{doc['_id']}_{index}"
            await self.db.stock.update_one({**source,path:'debited'},{'$inc':{'qty':line['quantity']},'$set':{path:'restored'}}, **self.options)
            row=await self.db.stock.find_one(source, **self.options) or {}
            if row.get('checkout_stock',{}).get(f"{doc['_id']}_{index}")=='restored':
                await self.movement(doc,index,line,-line['quantity'],'equipment_stock_take')
                await self.movement(doc,index,line,line['quantity'],'equipment_stock_take_rollback')
        if doc.get('previous'):
            await self.db.equipment.update_one({'id':doc['candidate']['id'],'stock_operation_id':doc['_id']},{'$set':{'stock_operation_id':None}}, **self.options)
        await self.db.equipment_checkout_stock.update_one({'_id':doc['_id']},{'$set':{'state':'cancelled'}}, **self.options)
        raise HTTPException(409,{'message':doc['error'],'stock_take_cancelled':True})
