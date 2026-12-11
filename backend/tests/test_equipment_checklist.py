"""Kit checklist validation and isolated local-Mongo sign-out snapshots."""
import os
import unittest
import uuid
from unittest.mock import AsyncMock, patch
from urllib.parse import urlparse
from fastapi import HTTPException
from pydantic import ValidationError
from equipment_checklist import KitCheck, check_contents
from equipment_registry import RegistryField
from equipment_handover import native_event, EquipmentHandover
from equipment_schema import handover_values


class ChecklistTest(unittest.TestCase):
    def test_every_item_must_be_reviewed(self):
        with self.assertRaises(HTTPException):
            check_contents(["Cable"], [KitCheck(name="Cable", status="present")], "")
        with self.assertRaises(HTTPException):
            check_contents(["Cable", "Router"], [KitCheck(name="Cable", status="present", reviewed=True)], "")
        with self.assertRaises(ValidationError):
            KitCheck(name="Cable", status="unchecked", reviewed=True)

    def test_missing_requires_meaningful_note_and_exports_summary(self):
        rows = [KitCheck(name="Cable", status="missing", reviewed=True)]
        for note in ["", " ", "Not checked", "None", "N/A"]:
            with self.assertRaises(HTTPException):
                check_contents(["Cable"], rows, note)
        summary, note = check_contents(["Cable"], rows, "Cable already missing from storage")
        self.assertEqual(summary, "Cable: missing")
        self.assertIn("Missing: Cable", note)
        event = native_event({"id":"l", "equipment_id":"e", "checkout_at":"2026-12-09", "checkout_kit_checklist":[row.model_dump() for row in rows], "checkout_accessory_check":summary, "checkout_missing_items_damage":note})
        self.assertEqual(event["kit_checklist"][0]["status"], "missing")
        self.assertIn(note, handover_values(event))

    def test_duplicates_and_invalid_registry_contents(self):
        with self.assertRaises(HTTPException):
            check_contents([], [KitCheck(name="Cable", status="present", reviewed=True), KitCheck(name="cable", status="missing", reviewed=True)], "Missing")
        for contents in [["Cable", "cable"], [" "], ["x" * 161]]:
            with self.assertRaises(ValidationError):
                RegistryField(kit_contents=contents)
        self.assertIsNone(RegistryField().kit_contents)
        self.assertEqual(RegistryField(kit_contents=[" Cable "]).kit_contents, ["Cable"])
        self.assertEqual(check_contents([], [], ""), ("", "None reported"))


@unittest.skipUnless(os.environ.get("ORDER_TEST_MONGO_URL"), "Requires isolated local Mongo")
class CheckoutTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri = os.environ["ORDER_TEST_MONGO_URL"]
        assert urlparse(uri).hostname in ("mongo", "localhost", "127.0.0.1")
        self.client = AsyncIOMotorClient(uri)
        self.db = self.client["test_sis_checklist_" + uuid.uuid4().hex]
        await self.db.equipment.insert_one({"id":"e", "code":"KIT", "name":"Satellite kit", "warehouse_id":"QLD", "status":"available", "asset_status":"Active", "kit_contents":["Router", "Cable"]})

    async def asyncTearDown(self):
        assert self.db.name.startswith("test_sis_checklist_")
        await self.client.drop_database(self.db.name)
        self.client.close()

    async def test_route_requires_review_and_note_before_changing_equipment(self):
        import httpx
        import server
        async def actor():
            return {"id":"admin", "name":"Admin", "role":"admin"}
        body = {"collector_signature":[[[10,10],[20,20]]], "driller_name":"Collector", "rig_number":"21", "condition":"good", "contents_confirmed":True, "kit_checklist":[{"name":"Router", "status":"present", "reviewed":True}, {"name":"Cable", "status":"missing", "reviewed":True}]}
        server.app.dependency_overrides[server.current_user] = actor
        try:
            with patch.object(server, "db", self.db), patch.object(server, "audit", AsyncMock()):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url="http://test") as client:
                    response = await client.post("/api/equipment/e/checkout", json=body)
                    self.assertEqual(response.status_code, 422, response.text)
                    self.assertEqual((await self.db.equipment.find_one({"id":"e"}))["status"], "available")
                    body["missing_items_damage"] = "Cable absent before collection; collector informed"
                    response = await client.post("/api/equipment/e/checkout", json=body)
                    self.assertEqual(response.status_code, 200, response.text)
                    loan = response.json()
                    self.assertEqual(loan["checkout_kit_checklist"], body["kit_checklist"])
                    self.assertIn("Cable absent before collection", loan["checkout_missing_items_damage"])
                    await self.db.equipment.update_one({"id":"e"}, {"$set":{"kit_contents":["Replacement kit"]}})
                    saved = await self.db.equipment_loans.find_one({"id":loan["id"]})
                    self.assertEqual(saved["checkout_kit_checklist"], body["kit_checklist"])
                    event = await EquipmentHandover(self.db).list(equipment_id="e", size=10)
                    self.assertEqual(event["items"][0]["kit_checklist"], body["kit_checklist"])
                    returned = {"condition":"good", "contents_confirmed":True, "kit_checklist":[{"name":"Router", "status":"present", "reviewed":True}]}
                    response = await client.post("/api/equipment/e/return", json=returned)
                    self.assertEqual(response.status_code, 422)
                    returned["kit_checklist"] = body["kit_checklist"]
                    returned["kit_checklist"][0]["reviewed"] = False
                    response = await client.post("/api/equipment/e/return", json=returned)
                    self.assertEqual(response.status_code, 422)
                    returned["kit_checklist"][0]["reviewed"] = True
                    response = await client.post("/api/equipment/e/return", json=returned)
                    self.assertEqual(response.status_code, 422)
                    self.assertEqual((await self.db.equipment_loans.find_one({"id":loan["id"]}))["status"], "out")
                    returned["missing_items_damage"] = "Cable was missing at collection and is still absent"
                    response = await client.post("/api/equipment/e/return", json=returned)
                    self.assertEqual(response.status_code, 200, response.text)
                    self.assertEqual(response.json()["return_kit_checklist"], returned["kit_checklist"])
                    equipment = await self.db.equipment.find_one({"id":"e"})
                    self.assertEqual(equipment["registry_status"], "Needs inspection")
                    self.assertEqual(equipment["status"], "maintenance")
                    event = await EquipmentHandover(self.db).list(equipment_id="e", size=10)
                    receipt = next(row for row in event["items"] if row["action"] == "Returned")
                    self.assertEqual(receipt["kit_checklist"], returned["kit_checklist"])

        finally:
            server.app.dependency_overrides.clear()

    async def test_quantity_snapshot_survives_registry_edits(self):
        import server
        await self.db.equipment.update_one({'id':'e'},{'$set':{'kit_contents':['Hose'],'kit_items':[{'name':'Hose','quantity':3}]}})
        actor={'id':'admin','name':'Admin','role':'admin'}
        body=server.CheckoutIn(collector_signature=[[[10,10],[20,20]]],driller_name='Collector',rig_number='21',condition='good',contents_confirmed=True,kit_checklist=[{'name':'Hose','status':'missing','reviewed':True,'counted_quantity':2}],missing_items_damage='One hose missing')
        with patch.object(server,'db',self.db),patch.object(server,'audit',AsyncMock()):
            loan=await server.checkout('e',body,actor)
            self.assertEqual(loan['checkout_kit_checklist'][0]['expected_quantity'],3)
            await self.db.equipment.update_one({'id':'e'},{'$set':{'kit_items':[{'name':'Hose','quantity':8}]}})
            saved=await self.db.equipment_loans.find_one({'id':loan['id']})
            self.assertEqual(saved['checkout_kit_checklist'][0]['expected_quantity'],3)
            self.assertEqual(saved['checkout_kit_checklist'][0]['counted_quantity'],2)
