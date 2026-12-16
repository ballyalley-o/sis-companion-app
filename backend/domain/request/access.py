from warehouse import WAREHOUSE_IDS
"""Visibility and review scope for stock requests."""

from fastapi import HTTPException
from account_policy import FIELD_ROLES


def request_filter(user, warehouse=None, mine=False):
    if user["role"] == "maintenance_manager":
        home = user.get("warehouse_id")
        if home not in WAREHOUSE_IDS or warehouse and warehouse != home:
            raise HTTPException(403, "Choose your assigned warehouse")
        return {
            "warehouse_id": home,
            "department": "Maintenance",
            **({"submitted_by_id": user["id"]} if mine else {}),
        }
    if user["role"] in FIELD_ROLES or mine:
        return {"submitted_by_id": user["id"]}
    return {"warehouse_id": warehouse} if warehouse else {}


def ensure_request_access(user, request):
    if user["role"] == "maintenance_manager":
        if (
            request.get("department") != "Maintenance"
            or user.get("warehouse_id") not in WAREHOUSE_IDS
            or request["warehouse_id"] != user["warehouse_id"]
        ):
            raise HTTPException(
                403, "Only Maintenance requests in your assigned state are accessible"
            )
    elif user["role"] in FIELD_ROLES and request["submitted_by_id"] != user["id"]:
        raise HTTPException(403, "Not your request")
