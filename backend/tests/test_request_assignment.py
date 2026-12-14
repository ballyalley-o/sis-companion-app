"""Account/recipient permission tests against disposable local Mongo only."""

import os
import unittest
import uuid
from unittest.mock import AsyncMock, patch
from urllib.parse import urlparse
from fastapi import HTTPException
from account_api import AssignmentIn
from account_assignment import assignment_values
from account_policy import account_assignment, can_view_rig
from domain.request.recipient import request_options, resolve_recipient
from types import SimpleNamespace


@unittest.skipUnless(os.environ.get("ORDER_TEST_MONGO_URL"), "Requires disposable local Mongo")
class AssignmentTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient

        uri = os.environ["ORDER_TEST_MONGO_URL"]
        assert urlparse(uri).hostname in ["mongo", "localhost", "127.0.0.1"]
        self.mongo = AsyncIOMotorClient(uri)
        self.db = self.mongo["test_assignment_" + uuid.uuid4().hex]
        self.rigs = [
            {"id": key, "number": key.upper(), "warehouse_id": wh}
            for key, wh in [("q1", "QLD"), ("q2", "QLD"), ("q3", "QLD"), ("n1", "NSW")]
        ]
        await self.db.rigs.insert_many([dict(r) for r in self.rigs])
        self.senior = {
            "id": "s",
            "name": "Senior",
            "role": "senior_drilling_manager",
            "warehouse_id": "QLD",
        }
        self.gm = {"id": "g", "name": "GM", "role": "general_manager"}
        self.driller = {
            "id": "d",
            "name": "Driller",
            "role": "senior_driller",
            "warehouse_id": "QLD",
            "rig_ids": ["q1", "q2"],
        }
        self.fitter = {"id": "f", "name": "Fitter", "role": "fitter", "warehouse_id": "QLD"}

    async def asyncTearDown(self):
        assert self.db.name.startswith("test_assignment_")
        await self.mongo.drop_database(self.db.name)
        self.mongo.close()

    def body(self, **values):
        return SimpleNamespace(
            warehouse_id="QLD",
            assignment_type="rig",
            rig_id="q1",
            rig_number="",
            department=None,
            **values
        )

    async def test_multi_rig_assignment_validates_all_rigs(self):
        values = await assignment_values(
            self.db, AssignmentIn(role="senior_driller", warehouse_id="QLD", rig_ids=["q1", "q2"])
        )
        self.assertEqual(values["rig_ids"], ["q1", "q2"])
        self.assertIsNone(values["rig_id"])
        for role, ids in [
            ("driller", ["q1", "q2"]),
            ("senior_driller", ["q1", "n1"]),
            ("senior_driller", ["missing"]),
        ]:
            with self.assertRaises(HTTPException):
                await assignment_values(
                    self.db, AssignmentIn(role=role, warehouse_id="QLD", rig_ids=ids)
                )

    async def test_managers_have_no_personal_affiliation(self):
        for role in [
            "admin",
            "general_manager",
            "administrator_2",
            "senior_drilling_manager",
            "manager",
        ]:
            values = await assignment_values(
                self.db,
                AssignmentIn(role=role, warehouse_id="QLD", rig_ids=["q1"], department="SIS"),
            )
            self.assertEqual(values["rig_ids"], [])
            self.assertIsNone(values["rig_id"])
            self.assertIsNone(values["department"])
        self.assertEqual(
            account_assignment({"role": "admin", "rig_id": "q1", "department": "Legion"}),
            {"rig_ids": [], "rig_id": None, "department": None},
        )

    async def test_fitter_is_maintenance(self):
        values = await assignment_values(
            self.db, AssignmentIn(role="fitter", warehouse_id="QLD", rig_id="q1", department="SIS")
        )
        self.assertEqual(values["department"], "Maintenance")
        self.assertEqual(values["rig_ids"], [])
        options = await request_options(self.db, self.fitter, "QLD")
        self.assertEqual(options["rigs"], [])
        self.assertEqual(options["departments"], ["Maintenance"])

    async def test_regional_vs_global_options(self):
        self.assertEqual(len((await request_options(self.db, self.senior))["rigs"]), 3)
        self.assertEqual(len((await request_options(self.db, self.gm))["rigs"]), 4)
        with self.assertRaises(HTTPException):
            await request_options(self.db, self.senior, "NSW")
        self.assertTrue(can_view_rig(self.senior, self.rigs[2]))
        self.assertFalse(can_view_rig(self.senior, self.rigs[3]))
        self.assertEqual(len((await request_options(self.db, self.driller))["rigs"]), 2)

    async def test_recipient_permission_and_exclusive_target(self):
        base = {
            "warehouse_id": "QLD",
            "assignment_type": "rig",
            "rig_id": "q2",
            "rig_number": "",
            "department": None,
        }
        result = await resolve_recipient(self.db, self.driller, SimpleNamespace(**base))
        self.assertEqual(result["rig_number"], "Q2")
        for changes in [
            {"rig_id": "q3"},
            {"rig_id": "n1"},
            {"department": "SIS"},
            {"rig_id": "missing"},
        ]:
            with self.assertRaises(HTTPException):
                await resolve_recipient(
                    self.db, self.driller, SimpleNamespace(**{**base, **changes})
                )
        for department in ["Maintenance", "SIS", "Legion", "Other"]:
            body = SimpleNamespace(
                **{
                    **base,
                    "rig_id": None,
                    "assignment_type": "department",
                    "department": department,
                }
            )
            self.assertEqual(
                (await resolve_recipient(self.db, self.gm, body))["department"], department
            )
            with self.assertRaises(HTTPException):
                await resolve_recipient(self.db, self.driller, body)
            if department == "Maintenance":
                self.assertEqual(
                    (await resolve_recipient(self.db, self.fitter, body))["department"], department
                )
            else:
                with self.assertRaises(HTTPException):
                    await resolve_recipient(self.db, self.fitter, body)

    async def test_operational_roles_submit_on_behalf_of_rigs(self):
        import server
        import httpx
        actor = {}
        async def current_user():
            return actor
        await self.db.products.insert_one({"id":"behalf-product", "sku":"TEST", "name":"Test product", "unit":"ea"})
        await self.db.bins.insert_many([{"id":"behalf-" + wh, "code":"SEC1-L1-B01", "warehouse_id":wh, "active":True} for wh in ["QLD", "NSW"]])
        server.app.dependency_overrides[server.current_user] = current_user
        try:
            with patch.object(server, "db", self.db), patch.object(server, "audit", AsyncMock()), patch.object(server, "notify", AsyncMock()):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url="http://test") as client:
                    for role in ["admin", "general_manager", "senior_drilling_manager"]:
                        for wh in ["QLD", "NSW"]:
                            actor.clear()
                            actor.update({"id":role + wh, "name":"Submitting manager", "role":role, "warehouse_id":wh if role == "senior_drilling_manager" else None, "rig_ids":[]})
                            options = await client.get("/api/request-options", params={"warehouse_id":wh})
                            self.assertEqual(options.status_code, 200)
                            rig_id = "q3" if wh == "QLD" else "n1"
                            self.assertIn(rig_id, [rig["id"] for rig in options.json()["rigs"]])
                            for kind in ["take", "return"]:
                                payload = {"type":kind, "warehouse_id":wh, "assignment_type":"rig", "rig_id":rig_id, "driller_name":"Actual collector", "request_date":"2026-12-09", "items":[{"product_id":"behalf-product", "bin_id":"behalf-" + wh, "qty":1}], "client_ref":uuid.uuid4().hex}
                                result = await client.post("/api/requests", json=payload)
                                self.assertEqual(result.status_code, 200, result.text)
                                self.assertEqual(result.json()["rig_id"], rig_id)
                                self.assertEqual(result.json()["driller_name"], "Actual collector")
                                self.assertEqual(result.json()["submitted_by_id"], actor["id"])
                                self.assertEqual(result.json()["submitted_by"], "Submitting manager")
                                self.assertEqual(result.json()["status"], "pending")
                                self.assertEqual(result.json()["request_date"], "2026-12-09")
                                changed_date = await client.post("/api/requests", json={**payload, "request_date":"2026-12-10"})
                                self.assertEqual(changed_date.status_code, 409)
                                invalid_date = await client.post("/api/requests", json={**payload, "client_ref":uuid.uuid4().hex, "request_date":"2026-02-30"})
                                self.assertEqual(invalid_date.status_code, 422)
                    actor.update({"role":"senior_drilling_manager", "warehouse_id":"QLD"})
                    self.assertEqual((await client.get("/api/request-options?warehouse_id=NSW")).status_code, 403)
                    self.assertEqual((await client.post("/api/requests", json={**payload, "client_ref":uuid.uuid4().hex})).status_code, 403)
                    actor.update(self.driller)
                    self.assertEqual((await client.post("/api/requests", json={**payload, "warehouse_id":"QLD", "rig_id":"q3", "client_ref":uuid.uuid4().hex})).status_code, 403)
        finally:
            server.app.dependency_overrides.clear()

    async def test_api_take_return_history_and_approval(self):
        import server
        import httpx

        actor = dict(self.gm)

        async def current_user():
            return actor

        await self.db.products.insert_one({"id": "p", "sku": "PVC", "name": "PVC", "unit": "ea"})
        await self.db.bins.insert_one(
            {"id": "b", "code": "SEC4-L2-B06", "warehouse_id": "QLD", "active": True}
        )
        await self.db.stock.insert_one(
            {"product_id": "p", "bin_id": "b", "warehouse_id": "QLD", "qty": 10}
        )
        server.app.dependency_overrides[server.current_user] = current_user
        try:
            with patch.object(server, "db", self.db), patch.object(
                server, "audit", AsyncMock()
            ), patch.object(server, "notify", AsyncMock()), patch.object(
                server, "check_low_stock", AsyncMock()
            ), patch.object(
                server,
                "zoho_adjust",
                AsyncMock(return_value={"txn_id": "test", "mode": "internal"}),
            ):
                async with httpx.AsyncClient(
                    transport=httpx.ASGITransport(app=server.app), base_url="http://test"
                ) as client:
                    for kind in ["take", "return"]:
                        actor.clear()
                        actor.update(self.gm)
                        payload = {
                            "type": kind,
                            "warehouse_id": "QLD",
                            "assignment_type": "department",
                            "department": "Maintenance",
                            "driller_name": "GM",
                            "items": [{"product_id": "p", "bin_id": "b", "qty": 2}],
                            "client_ref": kind + "-test-ref",
                        }
                        response = await client.post("/api/requests", json=payload)
                        self.assertEqual(response.status_code, 200, response.text)
                        record = response.json()
                        self.assertEqual(record["department"], "Maintenance")
                        self.assertEqual(record["submitted_by_id"], "g")
                        self.assertEqual(record["rig_number"], "")
                        self.assertEqual(
                            (await client.post("/api/requests", json=payload)).json()["id"],
                            record["id"],
                        )
                        changed = await client.post(
                            "/api/requests", json={**payload, "department": "SIS"}
                        )
                        self.assertEqual(changed.status_code, 409)
                        actor.clear()
                        actor.update(self.fitter)
                        reused = await client.post("/api/requests", json=payload)
                        self.assertEqual(reused.status_code, 409)
                        actor.clear()
                        actor.update(
                            {
                                "id": "mm",
                                "name": "Maintenance Manager",
                                "role": "maintenance_manager",
                                "warehouse_id": "QLD",
                            }
                        )
                        approve = await client.post(
                            "/api/requests/" + record["id"] + "/approve", json={}
                        )
                        self.assertEqual(approve.status_code, 200, approve.text)
                    self.assertEqual(len((await client.get("/api/requests")).json()), 2)
                    options = (await client.get("/api/request-options?warehouse_id=QLD")).json()
                    self.assertEqual(options["departments"], ["Maintenance"])
                    self.assertEqual(options["rigs"], [])
                    self.assertEqual(
                        (await client.get("/api/requests?warehouse_id=NSW")).status_code, 403
                    )
                    self.assertEqual((await client.get("/api/users")).status_code, 403)
                    self.assertEqual((await client.get("/api/orders")).status_code, 403)
                    for identity, department, warehouse in [
                        ("other-department", "SIS", "QLD"),
                        ("other-state", "Maintenance", "NSW"),
                    ]:
                        await self.db.stock_requests.insert_one(
                            {
                                "id": identity,
                                "submitted_by_id": "g",
                                "warehouse_id": warehouse,
                                "department": department,
                                "status": "pending",
                                "type": "take",
                                "items": [],
                            }
                        )
                        self.assertEqual(
                            (await client.get("/api/requests/" + identity)).status_code, 403
                        )
                        for action in ["approve", "reject", "purchase"]:
                            response = await client.post(
                                "/api/requests/" + identity + "/" + action, json={}
                            )
                            self.assertEqual(response.status_code, 403, response.text)
                        self.assertEqual(
                            (await self.db.stock_requests.find_one({"id": identity}))["status"],
                            "pending",
                        )
                    self.assertEqual(len((await client.get("/api/requests")).json()), 2)
                    movements = await self.db.movements.find({}).to_list(10)
                    self.assertEqual(
                        [m["department"] for m in movements], ["Maintenance", "Maintenance"]
                    )
                    self.assertEqual([m["delta"] for m in movements], [-2, 2])
                    self.assertEqual((await self.db.stock.find_one({}))["qty"], 10)
                    actor.clear()
                    actor.update(self.senior)
                    bad = await client.post(
                        "/api/requests",
                        json={**payload, "warehouse_id": "NSW", "client_ref": "other-state"},
                    )
                    self.assertEqual(bad.status_code, 403)
                    actor.clear()
                    actor.update(self.fitter)
                    other = await client.get("/api/requests")
                    self.assertEqual(other.json(), [])
                    self.assertEqual(
                        (await client.get("/api/requests/" + record["id"])).status_code, 403
                    )
        finally:
            server.app.dependency_overrides.pop(server.current_user, None)

    async def test_maintenance_manager_affiliation_and_privileges(self):
        from account_policy import role_allowed, account_assignment

        manager = {"role": "maintenance_manager", "warehouse_id": "QLD", "rig_id": "q1"}
        self.assertFalse(role_allowed("maintenance_manager", ("manager", "admin")))
        self.assertTrue(role_allowed("maintenance_manager", ("maintenance_manager",)))
        self.assertFalse(can_view_rig(manager, self.rigs[0]))
        self.assertEqual(
            account_assignment(manager),
            {"rig_ids": [], "rig_id": None, "department": "Maintenance"},
        )
        assigned = await assignment_values(
            self.db, AssignmentIn(role="maintenance_manager", warehouse_id="QLD", rig_ids=["q1"])
        )
        self.assertEqual(assigned["department"], "Maintenance")
        self.assertEqual(assigned["rig_ids"], [])
        with self.assertRaises(HTTPException):
            await assignment_values(self.db, AssignmentIn(role="maintenance_manager"))

    async def test_return_to_new_bin_only_credits_that_destination_on_approval(self):
        import server
        import httpx
        async def current_user():return dict(self.gm)
        await self.db.products.insert_one({'id':'p','sku':'RETURN','name':'Return product','unit':'ea'})
        await self.db.bins.insert_many([{'id':key,'code':code,'warehouse_id':'QLD','active':True} for key,code in [('old','SEC4-L1-B05'),('new','SEC4-L2-B06')]])
        await self.db.stock.insert_one({'product_id':'p','bin_id':'old','warehouse_id':'QLD','qty':8})
        server.app.dependency_overrides[server.current_user]=current_user
        try:
            with patch.object(server,'db',self.db),patch.object(server,'audit',AsyncMock()),patch.object(server,'notify',AsyncMock()),patch.object(server,'check_low_stock',AsyncMock()),patch.object(server,'zoho_adjust',AsyncMock(return_value={'txn_id':'test','mode':'internal'})):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app),base_url='http://test') as client:
                    response=await client.post('/api/requests',json={'type':'return','warehouse_id':'QLD','assignment_type':'rig','rig_id':'q1','driller_name':'Returning crew','items':[{'product_id':'p','bin_id':'new','qty':3}],'client_ref':uuid.uuid4().hex})
                    self.assertEqual(response.status_code,200,response.text)
                    self.assertIsNone(await self.db.stock.find_one({'bin_id':'new'}))
                    approved=await client.post('/api/requests/'+response.json()['id']+'/approve',json={})
                    self.assertEqual(approved.status_code,200,approved.text)
            self.assertEqual((await self.db.stock.find_one({'bin_id':'new'}))['qty'],3)
            self.assertEqual((await self.db.stock.find_one({'bin_id':'old'}))['qty'],8)
            movement=await self.db.movements.find_one({'product_id':'p','bin_id':'new'})
            self.assertEqual(movement['bin_code'],'SEC4-L2-B06')
            self.assertEqual(movement['delta'],3)
        finally:server.app.dependency_overrides.clear()
