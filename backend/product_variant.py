"""Related SKU creation with resumable per-SKU opening balances."""
import hashlib
import json
from typing import Literal
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from pymongo.errors import DuplicateKeyError
from inventory_mode import INTERNAL
from product_creation import ProductCreation, ProductIn, OpeningIn

class VariantIn(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    value: str = Field(min_length=1, max_length=80)
    sku: str = Field(min_length=1, max_length=80)
    quantity: int = Field(ge=0, le=100000000)
    @field_validator('sku')
    @classmethod
    def uppercase(cls,value): return value.upper()

class VariantGroupIn(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=110)
    option: str = Field(min_length=1, max_length=40, default='Length')
    description: str = Field(default='',max_length=2000)
    unit: str = Field(default='ea',min_length=1,max_length=30)
    reorder_level: int = Field(default=0,ge=0)
    warehouse_id: Literal['QLD','NSW']
    bin_id: str | None = None
    client_ref: str = Field(min_length=8,max_length=80)
    variants: list[VariantIn] = Field(min_length=1,max_length=30)
    @model_validator(mode='after')
    def unique(self):
        if len({row.sku for row in self.variants}) != len(self.variants):
            raise ValueError('Each variant needs a different SKU')
        if len({row.value.casefold() for row in self.variants}) != len(self.variants):
            raise ValueError('Each variant needs a different option value')
        if any(row.quantity for row in self.variants) and not self.bin_id:
            raise ValueError('Select a bin for the starting stock')
        return self

class ProductVariant:
    def __init__(self,db,ensure_wh_access,audit,iso,nid):
        self.db,self.ensure_wh_access,self.audit,self.iso,self.nid=db,ensure_wh_access,audit,iso,nid
    async def create(self,body,user):
        if not INTERNAL: raise HTTPException(409,'Variants are available in internal inventory mode only')
        self.ensure_wh_access(user,body.warehouse_id)
        key=f"{user['id']}:{body.client_ref}"
        fingerprint=hashlib.sha256(json.dumps(body.model_dump(),sort_keys=True).encode()).hexdigest()
        existing=await self.db.product_variant_batches.find_one({'_id':key})
        if existing and existing['fingerprint'] != fingerprint:
            raise HTTPException(409,'This variant submission already saved different details. Retry with the original details or start a new group.')
        if existing and existing.get('status') == 'complete':
            products=await self.db.products.find({'variant_group_id':existing['group_id'],'archived':{'$ne':True}},{'_id':0}).to_list(30)
            if len(products) != len(body.variants): raise HTTPException(409,'A variant was archived. Start a new submission rather than retrying this completed group.')
            return {'group_id':existing['group_id'],'name':body.name,'products':products}
        if any(row.quantity for row in body.variants) and not await self.db.bins.find_one({'id':body.bin_id,'warehouse_id':body.warehouse_id,'active':True}):
            raise HTTPException(422,'Choose an active bin in the selected warehouse')
        group_id=hashlib.sha256(key.encode()).hexdigest()
        products=[]
        service=ProductCreation(self.db,self.ensure_wh_access,self.audit,self.iso,self.nid)
        # Validate every SKU before writing any new product. Interrupted batches
        # resume with the same per-row creation key and never add stock twice.
        for index,row in enumerate(body.variants):
            ref=f"{body.client_ref}:variant:{index}"
            old=await self.db.products.find_one({'sku':row.sku})
            if old and (old.get('creation_ref') != f"{user['id']}:{ref}" or old.get('archived')):
                raise HTTPException(409,f'SKU {row.sku} already exists. No existing item was overwritten.')
        try:
            await self.db.product_variant_batches.insert_one({'_id':key,'fingerprint':fingerprint,'group_id':group_id,'at':self.iso(),'status':'pending'})
        except DuplicateKeyError:
            saved=await self.db.product_variant_batches.find_one({'_id':key})
            if saved['fingerprint'] != fingerprint: raise HTTPException(409,'Variant submission changed. Refresh before creating another group.')
        for index,row in enumerate(body.variants):
            product=await service.create(ProductIn(sku=row.sku,name=f'{body.name} — {row.value}',description=body.description,unit=body.unit,reorder_level=body.reorder_level,client_ref=f'{body.client_ref}:variant:{index}',opening_stock=OpeningIn(warehouse_id=body.warehouse_id,bin_id=body.bin_id,quantity=row.quantity)),user)
            metadata={'variant_group_id':group_id,'variant_group_name':body.name,'variant_option':body.option,'variant_value':row.value}
            await self.db.products.update_one({'id':product['id']},{'$set':metadata})
            products.append({**product,**metadata})
        await self.db.product_variant_batches.update_one({'_id':key},{'$set':{'status':'complete'}})
        return {'group_id':group_id,'name':body.name,'products':products}
