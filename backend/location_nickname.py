from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from search_terms import SearchTerms

class BinNicknameIn(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    name: str = Field(default='', max_length=120)
    nicknames: SearchTerms = Field(default_factory=list)

def register_bin_nickname(api, db, roles, ensure_wh_access, audit, iso):
    @api.patch('/bins/{bid}/nickname')
    async def nickname(bid: str, body: BinNicknameIn, user=Depends(roles('admin'))):
        old = await db.bins.find_one({'id':bid,'active':True})
        if not old: raise HTTPException(404,'Bin not found')
        ensure_wh_access(user,old['warehouse_id'])
        version=old.get('metadata_version',0)
        guard={'metadata_version':version} if version else {'$or':[{'metadata_version':0},{'metadata_version':{'$exists':False}}]}
        result=await db.bins.update_one({'id':bid,'active':True,**guard},{'$set':{**body.model_dump(),'updated_at':iso()},'$inc':{'metadata_version':1}})
        if not result.matched_count:raise HTTPException(409,'Bin changed; reopen before editing')
        await audit(user,'bin.nickname','bin',bid,{'before':{'name':old.get('name',''),'nicknames':old.get('nicknames',[])},'after':body.model_dump()})
        return {'ok':True}

class BinDetailIn(BinNicknameIn):
    allow_multiple_storage: bool = False
    zone: str = Field(default='',max_length=120)
    description: str = Field(default='',max_length=1000)
    reason: str = Field(min_length=3,max_length=500)
    expected_version: int = Field(ge=0)

def register_bin_detail(api,db,roles,ensure_wh_access,audit,iso):
    @api.put('/bins/{bid}/details')
    async def detail(bid:str,body:BinDetailIn,user=Depends(roles('admin'))):
        old=await db.bins.find_one({'id':bid,'active':True},{'_id':0})
        if not old:raise HTTPException(404,'Bin not found')
        ensure_wh_access(user,old['warehouse_id'])
        values=body.model_dump(exclude={'reason','expected_version'})
        if 'allow_multiple_storage' not in body.model_fields_set:
            values.pop('allow_multiple_storage', None)
        if old.get('allow_multiple_storage', False) and values.get('allow_multiple_storage') is False:
            if await db.pallet_allocations.count_documents({'bin_id':bid,'status':'stored'}) > 1:
                raise HTTPException(409,'Move extra storage records before switching to single storage')
        version=old.get('metadata_version',0)
        if version!=body.expected_version:raise HTTPException(409,'Bin changed; reopen before editing')
        guard={'metadata_version':version} if version else {'$or':[{'metadata_version':0},{'metadata_version':{'$exists':False}}]}
        event={'at':iso(),'by':user['name'],'reason':body.reason,'before':{key:old.get(key) for key in values},'after':values}
        result=await db.bins.update_one({'id':bid,'active':True,**guard},{'$set':{**values,'updated_at':event['at']},'$inc':{'metadata_version':1},'$push':{'metadata_history':event}})
        if not result.matched_count:raise HTTPException(409,'Bin changed; reopen before editing')
        await audit(user,'bin.details','bin',bid,event)
        return {'ok':True}
