from equipment_circulation import permanent_allocation_query
"""Three views of the same equipment and loan records, without QR scanning."""
import re
from typing import Literal
from fastapi import Depends, Query
from inventory_workbook import equipment_status
from equipment_handover import EquipmentHandover, tracker_row
from equipment_link_csv import latest_loans
from equipment_compliance import compliance_indicator
from equipment_setup import kit_shortage

NOPROJ = {"_id": 0}


def register_equipment_record(api, db, roles, scope_wh, iso, current_user=None):
    @api.get("/equipment-record")
    async def records(view: Literal["registry", "loan", "handover"] = "registry", warehouse_id: str | None = None,
                      status: Literal["all", "available", "allocated", "attached", "out", "overdue", "mine"] = "all",
                      equipment_type: str = Query(default="", max_length=80), maintenance: str = Query(default="", max_length=80),
                      action: str = "", hide_registry: bool = False, sort: Literal["created_at", "code", "name", "equipment_type", "warehouse_id", "registration_expiry", "next_service_date", "maintenance_status", "allocation_label", "serial_number", "identifier", "equipment_code", "record_number", "action", "event_time", "handed_over_by", "received_by", "rig_number", "destination", "due_back", "condition", "accessory_check", "missing_items_damage", "photo_reference", "notes"] = "code", direction: Literal["asc", "desc"] = "asc",
                      location: str = Query(default="", max_length=200),
                      equipment_id: str | None = None, q: str = Query(default="", max_length=200), page: int = Query(default=1, ge=1, le=10000),
                      user=Depends(roles("admin", "manager"))):
        wh = scope_wh(user, warehouse_id)
        wh_filter = {"warehouse_id": wh} if wh else {}
        search = {"$regex": re.escape(q.strip()), "$options": "i"}
        offset, size = (page - 1) * 50, 50
        if view == "handover":
            return await EquipmentHandover(db).list(wh, equipment_id, q.strip(), page, sort=sort, direction=direction, action=action, hide_registry=hide_registry)
        else:
            query = {"archived": {"$ne": True}, **wh_filter}
            if q.strip():
                query["$or"] = [{key: search} for key in ("code", "previous_codes", "attached_to.code", "name", "nickname", "nicknames", "kit_items.name", "kit_contents", "serial_number", "equipment_type", "category", "make_model", "legion_id", "registration_number", "storage_location_text", "identifier", "maintenance_status", "allocation_label")]
            if location.strip():
                location_search = {"$regex": re.escape(location.strip()), "$options": "i"}
                locations = await db.bins.find({**wh_filter, "$or": [{field: location_search} for field in ("code", "name", "aliases", "nicknames", "zone", "description")]}, {"id": 1}).to_list(10000)
                query.setdefault("$and", []).append({"$or": [{"home_bin_id": {"$in": [row["id"] for row in locations]}}, {"storage_location_text": location_search}]})
            if equipment_type:
                query["equipment_type"] = equipment_type
            if maintenance:
                query["maintenance_status"] = maintenance
            if equipment_id:
                query["id"] = equipment_id
            if view == "loan":
                history_ids = await db.equipment_loans.distinct("equipment_id", wh_filter)
                query.setdefault("$and", []).append({"$or": [{"attached_to.id": {"$exists": True}}, {"loan_tracker": {"$exists": True}}, {"registry_events.0":{"$exists":True}}, {"id": {"$in": history_ids}}, permanent_allocation_query()]})
            if status in ("available","allocated"):
                query.update({'attached_to':None,'status':'available','asset_status':{'$in':[None,'Active']},'registry_status':{'$in':[None,'Available']},'current_loan_id':None})
                query.setdefault('$and',[]).append(permanent_allocation_query() if status=='allocated' else {'$nor':[permanent_allocation_query()]})
            elif status == "attached":
                query["attached_to.id"] = {"$exists": True}
            elif status == "out":
                query["status"] = "checked_out"
            elif status in ("overdue", "mine"):
                loan_query = {"status": "out", **wh_filter}
                if status == "overdue":
                    loan_query["due_at"] = {"$lt": iso(), "$ne": iso()[:10]}
                else:
                    loan_query["driller_id"] = user["id"]
                query["current_loan_id"] = {"$in": await db.equipment_loans.distinct("id", loan_query)}
            if sort not in {"created_at", "code", "name", "equipment_type", "warehouse_id", "registration_expiry", "next_service_date", "maintenance_status", "allocation_label", "serial_number", "identifier"}:
                sort = "code"
            total = await db.equipment.count_documents(query)
            equipment = await db.equipment.find(query, NOPROJ).sort([(sort, 1 if direction == "asc" else -1), ("id", 1)]).skip(offset).limit(size).to_list(size)
            ids = [e["id"] for e in equipment]
            current_ids = [e["current_loan_id"] for e in equipment if e.get("current_loan_id")]
            current = {l["id"]: l for l in await db.equipment_loans.find({"id": {"$in": current_ids}, "status": "out", **wh_filter}, {"_id": 0, "collector_signature": 0}).to_list(size)}
            last = await db.equipment_loans.aggregate([{"$match": {"equipment_id": {"$in": ids}, **wh_filter}}, {"$sort": {"checkout_at": -1, "id": -1}}, {"$group": {"_id": "$equipment_id", "holder": {"$first": "$driller_name"}}}]).to_list(size)
            holders = {row["_id"]: row.get("holder", "") for row in last}
            bins = {b["id"]: b for b in await db.bins.find({"id": {"$in": [e.get("home_bin_id") for e in equipment]}, **wh_filter}, NOPROJ).to_list(size)}
            recent = await latest_loans(db, ids)
            rows = [{**e, **kit_shortage(e, current.get(e.get("current_loan_id")) or recent.get(e["id"])), **compliance_indicator(e), **tracker_row(e, recent.get(e["id"]), iso()), "display_status": equipment_status(e, current.get(e.get("current_loan_id")), iso()), "current_loan": current.get(e.get("current_loan_id")), "last_holder": holders.get(e["id"], ""), "storage_location": bins.get(e.get("home_bin_id"), {}).get("code") or e.get("storage_location_text", "")} for e in equipment]
        from equipment_attachment import show_parent_locations
        await show_parent_locations(db, rows)
        return {"items": rows, "total": total, "page": page, "has_more": offset + len(rows) < total}

    @api.get("/equipment-handover/{identifier}")
    async def handover(identifier: str, user=Depends(current_user or roles("admin", "manager"))):
        return await EquipmentHandover(db).get(identifier, scope_wh(user, None))
