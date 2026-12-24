"""Read-only current holdings; issued/consumed history is never treated as remaining stock."""
import hashlib
from typing import Literal
from fastapi import Depends, HTTPException
from warehouse import WarehouseId
from account_policy import can_view_rig
from rig_identity import rig_numbers

async def allocation_report(db, user, kind, warehouse, iso, rig_id=None):
    requested_rig_id = rig_id
    selected = None
    if rig_id:
        selected = await db.rigs.find_one({'id':rig_id}, {'_id':0})
        if not selected or not can_view_rig(user,selected): raise HTTPException(404,'Rig not found or outside your account access')
        if warehouse and selected.get('warehouse_id') != warehouse: raise HTTPException(422,'Rig does not belong to selected warehouse')
    if kind == 'all':
        if not rig_id: raise HTTPException(422,'Choose a rig for the combined inventory report')
        reports = [await allocation_report(db,user,part,warehouse,iso,rig_id) for part in ('tool','product','equipment')]
        return {**reports[0], 'kind':'all', 'rows':[{**row,'id':part['kind']+':'+row['id'],'item_kind':part['kind'],'name':({'tool':'Tool','product':'Consumable','equipment':'Equipment'}[part['kind']])+' · '+row['name']} for part in reports for row in part['rows']]}

    rigs = [rig for rig in await db.rigs.find({}, {'_id':0}).to_list(None) if can_view_rig(user,rig) and (not warehouse or rig.get('warehouse_id') == warehouse) and (not requested_rig_id or rig['id'] == requested_rig_id)]
    by_id = {rig['id']:rig for rig in rigs}
    hashes = {hashlib.sha256(rig['id'].encode()).hexdigest():rig['id'] for rig in rigs}
    rows = {}
    permitted_wh = ({'QLD','NSW','TOWNSVILLE'} if user['role'] in ('admin','general_manager','administrator_2') else {rig.get('warehouse_id') for rig in rigs})
    if warehouse: permitted_wh &= {warehouse}
    def warehouse_row(item, wh, quantity):
        if requested_rig_id or wh not in permitted_wh or quantity <= 0:return
        key=(item['id'],'warehouse:'+wh)
        if key not in rows:rows[key]={'id':item['id']+':warehouse:'+wh,'item_id':item['id'],'code':item.get('code') or item.get('sku') or item['id'],'name':item.get('name') or item['id'],'serial':item.get('serial_number') or '', 'unit':item.get('unit','ea'),'holder_type':'warehouse','rig_id':'','rig_number':'','warehouse_id':wh,'quantity':0,'basis':'Warehouse on hand'}
        rows[key]['quantity']+=quantity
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
        for item in await db.equipment.find({'archived':{'$ne':True}}, {'_id':0,'id':1,'code':1,'name':1,'serial_number':1,'allocation':1,'home_bin_id':1,'warehouse_id':1,'status':1,'current_loan_id':1,'registry_status':1}).to_list(None):
            loan = current.get(item['id'])
            if loan:
                rig_id = loan.get('rig_id')
                if not rig_id:
                    matches = [rig['id'] for rig in all_rigs if str(loan.get('rig_number') or '').casefold() in {number.casefold() for number in rig_numbers(rig,{})} and rig.get('warehouse_id') == loan.get('warehouse_id')]
                    rig_id = matches[0] if len(matches)==1 else None
                add(item, rig_id, 1, 'ea', 'Signed out')
            elif (item.get('allocation') or {}).get('kind') == 'rig':
                add(item, item['allocation'].get('rig_id'), 1, 'ea', 'Allocated')
            elif item.get('home_bin_id') and item.get('status') in ('available','maintenance') and not item.get('current_loan_id') and item.get('registry_status') != 'In transit':
                warehouse_row(item,item.get('warehouse_id'),1)
    else:
        catalogue = db.tools if kind == 'tool' else db.products
        items = {item['id']:item for item in await catalogue.find({}, {'_id':0,'id':1,'code':1,'sku':1,'name':1,'unit':1}).to_list(None)}
        collection, field = (db.tool_stock, 'rig_tool_holdings') if kind == 'tool' else (db.stock, 'rig_consumable_holdings')
        for balance in await collection.find({}, {'_id':0,field:1,'qty':1,'warehouse_id':1,'tool_id':1,'product_id':1}).to_list(None):
            item = items.get(balance.get('tool_id' if kind=='tool' else 'product_id'))
            if not item: continue
            warehouse_row(item,balance.get('warehouse_id'),balance.get('qty',0))
            for holding, quantity in balance.get(field,{}).items():
                rig_id = hashes.get(holding)
                if rig_id and by_id[rig_id].get('warehouse_id') == balance.get('warehouse_id'):
                    add(item,rig_id,quantity,item.get('unit','ea'),'Current balance')
        if kind == 'product':
            for balance in await db.rig_consumable_opening.find({'rig_id':{'$in':list(by_id)},'quantity':{'$gt':0}}, {'_id':0}).to_list(None):
                item = items.get(balance['product_id'])
                if item: add(item,balance['rig_id'],balance['quantity'],item.get('unit','ea'),'Current balance')
    return {'rig_id':requested_rig_id,'rig_number':selected['number'] if selected else None,'kind':kind,'warehouse_id':warehouse or (selected.get('warehouse_id') if selected else None),'generated_at':iso(),'rig_count':len(rigs),'rows':sorted(rows.values(),key=lambda row:(row['name'].casefold(),row['rig_number'])),'basis':('Current recorded holdings for the selected rig. Historical issues, consumed quantities and uncollected reservations are excluded. Active equipment custody takes precedence over permanent allocation.' if requested_rig_id else 'Current recorded rig and warehouse holdings. Not a counted stocktake or variance report. Product issue history, pickup reservations are excluded; warehouse stock is on-hand quantity including stock reserved but not collected. Equipment is counted in a warehouse only with a recorded storage bin and no active loan or rig allocation. Signed-out equipment takes precedence over its permanent allocation. Access is restricted to rigs visible to your account.')}

def register_allocation_report(api,db,current_user,iso):
    @api.get('/rig-allocation-report')
    async def report(kind:Literal['equipment','tool','product','all'],warehouse_id:WarehouseId|None=None,rig_id:str|None=None,user=Depends(current_user)):
        return await allocation_report(db,user,kind,warehouse_id,iso,rig_id)
