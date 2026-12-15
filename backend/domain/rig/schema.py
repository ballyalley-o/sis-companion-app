from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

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

class ToolIn(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    name:str=Field(min_length=1,max_length=160)
    quantity:float=Field(ge=0,le=1000000000,allow_inf_nan=False)
    unit:str=Field(default='ea',min_length=1,max_length=20)
    note:str=Field(min_length=3,max_length=500)
    expected_version:int=Field(default=0,ge=0)
