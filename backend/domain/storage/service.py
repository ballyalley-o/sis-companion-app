"""Product-independent pallet custody, versioned moves and exclusive bin claims."""
import hashlib
import re
from uuid import uuid4
from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError
from bin_content import stored_equipment_query
from account_policy import can_view_rig, OPERATIONAL_ROLES, assigned_rig_ids
from domain.directory.service import department_names
from domain.warehouse.repository import read_layout
from domain.warehouse.identity import layout_codes, canonical_location

NOPROJ={'_id':0}

class StorageService:
    def __init__(self,db,ensure_wh_access,audit,iso):
        self.db,self.access,self.audit,self.iso=db,ensure_wh_access,audit,iso

    async def rig(self,identity,user):
        rig=await self.db.rigs.find_one({'id':identity},NOPROJ)
        if not rig:raise HTTPException(404,'Rig not found')
        if not can_view_rig(user,rig):raise HTTPException(403,'Rig outside your account access')
        return rig

    async def assignment(self,body,warehouse,user):
        rig=None
        if body.rig_id:
            rig=await self.rig(body.rig_id,user)
            if rig.get('active') is False or rig.get('warehouse_id')!=warehouse:
                raise HTTPException(422,'Choose an active rig in this warehouse')
        department=None
        if body.department:
            department=next((name for name in await department_names(self.db) if name.casefold()==body.department.casefold()),None)
            if not department:raise HTTPException(422,'Choose an existing department')
        return {'rig_id':body.rig_id,'rig_number':(rig or {}).get('number'),'department':department}

    async def photos(self,paths,user,existing=()):
        for path in paths:
            query={'storage_path':path,'is_deleted':False,'content_type':{'$regex':'^image/'}}
            if path not in existing:query['owner_id']=user['id']
            if not await self.db.files.find_one(query):raise HTTPException(422,'Upload each storage photo before attaching it')

    async def edit(self,identity,body,user):
        row=await self.db.pallet_allocations.find_one({'id':identity},NOPROJ)
        if not row:raise HTTPException(404,'Storage record not found')
        self.access(user,row['warehouse_id'])
        if row.get('rig_id'):await self.rig(row['rig_id'],user)
        if row.get('version',0)!=body.expected_version:raise HTTPException(409,'Storage changed; close and reopen before saving')
        allocation=await self.assignment(body,row['warehouse_id'],user)
        if row['status']=='stored':await self.location(row['bin_id'],row['warehouse_id'],body.rig_id)
        await self.photos(body.photos,user,row.get('photos',[]))
        event={'at':self.iso(),'action':'details','from_bin':row.get('bin_code'),'to_bin':row.get('bin_code'),'by':user['name'],'reason':body.reason,'before':{key:row.get(key) for key in ('rig_id','rig_number','department','photos')},'after':{**allocation,'photos':body.photos}}
        guard={'version':body.expected_version} if body.expected_version else {'$or':[{'version':0},{'version':{'$exists':False}}]}
        result=await self.db.pallet_allocations.update_one({'id':identity,**guard},{'$set':{**allocation,'photos':body.photos,'updated_at':event['at'],'updated_by':user['name']},'$inc':{'version':1},'$push':{'history':event}})
        if not result.matched_count:raise HTTPException(409,'Storage changed; close and reopen before saving')
        for rig_id in set(filter(None,[row.get('rig_id'),body.rig_id])):
            await self.audit(user,'storage.details','rig',rig_id,{'reference':row['reference'],**event})
        await self.audit(user,'storage.details','storage',identity,{'reference':row['reference'],**event})
        return await self.db.pallet_allocations.find_one({'id':identity},NOPROJ)

    async def records(self,user,warehouse,rig_id=None):
        self.access(user,warehouse)
        query={'warehouse_id':warehouse}
        if rig_id:
            await self.rig(rig_id,user)
            query['rig_id']=rig_id
        elif user['role'] not in OPERATIONAL_ROLES:
            query['rig_id']={'$in':assigned_rig_ids(user)}
        rows=await self.db.pallet_allocations.find(query,NOPROJ).sort('updated_at',-1).to_list(1000)
        return rows

    async def location(self,identity,warehouse,rig_id=None):
        bin_=await self.db.bins.find_one({'id':identity,'warehouse_id':warehouse,'active':True},NOPROJ)
        if not bin_:raise HTTPException(422,'Choose an active bin in this warehouse')
        if rig_id:
            plan=await read_layout(self.db,warehouse)
            try:section=layout_codes(plan['sections']).get(canonical_location(bin_['code']))
            except ValueError:section=None
            if not section or section['area'].casefold()!='operations':
                raise HTTPException(422,'Rig storage belongs in an Operations rack bin')
        return bin_

    async def claim(self,bin_,identity,version):
        token=uuid4().hex
        created=False
        try:
            await self.db.storage_bin_claims.insert_one({'_id':bin_['id'],'pallet_id':identity,'version':version,'token':token})
            created=True
        except DuplicateKeyError:
            row=await self.db.storage_bin_claims.find_one({'_id':bin_['id']})
            if row['pallet_id']!=identity:
                raise HTTPException(409,'Destination is occupied or reserved by another storage move')
        try:
            stock=await self.db.stock.find_one({'bin_id':bin_['id'],'$or':[{'qty':{'$gt':0}},{'transfer_reserved':{'$gt':0}}]})
            equipment=await self.db.equipment.find_one(stored_equipment_query([bin_['id']]))
            pallet=await self.db.pallet_allocations.find_one({'bin_id':bin_['id'],'status':'stored','id':{'$ne':identity}})
            transfer=await self.db.warehouse_transfers.find_one({'destination_bin':bin_['id'],'status':{'$in':['reserved','preparing','ready','dispatching','in_transit']}})
            if stock or equipment or pallet or transfer:
                raise HTTPException(409,'Destination must be clear of stock, stored equipment, pallets and incoming transfers')
        except Exception:
            if created:await self.db.storage_bin_claims.delete_one({'_id':bin_['id'],'token':token})
            raise
        return token if created else None

    async def create(self,body,user):
        self.access(user,body.warehouse_id)
        allocation=await self.assignment(body,body.warehouse_id,user)
        await self.photos(body.photos,user)
        reference=body.reference.upper()
        key=f'{body.warehouse_id}:{reference}'
        expected={'rig_id':body.rig_id,'bin_id':body.bin_id,'description':body.description,'nicknames':body.nicknames,'storage_kind':body.storage_kind,'department':allocation['department'],'photos':body.photos}
        existing=await self.db.pallet_allocations.find_one({'$or':[{'_id':key},{'warehouse_id':body.warehouse_id,'reference':{'$regex':'^'+re.escape(reference)+'$','$options':'i'}}]},NOPROJ)
        if existing:
            if all(existing.get(k)==v for k,v in expected.items()) and existing['status']=='stored':return existing
            raise HTTPException(409,'This storage reference already exists; use its move or store-again action')
        identity=hashlib.sha256(('storage:'+key).encode()).hexdigest()
        bin_=await self.location(body.bin_id,body.warehouse_id,body.rig_id)
        token=await self.claim(bin_,identity,0)
        event={'at':self.iso(),'action':'store','from_bin':None,'to_bin':bin_['code'],'by':user['name'],'reason':'Initial storage allocation'}
        doc={'_id':key,'id':identity,'reference':reference,**allocation,'photos':body.photos,'warehouse_id':body.warehouse_id,'description':body.description,'nicknames':body.nicknames,'storage_kind':body.storage_kind,'bin_id':bin_['id'],'bin_code':bin_['code'],'status':'stored','version':0,'history':[event],'updated_at':event['at'],'updated_by':user['name']}
        try:await self.db.pallet_allocations.insert_one(dict(doc))
        except DuplicateKeyError:
            saved=await self.db.pallet_allocations.find_one({'_id':key},NOPROJ)
            if saved and all(saved.get(k)==v for k,v in expected.items()) and saved.get('status')=='stored':return saved
            if token:await self.db.storage_bin_claims.delete_one({'_id':bin_['id'],'token':token})
            raise HTTPException(409,'Storage changed while saving; refresh before retrying')
        except Exception:
            if token:await self.db.storage_bin_claims.delete_one({'_id':bin_['id'],'token':token})
            raise
        await self.audit(user,'storage.create','rig' if body.rig_id else 'storage',body.rig_id or identity,{'reference':reference,**event})
        doc.pop('_id')
        return doc

    async def move(self,identity,body,user):
        row=await self.db.pallet_allocations.find_one({'id':identity},NOPROJ)
        if not row:raise HTTPException(404,'Storage record not found')
        self.access(user,row['warehouse_id'])
        if row.get('rig_id'):await self.rig(row['rig_id'],user)
        version=row.get('version',0)
        if version!=body.expected_version:raise HTTPException(409,'Storage changed; refresh and review this move again')
        if body.action in ('move','release') and row['status']!='stored':raise HTTPException(409,'This storage is already signed out')
        if body.action=='store' and row['status']=='stored':raise HTTPException(409,'Use Move for storage that is already in a bin')
        target=None
        token=None
        if body.action!='release':
            target=await self.location(body.bin_id,row['warehouse_id'],row.get('rig_id'))
            if row['status']=='stored' and row.get('bin_id')==target['id']:raise HTTPException(422,'Choose a different destination')
            token=await self.claim(target,identity,version)
        event={'at':self.iso(),'action':body.action,'from_bin':row.get('bin_code') if row['status']=='stored' else None,'to_bin':target['code'] if target else None,'by':user['name'],'reason':body.reason,'collected_by':body.collected_by,'version':version+1}
        values={'status':'stored' if target else 'released','bin_id':target['id'] if target else None,'bin_code':target['code'] if target else None,'last_bin_code':row.get('bin_code') or row.get('last_bin_code'),'collected_by':body.collected_by,'updated_at':event['at'],'updated_by':user['name']}
        guard={'version':version} if version else {'$or':[{'version':0},{'version':{'$exists':False}}]}
        result=await self.db.pallet_allocations.update_one({'id':identity,'status':row['status'],**guard},{'$set':values,'$inc':{'version':1},'$push':{'history':event}})
        if not result.matched_count:
            current=await self.db.pallet_allocations.find_one({'id':identity},NOPROJ)
            if token and not (current and current.get('status')=='stored' and current.get('bin_id')==target['id']):
                await self.db.storage_bin_claims.delete_one({'_id':target['id'],'token':token})
            raise HTTPException(409,'Storage changed; refresh before saving')
        await self.db.storage_bin_claims.delete_many({'pallet_id':identity,'version':{'$lte':version},**({'_id':{'$ne':target['id']}} if target else {})})
        await self.audit(user,'storage.'+body.action,'rig' if row.get('rig_id') else 'storage',row.get('rig_id') or identity,{'reference':row['reference'],**event})
        return await self.db.pallet_allocations.find_one({'id':identity},NOPROJ)
