from warehouse import WarehouseId
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from search_terms import SearchTerms

class StorageDetail(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    rig_id: str | None = None
    department: str | None = Field(default=None,max_length=80)
    photos: list[Annotated[str, Field(min_length=1,max_length=512)]] = Field(default_factory=list,max_length=12)

    @field_validator('photos')
    @classmethod
    def unique_photos(cls, values):
        if len(values)!=len(set(values)):raise ValueError('Choose unique uploaded photos')
        return values

    @model_validator(mode='after')
    def assignment(self):
        if self.rig_id and self.department:raise ValueError('Choose a rig or department, not both')
        return self

class StorageEdit(StorageDetail):
    expected_version: int = Field(ge=0)
    reason: str = Field(min_length=3,max_length=500)
    confirm: Literal[True]

class StorageCreate(StorageDetail):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    warehouse_id: WarehouseId
    reference: str = Field(min_length=1,max_length=80)
    description: str = Field(default='',max_length=1000)
    nicknames: SearchTerms = Field(default_factory=list)
    storage_kind: Literal['pallet','stillage','tool','equipment','other'] = 'pallet'
    bin_id: str
    confirm: Literal[True]

class StorageMove(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    action: Literal['move','store','release']
    bin_id: str | None = None
    expected_version: int = Field(ge=0)
    reason: str = Field(min_length=3,max_length=500)
    collected_by: str = Field(default='',max_length=100)
    confirm: Literal[True]

    @model_validator(mode='after')
    def target(self):
        if self.action != 'release' and not self.bin_id:
            raise ValueError('Choose a destination bin')
        if self.action == 'release' and (self.bin_id or not self.collected_by):
            raise ValueError('Record the collector; signing out clears the current bin')
        return self
