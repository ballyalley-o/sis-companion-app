"""One physical handover, one loan and record number per selected asset."""
from uuid import uuid4
from fastapi import HTTPException
from pymongo.errors import OperationFailure
from equipment_handover import next_record_number
from equipment_reference import reference_paths
from equipment_setup import configured_contents


async def atomic(db, operation):
    try:
        async with await db.client.start_session() as session:
            return await session.with_transaction(operation)
    except OperationFailure as error:
        if error.code in (20, 303):
            raise HTTPException(503, "Group handovers require Atlas or a MongoDB replica set. Nothing changed.")
        raise


def eligible(asset):
    return (asset.get("status") == "available" and asset.get("asset_status", "Active") in (None, "Active")
            and asset.get("registry_status") in (None, "Available") and not asset.get("current_loan_id")
            and not asset.get("stock_operation_id") and not configured_contents(asset))


async def choices(db, parent, current):
    if current:
        links = current.get("kit_loans", [])
    else:
        links = [item for item in parent.get("kit_items") or [] if item.get("equipment_id")]
    if not links:
        return []
    query = {"id": {"$in": [row["equipment_id"] for row in links]},
             "warehouse_id": parent["warehouse_id"], "archived": {"$ne": True}}
    assets = {row["id"]: row async for row in db.equipment.find(query)}
    result = []
    for link in links:
        asset = assets.get(link["equipment_id"])
        if current and (not asset or asset.get("current_loan_id") != link["loan_id"]):
            continue
        reason = ""
        if not asset:
            reason = "Unavailable in this warehouse"
        elif not current and (not eligible(asset) or (asset.get("attached_to") or {}).get("id") not in (None, parent["id"])):
            reason = "Has its own checklist — sign out separately" if configured_contents(asset) else "Unavailable"
        result.append({"permanent": bool(link.get("permanent")), "id": link["equipment_id"], "name": link["name"] if not asset else f"{asset['code']} · {asset['name']}",
                       "serial": (asset or {}).get("serial_number"), "reason": reason})
    return result


def validate_selection(ids, allowed):
    if len(set(ids)) != len(ids) or not set(ids).issubset(allowed):
        raise HTTPException(409, "Kit selection changed. Refresh and review the handover.")


async def log(db, session, user, asset, parent, event, at):
    await db.audit_logs.insert_one({"id": uuid4().hex, "at": at, "user_id": user["id"],
        "user_name": user["name"], "role": user["role"], "action": "equipment." + event,
        "entity": "equipment", "entity_id": asset, "details": {"kit_loan_id": parent}}, session=session)


async def group_checkout(db, body, user, parent, loan, stock_service):
    from equipment_attachment import permanent
    required = permanent(parent)
    ids = body.kit_equipment_ids
    if not required.issubset(ids) or parent.get("attached_to"):
        raise HTTPException(409, "Sign out the complete parent kit")
    validate_selection(ids, {row.get("equipment_id") for row in parent.get("kit_items") or []} - {parent["id"]})
    children = []
    for eid in ids:
        child_id = uuid4().hex
        children.append((eid, child_id, await next_record_number(db, f"{child_id}:Sign out", eid)))

    async def save(session):
        links = []
        for eid, child_id, rn in children:
            asset = await db.equipment.find_one_and_update(
                {"id": eid, "warehouse_id": parent["warehouse_id"], "archived": {"$ne": True}},
                {"$set": {"current_loan_id": child_id, "status": "checked_out"}}, session=session)
            if not asset or not eligible(asset) or (asset.get("attached_to") or {}).get("id") != (parent["id"] if eid in required else None):
                raise HTTPException(409, "A selected asset is unavailable or needs its own checklist. Refresh and retry.")
            child = {**loan, "id": child_id, "equipment_id": eid, "equipment_code": asset["code"],
                     "equipment_name": asset["name"], "checkout_record_number": rn,
                     "parent_loan_id": loan["id"], "parent_equipment_id": parent["id"],
                     "checkout_kit_checklist": [], "checkout_accessory_check": "With " + parent["code"],
                     "checkout_missing_items_damage": "See kit handover " + loan["checkout_record_number"],
                     "reference_photos_at_checkout": reference_paths(asset)}
            await db.equipment_loans.insert_one(child, session=session)
            await log(db, session, user, eid, loan["id"], "checkout", loan["checkout_at"])
            links.append({"permanent": eid in required, "equipment_id": eid, "loan_id": child_id, "name": asset["code"] + " · " + asset["name"]})
        grouped = {**loan, "kit_loans": links}
        if body.stock_takes:
            return await stock_service(db, session).save(body, user, parent, grouped)
        result = await db.equipment.update_one({"id": parent["id"], "attached_to": None, **getattr(body, "allocation_guard", {}), "warehouse_id": parent["warehouse_id"],
            "status": "available", "stock_operation_id": None, "current_loan_id": None,
            "archived": {"$ne": True}, "asset_status": {"$in": [None, "Active"]},
            "kit_items": parent.get("kit_items"), "kit_contents": parent.get("kit_contents")},
            {"$set": {"current_loan_id": loan["id"], "status": "checked_out"}}, session=session)
        if not result.matched_count:
            raise HTTPException(409, "Kit changed. Refresh and try again.")
        await db.equipment_loans.insert_one(dict(grouped), session=session)
        await log(db, session, user, parent["id"], loan["id"], "checkout", loan["checkout_at"])
        return grouped
    return await atomic(db, save)


async def group_return(db, body, user, parent, current, fields, parent_status):
    links = {item["equipment_id"]: item["loan_id"] for item in current["kit_loans"]}
    validate_selection(body.kit_equipment_ids, links)
    if any(r.get("permanent") and r["equipment_id"] not in body.kit_equipment_ids for r in current["kit_loans"]):
        raise HTTPException(409, "Return all permanent attachments together")
    numbers = {eid: await next_record_number(db, f"{links[eid]}:Return", eid) for eid in body.kit_equipment_ids}

    async def save(session):
        for eid, lid in [(parent["id"], current["id"]), *((key, links[key]) for key in numbers)]:
            root = eid == parent["id"]
            values = {**fields, "returned_kit_equipment_ids": list(numbers)} if root else {
                **fields, "return_record_number": numbers[eid], "return_kit_checklist": [],
                "return_accessory_check": "With " + parent["code"], "return_missing_items_damage": "See kit handover " + fields["return_record_number"]}
            result = await db.equipment_loans.update_one({"id": lid, "equipment_id": eid, "status": "out",
                **({"kit_loans": current["kit_loans"]} if root else {"parent_loan_id": current["id"]})}, {"$set": values}, session=session)
            if not result.matched_count:
                raise HTTPException(409, "Loan changed. Refresh and review the return.")
            status = parent_status if root else ("maintenance" if body.condition == "damaged" else "available")
            asset = await db.equipment.find_one_and_update({"id": eid, "current_loan_id": lid, "status": "checked_out",
                "warehouse_id": parent["warehouse_id"]}, {"$set": {"status": status, "current_loan_id": None,
                "registry_status": "Needs inspection" if status == "maintenance" else "Available"}}, session=session)
            if not asset or (not root and asset.get("asset_status", "Active") != "Active"):
                raise HTTPException(409, "Asset changed. Review its individual return.")
            await log(db, session, user, eid, current["id"], "return", fields["return_at"])
    await atomic(db, save)
