import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock
from equipment_identity import generate_equipment_code
from domain.tool.code import generate_tool_code

class IdentityGenerationTest(unittest.IsolatedAsyncioTestCase):
    async def test_ordinary_equipment_names_and_legion_exceptions(self):
        collection = SimpleNamespace(distinct=AsyncMock(return_value=['PACKER-TESTING-UNIT']))
        db = SimpleNamespace(equipment=collection)
        self.assertEqual(await generate_equipment_code(db, 'Packer testing unit'), {'code': 'PACKER-TESTING-UNIT-2'})
        collection.distinct.reset_mock()
        self.assertEqual(await generate_equipment_code(db, 'Drilling rig', 'Plant and equipment', '21'), {'code': 'LGN021'})
        collection.distinct.assert_not_awaited()

    async def test_tool_sequences_are_independent_and_do_not_reuse_old_ids(self):
        rows = [
            {'_id':'PK-SNC-010','code':'PK-SNC-010','category':'General','created_at':'2026-01-01'},
            {'_id':'PK-SNC-011','code':'RENAMED','category':'General','created_at':'2026-01-02'},
            {'_id':'PK-GEO-099','code':'PK-GEO-099','category':'General','created_at':'2026-01-03'},
            {'_id':'TL-005','code':'TL-005','category':'General','created_at':'2026-01-04'},
        ]
        db = SimpleNamespace(tools=SimpleNamespace(find=lambda *args:SimpleNamespace(to_list=AsyncMock(return_value=rows))))
        self.assertEqual((await generate_tool_code(db,'sonic'))['code'],'PK-SNC-012')
        self.assertEqual((await generate_tool_code(db,'geotech'))['code'],'PK-GEO-100')
        self.assertEqual((await generate_tool_code(db,'general'))['code'],'PK-GEN-006')

    async def test_wrong_family_cannot_redirect_a_sequence(self):
        rows = [
            {'code':'PK-GEO-043', 'code_family':'general'},
            {'code':'PK-GEN-888', 'code_family':'geotech', 'category':'Geotech'},
            {'code':'CUSTOM-999', 'code_family':'sonic'},
            {'code':'renamed', '_id':'PK-SNC-008', 'archived':True},
        ]
        db = SimpleNamespace(tools=SimpleNamespace(find=lambda *args:SimpleNamespace(to_list=AsyncMock(return_value=rows))))
        for family, expected in [('general','PK-GEN-889'), ('geotech','PK-GEO-044'), ('sonic','PK-SNC-009')]:
            self.assertEqual((await generate_tool_code(db, family))['code'], expected)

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
        db = SimpleNamespace(tools=SimpleNamespace(find=lambda *args:SimpleNamespace(to_list=AsyncMock(return_value=[]))))
        self.assertEqual((await generate_tool_code(db,'sonic'))['code'],'PK-SNC-001')
        self.assertEqual((await generate_tool_code(db,'geotech'))['code'],'PK-GEO-001')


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
        db = SimpleNamespace(tools=SimpleNamespace(find=lambda *args:SimpleNamespace(to_list=AsyncMock(return_value=[]))))
        app = FastAPI()
        register_tools(app, db, current, roles, lambda *args:None, lambda:'2026-12-24')
        async with AsyncClient(transport=ASGITransport(app=app), base_url='http://test') as client:
            self.assertEqual((await client.get('/tool-code/generate?family=sonic')).status_code,403)
            actor['role'] = 'admin'
            result = await client.get('/tool-code/generate?family=sonic')
            self.assertEqual(result.json()['code'],'PK-SNC-001')
            self.assertEqual(result.headers['cache-control'],'no-store')
            self.assertEqual((await client.get('/tool-code/generate?family=unknown')).status_code,422)
