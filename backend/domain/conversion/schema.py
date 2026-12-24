from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator
from warehouse import WarehouseId
Kind = Literal['stock', 'tool', 'equipment']

class ConversionIn(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    source_kind: Kind
    source_id: str = Field(min_length=1, max_length=100)
    target_kind: Kind
    quantity: int = Field(default=1, ge=1, le=50)
    source_warehouse: WarehouseId
    source_bin_id: str = Field(default='', max_length=100)
    source_rig_id: str = Field(default='', max_length=100)
    target_warehouse: WarehouseId
    target_bin_id: str = Field(default='', max_length=100)
    target_rig_id: str = Field(default='', max_length=100)
    target_id: str = Field(default='', max_length=100)
    name: str = Field(min_length=1, max_length=160)
    code: str = Field(default='', max_length=80)
    equipment_type: str = Field(default='Plant and equipment', max_length=80)
    tool_family: Literal['general', 'sonic', 'geotech'] = 'general'
    reason: str = Field(min_length=3, max_length=1000)
    client_ref: str = Field(min_length=8, max_length=100)
    preview_hash: str = Field(default='', max_length=64)
    confirm: bool = False

    @model_validator(mode='after')
    def directions(self):
        if self.source_kind == self.target_kind or 'equipment' not in (self.source_kind, self.target_kind):
            raise ValueError('Convert stock or tool to equipment, or equipment to stock or tool')
        if self.source_kind == 'equipment' and self.quantity != 1:
            raise ValueError('Each equipment record represents one unit')
        if self.target_kind == 'equipment' and self.target_id:
            raise ValueError('Each converted unit needs a new equipment identity')
        if not self.target_rig_id and (not self.target_bin_id):
            raise ValueError('Choose a destination rig or warehouse bin')
        if self.target_rig_id and self.target_bin_id:
            raise ValueError('Choose either a rig or a warehouse bin')
        if self.source_kind != 'equipment' and (not self.source_rig_id) and (not self.source_bin_id):
            raise ValueError('Choose the source warehouse bin or rig')
        return self
