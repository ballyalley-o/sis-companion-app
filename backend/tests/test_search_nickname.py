"""Optional terms and friendly names must not change product or location identities."""
import os
import unittest
import uuid
from unittest.mock import AsyncMock, patch
from fastapi import APIRouter, HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from domain.product.schema import ProductIn
from domain.product.creation import ProductCreation
from domain.warehouse.schema import SectionIn
from internal_inventory import ProductEdit, register_inventory_routes
from location_nickname import BinNicknameIn, register_bin_nickname
import server

class SearchNicknameTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client=AsyncIOMotorClient(os.environ['MONGO_URL'])
        self.db=self.client['test_search_nickname_'+uuid.uuid4().hex]
        self.user={'id':'u','name':'Operator','role':'admin','warehouse_id':None}
        await self.db.products.insert_one({'id':'p','sku':'PVC','name':'PVC tube','description':'','unit':'ea','reorder_level':0})
        await self.db.bins.insert_one({'id':'b','code':'SEC4-L2-B06','warehouse_id':'QLD','active':True})
        await self.db.stock.insert_one({'id':'s','product_id':'p','bin_id':'b','warehouse_id':'QLD','qty':5})
        self.patch=patch.object(server,'db',self.db)
        self.patch.start()
        self.audit=AsyncMock()
        router=APIRouter()
        register_inventory_routes(router,self.db,server.current_user,server.roles,server.scope_wh,server.ensure_wh_access,self.audit,server.iso,server.nid)
        self.edit=next(route.endpoint for route in router.routes if route.path=='/products/{pid}' and 'PATCH' in route.methods)
        names=APIRouter()
        register_bin_nickname(names,self.db,server.roles,server.ensure_wh_access,self.audit,server.iso)
        self.nickname=names.routes[0].endpoint
    async def asyncTearDown(self):
        self.patch.stop()
        await self.client.drop_database(self.db.name)
        self.client.close()
    async def test_terms_edit_search_and_older_client_preserves_terms(self):
        body=dict(name='PVC tube',description='',unit='ea',reorder_level=0)
        await self.edit('p',ProductEdit(**body,terms=[' pipe ','PIPE','Casing']),self.user)
        result=await server.list_products(q='pipe',warehouse_id='QLD',user=self.user)
        self.assertEqual([row['id'] for row in result],['p'])
        self.assertEqual(result[0]['terms'],['pipe','Casing'])
        await self.edit('p',ProductEdit(**body),self.user)
        self.assertEqual((await self.db.products.find_one({'id':'p'}))['terms'],['pipe','Casing'])
        self.assertEqual((await self.db.stock.find_one({'id':'s'}))['qty'],5)
    async def test_create_terms_and_validation(self):
        creator=ProductCreation(self.db,server.ensure_wh_access,self.audit,server.iso,server.nid)
        result=await creator.create(ProductIn(sku='SLEEVE',name='PVC sleeve',terms=['Connector',' socket ']),self.user)
        self.assertEqual(result['terms'],['Connector','socket'])
        with self.assertRaises(ValueError):ProductIn(sku='P',name='P',terms=[''])
        with self.assertRaises(ValueError):ProductIn(sku='P',name='P',terms=['x'*81])
    async def test_bin_nickname_preserves_code_stock_and_scope(self):
        await self.nickname('b',BinNicknameIn(name='PVC shelf',nicknames=['Pipes',' pipe store ']),self.user)
        location=await self.db.bins.find_one({'id':'b'})
        self.assertEqual(location['code'],'SEC4-L2-B06')
        self.assertEqual(location['nicknames'],['Pipes','pipe store'])
        self.assertEqual((await self.db.stock.find_one({'id':'s'}))['qty'],5)
        with self.assertRaises(HTTPException) as error:
            await self.nickname('b',BinNicknameIn(name='Wrong state'),{**self.user,'role':'manager','warehouse_id':'NSW'})
        self.assertEqual(error.exception.status_code,403)
    async def test_section_nicknames_validated_without_code_change(self):
        section=SectionIn(code='SEC4',name='PVC rack',aliases=['Pipes',' pipes '],area='Consumables',color='#128153',x=0,y=0,width=200,height=100,bays_per_level=[6,6])
        self.assertEqual(section.aliases,['Pipes'])
        self.assertEqual(section.code,'SEC4')
