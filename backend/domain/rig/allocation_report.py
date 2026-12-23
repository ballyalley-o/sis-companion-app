"""Read-only current holdings; issued/consumed history is never treated as remaining stock."""
import hashlib
from typing import Literal
from fastapi import Depends
from warehouse import WarehouseId
from account_policy import can_view_rig
from rig_identity import rig_numbers

async def allocation_report(db, user, kind, warehouse, iso):
    rigs = [rig for rig in await db.rigs.find({}, {'_id':0}).to_list(None) if can_view_rig(user,rig) and (not warehouse or rig.get('warehouse_id') == warehouse)]
    by_id = {rig['id']:rig for rig in rigs}
    hashes = {hashlib.sha256(rig['id'].encode()).hexdigest():rig['id'] for rig in rigs}
    rows = {}
    def add(item, rig_id, quantity, unit, basis):
        if rig_id not in by_id or quantity <= 0: return
        key = (item['id'], rig_id)
        if key not in rows:
            rig = by_id[rig_id]
            rows[key] = {'id':item['id']+':'+rig_id,'item_id':item['id'],'code':item.get('code') or item.get('sku') or item['id'],'name':item.get('name') or item.get('code') or item['id'],'serial':item.get('serial_number') or '', 'unit':unit,'rig_id':rig_id,'rig_number':rig['number'],'warehouse_id':rig.get('warehouse_id') or '', 'quantity':0,'basis':basis}
        rows[key]['quantity'] += quantity
    if kind == 'equipment':
        # A current signed-out holder overrides a permanent rig allocation.
        loans = await db.equipment_loans.find({'status':'out'}, {'_id':0,'equipment_id':1,'rig_id':1,'rig_number':1,'warehouse_id':1,'checkout_at':1}).sort('checkout_at',-1).to_list(None)
        current = {}
        for loan in loans: current.setdefault(loan.get('equipment_id'), loan)
        all_rigs = await db.rigs.find({}, {'_id':0}).to_list(None)
        for item in await db.equipment.find({'archived':{'$ne':True}}, {'_id':0,'id':1,'code':1,'name':1,'serial_number':1,'allocation':1}).to_list(None):
            loan = current.get(item['id'])
            if loan:
                rig_id = loan.get('rig_id')
                if not rig_id:
                    matches = [rig['id'] for rig in all_rigs if str(loan.get('rig_number') or '').casefold() in {number.casefold() for number in rig_numbers(rig,{})} and rig.get('warehouse_id') == loan.get('warehouse_id')]
                    rig_id = matches[0] if len(matches)==1 else None
                add(item, rig_id, 1, 'ea', 'Signed out')
            elif (item.get('allocation') or {}).get('kind') == 'rig':
                add(item, item['allocation'].get('rig_id'), 1, 'ea', 'Allocated')
    else:
        catalogue = db.tools if kind == 'tool' else db.products
        items = {item['id']:item for item in await catalogue.find({}, {'_id':0,'id':1,'code':1,'sku':1,'name':1,'unit':1}).to_list(None)}
        collection, field = (db.tool_stock, 'rig_tool_holdings') if kind == 'tool' else (db.stock, 'rig_consumable_holdings')
        for balance in await collection.find({field:{'$exists':True}}, {'_id':0,field:1,'warehouse_id':1,'tool_id':1,'product_id':1}).to_list(None):
            item = items.get(balance.get('tool_id' if kind=='tool' else 'product_id'))
            if not item: continue
            for holding, quantity in balance.get(field,{}).items():
                rig_id = hashes.get(holding)
                if rig_id and by_id[rig_id].get('warehouse_id') == balance.get('warehouse_id'):
                    add(item,rig_id,quantity,item.get('unit','ea'),'Current balance')
        if kind == 'product':
            for balance in await db.rig_consumable_opening.find({'rig_id':{'$in':list(by_id)},'quantity':{'$gt':0}}, {'_id':0}).to_list(None):
                item = items.get(balance['product_id'])
                if item: add(item,balance['rig_id'],balance['quantity'],item.get('unit','ea'),'Current balance')
    return {'kind':kind,'warehouse_id':warehouse,'generated_at':iso(),'rig_count':len(rigs),'rows':sorted(rows.values(),key=lambda row:(row['name'].casefold(),row['rig_number'])),'basis':'Current recorded rig allocations only. Not a counted stocktake or variance report. Product issue history, pickup reservations and unassigned holdings are excluded. Signed-out equipment takes precedence over its permanent allocation. Access is restricted to rigs visible to your account.'}

def register_allocation_report(api,db,current_user,iso):
    @api.get('/rig-allocation-report')
    async def report(kind:Literal['equipment','tool','product'],warehouse_id:WarehouseId|None=None,user=Depends(current_user)):
        return await allocation_report(db,user,kind,warehouse_id,iso)
