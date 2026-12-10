from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from search_terms import SearchTerms

class BinNicknameIn(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    name: str = Field(default='', max_length=120)
    nicknames: SearchTerms = Field(default_factory=list)

def register_bin_nickname(api, db, roles, ensure_wh_access, audit, iso):
    @api.patch('/bins/{bid}/nickname')
    async def nickname(bid: str, body: BinNicknameIn, user=Depends(roles('admin','manager'))):
        old = await db.bins.find_one({'id':bid,'active':True})
        if not old: raise HTTPException(404,'Bin not found')
        ensure_wh_access(user,old['warehouse_id'])
        await db.bins.update_one({'id':bid,'active':True},{'$set':{**body.model_dump(),'updated_at':iso()}})
        await audit(user,'bin.nickname','bin',bid,{'before':{'name':old.get('name',''),'nicknames':old.get('nicknames',[])},'after':body.model_dump()})
        return {'ok':True}
