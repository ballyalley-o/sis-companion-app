"""Correct remaining rig balances without rewriting issue/use history or warehouse stock."""
import hashlib
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

# Used by every warehouse movement read, including legacy rig-only events.
WAREHOUSE_HISTORY = {'type': {'$nin': ['rig_consumable_opening', 'rig_consumable_use', 'rig_consumable_correction', 'rig_consumable_remove']}}

class ConsumableCorrection(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    product_id: str = Field(min_length=1, max_length=100)
    source: Literal['existing', 'warehouse']
    bin_id: str = Field(default='', max_length=100)
    expected_quantity: float = Field(ge=0, le=1e9, allow_inf_nan=False)
    quantity: float = Field(ge=0, le=1e9, allow_inf_nan=False)
    remove: bool = False
    note: str = Field(min_length=3, max_length=500)
    client_ref: str = Field(min_length=8, max_length=100)
    confirm: Literal[True]

    @model_validator(mode='after')
    def validate_source(self):
        if self.source == 'existing' and self.bin_id: raise ValueError('Existing rig balance has no warehouse bin')
        if self.source == 'warehouse' and not self.bin_id: raise ValueError('Choose the recorded source balance')
        if self.remove and self.quantity != 0: raise ValueError('Removing a balance must set its remaining quantity to zero')
        if not self.remove and self.quantity == self.expected_quantity: raise ValueError('Change the remaining quantity')
        return self


def register_consumable_correction(api, db, roles, rig_for, access, iso, service):
    @api.post('/rig-accounts/{identity}/consumables/correction')
    async def correct(identity: str, body: ConsumableCorrection, user=Depends(roles('manager', 'admin'))):
        rig = await rig_for(identity, user)
        if not rig.get('warehouse_id') or rig.get('active') is False: raise HTTPException(422, 'Choose an active rig with a warehouse')
        access(user, rig['warehouse_id'])
        product = await db.products.find_one({'id': body.product_id})
        if not product: raise HTTPException(404, 'Product not found')
        # Finish any interrupted issue/return before comparing the selected balance.
        await service.summary(rig)
        request = body.model_dump()
        ref = hashlib.sha256(f"{user['id']}:{rig['id']}:{body.client_ref}".encode()).hexdigest()
        marker = 'rig_consumable_corrections.' + ref
        holding = hashlib.sha256(rig['id'].encode()).hexdigest()
        key = {'warehouse_id': rig['warehouse_id'], 'product_id': body.product_id}
        if body.source == 'existing':
            key = {'_id': service.balance_key({**key, 'rig_id': rig['id']})}
            collection, field, hidden = db.rig_consumable_opening, 'quantity', 'hidden'
        else:
            key['bin_id'] = body.bin_id
            collection, field, hidden = db.stock, 'rig_consumable_holdings.' + holding, 'rig_consumable_hidden.' + holding
        event = {'id': 'rig-consumable-correction:' + ref, 'type': 'rig_consumable_remove' if body.remove else 'rig_consumable_correction', 'at': iso(), 'product_id': body.product_id, 'warehouse_id': rig['warehouse_id'], 'bin_id': body.bin_id, 'rig_id': rig['id'], 'rig_number': rig['number'], 'source': body.source, 'product_name': product['name'], 'sku': product['sku'], 'unit': product.get('unit', 'ea'), 'before': body.expected_quantity, 'after': body.quantity, 'rig_delta': body.quantity - body.expected_quantity, 'delta': 0, 'user_name': user['name'], 'note': body.note, 'ref': {'type': 'rig_consumable', 'id': ref}}
        await collection.update_one({**key, field: body.expected_quantity, marker: {'$exists': False}}, {'$set': {field: body.quantity, hidden: body.remove, marker: {'request': request, 'event': event}}})
        row = await collection.find_one(key) or {}
        saved = row.get('rig_consumable_corrections', {}).get(ref)
        if not saved: raise HTTPException(409, 'Balance changed; refresh and review the current quantity')
        if saved['request'] != request: raise HTTPException(409, 'Retry the original correction without changing its details')
        event = saved['event']
        await db.movements.update_one({'_id': event['id']}, {'$setOnInsert': event}, upsert=True)
        await db.audit_logs.update_one({'_id': event['id']}, {'$setOnInsert': {'id': event['id'], 'at': event['at'], 'user_id': user['id'], 'user_name': user['name'], 'role': user['role'], 'action': 'rig.consumable_correction', 'entity': 'rig', 'entity_id': rig['id'], 'details': event}}, upsert=True)
        return {'ok': True, 'before': event['before'], 'after': event['after'], 'removed': body.remove}
