"""Kit-content snapshots recorded at collection, independent of later registry edits."""
from typing import Literal
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field


class KitCheck(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=160)
    status: Literal["present", "missing"]
    reviewed: bool = False


def check_contents(expected, checklist, note):
    if any(not item.reviewed for item in checklist):
        raise HTTPException(422, "Tick every kit item after checking it")
    names = [item.name.casefold() for item in checklist]
    if len(set(names)) != len(names):
        raise HTTPException(422, "Each kit item must appear once in the checklist")
    if any(name.casefold() not in names for name in expected):
        raise HTTPException(422, "Check every configured kit item before confirming the handover; refresh if the contents changed")
    missing = [item.name for item in checklist if item.status == "missing"]
    if missing and (not note.strip() or note.strip().casefold() in {"not checked", "none", "n/a"}):
        raise HTTPException(422, "Explain the missing kit items before confirming the handover")
    summary = "; ".join(f"{item.name}: {item.status}" for item in checklist)
    return summary, (f"Missing: {', '.join(missing)}. Notes: {note.strip()}" if missing else note.strip() or "None reported")


def return_contents(equipment, loan):
    snapshot = loan.get("checkout_kit_checklist")
    return [item["name"] for item in snapshot] if snapshot is not None else equipment.get("kit_contents") or []
