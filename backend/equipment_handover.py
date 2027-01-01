from equipment_circulation import equipment_status, permanent_allocation, loan_status
"""Linked handover records, native loan events and the current tracker projection."""
import json
from fastapi import HTTPException
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError


def location_label(value):
    if not value:
        return ""
    if isinstance(value, str):
        try:
            data = json.loads(value)
        except (ValueError, TypeError):
            return value
    else:
        data = value
    return str(data.get("DisplayName") or value) if isinstance(data, dict) else str(value)


async def reserve_record(db, number, event_id, equipment_id):
    try:
        await db.equipment_record_numbers.insert_one({"_id": number, "event_id": event_id, "equipment_id": equipment_id})
    except DuplicateKeyError:
        existing = await db.equipment_record_numbers.find_one({"_id": number})
        if not existing or existing.get("event_id") != event_id or existing.get("equipment_id") != equipment_id:
            raise HTTPException(409, f"RN {number} already belongs to another handover. Preview the files again.")


async def next_record_number(db, event_id, equipment_id):
    existing = await db.equipment_record_numbers.find_one({"event_id": event_id, "equipment_id": equipment_id})
    if existing:
        return existing["_id"]
    for _ in range(100):
        counter = await db.counters.find_one_and_update({"_id": "equipment_handover"}, {"$inc": {"seq": 1}}, upsert=True, return_document=ReturnDocument.AFTER)
        number = str(counter["seq"]).zfill(4)
        try:
            await reserve_record(db, number, event_id, equipment_id)
            return number
        except HTTPException:
            existing = await db.equipment_record_numbers.find_one({"event_id": event_id, "equipment_id": equipment_id})
            if existing:
                return existing["_id"]
            continue
    raise HTTPException(503, "Could not allocate a handover number; please retry")


def native_event(loan, returned=False):
    prefix = "return" if returned else "checkout"
    at = loan.get(f"{prefix}_at")
    if not at:
        return None
    number = loan.get(f"{prefix}_record_number", "")
    photos = loan.get(f"{prefix}_photos", []) or []
    destination = loan.get(f"{prefix}_destination", "")
    return {
        "id": f"{loan['id']}:{'Return' if returned else 'Sign out'}", "loan_id": loan["id"],
        "record_number": number, "equipment_id": loan["equipment_id"], "equipment_code": loan.get("equipment_code", ""), "equipment_name": loan.get("equipment_name", ""),
        "action": ("Returned" if returned else "Signed out") if number else ("Return" if returned else "Sign out"),
        "event_time": at, "at": at, "handed_over_by": loan.get("return_handed_over_by", loan.get("driller_name", "")) if returned else loan.get("checkout_handed_over_by", loan.get("checked_out_by", "")),
        "received_by": loan.get("return_received_by", loan.get("returned_by", "")) if returned else loan.get("checkout_received_by", loan.get("driller_name", "")),
        "rig_number": loan.get("rig_number", ""), "destination": destination, "destination_raw": destination,
        "warehouse_id": loan.get("warehouse_id", ""), "due_back": loan.get("due_at") or "", "condition": loan.get(f"{prefix}_condition") or "Not checked",
        "kit_checklist": loan.get(f"{prefix}_kit_checklist", []),
        "stock_takes": loan.get("checkout_stock_takes", []) if not returned else [],
        "accessory_check": loan.get(f"{prefix}_accessory_check", "Not checked"), "missing_items_damage": loan.get(f"{prefix}_missing_items_damage", "Not checked"),
        "photo_reference": "; ".join(photos), "notes": loan.get(f"{prefix}_notes") or "", "photos": photos,
        "collector_signed": bool(loan.get("collector_signature")) if not returned else False,
        "recorded_by": loan.get("returned_by", "") if returned else loan.get("checked_out_by", ""),
        "driller_name": loan.get("driller_name", ""), "signature_waived": bool(loan.get("signature_waived")) if not returned else False, "verification_status": loan.get("verification_status", "") if not returned else "", "indefinite": bool(loan.get("indefinite")), "handover_mode": loan.get("handover_mode", "signed"), "source": "app", "date_precision": "datetime",
    }


def tracker_row(equipment, loan, at):
    saved = equipment.get("loan_tracker") or {}
    event = native_event(loan, loan.get("status") == "returned") if loan else None
    saved_seq = int(saved.get("latest_record_number") or 0)
    event_seq = int(event.get("record_number") or 0) if event else 0
    if saved and event_seq <= saved_seq:
        row = dict(saved)
    elif loan and (not loan.get("tracking_import") or event_seq > 0):
        out = loan.get("status") == "out"
        overdue = out and loan.get("due_at") and loan["due_at"] < at
        destination = (event or {}).get("destination", "")
        row = {
            "tracker_status": "Overdue" if overdue else "Signed out" if out else equipment.get("registry_status") or "Available",
            "current_holder": loan.get("driller_name", "") if out else "", "last_confirmed_location": destination or (loan.get("rig_number", "") if out else equipment.get("storage_location_text", "")),
            "last_confirmed_location_raw": destination or (loan.get("rig_number", "") if out else equipment.get("storage_location_text", "")),
            "due_back": loan.get("due_at") or "" if out else "", "condition": (event or {}).get("condition", "Not checked"),
            "missing_items": (event or {}).get("missing_items_damage", "Not checked"), "latest_record_number": (event or {}).get("record_number", ""),
            "latest_handover_id": (event or {}).get("id"), "last_confirmed_at": (event or {}).get("event_time", ""),
        }
    else:
        row = {"tracker_status": equipment.get("registry_status") or "Available", "current_holder": "", "last_confirmed_location": equipment.get("storage_location_text", ""), "last_confirmed_location_raw": equipment.get("storage_location_text", ""), "due_back": "", "condition": "Not checked", "missing_items": "Not checked", "latest_record_number": "", "latest_handover_id": None, "last_confirmed_at": ""}
    if loan and loan.get("status") == "out" and loan.get("due_at") and row.get("tracker_status") in ("Signed out", "Overdue"):
        row["tracker_status"] = "Overdue" if loan["due_at"] < at else "Signed out"
    elif row.get("tracker_status") == "Signed out" and row.get("due_back") and row["due_back"] < (at[:10] if len(row["due_back"]) == 10 else at):
        row["tracker_status"] = "Overdue"
    if loan and loan.get('status')=='out':
        row['tracker_status']=equipment_status(equipment,loan,at)
        row['current_holder']=loan.get('driller_name') or loan.get('rig_number') or 'Not recorded'
    elif row.get('tracker_status') in ('Available','Returned','Allocated'):
        row['tracker_status']=equipment_status(equipment,None,at)
        row['current_holder']=''
        row['due_back']=''
    row['permanent_allocation_label']=((equipment.get('allocation') or {}).get('label') or equipment.get('allocation_label') or '') if permanent_allocation(equipment) else ''
    row['indefinite']=bool(loan and loan.get('status')=='out' and loan.get('indefinite'))
    row['current_holder_rig']=loan.get('rig_number','') if loan and loan.get('status')=='out' else ''
    transactions=equipment.get('registry_events') or []
    if transactions:
        latest=max(transactions,key=lambda event:int(event.get('record_number') or 0))
        row['last_transaction_at']=latest['event_time']
        if int(latest.get('record_number') or 0)>max(saved_seq,event_seq):
            row.update(latest_record_number=latest['record_number'],latest_handover_id=latest['id'],last_transaction_at=latest['event_time'])
    if not (loan and loan.get('status')=='out') and equipment.get('registry_events'):
        row['tracker_status']=equipment_status(equipment,None,at)
        row['current_holder']=''
        row['due_back']=''
        row['last_confirmed_location_raw']=(latest.get('destination_raw') if transactions else '') or equipment.get('storage_location_text') or row.get('last_confirmed_location_raw','')
    row["last_confirmed_location"] = location_label(row.get("last_confirmed_location_raw") or row.get("last_confirmed_location"))
    if equipment.get("attached_to"):
        row["tracker_status"] = "Attached"
    row["overdue"] = bool(loan and loan.get("status") == "out" and loan_status(loan, at) == "Overdue")
    return row


def native_projection():
    def event(returned):
        p = "return" if returned else "checkout"
        number = {"$ifNull": [f"${p}_record_number", ""]}
        photos = {"$ifNull": [f"${p}_photos", []]}
        action = {"$cond": [{"$ne": [number, ""]}, "Returned" if returned else "Signed out", "Return" if returned else "Sign out"]}
        return {
            "id": {"$concat": ["$id", ":Return" if returned else ":Sign out"]}, "loan_id": "$id", "record_number": number,
            "equipment_id": "$equipment_id", "equipment_code": "$equipment_code", "equipment_name": "$equipment_name", "action": action,
            "event_time": f"${p}_at", "at": f"${p}_at", "handed_over_by": {"$ifNull": ["$return_handed_over_by", "$driller_name"]} if returned else {"$ifNull": ["$checkout_handed_over_by", "$checked_out_by"]}, "received_by": {"$ifNull": ["$return_received_by", "$returned_by"]} if returned else {"$ifNull": ["$checkout_received_by", "$driller_name"]},
            "rig_number": "$rig_number", "destination": {"$ifNull": [f"${p}_destination", ""]}, "destination_raw": {"$ifNull": [f"${p}_destination", ""]}, "warehouse_id": "$warehouse_id", "due_back": "$due_at",
            "kit_checklist": {"$ifNull": [f"${p}_kit_checklist", []]},
            "stock_takes": [] if returned else {"$ifNull": ["$checkout_stock_takes", []]},
            "condition": f"${p}_condition", "accessory_check": {"$ifNull": [f"${p}_accessory_check", "Not checked"]}, "missing_items_damage": {"$ifNull": [f"${p}_missing_items_damage", "Not checked"]},
            "photos": photos, "photo_reference": {"$reduce": {"input": photos, "initialValue": "", "in": {"$concat": ["$$value", {"$cond": [{"$eq": ["$$value", ""]}, "", "; "]}, "$$this"]}}}, "notes": f"${p}_notes", "collector_signed": False if returned else {"$gt": [{"$size": {"$ifNull": ["$collector_signature", []]}}, 0]}, "recorded_by": "$returned_by" if returned else "$checked_out_by", "driller_name": "$driller_name", "signature_waived": False if returned else {"$ifNull": ["$signature_waived", False]}, "verification_status": "" if returned else {"$ifNull": ["$verification_status", ""]}, "handover_mode": {"$ifNull": ["$handover_mode", "signed"]}, "indefinite": {"$ifNull": ["$indefinite", False]}, "source": {"$literal": "app"}, "date_precision": {"$literal": "datetime"},
        }
    return [{"$project": {"_id": 0, "event": [event(False), event(True)]}}, {"$unwind": "$event"}, {"$replaceRoot": {"newRoot": "$event"}}, {"$match": {"event_time": {"$nin": [None, ""]}}}]


class EquipmentHandover:
    def __init__(self, db):
        self.db = db

    async def list(self, warehouse=None, equipment_id=None, search="", page=1, size=50, sort=None, direction="asc", action="", hide_registry=False):
        match = {**({"warehouse_id": warehouse} if warehouse else {}), **({"equipment_id": equipment_id} if equipment_id else {})}
        pipeline = [{"$match": match}, {"$project": {"_id": 0}}, {"$unionWith": {"coll": "equipment_loans", "pipeline": [{"$match": match}, *native_projection()]}}]
        registry_match={'id':equipment_id} if equipment_id else {}
        pipeline.append({'$unionWith':{'coll':'equipment','pipeline':[{'$match':registry_match},{'$unwind':'$registry_events'},{'$replaceRoot':{'newRoot':'$registry_events'}},{'$match':match}]}})
        if search:
            import re
            query = {"$regex": re.escape(search), "$options": "i"}
            pipeline.append({"$match": {"$or": [{key: query} for key in ("record_number", "equipment_code", "equipment_name", "rig_number", "driller_name", "received_by", "handed_over_by")]}})
        if hide_registry:
            pipeline.append({"$match": {"action": {"$ne": "Registry updated"}}})
        if sort == "created_at":
            sort = "event_time"
        fields = {"equipment_code", "action", "event_time", "handed_over_by", "received_by", "rig_number", "destination", "warehouse_id", "due_back", "condition", "accessory_check", "missing_items_damage", "photo_reference", "notes"}
        ordering = {"event_time": -1, "_seq": -1, "id": -1}
        if sort == "record_number" or sort in fields:
            ordering = {"_seq" if sort == "record_number" else sort: 1 if direction == "asc" else -1, "id": 1}
        selected = [{"$match": {"action": action}}] if action else []
        pipeline.append({"$facet": {
            "items": [*selected, {"$addFields": {"_seq": {"$convert": {"input": "$record_number", "to": "int", "onError": 0, "onNull": 0}}}},
                      {"$sort": ordering}, {"$skip": (page - 1) * size}, {"$limit": size}, {"$project": {"_seq": 0}}],
            "count": [*selected, {"$count": "total"}],
            "actions": [{"$group": {"_id": "$action"}}, {"$sort": {"_id": 1}}]
        }})
        result = (await self.db.equipment_handovers.aggregate(pipeline).to_list(1))[0]
        total = result["count"][0]["total"] if result["count"] else 0
        return {"actions": [a["_id"] for a in result.get("actions", []) if a["_id"]], "items": result["items"], "total": total, "page": page, "has_more": page * size < total}

    async def get(self, identifier, warehouse=None):
        if identifier.isdecimal():
            reservation = await self.db.equipment_record_numbers.find_one({"_id": str(int(identifier)).zfill(4)})
            identifier = (reservation or {}).get("event_id") or identifier
        scope = {"warehouse_id": warehouse} if warehouse else {}
        row = await self.db.equipment_handovers.find_one({"id": identifier, **scope}, {"_id": 0})
        if not row and ":" in identifier:
            loan_id, action = identifier.rsplit(":", 1)
            loan = await self.db.equipment_loans.find_one({"id": loan_id, **scope}, {"_id": 0})
            if loan and action in ("Sign out", "Return"):
                row = native_event(loan, action == "Return")
                if row:
                    row["collector_signature"] = loan.get("collector_signature") if action == "Sign out" else None
        if not row:
            equipment=await self.db.equipment.find_one({'registry_events':{'$elemMatch':{'id':identifier,**scope}}},{'_id':0,'registry_events':1})
            if equipment:row=next((event for event in equipment['registry_events'] if event['id']==identifier),None)
        if not row:
            raise HTTPException(404, "Handover record not found in your warehouse")
        return row
