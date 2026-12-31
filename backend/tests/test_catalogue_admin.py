from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import AsyncMock
from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.testclient import TestClient
from catalogue_admin import enforce_policy, register_catalogue_admin


class AdminTest(TestCase):
    def setUp(self):
        api = APIRouter(prefix="/api")
        self.db = {"tools": AsyncMock()}
        self.audit = AsyncMock()
        register_catalogue_admin(api, self.db, lambda role: lambda: {"role":role}, self.audit, lambda:"today")
        app = FastAPI()
        app.include_router(api)
        self.client = TestClient(app)

    def test_denied_action(self):
        request = SimpleNamespace(method="POST", scope={"route": SimpleNamespace(path="/api/tools")})
        user = {"role":"manager", "access_policy":{"denied":["POST /api/tools"]}}
        with self.assertRaises(HTTPException) as caught:
            enforce_policy(request, user)
        self.assertEqual(caught.exception.status_code, 403)
        request.method = "GET"
        enforce_policy(request, user)

    def test_archive_restore(self):
        tools = self.db["tools"]
        tools.find_one.side_effect = [{"code":"T1"}, None]
        tools.update_one.return_value = SimpleNamespace(modified_count=1)
        result = self.client.post("/api/admin/archive/tool/1",json={"confirm":True,"deleted_at":"yesterday"})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(tools.update_one.call_args.args[0], {"archived":True,"converted_at":None,"id":"1","deleted_at":"yesterday"})
        self.audit.assert_awaited_once()

    def test_conflict(self):
        tools = self.db["tools"]
        tools.find_one.side_effect = [{"code":"T1"},{"code":"T1"}]
        result = self.client.post("/api/admin/archive/tool/1",json={"confirm":True,"deleted_at":"yesterday"})
        self.assertEqual(result.status_code,409)
        tools.update_one.assert_not_awaited()

    def test_replaced_product_review_only(self):
        self.db["products"] = AsyncMock()
        self.db["products"].find_one.return_value = {"replacement_sku":"ABC"}
        response = self.client.post("/api/admin/archive/product/1",json={"confirm":True,"deleted_at":"yesterday"})
        self.assertEqual(response.status_code,409)
        self.db["products"].update_one.assert_not_awaited()

    def test_policy_through_authenticated_route(self):
        from fastapi import Request, Depends
        class Store:
            users = AsyncMock()
        store = Store()
        store.users.find_one_and_update.return_value = {}
        api = APIRouter(prefix="/api")
        actor = {"role":"manager"}
        async def current_user(request: Request):
            enforce_policy(request, actor)
            return actor
        @api.post("/tools/{tid}")
        async def edit(tid: str, user=Depends(current_user)):
            return {"ok": True}
        register_catalogue_admin(api, store, lambda role: lambda: {"role":role}, self.audit, lambda:"today")
        app = FastAPI()
        app.include_router(api)
        client = TestClient(app)
        self.assertEqual(client.post("/api/tools/1").status_code, 200)
        response = client.put("/api/admin/access/u", json={"name":"Viewer", "denied":["POST /api/tools/{tid}"]})
        self.assertEqual(response.status_code, 200)
        actor["access_policy"] = response.json()
        self.assertEqual(client.post("/api/tools/2").status_code, 403)

    def test_missing_user(self):
        class Store:
            users = AsyncMock()
        store = Store()
        store.users.find_one_and_update.return_value = None
        api = APIRouter(prefix="/api")
        register_catalogue_admin(api, store, lambda role: lambda: {"role":role}, self.audit, lambda:"today")
        app = FastAPI()
        app.include_router(api)
        response = TestClient(app).put("/api/admin/access/u", json={"denied":[]})
        self.assertEqual(response.status_code,404)
        self.audit.assert_not_awaited()
