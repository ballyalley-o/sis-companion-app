import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock
from equipment_identity import generate_equipment_code
from domain.tool.code import generate_tool_code

def collection(rows=()):
    return SimpleNamespace(find=lambda *args:SimpleNamespace(to_list=AsyncMock(return_value=rows)),find_one=AsyncMock(return_value=None))

class IdentityGenerationTest(unittest.IsolatedAsyncioTestCase):
    async def test_ordinary_equipment_names_and_legion_exceptions(self):
        db = SimpleNamespace(asset_dictionary=collection(),equipment=collection([{'code':'EQ-PTU-001'}]))
        self.assertEqual(await generate_equipment_code(db,'Packer testing unit'),{'code':'EQ-PTU-002'})
        self.assertEqual(await generate_equipment_code(db,'Drilling rig','Plant and equipment','21'),{'code':'LGN021'})

    def test_matching_equipment_ids(self):
        from domain.asset_code import validate, DEFAULT
        from fastapi import HTTPException
        for code in ('EQ-SAT-001', 'LGN157'):
            validate(DEFAULT, code, legion=code)
            with self.assertRaises(HTTPException):
                validate(DEFAULT, code, legion='LGN158')

    async def test_attributes_and_boundaries(self):
        from domain.asset_code import validate, DEFAULT, generate
        from fastapi import HTTPException
        db = SimpleNamespace(asset_dictionary=collection(),equipment=collection([{'previous_codes':['EQ-GAZ-3X3-007']},{'code':'EQ-GAZ-6X3-999'}]))
        self.assertEqual(await generate(db,'Gazebo',stem='GAZ-3X3'),'EQ-GAZ-3X3-008')
        with self.assertRaises(HTTPException):
            await generate(db,'Gazebo',stem='GAZ-6X3')
        for invalid in ['EQ-GAZ-000','EQ-GAZ-1','EQ-ZZZ-001','EQ-GAZ-HQ-001','EQ-SAT-STL-STL-001','EQ-GAZ-1000','LGN601','M123']:
            with self.assertRaises(HTTPException):
                validate(DEFAULT,invalid)
        self.assertEqual(await generate(db,'Rig direction sign',stem='SGN-DIR'),'EQ-SGN-DIR-001')
        with self.assertRaises(HTTPException):
            await generate(db,'Vehicle',legion='LGN202')
        validate(DEFAULT,'EQ-SAT-STL-MINI-001')
        validate(DEFAULT,'PK-GEO-SPT-1500-001','geotech')

    async def test_tool_sequences_are_independent_and_do_not_reuse_old_ids(self):
        rows = [
            {'_id':'PK-SNC-BIT-010','code':'PK-SNC-BIT-010','category':'General','created_at':'2026-01-01'},
            {'_id':'PK-SNC-BIT-011','code':'RENAMED','category':'General','created_at':'2026-01-02'},
            {'_id':'PK-GEO-BIT-099','code':'PK-GEO-BIT-099','category':'General','created_at':'2026-01-03'},
            {'_id':'PK-GEN-BIT-005','code':'PK-GEN-BIT-005','category':'General','created_at':'2026-01-04'},
        ]
        db = SimpleNamespace(asset_dictionary=collection(),tools=SimpleNamespace(find=lambda *args:SimpleNamespace(to_list=AsyncMock(return_value=rows))))
        self.assertEqual((await generate_tool_code(db,'sonic','BIT'))['code'],'PK-SNC-BIT-012')
        self.assertEqual((await generate_tool_code(db,'geotech','BIT'))['code'],'PK-GEO-BIT-100')
        self.assertEqual((await generate_tool_code(db,'general','BIT'))['code'],'PK-GEN-BIT-006')

    async def test_wrong_family_cannot_redirect_a_sequence(self):
        rows = [
            {'code':'PK-GEO-BIT-043', 'code_family':'general'},
            {'code':'PK-GEN-BIT-888', 'code_family':'geotech', 'category':'Geotech'},
            {'code':'CUSTOM-999', 'code_family':'sonic'},
            {'code':'renamed', '_id':'PK-SNC-BIT-008', 'archived':True},
        ]
        db = SimpleNamespace(asset_dictionary=collection(),tools=SimpleNamespace(find=lambda *args:SimpleNamespace(to_list=AsyncMock(return_value=rows))))
        for family, expected in [('general','PK-GEN-BIT-889'), ('geotech','PK-GEO-BIT-044'), ('sonic','PK-SNC-BIT-009')]:
            self.assertEqual((await generate_tool_code(db, family,"BIT"))['code'], expected)

    async def test_reject_cross_family_save_before_insert(self):
        from domain.tool.route import ToolCatalogue, ToolCreate
        from fastapi import HTTPException
        body = ToolCreate(code='pk-gen-123', code_family='geotech', name='Hammer',
                          warehouse_id='QLD', bin_id='a', quantity=1, client_ref='test-1234')
        with self.assertRaises(HTTPException) as result:
            await ToolCatalogue(None, None).create(body, {})
        self.assertEqual(result.exception.status_code, 422)
        self.assertIn('PK-GEO-', result.exception.detail)

    async def test_empty_tool_family_starts_from_one(self):
        db = SimpleNamespace(asset_dictionary=collection(),tools=SimpleNamespace(find=lambda *args:SimpleNamespace(to_list=AsyncMock(return_value=[]))))
        self.assertEqual((await generate_tool_code(db,'sonic','BIT'))['code'],'PK-SNC-BIT-001')
        self.assertEqual((await generate_tool_code(db,'geotech','BIT'))['code'],'PK-GEO-BIT-001')


class ToolCodeRouteTest(unittest.IsolatedAsyncioTestCase):
    async def test_generator_is_staff_only_uncached_and_validates_family(self):
        from fastapi import FastAPI, Depends, HTTPException
        from httpx import AsyncClient, ASGITransport
        from domain.tool.route import register_tools
        actor = {'id': 'u', 'role': 'driller'}
        async def current():return actor
        def roles(*allowed):
            async def check(user=Depends(current)):
                if user['role'] not in allowed:raise HTTPException(403)
                return user
            return check
        db = SimpleNamespace(asset_dictionary=collection(),tools=SimpleNamespace(find=lambda *args:SimpleNamespace(to_list=AsyncMock(return_value=[]))))
        app = FastAPI()
        register_tools(app, db, current, roles, lambda *args:None, lambda:'2026-12-24')
        async with AsyncClient(transport=ASGITransport(app=app), base_url='http://test') as client:
            self.assertEqual((await client.get('/tool-code/generate?family=sonic&stem=BIT')).status_code,403)
            actor['role'] = 'admin'
            result = await client.get('/tool-code/generate?family=sonic&stem=BIT')
            self.assertEqual(result.json()['code'],'PK-SNC-BIT-001')
            self.assertEqual(result.headers['cache-control'],'no-store')
            self.assertEqual((await client.get('/tool-code/generate?family=unknown')).status_code,422)
