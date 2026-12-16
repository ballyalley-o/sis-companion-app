from warehouse import WarehouseId
from search_terms import SearchTerms
"""Variant-group request validation."""

from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class VariantIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    value: str = Field(min_length=1, max_length=80)
    sku: str = Field(min_length=1, max_length=80)
    bin_id: str | None = Field(default=None, min_length=1)
    quantity: int = Field(ge=0, le=100000000)

    @field_validator("sku")
    @classmethod
    def uppercase(cls, value):
        return value.upper()


class VariantGroupIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=110)
    option: str = Field(min_length=1, max_length=40, default="Length")
    terms: SearchTerms = Field(default_factory=list)
    description: str = Field(default="", max_length=2000)
    unit: str = Field(default="ea", min_length=1, max_length=30)
    reorder_level: int = Field(default=0, ge=0)
    warehouse_id: WarehouseId
    bin_id: str | None = None
    parent_product_id: str | None = Field(default=None, min_length=1)
    base_value: str | None = Field(default=None, min_length=1, max_length=80)
    client_ref: str = Field(min_length=8, max_length=80)
    variants: list[VariantIn] = Field(min_length=1, max_length=30)

    @model_validator(mode="after")
    def unique(self):
        if len({row.sku for row in self.variants}) != len(self.variants):
            raise ValueError("Each variant needs a different SKU")
        if len({row.value.casefold() for row in self.variants}) != len(self.variants):
            raise ValueError("Each variant needs a different option value")
        if any(row.quantity and not (row.bin_id or self.bin_id) for row in self.variants):
            raise ValueError("Select a bin for the starting stock")
        return self
