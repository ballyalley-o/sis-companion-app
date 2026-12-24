"""Registry activity is atomic with its asset and visible through linked records."""
import os
import unittest
from fastapi import HTTPException
from equipment_events import registry_event
from equipment_handover import EquipmentHandover, tracker_row
from tests.test_equipment_link import LinkedTest

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'), 'Requires isolated local Mongo')
class ActivityTest(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = LinkedTest.asyncSetUp
    asyncTearDown = LinkedTest.asyncTearDown

    async def test_activity_is_visible_only_after_asset_commit_and_resolves_by_rn(self):
        asset=await self.db.equipment.find_one({'id':'sl'})
        event=await registry_event(self.db,asset,'Registered',self.actor,'2026-12-24T00:00:00Z')
        service=EquipmentHandover(self.db)
        self.assertEqual((await service.list())['total'],0)
        await self.db.equipment.update_one({'id':'sl'},{'$push':{'registry_events':event}})
        self.assertEqual((await service.list())['total'],1)
        self.assertEqual((await service.get(event['record_number']))['id'],event['id'])
        self.assertFalse(event['collector_signed'])
        self.assertEqual(event['condition'],'Not checked')
        asset=await self.db.equipment.find_one({'id':'sl'})
        row=tracker_row(asset,None,'2026-12-24T01:00:00Z')
        self.assertEqual(row['latest_handover_id'],event['id'])
        self.assertEqual(row['current_holder'],'')

    async def test_event_scope_survives_home_warehouse_move(self):
        asset=await self.db.equipment.find_one({'id':'sl'})
        event=await registry_event(self.db,asset,'Registry updated',self.actor,'2026-12-24T00:00:00Z')
        await self.db.equipment.update_one({'id':'sl'},{'$set':{'warehouse_id':'NSW'},'$push':{'registry_events':event}})
        service=EquipmentHandover(self.db)
        self.assertEqual((await service.list(warehouse='QLD'))['total'],1)
        self.assertEqual((await service.list(warehouse='NSW'))['total'],0)
        self.assertEqual((await service.get(event['id'],'QLD'))['id'],event['id'])
        with self.assertRaises(HTTPException):await service.get(event['id'],'NSW')
