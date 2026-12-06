"""Compatibility exports for existing jobs and external integration imports."""

from domain.warehouse.identity import (
    BIN_PATTERN,
    canonical_bin,
    canonical_location,
    position_code,
    bay_numbers,
    layout_codes,
)
from domain.warehouse.reference import DEFAULT_SECTIONS, SIS_CONTAINER_IDS
from domain.warehouse.schema import SpanningBay, SectionIn, LayoutIn, LayoutSetup
from domain.warehouse.repository import read_layout
from domain.warehouse.service import WarehouseLayout
from domain.warehouse.route import register_warehouse_layout

__all__ = [
    "BIN_PATTERN",
    "canonical_bin",
    "canonical_location",
    "position_code",
    "bay_numbers",
    "layout_codes",
    "DEFAULT_SECTIONS",
    "SIS_CONTAINER_IDS",
    "SpanningBay",
    "SectionIn",
    "LayoutIn",
    "LayoutSetup",
    "read_layout",
    "WarehouseLayout",
    "register_warehouse_layout",
]
