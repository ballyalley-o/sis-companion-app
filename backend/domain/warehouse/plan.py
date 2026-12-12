"""Build setup plans before performing any database writes."""

from fastapi import HTTPException
from .reference import DEFAULT_SECTIONS, PHOTO_POSITION, STOREROOM_LOCATIONS
from .geometry import free_space
from .schema import LayoutIn


def build_setup_plan(current, warehouse, body):
    if warehouse != "QLD" and (
        (not current.get("configured") and not body.include_storeroom)
        or body.sec4_revision
        or body.include_outdoor
    ):
        raise HTTPException(400, "Publish this warehouse's own plan in the layout editor first")
    sections = current["sections"] if warehouse == "QLD" or current.get("configured") else []
    if body.sec4_revision:
        reference = next(row for row in DEFAULT_SECTIONS if row["code"] == "SEC4")
        if not any(row["code"] == "SEC4" for row in sections):
            raise HTTPException(
                400, "SEC4 is absent from this plan. Add it in the layout editor first"
            )
        sections = [
            (
                {
                    **row,
                    **{
                        key: reference[key]
                        for key in ["bays_per_level", "first_bay_per_level", "spanning_bays"]
                    },
                }
                if row["code"] == "SEC4"
                else row
            )
            for row in sections
        ]
    if body.include_outdoor:
        sections = list(sections)
        for code, dimensions in PHOTO_POSITION.items():
            kind = "yard" if code == "YARD" else "container"
            existing = next((row for row in sections if row["code"] == code), None)
            if existing:
                if existing.get("kind", "rack") != kind:
                    raise HTTPException(
                        409,
                        f"{code} is already used by another area type. Review the layout first.",
                    )
                continue
            x, y, width, height = dimensions
            outdoor = [row for row in sections if row.get("kind", "rack") in ("container", "yard")]
            if any(
                x < row["x"] + row["width"]
                and row["x"] < x + width
                and y < row["y"] + row["height"]
                and row["y"] < y + height
                for row in outdoor
            ):
                try:
                    position = free_space(outdoor, width, height)
                    x, y = position["x"], position["y"]
                except ValueError as error:
                    raise HTTPException(400, str(error))
            sections.append(
                {
                    "code": code,
                    "kind": kind,
                    "name": "Yard" if kind == "yard" else code,
                    "area": "Outdoor storage" if kind == "yard" else "Container storage",
                    "aisle": "Yard access",
                    "color": "#128153" if kind == "yard" else "#607D8B",
                    "x": x,
                    "y": y,
                    "width": width,
                    "height": height,
                    "bays_per_level": [1],
                }
            )
    if body.include_storeroom:
        sections = list(sections)
        for location in STOREROOM_LOCATIONS:
            existing = next((row for row in sections if row["code"] == location["code"]), None)
            if existing:
                if existing.get("kind") != "storeroom":
                    raise HTTPException(
                        409,
                        f"{location['code']} is already used by another area type. Review the layout first.",
                    )
                continue
            rooms = [row for row in sections if row.get("kind") == "storeroom"]
            try:
                position = free_space(rooms, 280, 130)
            except ValueError as error:
                raise HTTPException(400, str(error))
            sections.append(
                {
                    **location,
                    "kind": "storeroom",
                    "area": "Storeroom",
                    "aisle": "Storeroom access",
                    "color": "#64748B",
                    **position,
                    "width": 280,
                    "height": 130,
                    "bays_per_level": [1],
                }
            )
    return LayoutIn(
        title=current["title"], expected_revision=body.expected_revision, sections=sections,
        confirmed_removed_bins=body.confirmed_removed_bins, removal_reason=body.removal_reason
    )
