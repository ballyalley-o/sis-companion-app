"""Single-SKU product and opening-balance validation."""

from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator


class OpeningIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    warehouse_id: Literal["QLD", "NSW"]
    bin_id: str | None = None
    quantity: int = Field(ge=0, le=100000000)

    @model_validator(mode="after")
    def target(self):
        if self.quantity and not self.bin_id:
            raise ValueError("Choose a bin for the starting stock")
        return self


class ProductIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    sku: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(max_length=2000, default="")
    unit: str = Field(min_length=1, max_length=30, default="ea")
    reorder_level: int = Field(ge=0, default=0)
    zoho_item_id: str = ""
    opening_stock: OpeningIn | None = None
    client_ref: str | None = Field(default=None, min_length=8, max_length=100)
