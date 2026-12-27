"""Approved request corrections post only the stock difference, atomically."""
import hashlib
import json
from uuid import uuid4
from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError, OperationFailure
from account_policy import role_allowed
from domain.transfer.stock import available_filter, available_quantity
from .edit import prepare_change, revision_filter


def permitted(request, user, internal):
    if not role_allowed(user['role'], ('manager','admin','maintenance_manager')):
        raise HTTPException(403, 'An authorised reviewer must adjust an approved request')
    if not internal or request.get('zoho_mode') not in (None, 'internal', 'mock'):
        raise HTTPException(409, 'Approved adjustments require internal inventory; live Zoho movements cannot be rewritten here')


async def plan_adjustment(db, request, body, user, resolve_recipient, session=None):
    if request['status'] != 'approved': raise HTTPException(409, 'Only approved requests can use a stock adjustment')
    if (request.get('revision') or 0) != body.expected_revision: raise HTTPException(409, 'Request changed; reopen and review its latest details')
    before, after = await prepare_change(db, request, body, user, resolve_recipient, session)
    sign = -1 if request['type'] == 'take' else 1
    old = {(line['product_id'],line['bin_id']):line for line in request['items']}
    new = {(line['product_id'],line['bin_id']):line for line in after['items']}
    effects=[]
    for key in sorted(set(old)|set(new)):
        delta=sign*((new.get(key) or {}).get('qty',0)-(old.get(key) or {}).get('qty',0))
        if not delta:continue
        stock_key={'warehouse_id':request['warehouse_id'],'product_id':key[0],'bin_id':key[1]}
        stock=await db.stock.find_one(stock_key,session=session) or {}
        available=available_quantity(stock)
        if delta<0 and available < -delta:raise HTTPException(409, 'Not enough unreserved stock for '+(new.get(key) or old[key])['sku']+' in '+(new.get(key) or old[key])['bin_code'])
        line=new.get(key) or old[key]
        if key not in new:
            product=await db.products.find_one({'id':key[0],'archived':{'$ne':True}},session=session)
            bin_=await db.bins.find_one({'id':key[1],'warehouse_id':request['warehouse_id'],'active':True},session=session)
            if not product or not bin_:raise HTTPException(409,'Restore the original product/bin before adjusting its stock')
        effects.append({**stock_key,'sku':line['sku'],'name':line['name'],'unit':line.get('unit','ea'),'bin_code':line['bin_code'],'before':stock.get('qty',0),'available':available,'delta':delta,'after':stock.get('qty',0)+delta})
    payload={'request_id':request['id'],'revision':body.expected_revision,'before':before,'after':after,'effects':effects}
    digest=hashlib.sha256(json.dumps(payload,sort_keys=True,separators=(',',':'),default=str).encode()).hexdigest()
    return {**payload,'preview_hash':digest}


async def adjust_request(db, request, body, user, resolve_recipient, iso, internal):
    permitted(request,user,internal)
    if not body.preview_hash:raise HTTPException(409,'Review the approved stock adjustment before confirming')
    identity=hashlib.sha256(f"{user['id']}:{body.client_ref}".encode()).hexdigest()
    payload=body.model_dump()
    async def transaction(session):
        current=await db.stock_requests.find_one({'id':request['id']},session=session)
        if not current:raise HTTPException(404,'Request not found')
        saved=next((event for event in current.get('history',[]) if event.get('change_id')==identity),None)
        if saved:
            if saved.get('request')!=payload:raise HTTPException(409,'Retry the original adjustment without changing its details')
            current.pop('_id',None)
            return current
        plan=await plan_adjustment(db,current,body,user,resolve_recipient,session)
        if not body.preview_hash or body.preview_hash!=plan['preview_hash']:raise HTTPException(409,'Stock or request changed; review a fresh adjustment before confirming')
        at=iso()
        event={'at':at,'status':'approved','action':'adjusted','by':user['name'],'note':body.reason,'change_id':identity,'revision':body.expected_revision+1,'before':plan['before'],'after':plan['after'],'stock_changes':plan['effects'],'request':payload}
        original=current.get('original_approval') or {**plan['before'],'decided_at':current.get('decided_at'),'decided_by':current.get('decided_by'),'zoho_txn_id':current.get('zoho_txn_id')}
        result=await db.stock_requests.update_one({'id':current['id'],'status':'approved',**revision_filter(current)},{'$set':{**plan['after'],'revision':body.expected_revision+1,'updated_at':at,'original_approval':original},'$push':{'history':event}},session=session)
        if not result.modified_count:raise HTTPException(409,'Request changed; reopen it')
        # Touch selected product/bin records to conflict with simultaneous archive/deactivation.
        if plan['after'].get('rig_id'):
            touched=await db.rigs.update_one({'id':plan['after']['rig_id'],'warehouse_id':current['warehouse_id'],'active':{'$ne':False}},{'$inc':{'request_adjustment_revision':1}},session=session)
            if not touched.matched_count:raise HTTPException(409,'Rig assignment changed; review again')
        for line in plan['after']['items']+plan['effects']:
            for collection,key in ((db.products,{'id':line['product_id'],'archived':{'$ne':True}}),(db.bins,{'id':line['bin_id'],'warehouse_id':current['warehouse_id'],'active':True})):
                touched=await collection.update_one(key,{'$inc':{'request_adjustment_revision':1}},session=session)
                if not touched.matched_count:raise HTTPException(409,'Product or bin changed; review again')
        for index,effect in enumerate(plan['effects']):
            key={field:effect[field] for field in ('warehouse_id','bin_id','product_id')}
            delta=effect['delta']
            if delta<0:
                changed=await db.stock.update_one({**key,**available_filter(-delta)},{'$inc':{'qty':delta}},session=session)
                if not changed.modified_count:raise HTTPException(409,'Stock changed; review the adjustment again')
            else:
                await db.stock.update_one(key,{'$inc':{'qty':delta},'$set':{'removed':False},'$setOnInsert':{'id':uuid4().hex}},upsert=True,session=session)
            movement_id='request-adjustment:'+identity+':'+str(index)
            await db.movements.insert_one({'_id':movement_id,'id':movement_id,'at':at,'type':'request_adjustment',**key,'sku':effect['sku'],'product_name':effect['name'],'bin_code':effect['bin_code'],'unit':effect['unit'],'delta':delta,'before':effect['before'],'after':effect['after'],'user_name':user['name'],'user_id':user['id'],'rig_id':plan['after'].get('rig_id'),'rig_number':plan['after'].get('rig_number'),'department':plan['after'].get('department'),'note':body.reason,'ref':{'type':'request','id':current['id'],'number':current['number'],'revision':event['revision']}},session=session)
        audit_id='request-adjustment:'+identity
        await db.audit_logs.insert_one({'_id':audit_id,'id':audit_id,'at':at,'user_id':user['id'],'user_name':user['name'],'role':user['role'],'action':'request.adjust','entity':'stock_request','entity_id':current['id'],'details':event},session=session)
        return await db.stock_requests.find_one({'id':current['id']},{'_id':0},session=session)
    try:
        async with await db.client.start_session() as session:
            return await session.with_transaction(transaction)
    except DuplicateKeyError:
        raise HTTPException(409,'Stock changed concurrently; refresh and review again')
    except OperationFailure as error:
        if error.code in (20,303):raise HTTPException(503,'Approved adjustments need transaction-capable MongoDB (Atlas or a replica set). Nothing changed.')
        raise
