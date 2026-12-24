"""Saved allocation data and requested output actions, never claims of physical printing."""
import hashlib
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError
from warehouse import WarehouseId
from account_policy import can_view_rig, REGIONAL_ROLES, RIG_ROLES
from .allocation_report import allocation_report

class SaveReport(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    kind:Literal['equipment','tool','product','all']
    rig_id:str|None=Field(default=None,max_length=100)
    warehouse_id:WarehouseId|None=None
    search:str=Field(default='',max_length=200)
    item_ids:list[str]=Field(max_length=10000)
    client_ref:str=Field(min_length=8,max_length=100)
class ReportAction(BaseModel):
    action:Literal['print_dialog_requested','pdf_open_requested','share_dialog_requested']

def register_report_history(api,db,current_user,iso):
    async def visible(doc,user,rigs=None):
        if user['role']=='admin': return True
        if not doc['rows']: return doc['created_by_id']==user['id']
        if doc.get('rig_id'):
            selected=await db.rigs.find_one({'id':doc['rig_id']},{'_id':0})
            if not selected or not can_view_rig(user,selected):return False
        rig_rows=[row for row in doc['rows'] if row.get('holder_type')!='warehouse']
        if rigs is None: rigs={rig['id']:rig for rig in await db.rigs.find({'id':{'$in':list({row['rig_id'] for row in rig_rows})}},{'_id':0}).to_list(None)}
        for row in doc['rows']:
            if user['role'] in (*REGIONAL_ROLES,*RIG_ROLES) and row['warehouse_id']!=user.get('warehouse_id'):return False
            if row.get('holder_type')=='warehouse':
                if user['role'] not in ('admin','general_manager','administrator_2',*REGIONAL_ROLES,*RIG_ROLES):return False
            elif row['rig_id'] not in rigs or not can_view_rig(user,rigs[row['rig_id']]):return False
        return True
    async def load(identity,user):
        doc=await db.allocation_reports.find_one({'id':identity},{'_id':0})
        if not doc or not await visible(doc,user):raise HTTPException(404,'Report not found or outside your account access')
        return doc
    @api.post('/rig-allocation-report/history')
    async def save(body:SaveReport,user=Depends(current_user)):
        identity=hashlib.sha256(f"{user['id']}:{body.client_ref}".encode()).hexdigest()
        old=await db.allocation_reports.find_one({'_id':identity},{'_id':0})
        request=body.model_dump()
        if old:
            if {**{'rig_id':None},**old['request']}!=request:raise HTTPException(409,'Report reference already used')
            return await load(identity,user)
        report=await allocation_report(db,user,body.kind,body.warehouse_id,iso,body.rig_id)
        selected=set(body.item_ids)
        report['rows']=[row for row in report['rows'] if (row['item_kind']+':'+row['item_id'] if body.kind=='all' else row['item_id']) in selected]
        doc={**report,'_id':identity,'id':identity,'snapshot_id':identity,'created_by_id':user['id'],'created_by':user['name'],'search':body.search,'request':request,'events':[{'action':'generated','at':iso(),'by':user['name']}]}
        try:await db.allocation_reports.insert_one(dict(doc))
        except DuplicateKeyError:
            return await load(identity,user)
        doc.pop('_id')
        return doc
    @api.get('/rig-allocation-report/history')
    async def history(user=Depends(current_user)):
        # Return metadata only, with permission checks against each complete saved snapshot.
        result=[]
        rigs={rig['id']:rig for rig in await db.rigs.find({},{'_id':0}).to_list(None)} if user['role']!='admin' else {}
        async for doc in db.allocation_reports.find({},{'_id':0}).sort('generated_at',-1):
            if await visible(doc,user,rigs):
                result.append({key:doc[key] for key in ('id','kind','generated_at','warehouse_id','created_by','search','events')})
                if len(result)==100:break
        return result
    @api.get('/rig-allocation-report/history/{identity}')
    async def detail(identity:str,user=Depends(current_user)):return await load(identity,user)
    @api.post('/rig-allocation-report/history/{identity}/activity')
    async def activity(identity:str,body:ReportAction,user=Depends(current_user)):
        await load(identity,user)
        await db.allocation_reports.update_one({'id':identity},{'$push':{'events':{'action':body.action,'at':iso(),'by':user['name']}}})
        return {'ok':True}
