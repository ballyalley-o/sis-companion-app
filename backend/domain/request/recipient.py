from warehouse import WAREHOUSE_IDS
"""Resolve recipients on the server; never trust free-typed rig names as authority."""

from fastapi import HTTPException
from domain.directory.service import department_records, department_names
from account_policy import (
    OPERATIONAL_ROLES,
    STATE_ROLES,
    assigned_rig_ids,
    can_view_rig,
)


async def request_options(db, user, warehouse=None):
    if warehouse and warehouse not in WAREHOUSE_IDS:
        raise HTTPException(422, "Choose QLD, NSW or Townsville")
    if user["role"] in STATE_ROLES:
        if (
            user.get("warehouse_id") not in WAREHOUSE_IDS
            or warehouse
            and warehouse != user["warehouse_id"]
        ):
            raise HTTPException(403, "Choose your assigned warehouse")
        warehouse = user["warehouse_id"]
    query = {"warehouse_id": warehouse} if warehouse else {}
    if user["role"] not in OPERATIONAL_ROLES:
        query.update(
            id={"$in": assigned_rig_ids(user)},
            warehouse_id=user.get("warehouse_id") or "unassigned",
        )
        if warehouse and warehouse != user.get("warehouse_id"):
            query["id"] = {"$in": []}
    rigs = await db.rigs.find(query, {"_id": 0}).sort("number", 1).to_list(200)
    records = await department_records(db)
    departments = (
        [row["name"] for row in records]
        if user["role"] in OPERATIONAL_ROLES
        else (["Maintenance"] if user["role"] in ("fitter", "maintenance_manager") else [])
    )
    return {"rigs": rigs, "departments": departments, "can_choose_department": bool(departments), "department_options": [row for row in records if row["name"] in departments]}


async def resolve_recipient(db, user, body):
    if body.assignment_type == "department":
        if body.rig_id or body.rig_number.strip():
            raise HTTPException(422, "A department request cannot also be assigned to a rig")
        if body.department not in await department_names(db):
            raise HTTPException(422, "Choose an existing department")
        if user["role"] not in OPERATIONAL_ROLES and not (
            user["role"] in ("fitter", "maintenance_manager")
            and body.department == "Maintenance"
            and body.warehouse_id == user.get("warehouse_id")
        ):
            raise HTTPException(403, "This department is outside your account access")
        return {
            "assignment_type": "department",
            "department": body.department,
            "rig_id": None,
            "rig_number": "",
        }
    if body.department:
        raise HTTPException(422, "A rig request cannot also be assigned to a department")
    if not body.rig_id and not body.rig_number.strip():
        raise HTTPException(422, "Choose a rig")
    query = {"id": body.rig_id} if body.rig_id else {"number": body.rig_number.strip()}
    rig = await db.rigs.find_one({**query, "warehouse_id": body.warehouse_id}, {"_id": 0})
    if not rig:
        raise HTTPException(422, "Choose a rig in the selected warehouse")
    if body.rig_id and body.rig_number.strip() and body.rig_number.strip() != rig["number"]:
        raise HTTPException(422, "Rig selection changed; choose the rig again")
    if not can_view_rig(user, rig):
        raise HTTPException(403, "This rig is outside your account access")
    return {
        "assignment_type": "rig",
        "rig_id": rig["id"],
        "rig_number": rig["number"],
        "department": None,
    }


def recipient_label(request):
    return request.get("department") or request.get("rig_number") or "Unassigned"
