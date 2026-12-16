from warehouse import WAREHOUSE_IDS
"""Validate account affiliations without giving managers personal rig memberships."""

from fastapi import HTTPException
from account_policy import STATE_ROLES, RIG_ROLES, OPERATIONAL_ROLES


async def assignment_values(db, body):
    values = body.model_dump(exclude={"active"})
    role, warehouse = body.role, body.warehouse_id
    if role in (*STATE_ROLES, "fitter") and warehouse not in WAREHOUSE_IDS:
        raise HTTPException(422, "Choose QLD, NSW or Townsville for this role")
    supplied = body.rig_ids if body.rig_ids is not None else ([body.rig_id] if body.rig_id else [])
    ids = list(dict.fromkeys(supplied))
    if body.rig_ids is not None and body.rig_id and body.rig_id not in ids:
        raise HTTPException(422, "The primary rig must be included in assigned rigs")
    if role in OPERATIONAL_ROLES or role in ("fitter", "maintenance_manager"):
        ids = []
    if role == "driller" and len(ids) > 1:
        raise HTTPException(422, "Use Senior driller for multiple rig assignments")
    if ids:
        if role not in RIG_ROLES or warehouse not in WAREHOUSE_IDS:
            raise HTTPException(422, "Assigned rigs need a matching warehouse")
        rigs = await db.rigs.find({"id": {"$in": ids}}, {"_id": 0}).to_list(200)
        if len(rigs) != len(ids) or any(r.get("warehouse_id") != warehouse for r in rigs):
            raise HTTPException(422, "All assigned rigs must belong to the user's warehouse")
    values.update(
        rig_ids=ids,
        rig_id=ids[0] if len(ids) == 1 else None,
        department="Maintenance" if role in ("fitter", "maintenance_manager") else None,
    )
    if role in ("admin", "general_manager", "administrator_2"):
        values["warehouse_id"] = None
    return values
