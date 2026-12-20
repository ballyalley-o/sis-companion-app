"""Catalogue-only maintenance import with a verified private pre-import backup."""
import argparse
import asyncio
import hashlib
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from datetime import datetime, timezone
from bson import json_util
from dotenv import dotenv_values
from motor.motor_asyncio import AsyncIOMotorClient
from domain.tool.packing import catalogue, import_catalogue

def private_write(path,text):
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'w') as stream:stream.write(text)

async def run(args):
    env=dotenv_values(args.env_file)
    uri,name=env.get('MONGO_URL'),env.get('DB_NAME')
    if not uri or not name:raise RuntimeError('The selected configuration needs MONGO_URL and DB_NAME')
    if args.deployed and urlparse(uri).hostname in ('mongo','localhost','127.0.0.1'):raise RuntimeError('Refusing a local database for a deployed import')
    client=AsyncIOMotorClient(uri,serverSelectionTimeoutMS=15000)
    try:
        db=client[name];await db.command('ping')
        if not await db.users.find_one({'role':'admin','active':True}):raise RuntimeError('Expected an active app administrator in the selected database')
        before=await db.tools.find({}).to_list(None)
        definitions=catalogue()
        if not args.apply:
            print(json.dumps({'dry_run':True,'existing_catalogue_count':len(before),'reusable_definitions':len(definitions['items']),'equipment_types':sum(item['kind']=='equipment' for item in definitions['items']),'deployed_packing_entries':sum(row.get('source_document')==definitions['source_file'] for row in before),'deployed_packing_equipment_types':sum(row.get('source_document')==definitions['source_file'] and row.get('kind')=='equipment' for row in before),'quantities_changed':False}));return
        folder=Path(args.backup_dir)/datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ-tool-catalogue')
        folder.mkdir(parents=True,mode=0o700)
        payload=json_util.dumps(before,indent=2)
        private_write(folder/'tools.json',payload)
        reread=(folder/'tools.json').read_text()
        if hashlib.sha256(reread.encode()).digest()!=hashlib.sha256(payload.encode()).digest() or len(json_util.loads(reread))!=len(before):raise RuntimeError('Backup verification failed; import not run')
        private_write(folder/'manifest.json',json.dumps({'collection':'tools','documents':len(before),'sha256':hashlib.sha256(payload.encode()).hexdigest(),'source_sha256':definitions['source_sha256'],'catalogue_revision':definitions['revision']},indent=2))
        protected=['products','stock','tool_stock','tool_movements','equipment','equipment_loans','rigs','rig_contents','rig_pickups']
        counts={collection:await db[collection].count_documents({}) for collection in protected}
        result=await import_catalogue(db,{'id':'packing-catalogue-import','name':'User-requested packing catalogue import','role':'admin'})
        after={collection:await db[collection].count_documents({}) for collection in protected}
        result['protected_counts_unchanged']=counts==after
        result['protected_counts_before']=counts
        result['protected_counts_after']=after
        result['backup_verified']=True
        private_write(folder/'receipt.json',json.dumps(result,indent=2))
        print(json.dumps({key:value for key,value in result.items() if key not in ('items','protected_counts_before','protected_counts_after')}))
        print('Private backup:',str(folder))
    finally:client.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--env-file',required=True)
    parser.add_argument('--backup-dir',required=True)
    parser.add_argument('--deployed',action='store_true')
    parser.add_argument('--apply',action='store_true')
    args=parser.parse_args()
    try:asyncio.run(run(args))
    except RuntimeError as error:
        print(str(error))
        raise SystemExit(1)
    except Exception:
        print('Catalogue maintenance did not complete. No credentials are printed; verify the database connection and private backup receipt.')
        raise SystemExit(1)
