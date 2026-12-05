"""Yard/container validation and isolated real-Mongo setup regression tests."""
import os
import unittest
import uuid
from unittest.mock import AsyncMock
from urllib.parse import urlparse
from pydantic import ValidationError
from warehouse_layout import DEFAULT_SECTIONS, SIS_CONTAINER_IDS, SectionIn, canonical_location, layout_codes, LayoutIn
from yard_location import setup_yard, current_label

class ValidationTest(unittest.TestCase):
    def test_separate_planes_and_photo(self):
        from yard_photo_layout import PHOTO_POSITION
        rack = DEFAULT_SECTIONS[0]
        container = {**rack, 'code': 'C01', 'kind': 'container'}
        LayoutIn(title='Separate views', expected_revision=0, sections=[rack, container])
        with self.assertRaises(ValidationError):
            LayoutIn(title='Same view overlap', expected_revision=0, sections=[container, {**container, 'code': 'C02'}])
        photo = [{**container, 'bays_per_level': [1], 'code': code, 'kind': 'yard' if code == 'YARD' else 'container', **dict(zip(['x','y','width','height'], position))} for code, position in PHOTO_POSITION.items()]
        LayoutIn(title='Photo layout', expected_revision=0, sections=[*DEFAULT_SECTIONS, *photo])
        self.assertEqual(list(PHOTO_POSITION)[:-1], SIS_CONTAINER_IDS)

    def test_container_and_yard_code_rules(self):
        for raw, expected in [('gpc07','GPC07'),('GPC07-L1-B2','GPC07-L1-B02'),('yard-p3','YARD-P03'),('SEC1-L1-B1','SEC1-L1-B01')]:
            self.assertEqual(canonical_location(raw),expected)
        for raw in ['SEC1-L0-B1','YARD-P0','GPC07-L0-B1','bad location']:
            with self.assertRaises(ValueError):canonical_location(raw)
        base={**DEFAULT_SECTIONS[0], 'code':'GPC07', 'kind':'container','bays_per_level':[1]}
        self.assertEqual(list(layout_codes([SectionIn(**base).model_dump()])),['GPC07'])
        self.assertEqual(list(layout_codes([SectionIn(**{**base,'kind':'yard','code':'YARD','bays_per_level':[2]}).model_dump()])),['YARD-P01','YARD-P02'])
        with self.assertRaises(ValidationError):SectionIn(**{**base,'kind':'yard','bays_per_level':[1,1]})
        with self.assertRaises(ValidationError):SectionIn(**{**base,'kind':'rack'})
        with self.assertRaises(ValidationError):SectionIn(**{**base,'code':'SEC9'})
        self.assertEqual(current_label('Carpark 2'),'Yard')
        self.assertEqual(current_label('Storeroom'),'Storeroom')

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'),'Requires local isolated Mongo')
class SetupTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri=os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo','localhost','127.0.0.1')
        self.client=AsyncIOMotorClient(uri)
        self.db=self.client['test_sis_yard_'+uuid.uuid4().hex]
        self.user={'id':'admin','name':'Admin','role':'admin'}
        self.audit=AsyncMock()
        await self.db.bins.create_index([('warehouse_id',1),('code',1)],unique=True)
        await self.db.bins.insert_one({'id':'rack','warehouse_id':'QLD','code':'SEC1-L1-B1','active':True})
        await self.db.stock.insert_one({'id':'stock','product_id':'p','warehouse_id':'QLD','bin_id':'rack','qty':9})
        await self.db.equipment.insert_many([
            {'id':'container-kit','code':'KIT1','warehouse_id':'QLD','storage_location_text':'GPC07','home_bin_id':None},
            {'id':'yard-kit','code':'KIT2','warehouse_id':'NSW','storage_location_text':'Carpark 2','home_bin_id':None,'source_csv':{'Storage Location':'Carpark 2'}},
            {'id':'unconfirmed','code':'KIT3','warehouse_id':'QLD','storage_location_text':'HVA01','home_bin_id':None},
        ])
        await self.db.equipment_handovers.insert_one({'id':'historic','location':'Carpark 2'})
    async def asyncTearDown(self):
        assert self.db.name.startswith('test_sis_yard_')
        await self.client.drop_database(self.db.name)
        self.client.close()
    async def run_setup(self, apply=False):
        return await setup_yard(self.db,self.user,self.audit,lambda:'now',lambda:uuid.uuid4().hex,apply)
    async def test_review_then_apply_idempotently_preserves_history(self):
        review=await self.run_setup()
        self.assertEqual(review['containers'],SIS_CONTAINER_IDS)
        self.assertEqual(await self.db.warehouse_layouts.count_documents({}),0)
        self.assertEqual((await self.db.equipment.find_one({'id':'yard-kit'}))['storage_location_text'],'Carpark 2')
        result=await self.run_setup(True)
        self.assertEqual(result['equipment_updated'],2)
        kit=await self.db.equipment.find_one({'id':'container-kit'})
        self.assertEqual((await self.db.bins.find_one({'id':kit['home_bin_id']}))['code'],'GPC07')
        yard=await self.db.equipment.find_one({'id':'yard-kit'})
        self.assertEqual(yard['storage_location_text'],'Yard')
        self.assertEqual(yard['source_csv']['Storage Location'],'Carpark 2')
        self.assertEqual((await self.db.equipment_handovers.find_one({}))['location'],'Carpark 2')
        self.assertIsNone((await self.db.equipment.find_one({'id':'unconfirmed'}))['home_bin_id'])
        self.assertEqual((await self.db.stock.find_one({}))['qty'],9)
        self.assertEqual((await self.db.bins.find_one({'id':'rack'}))['code'],'SEC1-L1-B01')
        qld=await self.db.warehouse_layouts.find_one({'_id':'QLD'})
        self.assertEqual(len(qld['sections']),18)
        LayoutIn(title=qld['title'],expected_revision=qld['revision'],sections=qld['sections'])
        nsw=await self.db.warehouse_layouts.find_one({'_id':'NSW'})
        self.assertEqual(len(nsw['sections']),1,'Do not invent NSW racks from the QLD reference plan')
        self.assertEqual(await self.db.bins.count_documents({'warehouse_id':'QLD'}),178)
        again=await self.run_setup(True)
        self.assertEqual(again['equipment_updated'],0)
        self.assertEqual(again['layout_updates'],[])
        self.assertEqual(await self.db.warehouse_layout_history.count_documents({}),2)
