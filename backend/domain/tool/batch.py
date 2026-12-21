"""Reviewed tool lists reuse the existing idempotent movement per line.

Lines can partially succeed; replaying an immutable list does not reapply saved
quantities. This is intentionally not advertised as a multi-document transaction.
"""
import hashlib
import logging
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from typing import Literal
from pymongo.errors import DuplicateKeyError
from .inventory import ToolMovement, ToolMovementLine

class ToolBatch(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    items:list[ToolMovementLine]=Field(min_length=1,max_length=200)
    client_ref:str=Field(min_length=8,max_length=100)
    confirm:Literal[True]

    @model_validator(mode='after')
    def distinct_lines(self):
        keys=[(row.tool_id,row.source,row.bin_id) for row in self.items]
        if len(keys)!=len(set(keys)):raise ValueError('Combine repeated tool/source rows before reviewing')
        return self

class ToolMovementBatch:
    def __init__(self,db,inventory,iso):self.db,self.inventory,self.iso=db,inventory,iso

    async def submit(self,rig,body,user):
        identity=hashlib.sha256(f"{user['id']}:{rig['id']}:{body.client_ref}".encode()).hexdigest()
        request=body.model_dump()
        try:
            await self.db.tool_batches.update_one({'_id':identity},{'$setOnInsert':{'request':request,'rig_id':rig['id'],'created_at':self.iso(),'user_id':user['id']}},upsert=True)
        except DuplicateKeyError:
            pass
        saved=await self.db.tool_batches.find_one({'_id':identity})
        if saved['request']!=request:raise HTTPException(409,'This submitted list has changed. Retry its original rows or start a new list.')
        results=[]
        for index,item in enumerate(body.items):
            reference=hashlib.sha256(f'{identity}:{index}'.encode()).hexdigest()
            try:
                await self.inventory.move(rig,ToolMovement(**item.model_dump(),client_ref=reference,confirm=True),user)
                results.append({'index':index,'status':'saved'})
            except HTTPException as error:
                results.append({'index':index,'status':'failed','error':str(error.detail)})
            except Exception:
                logging.getLogger(__name__).exception('Tool list %s row %s needs retry',identity,index)
                results.append({'index':index,'status':'failed','error':'Could not confirm this row. Retry this same list.'})
        return {'id':identity,'all_saved':all(row['status']=='saved' for row in results),'items':results}
