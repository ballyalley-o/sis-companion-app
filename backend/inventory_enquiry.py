"""Read-only inventory snapshot for staff enquiries and print previews."""
from collections import Counter, defaultdict

from domain.product.location import visible_stock
from domain.rig.allocation_report import allocation_report
from domain.transfer.stock import available_quantity
from equipment_circulation import equipment_status, permanent_allocation
from warehouse import WAREHOUSE_IDS


def search_terms(item):
    terms = [item.get("nickname"), item.get("registration_number"), item.get("identifier")]
    for field in ("terms", "nicknames", "aliases"):
        terms.extend(item.get(field) or [])
    return [term for term in terms if term]


def bin_label(location):
    return " · ".join(filter(None, [location.get("code"), location.get("name")]))


async def rig_holdings(db, user, kind, warehouse, iso, key):
    report = await allocation_report(db, user, kind, warehouse, iso)
    rows = [row for row in report["rows"] if row.get("rig_id")]
    holdings = defaultdict(list)
    if not rows:
        return holdings
    ledger = db.tool_movements if kind == "tool" else db.movements
    query = {
        "rig_id": {"$in": list({row["rig_id"] for row in rows})},
        key: {"$in": list({row["item_id"] for row in rows})},
        "rig_delta": {"$exists": True, "$ne": 0},
    }
    dates = await ledger.aggregate([
        {"$match": query},
        {"$group": {"_id": {"item": "$" + key, "rig": "$rig_id"}, "at": {"$max": "$at"}}},
    ]).to_list(None)
    latest = {(date["_id"]["item"], date["_id"]["rig"]): date["at"] for date in dates}
    for row in rows:
        holdings[row["item_id"]].append({
            "rig": row["rig_number"], "quantity": row["quantity"], "warehouse": row["warehouse_id"],
            "last_movement": latest.get((row["item_id"], row["rig_id"])),
        })
    return holdings


async def inventory_enquiry(db, user, warehouse, iso, reserving, include_rigs=False):
    scope = {"warehouse_id": warehouse or {"$in": list(WAREHOUSE_IDS)}}
    at = iso()
    bins = {row["id"]: row for row in await db.bins.find(scope, {
        "_id": 0, "id": 1, "warehouse_id": 1, "code": 1, "name": 1, "nicknames": 1, "active": 1,
    }).to_list(None)}
    trip_qty = Counter()
    for trip in await db.trips.find({**scope, "status": {"$in": reserving}}, {"items": 1, "warehouse_id": 1}).to_list(None):
        for line in trip.get("items", []):
            trip_qty[trip["warehouse_id"], line["product_id"]] += line["qty"]

    rows = []
    for kind, catalogue, ledger, key in (
        ("product", db.products, db.stock, "product_id"),
        ("tool", db.tools, db.tool_stock, "tool_id"),
    ):
        balances = defaultdict(list)
        for balance in await ledger.find(scope, {
            "_id": 0, key: 1, "warehouse_id": 1, "bin_id": 1, "qty": 1, "removed": 1, "transfer_reserved": 1,
        }).to_list(None):
            balances[balance[key]].append(balance)
        holdings = await rig_holdings(db, user, kind, warehouse, iso, key) if include_rigs else defaultdict(list)
        items = await catalogue.find({"archived": {"$ne": True}}, {
            "_id": 0, "id": 1, "name": 1, "code": 1, "sku": 1, "unit": 1, "aliases": 1, "terms": 1,
            "minimum_quantity": 1, "reorder_level": 1,
        }).to_list(None)
        for item in items:
            identity = item["id"]
            locations, terms = [], search_terms(item)
            free = Counter()
            on_hand = 0
            reserved = 0
            for balance in visible_stock(balances[identity]):
                wh = balance["warehouse_id"]
                quantity = balance.get("qty", 0)
                if not balance.get("bin_id") and not quantity:
                    continue
                location = bins.get(balance.get("bin_id"), {})
                if location.get("warehouse_id") != wh:
                    location = {}
                on_hand += quantity
                remaining = available_quantity(balance)
                reserved += quantity - remaining
                if location.get("active"):
                    free[wh] += remaining
                terms.extend(search_terms(location))
                label = bin_label(location) or "Location unknown"
                if location and not location.get("active"):
                    label += " (inactive)"
                locations.append(f"{wh} · {label} × {quantity}")
            held = sum(holder["quantity"] for holder in holdings[identity])
            trip_reserved = 0
            if kind == "product":
                trip_reserved = sum(min(qty, trip_qty[wh, identity]) for wh, qty in free.items())
            available = sum(free.values()) - trip_reserved
            allocated = held + reserved + trip_reserved
            total = on_hand + held
            minimum = item.get("reorder_level" if kind == "product" else "minimum_quantity") or 0
            status = "Low stock" if available <= minimum else "Available"
            if not available:
                status = "Unavailable" if total else "Out of stock"
            if not locations and not holdings[identity]:
                status = "No recorded balance"
            rows.append(dict(id=f"{kind}:{identity}", kind=kind, code=item.get("sku") or item.get("code"),
                             name=item["name"], terms=terms, unit=item.get("unit") or "ea", locations=locations,
                             holders=holdings[identity], available=available, allocated=allocated,
                             total=total, status=status))

    equipment = await db.equipment.find({**scope, "archived": {"$ne": True}}, {
        **({"allocation_history": {"$slice": -1}} if include_rigs else {}),
        "_id": 0, **{field: 1 for field in (
            "id", "code", "name", "warehouse_id", "serial_number", "nickname", "nicknames", "identifier",
            "registration_number", "allocation", "allocation_label", "home_bin_id", "storage_location_text",
            "attached_to", "status", "registry_status", "asset_status", "current_loan_id",
        )},
    }).to_list(None)
    loans = await db.equipment_loans.find({"status": "out", "equipment_id": {"$in": [e["id"] for e in equipment]}},
        {"equipment_id": 1, "checkout_at": 1, "rig_id": 1, "checkout_destination": 1, "rig_number": 1, "driller_name": 1, "due_at": 1, "status": 1}
    ).sort("checkout_at", 1).to_list(None)
    current = {loan["equipment_id"]: loan for loan in loans}
    equipment_by_id = {row["id"]: row for row in equipment}
    for item in equipment:
        loan = current.get(item["id"])
        status = equipment_status(item, loan, at)
        rig_event = None
        if loan and (loan.get("rig_id") or loan.get("rig_number")):
            rig_event = {"label": "Signed out", "at": loan.get("checkout_at")}
        elif not loan and (item.get("allocation") or {}).get("kind") == "rig":
            history = item.get("allocation_history") or []
            rig_event = {"label": "Assigned", "at": history[-1].get("at") if history else None}
        if rig_event and not include_rigs:
            continue
        if rig_event and status == "Available":
            status = "Allocated"
        location = bins.get(item.get("home_bin_id"), {})
        terms = search_terms(item)
        if loan or item.get("current_loan_id") or status in ("Signed out", "Overdue"):
            loan = loan or {}
            place = " · ".join(filter(None, [loan.get("checkout_destination"), loan.get("rig_number"), loan.get("driller_name")]))
            if status == "Available":
                status = "Check loan"
        elif item.get("attached_to"):
            parent = equipment_by_id.get(item["attached_to"]["id"], {})
            place = " · ".join(filter(None, [item["attached_to"]["code"],
                bin_label(bins.get(parent.get("home_bin_id"), {})) or parent.get("storage_location_text")]))
        elif status == "Allocated" or rig_event:
            place = (item.get("allocation") or {}).get("label") or item.get("allocation_label")
        elif status == "In transit":
            place = "In transit"
        else:
            terms.extend(search_terms(location))
            place = bin_label(location) or item.get("storage_location_text")
        rows.append(dict(id="equipment:" + item["id"], kind="equipment", code=item["code"], name=item["name"],
                         serial=item.get("serial_number"), terms=terms, unit="ea", status=status,
                         available=int(status == "Available" and not rig_event), rig_event=rig_event, total=1, holders=[],
                         allocated=int(bool(rig_event) or permanent_allocation(item) or bool(item.get("current_loan_id"))
                                       or status in ("Allocated", "Reserved", "Signed out", "Overdue")),
                         locations=[f"Home: {item['warehouse_id']} · {place or 'Location unknown'}"]))
    return {"include_rigs": include_rigs, "generated_at": at, "rows": sorted(rows, key=lambda row: row["name"].casefold())}
