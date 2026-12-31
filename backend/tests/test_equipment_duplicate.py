import os
import uuid
import unittest
from unittest.mock import patch, AsyncMock
from urllib.parse import urlparse
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from types import SimpleNamespace
from account_policy import role_allowed
from fastapi.testclient import TestClient
from equipment_duplicate import increment, duplicate_draft, register_equipment_duplicate
from equipment_setup import resolve_serial
import server

class IncrementTest(unittest.TestCase):
    def test_padding_and_suffix(self):
        self.assertEqual(increment('KIT009',1,100),'KIT010')
        self.assertEqual(increment('Kit 01',1,160,' '),'Kit 02')
        self.assertEqual(increment('STARLINK',1,100),'STARLINK-2')
        self.assertEqual(increment('Starlink',1,160,' '),'Starlink 2')

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'),'Requires explicit local test Mongo')
class DuplicateTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri=os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo','localhost','127.0.0.1')
        self.client=AsyncIOMotorClient(uri); self.db=self.client['test_sis_duplicate_'+uuid.uuid4().hex]
        await self.db.equipment.create_index('code',unique=True)
        self.user={'id':'u','name':'Admin','role':'admin','warehouse_id':None}
        self.source={'id':'source','code':'PKRTUK01','name':'Packer kit 01','warehouse_id':'QLD','category':'Plant and equipment','make_model':'Test model','serial_number':'VIN-ORIGINAL','registration_number':'REGO','identifier':'OLD','legion_id':'OLD','last_serviced':'2026-01-01','next_service_date':'2027-01-01','photo_path':'private-photo','reference_photos':['private-photo'],'status':'checked_out','current_loan_id':'loan','allocation':{'rig_id':'rig'},'nicknames':['Blue kit'],'kit_items':[{'name':'Hose','quantity':3,'stock_product_id':'p','stock_sku':'H1','stock_issued_quantity':2,'missing_quantity':1,'missing_note':'Original shortage'},{'name':'Long hose','quantity':2,'measurement_value':1.5,'measurement_unit':'m'}]}
        await self.db.equipment.insert_one(dict(self.source))
        await self.db.stock.insert_one({'product_id':'p','qty':10})
    async def asyncTearDown(self):
        assert self.db.name.startswith('test_sis_duplicate_')
        await self.client.drop_database(self.db.name);self.client.close()
    async def preview(self):return await duplicate_draft(self.db,self.source,self.user,server.JWT_SECRET)
    async def test_preview_is_fresh_and_has_no_unit_history(self):
        draft=await self.preview()
        self.assertEqual(draft['draft']['code'],'EQ-KIT-001')
        self.assertEqual(draft['draft']['name'],'Packer kit 02')
        self.assertNotEqual(draft['draft']['serial_number'],self.source['serial_number'])
        self.assertEqual(resolve_serial(True,draft['draft']['serial_number'],draft['draft']['serial_reference_token'],'u',server.JWT_SECRET),draft['draft']['serial_number'])
        self.assertEqual(draft['draft']['identifier'], 'OLD')
        self.assertEqual(draft['draft']['legion_id'], draft['draft']['code'])
        for key in ('registration_number','last_serviced','next_service_date','current_loan_id','home_bin_id','reference_photos','allocation'):
            self.assertNotIn(key,draft['draft'])
        self.assertNotIn('missing_quantity',draft['kit_items'][0])
        self.assertNotIn('stock_issued_quantity',draft['kit_items'][0])
        self.assertEqual(draft['kit_items'][0]['stock_product_id'],'p')
        self.assertEqual(draft['kit_items'][1]['measurement_value'],1.5)
        self.assertEqual(await self.db.equipment.count_documents({}),1)
        self.assertEqual((await self.db.stock.find_one({}))['qty'],10)
    async def test_skips_occupied_and_archived_ids_and_names_together(self):
        await self.db.equipment.insert_many([{'code':'PKRTUK02','name':'Other','archived':True},{'code':'OTHER','name':'Packer kit 03'}])
        preview=await self.preview()
        self.assertEqual(preview['draft']['code'],'EQ-KIT-001')
        self.assertEqual(preview['draft']['name'],'Packer kit 04')
    async def test_independent_legion_number(self):
        await self.db.equipment.insert_one({"code":"OTHER", "legion_id":"LGN202"})
        draft = await duplicate_draft(self.db, {**self.source, "legion_id":"LGN201"}, self.user, server.JWT_SECRET)
        self.assertEqual(draft["draft"]["legion_id"], "LGN203")
        self.assertEqual(draft["draft"]["code"], "LGN203")

    async def test_legion_category_never_crosses_boundary(self):
        source={**self.source,'code':'LGN198','name':'Vehicle 98'}
        preview=await duplicate_draft(self.db,source,self.user,server.JWT_SECRET)
        self.assertEqual(preview['draft']['code'],'LGN199')
        self.assertEqual(preview['draft']['legion_id'],'LGN199')
        with self.assertRaises(HTTPException):await duplicate_draft(self.db,{**source,'code':'LGN199'},self.user,server.JWT_SECRET)
    async def test_kit_references_do_not_move_inventory_or_copy_unique_assets(self):
        await self.db.tools.insert_one({"id": "t", "name": "Spanner", "quantity": 5})
        body = server.EquipmentIn(code="EQ-KIT-001", name="Test set 01", warehouse_id="QLD", kit_items=[
            {"name": "Spanner", "quantity": 2, "tool_id": "t"},
            {"name": "PKRTUK01", "quantity": 1, "equipment_id": "source"},
        ])
        with patch.object(server, "db", self.db), patch.object(server, "audit", AsyncMock()):
            new = await server.create_equipment(body, self.user)
        saved = await self.db.equipment.find_one({"id": new["id"]})
        self.assertEqual(saved["kit_items"][1]["equipment_id"], "source")
        self.assertEqual(await self.db.equipment.find_one({"id": "source"}, {"_id": 0}), self.source)
        self.assertEqual((await self.db.tools.find_one({}))["quantity"], 5)
        self.assertEqual(await self.db.equipment_loans.count_documents({}), 0)
        preview = await duplicate_draft(self.db, saved, self.user, server.JWT_SECRET)
        self.assertEqual([item["tool_id"] for item in preview["kit_items"]], ["t"])

    async def test_saving_creates_separate_record_and_keeps_source_and_stock(self):
        preview=await self.preview(); fields=preview['draft']
        body=server.EquipmentIn(code=fields['code'],name=fields['name'],category=fields['category'],warehouse_id=fields['warehouse_id'],serial_number=fields['serial_number'],serial_reference_token=fields['serial_reference_token'],generate_serial=True,duplicate_source_id='source',kit_items=preview['kit_items'])
        with patch.object(server,'db',self.db),patch.object(server,'audit',AsyncMock()):
            new=await server.create_equipment(body,self.user)
        self.assertNotEqual(new['id'],'source')
        self.assertEqual(new['serial_number'],fields['serial_number'])
        self.assertEqual(new['duplicated_from_equipment_id'],'source')
        self.assertIsNone(new['current_loan_id'])
        old=await self.db.equipment.find_one({'id':'source'})
        self.assertEqual(old['serial_number'],'VIN-ORIGINAL')
        self.assertEqual(old['current_loan_id'],'loan')
        self.assertEqual((await self.db.stock.find_one({}))['qty'],10)
        self.assertEqual(await self.db.equipment_loans.count_documents({}),0)
    async def test_creation_enforces_source_warehouse_and_existence(self):
        body=server.EquipmentIn(code='KIT2',name='Kit 2',category='Plant and equipment',warehouse_id='NSW',duplicate_source_id='source')
        with patch.object(server,'db',self.db):
            with self.assertRaises(HTTPException):await server.create_equipment(body,{'id':'m','name':'Manager','role':'manager','warehouse_id':'NSW'})
            await self.db.equipment.update_one({'id':'source'},{'$set':{'archived':True}})
            with self.assertRaises(HTTPException):await server.create_equipment(body,self.user)

class DuplicatePermissionTest(unittest.TestCase):
    def test_preview_requires_creation_role_and_source_warehouse_access(self):
        actor={'id':'d','name':'Driller','role':'driller','warehouse_id':'QLD'}
        async def current():return actor
        def roles(*allowed):
            async def check(user=Depends(current)):
                if not role_allowed(user['role'],allowed):raise HTTPException(403)
                return user
            return check
        source={'id':'e','code':'KIT1','name':'Kit 1','warehouse_id':'QLD'}
        db=SimpleNamespace(equipment=SimpleNamespace(find_one=AsyncMock(return_value=source)))
        app=FastAPI();router=APIRouter()
        register_equipment_duplicate(router,db,roles,server.ensure_wh_access,'secret')
        app.include_router(router)
        with TestClient(app) as client:
            self.assertEqual(client.post('/equipment/e/duplicate-preview').status_code,403)
            actor.update(role='manager',warehouse_id='NSW')
            self.assertEqual(client.post('/equipment/e/duplicate-preview').status_code,403)
            actor.update(role='admin',warehouse_id=None)
            with patch('equipment_duplicate.duplicate_draft',AsyncMock(return_value={'source_id':'e'})):
                self.assertEqual(client.post('/equipment/e/duplicate-preview').status_code,200)
