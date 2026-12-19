"""Immutable multi-item submissions with independent, replayable line results.

Reservations remain per item. A shortage can leave a partial list; retries reuse
saved records rather than claiming a multi-document atomic transaction.
"""
import hashlib
import json
import logging
from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError
from .schema import PickupIn
from .consumable import ConsumableMovement

class RigBatch:
    def __init__(self, db, pickup, iso, consumable=None):
        self.db, self.pickup, self.iso = db, pickup, iso
        self.consumable=consumable

    async def submit(self, kind, rig, body, user):
        identity=hashlib.sha256(f"{user['id']}:{rig['id']}:{kind}:{body.client_ref}".encode()).hexdigest()
        request=body.model_dump()
        try:
            await self.db.rig_content_batches.update_one({'_id':identity},{'$setOnInsert':{'request':request,'rig_id':rig['id'],'kind':kind,'created_at':self.iso()}},upsert=True)
        except DuplicateKeyError:
            pass
        saved=await self.db.rig_content_batches.find_one({'_id':identity})
        if saved['request']!=request:
            raise HTTPException(409,'This submitted list has different details. Retry its original items or start a new list')
        results=[]
        for index,item in enumerate(body.items):
            line_id=hashlib.sha256(f'{identity}:{index}'.encode()).hexdigest()
            try:
                if kind=='consumable':
                    row=await self.consumable.move(rig,ConsumableMovement(**item.model_dump(),action='allocate',client_ref=line_id,confirm=True),user)
                elif kind=='pickup':
                    row=await self.pickup.create(rig,PickupIn(**item.model_dump(),client_ref=line_id,confirm=True),user)
                    if row['status'] not in ('reserved','collected'):
                        raise HTTPException(409,'This allocation was cancelled or changed; manage it from the rig account')
                else:
                    row=await self.tool(line_id,rig,item,user)
                results.append({'index':index,'status':'saved','item':row})
            except HTTPException as error:
                results.append({'index':index,'status':'failed','error':str(error.detail)})
            except Exception:
                logging.getLogger(__name__).exception('Rig batch %s item %s needs a retry',identity,index)
                results.append({'index':index,'status':'failed','error':'Could not confirm this item. Retry this same list.'})
        return {'id':identity,'all_saved':all(row['status']=='saved' for row in results),'items':results}

    async def tool(self, identity, rig, body, user):
        values=body.model_dump(exclude={'expected_version'})
        fingerprint=hashlib.sha256(json.dumps(values,sort_keys=True).encode()).hexdigest()
        doc={'id':identity,'rig_id':rig['id'],**values,'version':0,'updated_at':self.iso(),'updated_by':user['name'],'creation_fingerprint':fingerprint}
        try:
            await self.db.rig_contents.update_one({'_id':identity},{'$setOnInsert':doc},upsert=True)
        except DuplicateKeyError:
            pass
        row=await self.db.rig_contents.find_one({'_id':identity},{'_id':0})
        if row.get('creation_fingerprint')!=fingerprint:
            raise HTTPException(409,'Tool creation reference changed; start a new list')
        event_id=f'rig-tool-created:{identity}'
        await self.db.audit_logs.update_one({'_id':event_id},{'$setOnInsert':{'id':event_id,'at':doc['updated_at'],'user_id':user['id'],'user_name':user['name'],'role':user['role'],'action':'rig.contents_add','entity':'rig','entity_id':rig['id'],'details':{key:value for key,value in doc.items() if key!='creation_fingerprint'}}},upsert=True)
        return {key:value for key,value in row.items() if key!='creation_fingerprint'}
