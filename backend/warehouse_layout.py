"""Warehouse-specific map configuration and stable, canonical rack-bin identities."""
import re
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator, model_validator
from pymongo.errors import DuplicateKeyError

BIN_PATTERN = re.compile(r"^SEC([1-9]\d*)-L([1-9]\d*)-B(0*[1-9]\d*)$", re.I)


def canonical_bin(code):
    match = BIN_PATTERN.fullmatch(code.strip())
    if not match:
        raise ValueError("Use SEC{number}-L{number}-B{number}, for example SEC1-L1-B01")
    section, level, bay = map(int, match.groups())
    if max(section, level, bay) > 9999:
        raise ValueError("Section, level and bay numbers must be below 10000")
    return f"SEC{section}-L{level}-B{bay:02}"


def canonical_location(code):
    code = code.strip().upper()
    if re.match(r"^SEC[0-9]", code):
        return canonical_bin(code)
    if not re.fullmatch(r"[A-Z][A-Z0-9]*(?:[-_][A-Z0-9]+)*", code) or len(code) > 80:
        raise ValueError("Use a rack code, container ID or yard position without spaces")
    match = re.fullmatch(r"(.+)-L([0-9]+)-B([0-9]+)", code)
    if match:
        prefix, level, bay = match.groups()
        if not 1 <= int(level) <= 9999 or not 1 <= int(bay) <= 9999:
            raise ValueError("Level and bay numbers must be 1–9999")
        return f"{prefix}-L{int(level)}-B{int(bay):02}"
    match = re.fullmatch(r"(.+)-P([0-9]+)", code)
    if match:
        prefix, position = match.groups()
        if not 1 <= int(position) <= 9999:
            raise ValueError("Position numbers must be 1–9999")
        return f"{prefix}-P{int(position):02}"
    return code


def position_code(section, level, bay):
    kind = section.get("kind", "rack")
    if kind != "rack" and section["bays_per_level"] == [1]:
        return section["code"]
    if kind == "yard":
        return f"{section['code']}-P{bay:02}"
    return f"{section['code']}-L{level}-B{bay:02}"


SIS_CONTAINER_IDS = ["C01", "C02", "C03", "S1C04", "GTC05", "S2C06", "GPC07", "C08", "C09", "C10", "TEMPC11", "TEMPC12", "MC13"]


DEFAULT_SECTIONS = [
    {"code": "SEC1", "area": "Operations", "color": "#d6343b", "x": 30, "y": 25, "width": 1000, "height": 140, "orientation": "horizontal", "bays_per_level": [15, 15, 15, 15], "aisle": "Main cross aisle"},
    {"code": "SEC2", "area": "Consumables", "color": "#c86708", "x": 910, "y": 185, "width": 120, "height": 320, "orientation": "vertical", "bays_per_level": [6, 6], "aisle": "Rack access"},
    {"code": "SEC3", "area": "Consumables", "color": "#2865df", "x": 735, "y": 535, "width": 295, "height": 170, "orientation": "horizontal", "bays_per_level": [12, 12, 12, 12], "aisle": "Lower cross aisle"},
    {"code": "SEC4", "area": "Consumables", "color": "#128153", "x": 30, "y": 535, "width": 680, "height": 170, "orientation": "horizontal", "bays_per_level": [10, 6, 14, 14], "first_bay_per_level": [5, 5, 1, 1], "spanning_bays": [{"level": 1, "bay": bay, "span": 2} for bay in range(11, 15)], "aisle": "Lower cross aisle"},
]

class SpanningBay(BaseModel):
    model_config = ConfigDict(extra="forbid")
    level: StrictInt = Field(ge=1, le=30)
    bay: StrictInt = Field(ge=1, le=9999)
    span: StrictInt = Field(ge=2, le=30)


class SectionIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    code: str = Field(pattern=r"^[A-Z][A-Z0-9]*(?:[-_][A-Z0-9]+)*$", max_length=40)
    kind: Literal["rack", "container", "yard"] = "rack"
    name: str = Field(default="", max_length=120)
    size: str = Field(default="", max_length=60)
    area: str = Field(min_length=1, max_length=80)
    aisle: str = Field(default="", max_length=100)
    color: str = Field(pattern=r"^#[a-fA-F0-9]{6}$")
    x: float = Field(ge=0, le=1060)
    y: float = Field(ge=0, le=735)
    width: float = Field(ge=20, le=1060)
    height: float = Field(ge=20, le=735)
    orientation: Literal["horizontal", "vertical"] = "horizontal"
    bays_per_level: list[StrictInt] = Field(min_length=1, max_length=30)
    first_bay_per_level: list[StrictInt] = Field(default_factory=list, max_length=30)
    spanning_bays: list[SpanningBay] = Field(default_factory=list, max_length=200)
    @field_validator("code", mode="before")
    @classmethod
    def uppercase(cls, value):
        return value.strip().upper() if isinstance(value, str) else value
    @model_validator(mode="after")
    def geometry(self):
        if self.kind == "rack" and not re.fullmatch(r"SEC[1-9]\d{0,3}", self.code):
            raise ValueError("Rack sections must use SEC followed by a positive number")
        if self.kind != "rack" and (re.match(r"^SEC[0-9]", self.code) or re.search(r"-(?:L[0-9]+-B[0-9]+|P[0-9]+)$", self.code)):
            raise ValueError("Use a container or yard ID, not a rack or position code")
        if self.kind == "yard" and len(self.bays_per_level) != 1:
            raise ValueError("A yard uses one ground level; set the number of positions")
        if self.x + self.width > 1060 or self.y + self.height > 735:
            raise ValueError(f"{self.code} extends beyond the map")
        if any(isinstance(v, bool) or v < 1 or v > 200 for v in self.bays_per_level):
            raise ValueError("Each level needs 1–200 bays")
        if self.first_bay_per_level and len(self.first_bay_per_level) != len(self.bays_per_level):
            raise ValueError("Provide a starting bay for every level")
        first = self.first_bay_per_level or [1] * len(self.bays_per_level)
        if any(v < 1 or v + count - 1 > 9999 for v, count in zip(first, self.bays_per_level)):
            raise ValueError("Bay numbers must be 1–9999")
        cells = {(level, bay) for level, (start, count) in enumerate(zip(first, self.bays_per_level), 1) for bay in range(start, start + count)}
        seen = set()
        for position in self.spanning_bays:
            key = (position.level, position.bay)
            if key not in cells or key in seen or position.level + position.span - 1 > len(self.bays_per_level):
                raise ValueError("Spanning bays must identify a unique existing position within the rack")
            seen.add(key)
            if any((level, position.bay) in cells for level in range(position.level + 1, position.level + position.span)):
                raise ValueError("A tall bay cannot overlap a separate upper-level bin")
        return self

class LayoutIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=120)
    expected_revision: int = Field(ge=0)
    sections: list[SectionIn] = Field(min_length=1, max_length=50)
    @model_validator(mode="after")
    def unique_sections(self):
        if len({s.code for s in self.sections}) != len(self.sections):
            raise ValueError("Each rack, container and yard must have a unique code")
        if sum(sum(s.bays_per_level) for s in self.sections) > 5000:
            raise ValueError("Use at most 5,000 bin positions in one warehouse")
        for i, a in enumerate(self.sections):
            for b in self.sections[i + 1:]:
                if (a.kind == "rack") == (b.kind == "rack") and a.x < b.x + b.width and b.x < a.x + a.width and a.y < b.y + b.height and b.y < a.y + a.height:
                    raise ValueError(f"{a.code} overlaps {b.code}; adjust their positions")
        return self


def bay_numbers(section, level):
    first = (section.get("first_bay_per_level") or [1] * len(section["bays_per_level"]))[level - 1]
    return range(first, first + section["bays_per_level"][level - 1])


def layout_codes(sections):
    return {position_code(section, level, bay): section for section in sections for level in range(1, len(section["bays_per_level"]) + 1) for bay in bay_numbers(section, level)}


async def read_layout(db, warehouse):
    saved = await db.warehouse_layouts.find_one({"_id": warehouse}, {"_id": 0})
    presets = SIS_CONTAINER_IDS if warehouse == "QLD" else []
    if saved:
        return {**saved, "container_presets": presets}
    return {"container_presets": presets, "warehouse_id": warehouse, "title": f"{warehouse} warehouse", "revision": 0, "configured": False, "sections": DEFAULT_SECTIONS}


class WarehouseLayout:
    def __init__(self, db, audit, iso, nid):
        self.db, self.audit, self.iso, self.nid = db, audit, iso, nid

    async def apply(self, warehouse, body, user):
        # A non-expiring owner lock cannot be stolen while provisioning. If a
        # worker is killed, an operator must stop workers before clearing it.
        owner = self.nid()
        try:
            await self.db.warehouse_layout_locks.insert_one({"_id": warehouse, "owner": owner, "at": self.iso()})
        except DuplicateKeyError:
            raise HTTPException(409, "A layout save is in progress. Refresh before retrying.")
        try:
            current = await read_layout(self.db, warehouse)
            if current["revision"] != body.expected_revision:
                raise HTTPException(409, "The layout changed. Refresh before saving your edits.")
            sections = [s.model_dump() for s in body.sections]
            positions = layout_codes(sections)
            bins = await self.db.bins.find({"warehouse_id": warehouse}, {"_id": 0}).to_list(10000)
            by_code = {}
            for b in bins:
                try:
                    code = canonical_location(b["code"])
                except ValueError:
                    continue
                if code in by_code and by_code[code]["id"] != b["id"]:
                    raise HTTPException(409, f"{code} has duplicate legacy bins. Resolve those before publishing.")
                by_code[code] = b
            # Normalize existing rack labels even when no longer on the drawing.
            # Historical records keep their original text; links retain the ID.
            for code, old in by_code.items():
                if old["code"] != code:
                    await self.db.bins.update_one({"id": old["id"]}, {"$set": {"code": code}, "$addToSet": {"aliases": old["code"]}})
            added = 0
            for code, section in positions.items():
                old = by_code.get(code)
                if old:
                    # Never replace an ID or overwrite quantity/history when a
                    # section changes position in the drawing.
                    update = {"code": code, "active": True, "layout_managed": True, "location_kind": section.get("kind", "rack"), "section_code": section["code"]}
                    if section.get("kind", "rack") != "rack":
                        previous_name = next((row.get("name", "") for row in current["sections"] if row["code"] == section["code"]), "")
                        if old.get("name", "") in ("", previous_name):
                            update["name"] = section.get("name", "")
                    aliases = list(set(old.get("aliases", []) + ([old["code"]] if old["code"] != code else [])))
                    update["aliases"] = aliases
                    await self.db.bins.update_one({"id": old["id"]}, {"$set": update})
                else:
                    await self.db.bins.insert_one({"id": self.nid(), "warehouse_id": warehouse, "code": code, "zone": section["area"], "description": section["aisle"], "name": section.get("name", "") if section.get("kind", "rack") != "rack" else "", "active": True, "layout_managed": True, "location_kind": section.get("kind", "rack"), "section_code": section["code"]})
                    added += 1
            revision = current["revision"] + 1
            document = {"warehouse_id": warehouse, "title": body.title, "revision": revision, "configured": True, "sections": sections, "updated_by": user["name"], "updated_at": self.iso()}
            await self.db.warehouse_layouts.replace_one({"_id": warehouse}, {"_id": warehouse, **document}, upsert=True)
            await self.db.warehouse_layout_history.insert_one({"id": self.nid(), **document})
            await self.audit(user, "warehouse.layout_update", "warehouse", warehouse, {"revision": revision, "created_bins": added, "position_count": len(positions)})
            return {**document, "created_bins": added}
        finally:
            await self.db.warehouse_layout_locks.delete_one({"_id": warehouse, "owner": owner})


class LayoutSetup(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_revision: int = Field(ge=0)
    sec4_revision: bool = False
    include_outdoor: bool = False


def register_warehouse_layout(api, db, current_user, roles, ensure_wh_access, audit, iso, nid):
    service = WarehouseLayout(db, audit, iso, nid)
    @api.get("/warehouse-layout/{warehouse}")
    async def get(warehouse: Literal["QLD", "NSW"], user=Depends(current_user)):
        ensure_wh_access(user, warehouse)
        return await read_layout(db, warehouse)
    @api.post("/warehouse-layout/{warehouse}/setup")
    async def setup(warehouse: Literal["QLD", "NSW"], body: LayoutSetup, user=Depends(roles("admin", "manager"))):
        ensure_wh_access(user, warehouse)
        current = await read_layout(db, warehouse)
        if warehouse != "QLD" and (not current.get("configured") or body.sec4_revision or body.include_outdoor):
            raise HTTPException(400, "Publish this warehouse's own plan in the layout editor first")
        sections = current["sections"]
        if body.sec4_revision:
            reference = next(row for row in DEFAULT_SECTIONS if row["code"] == "SEC4")
            if not any(row["code"] == "SEC4" for row in sections):
                raise HTTPException(400, "SEC4 is absent from this plan. Add it in the layout editor first")
            sections = [{**row, **{key: reference[key] for key in ["bays_per_level", "first_bay_per_level", "spanning_bays"]}} if row["code"] == "SEC4" else row for row in sections]
        if body.include_outdoor:
            from yard_photo_layout import PHOTO_POSITION
            from yard_location import free_space
            sections = list(sections)
            for code, dimensions in PHOTO_POSITION.items():
                kind = "yard" if code == "YARD" else "container"
                existing = next((row for row in sections if row["code"] == code), None)
                if existing:
                    if existing.get("kind", "rack") != kind:
                        raise HTTPException(409, f"{code} is already used by another area type. Review the layout first.")
                    continue
                x, y, width, height = dimensions
                outdoor = [row for row in sections if row.get("kind", "rack") != "rack"]
                if any(x < row["x"] + row["width"] and row["x"] < x + width and y < row["y"] + row["height"] and row["y"] < y + height for row in outdoor):
                    try:
                        position = free_space(outdoor, width, height)
                        x, y = position["x"], position["y"]
                    except ValueError as error:
                        raise HTTPException(400, str(error))
                sections.append({"code": code, "kind": kind, "name": "Yard" if kind == "yard" else code, "area": "Outdoor storage" if kind == "yard" else "Container storage", "aisle": "Yard access", "color": "#128153" if kind == "yard" else "#607D8B", "x": x, "y": y, "width": width, "height": height, "bays_per_level": [1]})
        return await service.apply(warehouse, LayoutIn(title=current["title"], expected_revision=body.expected_revision, sections=sections), user)

    @api.put("/warehouse-layout/{warehouse}")
    async def save(warehouse: Literal["QLD", "NSW"], body: LayoutIn, user=Depends(roles("admin", "manager"))):
        ensure_wh_access(user, warehouse)
        return await service.apply(warehouse, body, user)
