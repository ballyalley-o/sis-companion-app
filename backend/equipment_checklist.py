"""Kit-content snapshots recorded at collection, independent of later registry edits."""
from equipment_setup import KitMeasurement
from typing import Literal
from fastapi import HTTPException
from pydantic import ConfigDict, Field


class KitCheck(KitMeasurement):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=160)
    expected_quantity: float | None = Field(default=None, gt=0, le=1000000, allow_inf_nan=False)
    counted_quantity: float | None = Field(default=None, ge=0, le=1000000, allow_inf_nan=False)
    status: Literal["present", "missing"]
    reviewed: bool = False


def check_contents(expected, checklist, note):
    if any(not item.reviewed for item in checklist):
        raise HTTPException(422, "Tick every kit item after checking it")
    names = [item.name.casefold() for item in checklist]
    if len(set(names)) != len(names):
        raise HTTPException(422, "Each kit item must appear once in the checklist")
    quantities = {(item if isinstance(item, str) else item["name"]).casefold(): 1 if isinstance(item, str) else item["quantity"] for item in expected}
    if any(name not in names for name in quantities):
        raise HTTPException(422, "Check every configured kit item before confirming the handover; refresh if the contents changed")
    definitions = {(item if isinstance(item, str) else item["name"]).casefold(): {} if isinstance(item, str) else item for item in expected}
    for item in checklist:
        definition = definitions.get(item.name.casefold(), {})
        if item.name.casefold() in definitions:
            for field in ("quantity_mode", "measurement_value", "measurement_unit"):
                value = definition.get(field)
                if getattr(item, field) is not None and getattr(item, field) != value:
                    raise HTTPException(422, "Kit measurements changed; refresh before confirming")
                setattr(item, field, value)
        quantity = quantities.get(item.name.casefold(), item.expected_quantity or 1)
        if item.expected_quantity is not None and item.expected_quantity != quantity:
            raise HTTPException(422, "Kit quantities changed; refresh before confirming")
        count = item.counted_quantity
        if item.quantity_mode != "measurement" and ((count is not None and not float(count).is_integer()) or not float(quantity).is_integer()):
            raise HTTPException(422, "Piece quantities must be whole numbers")
        if (quantity > 1 or item.quantity_mode == "measurement") and count is None:
            raise HTTPException(422, f"Enter the counted quantity for {item.name}")
        if count is not None:
            if count > quantity or (item.status == "present" and count != quantity) or (item.status == "missing" and count >= quantity):
                raise HTTPException(422, "Counted quantity must agree with the kit item status")
            item.expected_quantity = quantity
    missing = [item.name for item in checklist if item.status == "missing"]
    if missing and (not note.strip() or note.strip().casefold() in {"not checked", "none", "n/a"}):
        raise HTTPException(422, "Explain the missing kit items before confirming the handover")
    summary = "; ".join(f"{item.name}" + (f" ({item.measurement_value:g} {item.measurement_unit})" if item.measurement_value is not None else "") + f": {item.status}" + (f" ({item.counted_quantity:g}/{item.expected_quantity:g}" + (f" {item.measurement_unit}" if item.quantity_mode == "measurement" else "") + ")" if item.counted_quantity is not None else "") for item in checklist)
    return summary, (f"Missing: {', '.join(missing)}. Notes: {note.strip()}" if missing else note.strip() or "None reported")


def return_contents(equipment, loan):
    snapshot = loan.get("checkout_kit_checklist")
    if snapshot is not None:
        return [{"name": item["name"], "quantity": item.get("expected_quantity") or 1, **{key: item[key] for key in ("quantity_mode", "measurement_value", "measurement_unit") if item.get(key) is not None}} for item in snapshot]
    from equipment_setup import configured_contents
    return configured_contents(equipment)
