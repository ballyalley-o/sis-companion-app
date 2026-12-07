"""Shared account, rig and regional access rules."""

from typing import Literal

Role = Literal[
    "driller",
    "senior_driller",
    "fitter",
    "maintenance_manager",
    "manager",
    "senior_drilling_manager",
    "general_manager",
    "administrator_2",
    "admin",
]
REGIONAL_ROLES = ("manager", "senior_drilling_manager")
STATE_ROLES = (*REGIONAL_ROLES, "maintenance_manager")
OPERATIONAL_ROLES = (*REGIONAL_ROLES, "general_manager", "administrator_2", "admin")
FIELD_ROLES = ("driller", "senior_driller", "fitter", "maintenance_manager")
RIG_ROLES = ("driller", "senior_driller")
USER_ROLES = (*FIELD_ROLES, *OPERATIONAL_ROLES)
DEPARTMENTS = ("Maintenance", "SIS", "Legion", "Other")


def assigned_rig_ids(user):
    if user.get("role") not in RIG_ROLES:
        return []
    ids = list(
        dict.fromkeys(user.get("rig_ids") or ([user["rig_id"]] if user.get("rig_id") else []))
    )
    return ids[:1] if user["role"] == "driller" else ids


def account_assignment(user):
    ids = assigned_rig_ids(user)
    return {
        "rig_ids": ids,
        "rig_id": ids[0] if len(ids) == 1 else None,
        "department": (
            "Maintenance" if user.get("role") in ("fitter", "maintenance_manager") else None
        ),
    }


def role_allowed(role, allowed):
    return role in allowed or ("manager" in allowed and role in OPERATIONAL_ROLES)


def can_view_rig(user, rig):
    if user["role"] in RIG_ROLES:
        return (
            bool(user.get("warehouse_id"))
            and rig["id"] in assigned_rig_ids(user)
            and user["warehouse_id"] == rig.get("warehouse_id")
        )
    if user["role"] in REGIONAL_ROLES:
        return bool(user.get("warehouse_id")) and user["warehouse_id"] == rig.get("warehouse_id")
    return user["role"] in ("admin", "general_manager", "administrator_2")


def session_current(payload, user):
    return payload.get("version", 0) == user.get("token_version", 0)
