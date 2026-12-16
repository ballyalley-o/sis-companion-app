from warehouse import WarehouseId
"""Admin-maintained operational presets; historical names remain suggestions only."""
from typing import Literal
from uuid import uuid4
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError

DEFAULTS=[
 {'id':'site-qld','kind':'address','name':'Legion / SIS QLD','address':'57 Unwin St., Pinkenba, QLD 4008, Australia','warehouse_id':'QLD','active':True,'version':0},
 {'id':'site-nsw','kind':'address','name':'Legion / SIS NSW','address':'11-13 Metters Pl, Wetheril Park 2164, Sydney NSW, Australia','warehouse_id':'NSW','active':True,'version':0},
]
class PresetIn(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    kind:Literal['supplier','freight','address']
    name:str=Field(min_length=1,max_length=160)
    address:str=Field(default='',max_length=1000)
    warehouse_id:WarehouseId|None=None
    active:bool=True
    expected_version:int=Field(default=0,ge=0)

async def preset_rows(db):
    rows=await db.operational_presets.find({},{'_id':0}).to_list(1000)
    ids={row['id'] for row in rows}
    return rows+[dict(row) for row in DEFAULTS if row['id'] not in ids]

async def historical_names(db,kind):
    sources=[('receipts','supplier'),('purchase_orders','supplier')] if kind=='supplier' else [('orders','freight_handler'),('warehouse_transfers','freight_company')] if kind=='freight' else []
    values={}
    for collection,field in sources:
        rows=await db[collection].find({field:{'$type':'string'}},{'_id':0,field:1}).sort('created_at',-1).to_list(500)
        for row in rows:
            if not isinstance(row.get(field),str):continue
            value=row[field].strip()
            if value and len(value)<=160:values.setdefault(value.casefold(),value)
    return sorted(values.values(),key=str.casefold)[:100]

def register_preset(api,db,current_user,roles,audit,iso):
    @api.get('/presets')
    async def get(kind:Literal['supplier','freight','address']|None=None,include_inactive:bool=False,user=Depends(current_user)):
        if include_inactive and user['role']!='admin':raise HTTPException(403,'Administrator access required')
        all_rows=await preset_rows(db)
        rows=[row for row in all_rows if (not kind or row['kind']==kind) and (include_inactive or row['active'])]
        inactive={row['name'].casefold() for row in all_rows if row['kind']==kind and not row['active']}
        return {'items':sorted(rows,key=lambda row:row['name'].casefold()),'suggestions':[name for name in await historical_names(db,kind) if name.casefold() not in inactive] if kind else []}

    async def save(body,user,identity=None):
        old=next((row for row in await preset_rows(db) if row['id']==identity),None) if identity else None
        if identity and not old:raise HTTPException(404,'Preset not found')
        if old and (old['kind']!=body.kind or old['version']!=body.expected_version):raise HTTPException(409,'Preset changed; reopen before saving')
        if body.kind=='address' and not body.address:raise HTTPException(422,'Enter the preset address')
        key=body.kind+':'+body.name.casefold()
        if any(row['id']!=identity and row['kind']==body.kind and row['name'].casefold()==body.name.casefold() for row in await preset_rows(db)):
            raise HTTPException(409,'A preset with this name already exists')
        identity=identity or uuid4().hex
        values={**body.model_dump(exclude={'expected_version'}),'id':identity,'name_key':key,'version':body.expected_version+1,'updated_at':iso(),'updated_by':user['name']}
        try:
            await db.operational_presets.update_one({'_id':identity,**({'version':body.expected_version} if old and await db.operational_presets.find_one({'_id':identity}) else {'version':{'$exists':False}})},{'$set':values},upsert=True)
        except DuplicateKeyError:raise HTTPException(409,'Preset changed or duplicate name; refresh before saving')
        await audit(user,'preset.update' if old else 'preset.create','preset',identity,{'before':old,'after':values})
        return values

    @api.post('/presets')
    async def create(body:PresetIn,user=Depends(roles('admin'))):return await save(body,user)
    @api.put('/presets/{identity}')
    async def update(identity:str,body:PresetIn,user=Depends(roles('admin'))):return await save(body,user,identity)
