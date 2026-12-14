from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator
from search_terms import SearchTerms

class StorageCreate(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    warehouse_id: Literal['QLD','NSW']
    rig_id: str | None = None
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
