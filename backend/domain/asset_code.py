"""Shared equipment and tool naming policy. Product SKUs never enter this module."""
import re
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError
from equipment_compliance import legion_code

PREFIX = {'general': 'PK-GEN-', 'sonic': 'PK-SNC-', 'geotech': 'PK-GEO-'}
LEGION = re.compile(r'LGN[0-5][0-9]{2}')
DEFAULT = {
    'equipment': {'PMP':'Pump','GAZ':'Gazebo','SAT':'Satellite','PTU':'Packer testing unit','EWS':'Eyewash station',
                  'FAK':'First aid kit','GEN':'Generator','TRL':'Trailer','SGN':'Sign','KIT':'Kit'},
    'tool': {'PUM':'Pump','SHV':'Shovel','SPT':'SPT rod','CBR':'Core barrel','CSG':'Casing','HMR':'Hammer','SPN':'Spanner','BIT':'Bit'},
    'attribute': {'GAZ':{'3X3':'3 × 3 m','6X3':'6 × 3 m'}, 'SAT':{'STL':'Starlink','MINI':'Mini','STD':'Standard'},
                  'GEN':{'HON':'Honda','2KVA':'2 kVA'}, 'SGN':{'MST':'Muster point','EXC':'Exclusion zone','DIR':'Direction'},
                  'SPT':{'1500':'1500 mm','3000':'3000 mm'}, 'CBR':{'HQ':'HQ','NQ':'NQ','PQ':'PQ'},
                  'CSG':{'6IN':'6 inch'}, 'HMR':{'RUB':'Rubber'}, 'SPN':{'300':'300 mm'}}
}

PACKING_TYPES = {
    'PAC':'General packing item','AHM':'Air hammer','ADV':'Air development',
    'PWR':'Power tool','COR':'Concrete coring','NML':'NMLC','PWT':'PWT','PQT':'PQ',
    'MUD':'Mud rotary','HWT':'HWT','UPT':'U-push tube','AUG':'Auger','HQT':'HQ',
    'SPK':'SPT'
}
DEFAULT['tool'].update(PACKING_TYPES)

def packing_item(item, family):
    kind = next((k for k, label in PACKING_TYPES.items() if item['category']==label),'PAC')
    code = PREFIX[family]+kind+'-'+item['code'].split('-')[-1]
    validate(DEFAULT,code,family)
    return {**item,'code':code}

class Entry(BaseModel):
    kind: Literal['equipment','tool','attribute']
    token: str = Field(pattern='^[A-Z0-9]{1,6}$')
    label: str = Field(min_length=1,max_length=60)
    parent: str = ''

async def dictionary(db, session=None):
    from copy import deepcopy
    data = deepcopy(DEFAULT)
    for row in await db.asset_dictionary.find({},**({"session":session} if session else {})).to_list(None):
        group = data[row['kind']]
        if row['parent']:
            group = group.setdefault(row['parent'], {})
        group[row['token']] = row['label']
    return data

def register_dictionary(api, db, roles):
    @api.get('/asset-dictionary')
    async def read(user=Depends(roles('admin','manager'))):
        return await dictionary(db)

    @api.post('/asset-dictionary')
    async def add(body: Entry, user=Depends(roles('admin'))):
        data = await dictionary(db)
        if not body.label.strip():
            raise HTTPException(422,'Enter a description')
        if body.kind == 'attribute':
            if body.parent not in data['equipment'] | data['tool']:
                raise HTTPException(422,'Select an approved type')
            group = data['attribute'].get(body.parent,{})
        else:
            if body.parent or not re.fullmatch('[A-Z]{3}',body.token):
                raise HTTPException(422,'Use three letters for a type')
            group = data['equipment'] | data['tool']
        if body.token in group:
            raise HTTPException(409,'That abbreviation is already in use')
        try:
            await db.asset_dictionary.insert_one({'_id':body.parent+':'+body.token,**body.model_dump(),'created_by':user['id']})
        except DuplicateKeyError:
            raise HTTPException(409,'That abbreviation is already in use')
        return {'ok':True}

def validate(data, code, family='', legion=''):
    if not family and LEGION.fullmatch(code):
        if not legion or legion == code:
            return
    prefix = PREFIX[family] if family else 'EQ-'
    if (legion and legion != code) or not code.startswith(prefix) or len(code)>24:
        raise HTTPException(422,'Use the matching Legion ID or an approved '+prefix+' code up to 24 characters')
    parts = code[len(prefix):].split('-')
    kind, attrs, seq = parts[0], parts[1:-1], parts[-1]
    if not 2 <= len(parts) <= 4 or kind not in data['tool' if family else 'equipment']:
        raise HTTPException(422,'Select an approved type in the identification dictionary')
    if len(set(attrs)) != len(attrs) or any(a not in data['attribute'].get(kind,{}) for a in attrs):
        raise HTTPException(422,'Use distinct attributes approved for this type')
    if not re.fullmatch('[0-9]{3}',seq) or seq=='000':
        raise HTTPException(422,'Sequence must be 001 to 999')

async def check(db, code, family='', legion='', session=None):
    validate(await dictionary(db,session),code,family,legion)
    collection = db.tools if family else db.equipment
    reserved = [{'previous_codes':code}, {'_id':code,'code':{'$ne':code}}]
    if not family:
        reserved.append({'legion_id':code,'code':{'$ne':code}})
    if await collection.find_one({'$or':reserved},**({'session':session} if session else {})):
        raise HTTPException(409,'That ID is reserved. Generate a new one.')

async def generate(db, name, family='', stem='', category='', identifier='', legion='', session=None):
    if not family:
        try:
            mapped = legion_code(asset_class(category,name),identifier) if identifier else None
            if not legion and not identifier:
                legion_code(asset_class(category,name),'')
        except ValueError as exc:
            raise HTTPException(422,str(exc))
        if mapped or legion:
            code = mapped or legion
            if not LEGION.fullmatch(code) or (legion and legion!=code):
                raise HTTPException(422,'Confirm the Legion ID and asset identifier')
            confirm_legion(code,category,name,identifier)
            await check(db,code,legion=code,session=session)
            if await db.equipment.find_one({'code':code},session=session):
                raise HTTPException(409,'Legion ID already in use')
            return code
    data = await dictionary(db,session)
    if not stem:
        text = name.casefold()
        types = data['tool' if family else 'equipment']
        matches = [k for k,v in types.items() if re.search(r'\b'+re.escape(v.casefold())+r'\b',text) or re.search(r'\b'+k.casefold()+r'\b',text)]
        if not family and 'starlink' in text:
            matches = ['SAT']
        if not matches:
            raise HTTPException(422,'Choose a code type or ask an administrator to add it in Settings')
        stem = max(matches,key=lambda k:len(types[k]))
    prefix = (PREFIX[family] if family else 'EQ-')+stem+'-'
    validate(data,prefix+'001',family)
    collection = db.tools if family else db.equipment
    pattern = re.compile('^'+re.escape(prefix)+'([0-9]{3})$',re.I)
    keys = ('code','previous_codes','_id')
    rows = await collection.find({'$or':[{key:pattern} for key in keys]},dict.fromkeys(keys,1),**({"session":session} if session else {})).to_list(None)
    numbers = [int(m[1]) for row in rows for val in [row.get('code'),row.get('_id'),*row.get('previous_codes',[])] if (m:=pattern.fullmatch(str(val)))]
    number = max(numbers,default=0)+1
    if number>999:
        raise HTTPException(409,'Sequence exhausted. Review the type and attributes.')
    return prefix+f'{number:03d}'

def asset_class(category, name):
    # Accessories and signage mentioning a vehicle are not fleet assets.
    text = (category or '')+' '+name
    if re.search(r'\b(signs?|signage|accessories|spares?)\b',name,re.I):
        return category or ''
    return text

def confirm_legion(code, category, name, identifier=''):
    try:
        expected = legion_code(asset_class(category,name),identifier or '01')
    except ValueError as exc:
        raise HTTPException(422,str(exc))
    if expected and (code[:4]!=expected[:4] or (identifier and code!=expected)):
        raise HTTPException(422,'Legion ID must match the asset class and identifier')
