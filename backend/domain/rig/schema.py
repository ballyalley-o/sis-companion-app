from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator

class PickupIn(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    product_id:str
    bin_id:str
    quantity:float=Field(gt=0,le=1000000000,allow_inf_nan=False)
    note:str=Field(default='',max_length=500)
    client_ref:str=Field(min_length=8,max_length=100)
    confirm:Literal[True]

class PickupAction(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    collector:str=Field(default='',max_length=120)
    note:str=Field(min_length=3,max_length=500)
    confirm:Literal[True]

class ToolDetail(BaseModel):
    model_config=ConfigDict(extra="forbid",str_strip_whitespace=True)
    label:str=Field(min_length=1,max_length=60)
    value:str=Field(min_length=1,max_length=300)

class ToolIn(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    name:str=Field(min_length=1,max_length=160)
    category:str=Field(default='',max_length=80)
    details:str=Field(default='',max_length=1500)
    identifier:str=Field(default='',max_length=120)
    detail_fields:list[ToolDetail]=Field(default_factory=list,max_length=20)
    quantity:float=Field(ge=0,le=1000000000,allow_inf_nan=False)
    unit:str=Field(default='ea',min_length=1,max_length=20)
    note:str=Field(min_length=3,max_length=500)
    expected_version:int=Field(default=0,ge=0)

class PickupLine(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    product_id:str=Field(min_length=1,max_length=100)
    bin_id:str=Field(min_length=1,max_length=100)
    quantity:float=Field(gt=0,le=1000000000,allow_inf_nan=False)
    note:str=Field(default='',max_length=500)

class PickupBatch(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    items:list[PickupLine]=Field(min_length=1,max_length=100)
    client_ref:str=Field(min_length=8,max_length=100)
    confirm:Literal[True]

    @model_validator(mode='after')
    def unique_source(self):
        if len({(row.product_id,row.bin_id) for row in self.items}) != len(self.items):
            raise ValueError('Use one line per product and source bin; edit its quantity instead')
        return self

class ToolBatch(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    items:list[ToolIn]=Field(min_length=1,max_length=100)
    client_ref:str=Field(min_length=8,max_length=100)
    confirm:Literal[True]
