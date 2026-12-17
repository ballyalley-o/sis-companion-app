"""Journalled kit assembly for standalone MongoDB. Debits and rollback are replayable."""
import hashlib
from datetime import datetime, timedelta, timezone
import uuid
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pymongo.errors import DuplicateKeyError
from domain.transfer.stock import available_filter
from inventory_mode import INTERNAL

class StockIssue(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=160)
    product_id: str = Field(min_length=1, max_length=100)
    bin_id: str = Field(min_length=1, max_length=100)

class StockAssembly(BaseModel):
    stock_issues: list[StockIssue] = Field(default_factory=list, max_length=100)
    client_ref: str | None = Field(default=None, min_length=8, max_length=100)
    confirm_stock_issue: bool = False

    @model_validator(mode='after')
    def confirmed_issue(self):
        if self.stock_issues and (not self.client_ref or not self.confirm_stock_issue):
            raise ValueError('Review the source bins and confirm issuing stock into this kit')
        if len({line.name.casefold() for line in self.stock_issues}) != len(self.stock_issues):
            raise ValueError('Choose one source bin for each kit item')
        return self

class EquipmentStock:
    def __init__(self, db, iso):
        self.db, self.iso = db, iso

    def identity(self, body, user, target):
        return hashlib.sha256(f"{user['id']}:{target}:{body.client_ref}".encode()).hexdigest()

    async def resume(self, body, user, target):
        if not body.stock_issues: return None
        old = await self.db.equipment_stock.find_one({'_id': self.identity(body,user,target)})
        if not old: return None
        if old['request'] != body.model_dump(mode='json'):
            raise HTTPException(409, 'This stock issue reference has different details. Retry the original submission')
        return await self.run(old)

    async def save(self, body, user, target, candidate, previous=None):
        if not INTERNAL: raise HTTPException(422, 'Kit stock issues require internal inventory mode')
        items = candidate.get('kit_items') or []
        by_name = {item['name'].casefold(): item for item in items}
        lines=[]
        for line in body.stock_issues:
            item=by_name.get(line.name.casefold())
            if not item or item.get('stock_product_id') != line.product_id:
                raise HTTPException(422, 'A stock issue must match its kit checklist product')
            if previous and any(old['name'].casefold() == line.name.casefold() for old in previous.get('kit_items') or []):
                raise HTTPException(422, 'Use a new kit content row when issuing additional stock; existing rows are not deducted again')
            product=await self.db.products.find_one({'id':line.product_id,'archived':{'$ne':True}})
            bin_=await self.db.bins.find_one({'id':line.bin_id,'warehouse_id':candidate['warehouse_id'],'active':True})
            if not product or not bin_: raise HTTPException(422,'Select an active product and source bin in the kit warehouse')
            unit=product.get('unit','ea').lower().strip()
            measured=item.get('quantity_mode')=='measurement'
            if measured and item.get('measurement_unit') != unit:
                raise HTTPException(422,'Kit measurement must use the same unit as its source stock; no automatic unit conversion is applied')
            if not measured and unit in ('m','cm','mm','in','ft'):
                raise HTTPException(422,'Choose Measurement with the source stock unit for measured stock')
            qty=item['quantity']-item.get('missing_quantity',0)
            if qty<=0: raise HTTPException(422,'Issue a positive present quantity; missing contents are not deducted')
            row={**line.model_dump(),'quantity':qty,'sku':product['sku'],'unit':unit,'bin_code':bin_['code'],'warehouse_id':candidate['warehouse_id'],'product_name':product['name']}
            lines.append(row)
            item.update(stock_sku=product['sku'],stock_bin_id=line.bin_id,stock_bin_code=bin_['code'],stock_issued_quantity=qty,stock_unit=unit)
        identity=self.identity(body,user,target)
        doc={'_id':identity,'request':body.model_dump(mode='json'),'target':target,'candidate':candidate,'previous':previous,'lines':lines,'state':'applying','at':self.iso(),'user':{'id':user['id'],'name':user['name'],'role':user.get('role','')}}
        try: await self.db.equipment_stock.insert_one(dict(doc))
        except DuplicateKeyError: return await self.resume(body,user,target)
        return await self.run(doc)

    async def run(self, doc):
        identity=doc['_id']
        if doc['state']=='completed': return await self.db.equipment.find_one({'id':doc['candidate']['id']},{'_id':0})
        if doc['state']=='cancelled': raise HTTPException(409,{'message':doc['error'],'stock_issue_cancelled':True})
        token=uuid.uuid4().hex
        now=datetime.now(timezone.utc)
        claimed=await self.db.equipment_stock.update_one({'_id':identity,'$or':[{'lease_until':{'$lte':now}},{'lease_until':{'$exists':False}}]}, {'$set':{'lease_token':token,'lease_until':now+timedelta(minutes=2)}})
        if not claimed.modified_count: raise HTTPException(409,'This stock issue is still being saved. Retry the same submission shortly')
        try:
            doc=await self.db.equipment_stock.find_one({'_id':identity})
            if doc['state']=='completed': return await self.db.equipment.find_one({'id':doc['candidate']['id']},{'_id':0})
            if doc['state']=='cancelled': raise HTTPException(409,{'message':doc['error'],'stock_issue_cancelled':True})
            previous=doc.get('previous')
            if previous and doc['state']=='applying':
                locked=await self.db.equipment.update_one({'id':previous['id'],'archived':{'$ne':True},'kit_items':previous.get('kit_items'),'kit_contents':previous.get('kit_contents'),'code':previous['code'],'status':previous.get('status'),'current_loan_id':None,'stock_operation_id':{'$in':[None,identity]}},{'$set':{'stock_operation_id':identity}})
                if not locked.matched_count:
                    await self.fail(doc,'Equipment changed or is signed out. Reload before issuing stock')
            if doc['state']=='rolling_back': return await self.rollback(doc)
            if doc['state']=='applying':
                for index,line in enumerate(doc['lines']):
                    renewed=await self.db.equipment_stock.update_one({'_id':identity,'lease_token':token},{'$set':{'lease_until':datetime.now(timezone.utc)+timedelta(minutes=2)}})
                    if not renewed.matched_count: raise HTTPException(409,'Stock issue changed; retry the original submission')
                    path=f'kit_issue.{identity}_{index}'
                    source={key:line[key] for key in ('product_id','bin_id','warehouse_id')}
                    before=await self.db.stock.find_one(source) or {}
                    already_debited=before.get('kit_issue',{}).get(f'{identity}_{index}')=='debited'
                    if not already_debited and (not await self.db.bins.find_one({'id':line['bin_id'],'warehouse_id':line['warehouse_id'],'active':True}) or not await self.db.products.find_one({'id':line['product_id'],'archived':{'$ne':True}})):
                        await self.fail(doc,'Source product or bin changed. Stock deductions were restored; refresh the selection')
                    await self.db.stock.update_one({**source,'removed':{'$ne':True},path:{'$exists':False},**available_filter(line['quantity'])},{'$inc':{'qty':-line['quantity']},'$set':{path:'debited'}})
                    stock=await self.db.stock.find_one(source) or {}
                    if stock.get('kit_issue',{}).get(f'{identity}_{index}')!='debited':
                        await self.fail(doc,f"Not enough unreserved stock for {line['sku']} in {line['bin_code']}. No kit changes were saved; any deductions were restored")
                    await self.movement(doc,index,line,-line['quantity'],'kit_issue')
                transitioned=await self.db.equipment_stock.update_one({'_id':identity,'lease_token':token,'state':'applying'},{'$set':{'state':'committing'}})
                if not transitioned.matched_count: raise HTTPException(409,'Stock issue changed; retry the original submission')
            candidate=doc['candidate']
            try:
                if previous:
                    result=await self.db.equipment.update_one({'id':candidate['id'],'stock_operation_id':identity},{'$set':{**{k:v for k,v in candidate.items() if k!='_id' and previous.get(k)!=v},'stock_operation_id':None,'last_stock_operation_id':identity}})
                    if not result.matched_count:
                        saved=await self.db.equipment.find_one({'id':candidate['id'],'last_stock_operation_id':identity})
                        if not saved: raise HTTPException(409,'Kit update needs recovery; retry the original submission')
                else:
                    await self.db.equipment.update_one({'id':candidate['id']},{'$setOnInsert':{**candidate,'last_stock_operation_id':identity}},upsert=True)
            except DuplicateKeyError:
                await self.fail(doc,'Equipment ID is already used. Stock deductions were restored; choose a different Kit ID')
            audit={'id':f'kit-issue:{identity}','at':doc['at'],'user_id':doc['user']['id'],'user_name':doc['user']['name'],'role':doc['user'].get('role',''),'action':'equipment.stock_issue','entity':'equipment','entity_id':candidate['id'],'details':{'code':candidate['code'],'lines':doc['lines']}}
            await self.db.audit_logs.update_one({'_id':audit['id']},{'$setOnInsert':audit},upsert=True)
            change_id=f'kit-save:{identity}'
            change={**audit,'id':change_id,'action':'equipment.registry_update' if previous else 'equipment.create','details':{'code':candidate['code'],'previous_code':previous.get('code') if previous else None,'fields':[key for key in candidate if not previous or candidate[key]!=previous.get(key)],'kit_before':previous.get('kit_items') if previous else None,'kit_after':candidate.get('kit_items')}}
            await self.db.audit_logs.update_one({'_id':change_id},{'$setOnInsert':change},upsert=True)
            await self.db.equipment_stock.update_one({'_id':identity},{'$set':{'state':'completed'}})
            return await self.db.equipment.find_one({'id':candidate['id']},{'_id':0})
        finally:
            await self.db.equipment_stock.update_one({'_id':identity,'lease_token':token},{'$unset':{'lease_token':'','lease_until':''}})

    async def movement(self, doc, index, line, delta, kind):
        mid=f"{kind}:{doc['_id']}:{index}"
        record={'id':mid,'at':doc['at'],'type':kind,'warehouse_id':line['warehouse_id'],'bin_id':line['bin_id'],'bin_code':line['bin_code'],'product_id':line['product_id'],'sku':line['sku'],'product_name':line['product_name'],'unit':line['unit'],'delta':delta,'ref':{'type':'equipment','id':doc['candidate']['id']},'equipment_id':doc['candidate']['id'],'equipment_code':doc['candidate']['code'],'user_name':doc['user']['name'],'note':f"{'Issued into' if delta<0 else 'Restored after cancelled assembly of'} kit {doc['candidate']['code']}"}
        await self.db.movements.update_one({'_id':mid},{'$setOnInsert':record},upsert=True)

    async def fail(self, doc, message):
        changed=await self.db.equipment_stock.update_one({'_id':doc['_id'],'lease_token':doc.get('lease_token'),'state':{'$in':['applying','committing']}},{'$set':{'state':'rolling_back','error':message}})
        if not changed.matched_count: raise HTTPException(409,'Stock issue changed; retry the original submission')
        doc.update(state='rolling_back',error=message)
        return await self.rollback(doc)

    async def rollback(self, doc):
        for index,line in enumerate(doc['lines']):
            source={key:line[key] for key in ('product_id','bin_id','warehouse_id')}
            path=f"kit_issue.{doc['_id']}_{index}"
            await self.db.stock.update_one({**source,path:'debited'},{'$inc':{'qty':line['quantity']},'$set':{path:'restored'}})
            row=await self.db.stock.find_one(source) or {}
            if row.get('kit_issue',{}).get(f"{doc['_id']}_{index}")=='restored':
                await self.movement(doc,index,line,-line['quantity'],'kit_issue')
                await self.movement(doc,index,line,line['quantity'],'kit_issue_rollback')
        if doc.get('previous'):
            await self.db.equipment.update_one({'id':doc['candidate']['id'],'stock_operation_id':doc['_id']},{'$set':{'stock_operation_id':None}})
        await self.db.equipment_stock.update_one({'_id':doc['_id']},{'$set':{'state':'cancelled'}})
        raise HTTPException(409,{'message':doc['error'],'stock_issue_cancelled':True})
