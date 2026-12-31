"""Conservative, catalogue-only comparison of the supplied R17 stocktake."""
import hashlib
from domain.asset_code import packing_item, check
import json
import re
import unicodedata
from difflib import SequenceMatcher
from pathlib import Path
from uuid import uuid4
from datetime import datetime, timezone
from pymongo.errors import DuplicateKeyError

SOURCE=Path(__file__).with_name('data')/'r17-stocktake.json'
SINGULAR={'rods':'rod','shoes':'shoe','spanners':'spanner','bits':'bit','lifters':'lifter','cases':'case','rings':'ring','splits':'split','augers':'auger','pins':'pin','hoses':'hose','tanks':'tank','racks':'rack','plugs':'plug','lines':'line','buckets':'bucket','brushes':'brush','fittings':'fitting','mallets':'mallet','extinguishers':'extinguisher'}
def normalize(value):
    text=unicodedata.normalize('NFKC',str(value or '')).casefold().replace('’',"'").replace('“','"').replace('”','"')
    text=re.sub(r'(\d+(?:\.\d+)?)\s*(?:metres?|meters?|m)\b',lambda match:f'{float(match[1])*1000:g}mm',text)
    text=re.sub(r'(\d+)\s*(?:millimetres?|millimeters?|mm)\b',r'\1mm',text)
    words=re.findall(r'[a-z]+|\d+(?:\.\d+)?(?:mm)?',text)
    return ' '.join(SINGULAR.get(word,word) for word in words)

def names(row):return [row.get('name',''),*(row.get('aliases') or []),*(row.get('nicknames') or [])]
def source():
    data=json.loads(SOURCE.read_text())
    data['items']=[packing_item(item,'geotech') for item in data['items']]
    return data
def similar(left,right):
    a,b=normalize(left),normalize(right)
    families=lambda text:set(re.findall(r'\b(?:hq|pq|pwt|hwt|nmlc|spt|remet)\b',text))
    if families(a) and families(b) and families(a)!=families(b):return False
    sizes=lambda text:set(re.findall(r'\b\d+(?:\.\d+)?(?:mm)?\b',text))
    if sizes(a) and sizes(b) and sizes(a)!=sizes(b):return False
    ta,tb=set(a.split()),set(b.split())
    return SequenceMatcher(None,a,b).ratio()>=0.87 or (len(ta)>=2 and len(tb)>=2 and (ta<tb or tb<ta))

async def preview(db):
    data=source()
    records={collection:await db[collection].find({}, {'_id':0,'id':1,'code':1,'sku':1,'name':1,'unit':1,'aliases':1,'nicknames':1,'archived':1,'catalogue_key':1}).to_list(None) for collection in ['tools','products','equipment']}
    rows=[]
    for item in data['items']:
        exact=[]
        for collection,values in records.items():
            for row in values:
                if row.get('catalogue_key')==item['key'] or normalize(item['name']) in {normalize(name) for name in names(row) if name}:
                    exact.append({'collection':collection,'id':row['id'],'name':row.get('name'),'code':row.get('code') or row.get('sku'),'unit':row.get('unit'),'archived':row.get('archived',False)})
        compatible=[row for row in exact if row['collection']=='tools' and not row['archived'] and row['unit']==item['unit']]
        near=[] if exact else [{'collection':collection,'id':row['id'],'name':row.get('name'),'code':row.get('code') or row.get('sku')} for collection,values in records.items() for row in values if any(similar(item['name'],name) for name in names(row) if name)]
        status='existing' if len(exact)==1 and len(compatible)==1 else 'review' if exact or near else 'add'
        rows.append({**item,'status':status,'matches':exact or near})
    fingerprint=hashlib.sha256(json.dumps({'source':data,'records':records},sort_keys=True,default=str).encode()).hexdigest()
    return {'revision':fingerprint,'source':data['source_file'],'source_sha256':data['source_sha256'],'items':rows,'manual_review':data['review'],'counts':{status:sum(row['status']==status for row in rows) for status in ['add','existing','review']}}

async def apply(db,plan,user):
    current=await preview(db)
    if current['revision']!=plan['revision']:raise RuntimeError('Catalogue changed since preview; compare again before importing')
    results=[]
    for item in current['items']:
        if item['status']!='add':continue
        # Check once more immediately before inserting, as other writers may add records.
        existing=await db.tools.find_one({'catalogue_key':item['key']})
        if existing:results.append({'name':item['name'],'status':'existing','id':existing['id']});continue
        await check(db,item["code"],"geotech")
        at=datetime.now(timezone.utc).isoformat()
        row={'code_family':'geotech','_id':item['code'],'id':uuid4().hex,**{key:item[key] for key in ['name','code','unit','kind','category','aliases','note']},'catalogue_key':item['key'],'source_document':current['source'],'source_sha256':current['source_sha256'],'source_page':item['source_page'],'warehouse_id':'QLD','minimum_quantity':0,'created_at':at,'created_by':user['name'],'created_by_id':user['id']}
        try:await db.tools.insert_one(dict(row))
        except DuplicateKeyError:
            results.append({'name':item['name'],'status':'conflict'});continue
        await db.audit_logs.update_one({'_id':'r17-catalogue:'+row['id']},{'$setOnInsert':{'id':'r17-catalogue:'+row['id'],'at':at,'user_id':user['id'],'user_name':user['name'],'role':'admin','action':'tool.catalogue_import','entity':'tool','entity_id':row['id'],'details':{'source':current['source'],'source_sha256':current['source_sha256'],'catalogue_only':True,'code':row['code'],'name':row['name']}}},upsert=True)
        results.append({'name':row['name'],'status':'added','id':row['id']})
    return results
