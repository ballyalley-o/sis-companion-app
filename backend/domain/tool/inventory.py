"""Independent tool inventory: tool balances never read or write tool stock."""
import hashlib
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError
from domain.transfer.stock import available_filter, available_quantity

class ToolMovement(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    tool_id: str = Field(min_length=1, max_length=100)
    bin_id: str = Field(min_length=1, max_length=100)
    action: Literal['allocate', 'return']
    quantity: float = Field(gt=0, le=1000000000, allow_inf_nan=False)
    note: str = Field(min_length=3, max_length=500)
    client_ref: str = Field(min_length=8, max_length=100)
    confirm: Literal[True]

class ToolInventory:
    def __init__(self, db, iso):
        self.db, self.iso = db, iso

    async def move(self, rig, body, user):
        identity = hashlib.sha256(f"{user['id']}:{body.client_ref}".encode()).hexdigest()
        request = {**body.model_dump(), 'rig_id': rig['id'], 'warehouse_id': rig['warehouse_id']}
        operation = await self.db.tool_operations.find_one({'_id': identity})
        if not operation:
            tool = await self.db.tools.find_one({'id': body.tool_id, 'archived': {'$ne': True}})
            bin_ = await self.db.bins.find_one({'id': body.bin_id, 'warehouse_id': rig['warehouse_id'], 'active': True})
            if not tool or not bin_: raise HTTPException(422, 'Choose an active tool and bin in this rig’s warehouse')
            operation = {'_id': identity, 'request': request, 'at': self.iso(), 'tool_name': tool['name'], 'code': tool['code'], 'unit': tool.get('unit', 'ea'), 'bin_code': bin_['code'], 'user_name': user['name'], 'rig_number': rig['number']}
            try: await self.db.tool_operations.insert_one(dict(operation))
            except DuplicateKeyError: operation = await self.db.tool_operations.find_one({'_id': identity})
        if operation['request'] != request: raise HTTPException(409, 'This movement reference was already used with different details')
        holding = 'rig_tool_holdings.' + hashlib.sha256(rig['id'].encode()).hexdigest()
        marker = 'rig_tool_operations.' + identity
        key = {'warehouse_id': rig['warehouse_id'], 'bin_id': body.bin_id, 'tool_id': body.tool_id}
        existing = await self.db.tool_stock.find_one(key) or {}
        if not existing.get('rig_tool_operations', {}).get(identity):
            if not await self.db.tools.find_one({'id': body.tool_id, 'archived': {'$ne': True}}) or not await self.db.bins.find_one({'id': body.bin_id, 'warehouse_id': rig['warehouse_id'], 'active': True}):
                raise HTTPException(409, 'Tool or bin changed; refresh before moving tools')
        delta = -body.quantity if body.action == 'allocate' else body.quantity
        guard = available_filter(body.quantity) if body.action == 'allocate' else {holding: {'$gte': body.quantity}}
        await self.db.tool_stock.update_one({**key, **guard, marker: {'$exists': False}}, {'$inc': {'qty': delta, holding: -delta}, '$set': {marker: True, 'removed': False}})
        stock = await self.db.tool_stock.find_one(key) or {}
        if not stock.get('rig_tool_operations', {}).get(identity): raise HTTPException(409, 'Not enough available tools or rig-held tools; refresh quantities')
        return await self.record(operation)

    async def record(self, operation):
        request, identity = operation['request'], operation['_id']
        delta = -request['quantity'] if request['action'] == 'allocate' else request['quantity']
        event = {'id': 'rig-tool:' + identity, 'at': operation['at'], 'type': 'rig_tool_' + request['action'], **{key: request[key] for key in ('warehouse_id', 'bin_id', 'tool_id', 'rig_id')}, 'bin_code': operation['bin_code'], 'tool_name': operation['tool_name'], 'code': operation['code'], 'unit': operation['unit'], 'delta': delta, 'rig_number': operation['rig_number'], 'user_name': operation['user_name'], 'note': request['note'], 'ref': {'type': 'rig_tool', 'id': identity}}
        await self.db.tool_movements.update_one({'_id': event['id']}, {'$setOnInsert': event}, upsert=True)
        await self.db.tool_operations.update_one({'_id': identity}, {'$set': {'completed': True}})
        return {'ok': True, 'movement_id': event['id']}

    async def summary(self, rig):
        holding = hashlib.sha256(rig['id'].encode()).hexdigest()
        stock = await self.db.tool_stock.find({'warehouse_id': rig['warehouse_id']}, {'_id': 0}).to_list(None)
        # Repair interrupted history writes using the durable atomic stock marker.
        for operation in await self.db.tool_operations.find({**({'request.rig_id': rig['id']} if rig['id'] else {'request.warehouse_id': rig['warehouse_id']}), 'completed': {'$ne': True}}).to_list(None):
            request = operation['request']
            source = next((row for row in stock if row['bin_id'] == request['bin_id'] and row['tool_id'] == request['tool_id']), {})
            if source.get('rig_tool_operations', {}).get(operation['_id']): await self.record(operation)
        tools = {p['id']: p for p in await self.db.tools.find({}, {'_id': 0}).to_list(None)}
        bins = {b['id']: b for b in await self.db.bins.find({}, {'_id': 0}).to_list(None)}
        def empty(tool):
            return {'tool_id': tool['id'], 'name': tool['name'], 'code': tool['code'], 'unit': tool.get('unit', 'ea'), 'home_warehouse_id': tool.get('warehouse_id'), 'minimum_quantity': tool.get('minimum_quantity', 0), 'warehouse_quantity': 0, 'available_quantity': 0, 'rig_quantity': 0, 'all_rig_quantity': 0, 'locations': []}
        totals = {tool['id']: empty(tool) for tool in tools.values() if not tool.get('archived')}
        for row in stock:
            tool = tools.get(row['tool_id'])
            if not tool: continue
            item = totals.setdefault(tool['id'], empty(tool))
            held = row.get('rig_tool_holdings', {})
            own = held.get(holding, 0)
            item['warehouse_quantity'] += row.get('qty', 0)
            item['available_quantity'] += available_quantity(row)
            item['rig_quantity'] += own
            item['all_rig_quantity'] += sum(held.values())
            bin_ = bins.get(row['bin_id'], {})
            item['locations'].append({'bin_id': row['bin_id'], 'bin_code': bin_.get('code', row['bin_id']), 'warehouse_quantity': row.get('qty', 0), 'available_quantity': available_quantity(row), 'rig_quantity': own, 'active': bin_.get('active') is True and not tool.get('archived', False)})
        for item in totals.values(): item['total_quantity'] = item['warehouse_quantity'] + item['all_rig_quantity']
        history = await self.db.tool_movements.find({'rig_id': rig['id'], 'type': {'$in': ['rig_tool_allocate', 'rig_tool_return']}}, {'_id': 0}).sort('at', -1).limit(100).to_list(100)
        return {'items': sorted(totals.values(), key=lambda x: x['name'].casefold()), 'history': history, 'warehouse_id': rig['warehouse_id']}

def register_tool_inventory(api, db, current_user, roles, rig_for, ensure_wh_access, iso):
    service = ToolInventory(db, iso)
    @api.get('/rig-accounts/{identity}/tools')
    async def summary(identity: str, user=Depends(current_user)):
        return await service.summary(await rig_for(identity, user))
    @api.post('/rig-accounts/{identity}/tools/movement')
    async def movement(identity: str, body: ToolMovement, user=Depends(roles('manager', 'admin'))):
        rig = await rig_for(identity, user)
        if not rig.get('warehouse_id') or rig.get('active') is False: raise HTTPException(422, 'Choose an active rig with a warehouse')
        ensure_wh_access(user, rig['warehouse_id'])
        return await service.move(rig, body, user)
