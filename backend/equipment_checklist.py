"""Kit-content snapshots recorded at collection, independent of later registry edits."""
from typing import Literal
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field


class KitCheck(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=160)
    expected_quantity: int | None = Field(default=None, ge=1, le=10000)
    counted_quantity: int | None = Field(default=None, ge=0, le=10000)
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
    for item in checklist:
        quantity = quantities.get(item.name.casefold(), item.expected_quantity or 1)
        if item.expected_quantity is not None and item.expected_quantity != quantity:
            raise HTTPException(422, "Kit quantities changed; refresh before confirming")
        count = item.counted_quantity
        if quantity > 1 and count is None:
            raise HTTPException(422, f"Enter the counted quantity for {item.name}")
        if count is not None:
            if count > quantity or (item.status == "present" and count != quantity) or (item.status == "missing" and count >= quantity):
                raise HTTPException(422, "Counted quantity must agree with the kit item status")
            item.expected_quantity = quantity
    missing = [item.name for item in checklist if item.status == "missing"]
    if missing and (not note.strip() or note.strip().casefold() in {"not checked", "none", "n/a"}):
        raise HTTPException(422, "Explain the missing kit items before confirming the handover")
    summary = "; ".join(f"{item.name}: {item.status}" + (f" ({item.counted_quantity}/{item.expected_quantity})" if item.counted_quantity is not None else "") for item in checklist)
    return summary, (f"Missing: {', '.join(missing)}. Notes: {note.strip()}" if missing else note.strip() or "None reported")


def return_contents(equipment, loan):
    snapshot = loan.get("checkout_kit_checklist")
    if snapshot is not None:
        return [{"name": item["name"], "quantity": item.get("expected_quantity") or 1} for item in snapshot]
    from equipment_setup import configured_contents
    return configured_contents(equipment)
