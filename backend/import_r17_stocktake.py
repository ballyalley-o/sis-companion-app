"""Read-only preview by default; apply only missing R17 catalogue definitions."""
import argparse
import asyncio
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
from uuid import uuid4
from bson import json_util
from dotenv import dotenv_values
from motor.motor_asyncio import AsyncIOMotorClient
from domain.tool.stocktake import preview, apply
from import_tool_catalogue import private_write

async def run(args):
    env=dotenv_values(args.env_file)
    uri,name=env.get('MONGO_URL'),env.get('DB_NAME')
    if not uri or not name:raise RuntimeError('MONGO_URL and DB_NAME are required in the maintenance file')
    if args.deployed and urlparse(uri).hostname in ('mongo','localhost','127.0.0.1'):raise RuntimeError('Refusing a local target for a deployed import')
    client=AsyncIOMotorClient(uri,serverSelectionTimeoutMS=15000)
    try:
        db=client[name];await db.command('ping')
        if not await db.users.find_one({'role':'admin','active':True}):raise RuntimeError('Expected an active administrator in the target database')
        plan=await preview(db)
        if not args.apply:
            target=Path(args.report);target.parent.mkdir(parents=True,exist_ok=True)
            private_write(target,json.dumps(plan,indent=2))
            print(json.dumps({'dry_run':True,'counts':plan['counts'],'manual_review':len(plan['manual_review']),'revision':plan['revision'],'report':str(target)}));return
        if args.expected_revision!=plan['revision']:raise RuntimeError('Preview changed; review a fresh report before applying')
        folder=Path(args.backup_dir)/(datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-r17-catalogue-'+uuid4().hex[:6])
        folder.mkdir(parents=True,mode=0o700)
        before=await db.tools.find({}).to_list(None)
        payload=json_util.dumps(before,indent=2)
        private_write(folder/'tools.json',payload)
        reread=(folder/'tools.json').read_text()
        if hashlib.sha256(reread.encode()).hexdigest()!=hashlib.sha256(payload.encode()).hexdigest() or len(json_util.loads(reread))!=len(before):raise RuntimeError('Backup verification failed')
        private_write(folder/'manifest.json',json.dumps({'documents':len(before),'sha256':hashlib.sha256(payload.encode()).hexdigest(),'source_sha256':plan['source_sha256'],'revision':plan['revision']},indent=2))
        protected=['products','stock','tool_stock','tool_movements','equipment','equipment_loans','rigs','rig_contents','rig_pickups']
        counts={key:await db[key].count_documents({}) for key in protected}
        result=await apply(db,plan,{'id':'r17-catalogue-import','name':'User-requested R17 catalogue import'})
        after={key:await db[key].count_documents({}) for key in protected}
        receipt={'items':result,'added':sum(row['status']=='added' for row in result),'conflict':sum(row['status']=='conflict' for row in result),'backup_verified':True,'protected_counts_unchanged':counts==after,'before':counts,'after':after,'source_sha256':plan['source_sha256']}
        private_write(folder/'receipt.json',json.dumps(receipt,indent=2))
        print(json.dumps({key:receipt[key] for key in ['added','conflict','backup_verified','protected_counts_unchanged']}))
        print('Private backup:',folder)
    finally:client.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--env-file',required=True)
    parser.add_argument('--report',required=True)
    parser.add_argument('--backup-dir',default='.maintenance-backup')
    parser.add_argument('--expected-revision')
    parser.add_argument('--deployed',action='store_true')
    parser.add_argument('--apply',action='store_true')
    try:asyncio.run(run(parser.parse_args()))
    except RuntimeError as error:print(str(error));raise SystemExit(1)
    except Exception as error:print('Catalogue import did not complete:',type(error).__name__,'— no credentials printed.');raise SystemExit(1)
