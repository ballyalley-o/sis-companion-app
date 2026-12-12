from search_terms import SearchTerms
"""Validation for warehouse geometry and setup requests."""

import re
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator, model_validator


class SpanningBay(BaseModel):
    model_config = ConfigDict(extra="forbid")
    level: StrictInt = Field(ge=1, le=30)
    bay: StrictInt = Field(ge=1, le=9999)
    span: StrictInt = Field(ge=2, le=30)


class SectionIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    code: str = Field(pattern=r"^[A-Z][A-Z0-9]*(?:[-_][A-Z0-9]+)*$", max_length=40)
    kind: Literal["rack", "container", "yard", "storeroom"] = "rack"
    aliases: SearchTerms = Field(default_factory=list)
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
        if self.kind != "rack" and (
            re.match(r"^SEC[0-9]", self.code)
            or re.search(r"-(?:L[0-9]+-B[0-9]+|P[0-9]+)$", self.code)
        ):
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
        cells = {
            (level, bay)
            for level, (start, count) in enumerate(zip(first, self.bays_per_level), 1)
            for bay in range(start, start + count)
        }
        seen = set()
        for position in self.spanning_bays:
            key = (position.level, position.bay)
            if (
                key not in cells
                or key in seen
                or position.level + position.span - 1 > len(self.bays_per_level)
            ):
                raise ValueError(
                    "Spanning bays must identify a unique existing position within the rack"
                )
            seen.add(key)
            if any(
                (level, position.bay) in cells
                for level in range(position.level + 1, position.level + position.span)
            ):
                raise ValueError("A tall bay cannot overlap a separate upper-level bin")
        return self


def section_view(kind: str) -> str:
    return "storeroom" if kind == "storeroom" else "warehouse" if kind == "rack" else "yard"


class LayoutIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=120)
    expected_revision: int = Field(ge=0)
    sections: list[SectionIn] = Field(min_length=1, max_length=50)
    confirmed_removed_bins: list[str] = Field(default_factory=list, max_length=5000)
    removal_reason: str = Field(default="", max_length=500)

    @model_validator(mode="after")
    def unique_sections(self):
        if len({s.code for s in self.sections}) != len(self.sections):
            raise ValueError("Each rack, container and yard must have a unique code")
        if sum(sum(s.bays_per_level) for s in self.sections) > 5000:
            raise ValueError("Use at most 5,000 bin positions in one warehouse")
        for i, a in enumerate(self.sections):
            for b in self.sections[i + 1 :]:
                if (
                    section_view(a.kind) == section_view(b.kind)
                    and a.x < b.x + b.width
                    and b.x < a.x + a.width
                    and a.y < b.y + b.height
                    and b.y < a.y + a.height
                ):
                    raise ValueError(f"{a.code} overlaps {b.code}; adjust their positions")
        return self


class LayoutSetup(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_revision: int = Field(ge=0)
    sec4_revision: bool = False
    include_outdoor: bool = False
    include_storeroom: bool = False
    confirmed_removed_bins: list[str] = Field(default_factory=list, max_length=5000)
    removal_reason: str = Field(default="", max_length=500)
