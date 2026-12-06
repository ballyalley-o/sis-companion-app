"""Reviewable setup for the supplied SIS container plan and Yard storage labels.

Run `python yard_location.py` to review; add `--apply` to publish the layout and
link matching current storage assignments. Historical records are not rewritten.
"""

import re
from domain.warehouse.reference import DEFAULT_SECTIONS, SIS_CONTAINER_IDS
from domain.warehouse.schema import LayoutIn
from domain.warehouse.service import WarehouseLayout
from domain.warehouse.repository import read_layout
from domain.warehouse.geometry import free_space


def area(sections, code, kind):
    width, height = (380, 90) if kind == "yard" else (110, 90)
    return {
        "code": code,
        "kind": kind,
        "name": "Yard" if kind == "yard" else code,
        "size": "",
        "area": "Outdoor storage" if kind == "yard" else "Container storage",
        "aisle": "Yard access",
        "color": "#128153" if kind == "yard" else "#607D8B",
        **free_space(sections, width, height),
        "width": width,
        "height": height,
        "orientation": "horizontal",
        "bays_per_level": [1],
    }


def current_label(value):
    value = (value or "").strip()
    return "Yard" if re.fullmatch(r"Carpark\s*2", value, re.I) else value


async def setup_yard(db, user, audit, iso, nid, apply=False):
    if user.get("role") != "admin":
        raise ValueError("An administrator must apply the supplied yard plan")
    plans = []
    for warehouse in ["QLD", "NSW"]:
        saved = await read_layout(db, warehouse)
        # QLD follows the supplied rack plan. NSW has no confirmed rack plan;
        # publish only the requested Yard location instead of guessing its racks.
        sections = (
            list(saved["sections"])
            if saved.get("configured")
            else list(DEFAULT_SECTIONS) if warehouse == "QLD" else []
        )
        for code in SIS_CONTAINER_IDS if warehouse == "QLD" else []:
            existing = next((s for s in sections if s["code"] == code), None)
            if existing and existing.get("kind") != "container":
                raise ValueError(f"{code} is already used by another location type")
            if not existing:
                sections.append(area(sections, code, "container"))
        yard = next((s for s in sections if s["code"] == "YARD"), None)
        if yard and yard.get("kind") != "yard":
            raise ValueError("YARD is already used by another location type")
        if not yard:
            sections.append(area(sections, "YARD", "yard"))
        body = LayoutIn(
            title=(
                saved["title"]
                if saved.get("configured") or warehouse == "QLD"
                else "NSW yard — other locations not mapped"
            ),
            expected_revision=saved["revision"],
            sections=sections,
        )
        normalized = [s.model_dump() for s in body.sections]
        plans.append(
            {
                "warehouse": warehouse,
                "body": body,
                "changed": normalized != saved.get("sections") or not saved.get("configured"),
            }
        )
    current = await db.equipment.find({"archived": {"$ne": True}}, {"_id": 0}).to_list(10000)
    result = {
        "apply": apply,
        "layout_updates": [p["warehouse"] for p in plans if p["changed"]],
        "containers": SIS_CONTAINER_IDS,
        "rename_to_yard": sum(
            current_label(e.get("storage_location_text"))
            != (e.get("storage_location_text") or "").strip()
            for e in current
        ),
        "equipment_updated": 0,
    }
    if not apply:
        return result
    service = WarehouseLayout(db, audit, iso, nid)
    for plan in plans:
        if plan["changed"]:
            await service.apply(plan["warehouse"], plan["body"], user)
    for warehouse in ["QLD", "NSW"]:
        await db.bins.update_one(
            {"warehouse_id": warehouse, "code": "YARD"},
            {"$addToSet": {"aliases": {"$each": ["CARPARK 2", "Carpark 2"]}}},
        )
    # Link only explicit current labels. Never override another assigned bin,
    # infer a location from a loan destination, or edit source CSV/log snapshots.
    for equipment in current:
        before = equipment.get("storage_location_text") or ""
        after = current_label(before)
        code = after.upper()
        changes = {}
        if after != before.strip():
            changes["storage_location_text"] = after
        allowed = code == "YARD" or (
            equipment["warehouse_id"] == "QLD" and code in SIS_CONTAINER_IDS
        )
        if not equipment.get("home_bin_id") and allowed:
            home = await db.bins.find_one(
                {"warehouse_id": equipment["warehouse_id"], "code": code, "active": True}
            )
            if home:
                changes["home_bin_id"] = home["id"]
        if not changes:
            continue
        conditions = {
            "id": equipment["id"],
            "storage_location_text": equipment.get("storage_location_text"),
            "home_bin_id": equipment.get("home_bin_id"),
        }
        updated = await db.equipment.update_one(
            conditions, {"$set": {**changes, "updated_at": iso()}}
        )
        if not updated.modified_count:
            raise ValueError(
                f"{equipment['code']} changed while updating its storage location. Review and rerun."
            )
        await audit(
            user,
            "equipment.location_setup",
            "equipment",
            equipment["id"],
            {"previous_storage_label": before, **changes},
        )
        result["equipment_updated"] += 1
    return result


if __name__ == "__main__":
    import argparse
    import asyncio
    import json
    import server

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    async def main():
        user = await server.db.users.find_one({"role": "admin", "active": True})
        if not user:
            raise RuntimeError("No active administrator found")
        result = await setup_yard(
            server.db, user, server.audit, server.iso, server.nid, apply=args.apply
        )
        print(json.dumps(result, indent=2))

    asyncio.run(main())
