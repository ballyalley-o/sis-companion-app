"""Independent tool catalogue and warehouse count management."""
from typing import Literal
import hashlib
from uuid import uuid4
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from pymongo.errors import DuplicateKeyError
from warehouse import WarehouseId
from account_policy import FIELD_ROLES
from .inventory import ToolInventory
from .packing import register_packing
from .holdings import tool_holdings
from domain.asset_code import check
from .code import PREFIX, code_family, generate_tool_code
from fastapi.responses import JSONResponse

class ToolCreate(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    code: str = Field(min_length=1, max_length=80)
    code_family: Literal['general','sonic','geotech'] = 'general'
    name: str = Field(min_length=1, max_length=160)
    kind: Literal['tool','equipment'] = 'tool'
    aliases: list[str] = Field(default_factory=list, max_length=20)
    category: str = Field(default='',max_length=80)
    unit: str = Field(default='ea', min_length=1, max_length=20)
    minimum_quantity: float = Field(default=0, ge=0, le=1e9, allow_inf_nan=False)
    warehouse_id: WarehouseId
    bin_id: str = Field(min_length=1, max_length=100)
    quantity: float = Field(ge=0, le=1e9, allow_inf_nan=False)
    client_ref: str = Field(min_length=8, max_length=100)
    @field_validator('code')
    @classmethod
    def uppercase(cls, value): return value.upper()

class ToolEdit(BaseModel):
    code_reason: str = Field(default="",max_length=240)
    code: str = Field(default=None, min_length=1, max_length=80)
    unit: str = Field(default=None, min_length=1, max_length=20)
    @field_validator("code")
    @classmethod
    def uppercase(cls, value): return value.upper()
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=160)
    kind: Literal['tool','equipment'] = 'tool'
    aliases: list[str] = Field(default_factory=list, max_length=20)
    category: str = Field(default='',max_length=80)
    minimum_quantity: float = Field(ge=0, le=1e9, allow_inf_nan=False)

class ToolDelete(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    code: str = Field(min_length=1, max_length=80)
    confirm: Literal[True]

class ToolCount(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    warehouse_id: WarehouseId
    bin_id: str = Field(min_length=1, max_length=100)
    quantity: float = Field(ge=0, le=1e9, allow_inf_nan=False)
    expected_quantity: float = Field(ge=0, le=1e9, allow_inf_nan=False)
    note: str = Field(min_length=3, max_length=500)
    client_ref: str = Field(min_length=8, max_length=100)

class ToolCatalogue:
    def __init__(self, db, iso): self.db, self.iso = db, iso

    async def create(self, body, user):
        family = code_family(body.code)
        if family and 'code_family' in body.model_fields_set and family != body.code_family:
            raise HTTPException(422, f'Choose a {PREFIX[body.code_family]} code or change the tool sequence')
        await check(self.db,body.code,family or body.code_family)
        bin_ = await self.db.bins.find_one({'id': body.bin_id, 'warehouse_id': body.warehouse_id, 'active': True})
        if not bin_: raise HTTPException(422, 'Choose an active tool storage bin in this warehouse')
        request = body.model_dump()
        doc = {'_id': body.code, 'id': uuid4().hex, 'code': body.code, 'name': body.name, 'kind':body.kind,'category':body.category,'code_family':family or body.code_family,'aliases':body.aliases,'unit': body.unit, 'minimum_quantity': body.minimum_quantity, 'warehouse_id': body.warehouse_id, 'created_at': self.iso(), 'created_by': user['name'], 'created_by_id': user['id'], 'creation_request': request}
        try: await self.db.tools.insert_one(dict(doc))
        except DuplicateKeyError:
            doc = await self.db.tools.find_one({'code': body.code})
            if not doc: raise HTTPException(409, 'Tool code is reserved by an existing catalogue entry')
            if doc.get('creation_request') != request or doc.get('created_by_id') != user['id']: raise HTTPException(409, 'Tool code already exists; open it to manage its inventory')
        key = {'tool_id': doc['id'], 'warehouse_id': body.warehouse_id, 'bin_id': body.bin_id}
        stock_id = hashlib.sha256(f"{doc['id']}:{body.warehouse_id}:{body.bin_id}".encode()).hexdigest()
        await self.db.tool_stock.update_one({'_id': stock_id}, {'$setOnInsert': {**key, 'id': stock_id, 'qty': body.quantity}}, upsert=True)
        await self.db.tool_movements.update_one({'_id': 'tool-created:' + doc['id']}, {'$setOnInsert': {'id': 'tool-created:' + doc['id'], **key, 'tool_name': doc['name'], 'code': doc['code'], 'unit': doc['unit'], 'type': 'tool_opening', 'delta': body.quantity, 'at': doc['created_at'], 'user_name': doc['created_by'], 'bin_code': bin_['code'], 'note': 'Opening tool inventory'}}, upsert=True)
        return {k: v for k, v in doc.items() if k not in ('_id', 'creation_request')}

    async def count(self, tid, body, user):
        tool = await self.db.tools.find_one({'id': tid, 'archived': {'$ne': True}})
        bin_ = await self.db.bins.find_one({'id': body.bin_id, 'warehouse_id': body.warehouse_id, 'active': True})
        if not tool or not bin_: raise HTTPException(422, 'Choose a registered tool and an active bin')
        identity = hashlib.sha256(f"{user['id']}:{body.client_ref}".encode()).hexdigest()
        request = {**body.model_dump(), 'tool_id': tid}
        operation = {'_id': identity, 'request': request, 'at': self.iso(), 'user_name': user['name'], 'tool_name': tool['name'], 'code': tool['code'], 'bin_code': bin_['code']}
        try: await self.db.tool_count_operations.insert_one(dict(operation))
        except DuplicateKeyError: operation = await self.db.tool_count_operations.find_one({'_id': identity})
        if operation['request'] != request: raise HTTPException(409, 'Count reference already used; reopen this count')
        key = {'tool_id': tid, 'warehouse_id': body.warehouse_id, 'bin_id': body.bin_id}
        stock_id = hashlib.sha256(f"{tid}:{body.warehouse_id}:{body.bin_id}".encode()).hexdigest()
        await self.db.tool_stock.update_one({'_id': stock_id}, {'$setOnInsert': {**key, 'id': stock_id, 'qty': 0}}, upsert=True)
        marker = 'count_refs.' + identity
        await self.db.tool_stock.update_one({**key, 'qty': body.expected_quantity, marker: {'$exists': False}}, {'$set': {'qty': body.quantity, marker: True}})
        row = await self.db.tool_stock.find_one(key)
        if not row.get('count_refs', {}).get(identity): raise HTTPException(409, 'Warehouse tool quantity changed; refresh before saving')
        await self.db.tool_movements.update_one({'_id': 'tool-count:' + identity}, {'$setOnInsert': {'id': 'tool-count:' + identity, **key, 'tool_name': operation['tool_name'], 'code': operation['code'], 'unit': tool['unit'], 'type': 'tool_count', 'delta': body.quantity - body.expected_quantity, 'before': body.expected_quantity, 'after': body.quantity, 'at': operation['at'], 'user_name': operation['user_name'], 'bin_code': operation['bin_code'], 'note': body.note}}, upsert=True)
        return {'ok': True}

def register_tools(api, db, current_user, roles, ensure_wh_access, iso):
    catalogue, inventory = ToolCatalogue(db, iso), ToolInventory(db, iso)
    register_packing(api,db,current_user,roles)
    def access(user, warehouse):
        ensure_wh_access(user, warehouse)
        if user['role'] in FIELD_ROLES and user.get('warehouse_id') != warehouse: raise HTTPException(403, 'Tools outside your warehouse')
    @api.get('/tool-code/generate')
    async def suggest_code(stem: str = '', name: str = '', family: Literal['general','sonic','geotech'] = 'general', user=Depends(roles('manager', 'admin'))):
        return JSONResponse(await generate_tool_code(db, family, stem, name), headers={'Cache-Control': 'no-store'})

    @api.get('/tools')
    async def tools(warehouse_id: WarehouseId, user=Depends(current_user)):
        access(user, warehouse_id)
        result = await inventory.summary({'id': '', 'warehouse_id': warehouse_id})
        result['history'] = await db.tool_movements.find({'warehouse_id': warehouse_id}, {'_id': 0}).sort('at', -1).limit(100).to_list(100)
        return result
    @api.get('/tools/{tid}/holdings')
    async def holdings(tid:str,warehouse_id:WarehouseId,user=Depends(current_user)):
        access(user,warehouse_id)
        return await tool_holdings(db,tid,warehouse_id,user,iso)
    @api.post('/tools')
    async def create(body: ToolCreate, user=Depends(roles('manager', 'admin'))):
        access(user, body.warehouse_id)
        return await catalogue.create(body, user)
    @api.put('/tools/{tid}')
    async def edit(tid: str, body: ToolEdit, user=Depends(roles('manager', 'admin'))):
        tool = await db.tools.find_one({'id': tid})
        if not tool: raise HTTPException(404, 'Tool not found')
        access(user, tool['warehouse_id'])
        changes = body.model_dump(exclude_unset=True)
        reason = changes.pop('code_reason','')
        renamed = changes.get('code',tool['code']) != tool['code']
        if renamed:
            if user['role'] != 'admin':
                raise HTTPException(403,'Only an administrator can change a tool code')
            if not reason:
                raise HTTPException(422,'Enter a reason for changing the tool code')
            await check(db,changes['code'],code_family(changes['code']) or 'general')
        if 'code' in changes and (family := code_family(changes['code'])):
            changes['code_family'] = family
        if 'code' in changes and await db.tools.find_one({'code': changes['code'], 'id': {'$ne': tid}}):
            raise HTTPException(409, 'Tool code already exists; choose a different code')
        try:
            update = {'$set': {**changes, 'updated_at': iso(), 'updated_by': user['name']}}
            if renamed:
                update['$push'] = {'code_history':{'from':tool['code'],'to':changes['code'],'reason':reason,'at':iso(),'by':user['id']}}
                update['$addToSet'] = {'previous_codes': tool['code']}
            result = await db.tools.update_one({'id': tid,'code':tool['code']},update)
            if not result.matched_count:
                raise HTTPException(409,'Tool changed. Refresh before editing.')
        except DuplicateKeyError:
            raise HTTPException(409, 'Tool code already exists; choose a different code')
        return {'ok': True}
    @api.delete('/tools/{tid}')
    async def delete(tid: str, body: ToolDelete, user=Depends(current_user)):
        if user['role'] != 'admin': raise HTTPException(403, 'Only an administrator can delete tools')
        tool = await db.tools.find_one({'id': tid})
        if not tool: raise HTTPException(404, 'Tool not found')
        if body.code != tool['code']: raise HTTPException(409, 'Tool code changed; refresh and confirm again')
        rows = await db.tool_stock.find({'tool_id': tid}).to_list(None)
        if any(row.get('qty', 0) or any(row.get('rig_tool_holdings', {}).values()) for row in rows):
            raise HTTPException(409, 'Return rig holdings and correct warehouse quantities to zero before deleting this tool')
        await db.tools.update_one({'id': tid}, {'$set': {'archived': True, 'deleted_at': iso(), 'deleted_by': user['id']}})
        return {'ok': True}
    @api.post('/tools/{tid}/count')
    async def count(tid: str, body: ToolCount, user=Depends(roles('manager', 'admin'))):
        access(user, body.warehouse_id)
        return await catalogue.count(tid, body, user)
