from warehouse import WarehouseId
"""Validated transport details and explicit warehouse-transfer commands."""
from datetime import date
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator

class TransferDraft(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    product_id: str = Field(min_length=1)
    source_warehouse: WarehouseId
    source_bin: str = Field(min_length=1)
    destination_warehouse: WarehouseId
    destination_bin: str = Field(min_length=1)
    quantity: int = Field(ge=1, le=100000000)
    method: Literal["delivery", "freight", "rig_pickup"]
    person: str = Field(min_length=1, max_length=160)
    vehicle_registration: str = Field(default="", max_length=80)
    freight_company: str = Field(default="", max_length=160)
    consignment_number: str = Field(default="", max_length=160)
    rig_id: str = Field(default="", max_length=100)
    dispatch_date: date
    expected_arrival: date
    reason: str = Field(min_length=3, max_length=500)
    client_ref: str = Field(min_length=8, max_length=100)

    @model_validator(mode="after")
    def transport(self):
        if self.source_warehouse == self.destination_warehouse:
            raise ValueError("Use a bin transfer for moves within one warehouse")
        if self.expected_arrival < self.dispatch_date:
            raise ValueError("Expected arrival cannot precede dispatch")
        if self.method == "delivery" and not self.vehicle_registration:
            raise ValueError("SIS delivery requires vehicle registration")
        if self.method == "freight" and (not self.freight_company or not self.consignment_number):
            raise ValueError("Freight requires a freight company and consignment number")
        if self.method == "rig_pickup" and not self.rig_id:
            raise ValueError("Choose the rig transporting the stock")
        return self

class Receipt(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    quantity: int = Field(ge=1, le=100000000)
    expected_received: int = Field(ge=0)
    received_by: str = Field(min_length=1, max_length=160)
    note: str = Field(default="", max_length=500)
    client_ref: str = Field(min_length=8, max_length=100)

class Cancel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    reason: str = Field(min_length=3, max_length=500)
