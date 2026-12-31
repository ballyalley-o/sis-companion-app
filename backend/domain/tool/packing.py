"""Reviewed reusable definitions from the user-supplied Sonic packing template."""
import hashlib
from domain.asset_code import packing_item, check
import json
import re
from pathlib import Path
from uuid import uuid4
from datetime import datetime, timezone
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from typing import Literal
from pymongo.errors import DuplicateKeyError

SOURCE=Path(__file__).with_name('data')/'sonic-packing.json'
def catalogue():
    data=json.loads(SOURCE.read_text())
    data["items"] = [packing_item(item,"sonic") for item in data["items"]]
    data['revision']=hashlib.sha256(SOURCE.read_bytes()).hexdigest()
    return data

async def import_catalogue(db,user,keys=None):
    data=catalogue()
    selected=set(keys) if keys is not None else {item['key'] for item in data['items']}
    if selected-{item['key'] for item in data['items']}:raise HTTPException(422,'Unknown packing catalogue item; refresh the preview')
    result={'added':0,'existing':0,'conflict':0,'items':[],'source':data['id']}
    for item in data['items']:
        if item['key'] not in selected:continue
        existing=await db.tools.find_one({'$or':[{'catalogue_key':item['key']},{'name':{'$regex':'^'+re.escape(item['name'])+'$','$options':'i'},'unit':item['unit']}]})
        if existing:
            result['existing']+=1;result['items'].append({'key':item['key'],'id':existing['id'],'status':'existing'});continue
        try:
            await check(db,item["code"],"sonic")
        except HTTPException as exc:
            if exc.status_code != 409:
                raise
            result['conflict'] += 1
            result['items'].append({'key':item['key'],'id':None,'status':'conflict'})
            continue
        at=datetime.now(timezone.utc).isoformat()
        doc={'code_family':'sonic','_id':item['code'],'id':uuid4().hex,**{key:item[key] for key in ('code','name','kind','category','unit','aliases','source_sections','suggested_quantity','note')},'catalogue_key':item['key'],'source_document':data['source_file'],'source_page':item['source_page'],'source_revision':data['source_revision'],'warehouse_id':'QLD','minimum_quantity':0,'created_at':at,'created_by':user['name'],'created_by_id':user['id']}
        try:
            await db.tools.insert_one(dict(doc))
            status='added'
        except DuplicateKeyError:
            existing=await db.tools.find_one({'_id':item['code']})
            if existing and existing.get('catalogue_key')==item['key']:doc=existing;status='existing'
            else:status='conflict'
        result[status]+=1
        result['items'].append({'key':item['key'],'id':doc['id'] if status!='conflict' else None,'status':status})
        if status=='added':
            event='packing-catalogue:'+doc['id']
            await db.audit_logs.update_one({'_id':event},{'$setOnInsert':{'id':event,'at':at,'user_id':user['id'],'user_name':user['name'],'role':user['role'],'action':'tool.catalogue_import','entity':'tool','entity_id':doc['id'],'details':{'source':data['id'],'source_sha256':data['source_sha256'],'code':item['code'],'name':item['name'],'kind':item['kind'],'catalogue_only':True}}},upsert=True)
    return result

class PackingImport(BaseModel):
    model_config=ConfigDict(extra='forbid')
    revision:str=Field(min_length=64,max_length=64)
    keys:list[str]=Field(min_length=1,max_length=200)
    confirm:Literal[True]

def register_packing(api,db,current_user,roles):
    @api.get('/tool-catalogue/packing-list')
    async def preview(user=Depends(current_user)):
        return catalogue()
    @api.post('/tool-catalogue/packing-list/import')
    async def apply(body:PackingImport,user=Depends(roles('admin'))):
        if body.revision!=catalogue()['revision']:raise HTTPException(409,'Packing catalogue changed; review the updated list')
        return await import_catalogue(db,user,body.keys)
