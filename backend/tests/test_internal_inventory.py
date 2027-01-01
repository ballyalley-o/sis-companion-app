"""Isolated internal-inventory tests; no real database, stock or external API."""
import io
import os
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from openpyxl import load_workbook
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient
from internal_inventory import register_inventory_routes
from inventory_workbook import build_workbook
from account_policy import role_allowed
from test_account_api import Collection

AT = "2026-12-02T12:00:00+00:00"

class InternalTest(unittest.TestCase):
    def setUp(self):
        linked = patch('internal_inventory.EquipmentHandover.list', new=AsyncMock(return_value={'items': [], 'total': 0}))
        recent = patch('internal_inventory.latest_loans', new=AsyncMock(return_value={}))
        linked.start()
        recent.start()
        self.addCleanup(linked.stop)
        self.addCleanup(recent.stop)
        self.user = {"id": "u", "name": "Staff", "role": "manager", "warehouse_id": "QLD"}
        self.db = SimpleNamespace(**{key: Collection() for key in ("products", "bins", "stock", "movements", "equipment", "equipment_loans")})
        self.db.products.rows = [{"id": "p", "sku": "SKU", "name": "Product", "unit": "ea", "reorder_level": 1}]
        self.db.bins.rows = [{"id": "b", "code": "SEC1-L1-B1", "warehouse_id": "QLD", "active": True}]
        self.db.stock.rows = [{"id": "s", "product_id": "p", "bin_id": "b", "warehouse_id": "QLD", "qty": 5}]
        self.audit = AsyncMock()
        app = FastAPI()
        router = APIRouter(prefix="/api")
        async def current_user(): return self.user
        def roles(*allowed):
            async def check(user=Depends(current_user)):
                if not role_allowed(user["role"], allowed): raise HTTPException(403)
                return user
            return check
        def scope(user, wh):
            if user["role"] == "manager":
                if wh and wh != user["warehouse_id"]: raise HTTPException(403)
                return user["warehouse_id"]
            return wh
        def ensure(user, wh): scope(user, wh)
        register_inventory_routes(router, self.db, current_user, roles, scope, ensure, self.audit, lambda: AT, lambda: "new-id")
        app.include_router(router)
        self.client = TestClient(app)
    def stock(self, **change):
        return self.client.put('/api/products/p/stock', json={"warehouse_id": "QLD", "bin_id": "b", "expected_quantity": 5, "quantity": 8, "reason": "Physical count", **change})
    def test_separate_printable_exports(self):
        self.db.rigs = Collection()
        self.db.tools = Collection([dict(id="t", name="Jack", code="T1", unit="ea")])
        self.db.tool_stock = Collection([
            dict(tool_id="t", warehouse_id="QLD", bin_id="b", qty=4),
            dict(tool_id="t", warehouse_id="NSW", bin_id="x", qty=7),
        ])
        for kind, sheets in {
            "tool": ["Tool", "Tool by bin", "Tool by rig"],
            "stock": ["Stock", "Product", "Stock Movement"],
            "equipment": ["SIS Equipment Register", "SIS Equipment Loan Tracker", "SIS Equipment Handover Log", "SIS Equipment Links"],
        }.items():
            response = self.client.get("/api/export/workbook?kind=" + kind)
            self.assertEqual(response.status_code, 200)
            book = load_workbook(io.BytesIO(response.content))
            self.assertEqual(book.sheetnames, sheets)
            self.assertTrue(all(sheet.page_setup.fitToWidth == 1 for sheet in book))
            if kind == "tool":
                self.assertEqual(book["Tool by bin"].max_row, 2)
                self.assertEqual(book["Tool by bin"]["E2"].value, 4)

    def test_stock_correction_preserves_bin_and_records_delta(self):
        self.assertEqual(self.stock().status_code, 200)
        self.assertEqual(self.db.stock.rows[0]["qty"], 8)
        self.assertEqual(self.db.movements.rows[0]["delta"], 3)
        self.assertEqual(self.db.movements.rows[0]["bin_code"], "SEC1-L1-B1")
        self.assertEqual(self.stock().status_code, 409)
        self.assertEqual(len(self.db.movements.rows), 1)
    def test_stock_correction_cannot_reduce_below_reserved_quantity(self):
        self.db.stock.rows[0]["transfer_reserved"] = 4
        self.assertEqual(self.stock(quantity=3).status_code,409)
        self.assertEqual(self.db.stock.rows[0]["qty"],5)
        self.assertEqual(len(self.db.movements.rows),0)
        self.assertEqual(self.stock(quantity=8).status_code,200)

    def test_insufficient_access_and_wrong_bin(self):
        self.assertEqual(self.stock(warehouse_id="NSW").status_code, 403)
        self.assertEqual(self.stock(bin_id="missing").status_code, 400)
        self.user["role"] = "driller"
        self.assertEqual(self.stock().status_code, 403)
        self.assertEqual(self.client.get('/api/export/workbook').status_code, 403)
    def test_validation_and_no_change(self):
        self.assertEqual(self.stock(quantity=-1).status_code, 422)
        self.assertEqual(self.stock(reason=" ").status_code, 422)
        self.assertEqual(self.stock(quantity=5).status_code, 200)
        self.assertEqual(len(self.db.movements.rows), 0)
    def test_edit_metadata_not_quantities(self):
        self.assertEqual(self.client.patch('/api/products/p', json={"name": "New", "unit": "box", "reorder_level": 2}).status_code, 200)
        self.assertEqual(self.db.products.rows[0]["name"], "New")
        self.assertEqual(self.db.stock.rows[0]["qty"], 5)
        self.assertEqual(self.client.patch('/api/products/p', json={"name": "  ", "unit": "ea", "reorder_level": 1}).status_code, 422)
    def test_scoped_download(self):
        self.db.equipment.rows = [{"id": "e", "code": "KIT1", "name": "Kit", "warehouse_id": "QLD", "status": "available"}, {"id": "other", "code": "KIT2", "name": "Other", "warehouse_id": "NSW"}]
        response = self.client.get('/api/export/workbook')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers['cache-control'], 'no-store')
        book = load_workbook(io.BytesIO(response.content))
        self.assertEqual(book['SIS Equipment Register'].max_row, 2)
        self.assertEqual(book['SIS Equipment Register']['A2'].value, 'KIT1')
        self.assertEqual(len(book['SIS Equipment Register'].tables), 1)
        self.assertEqual(self.client.get('/api/export/workbook?warehouse_id=NSW').status_code, 403)
    def test_export_accepts_unknown_collection_dates(self):
        self.db.equipment_loans.rows = [
            {'id': 'import1', 'equipment_id': 'e', 'warehouse_id': 'QLD', 'checkout_at': None, 'confirmed_at': '2026-11-07', 'status': 'out'},
            {'id': 'import2', 'equipment_id': 'e', 'warehouse_id': 'QLD', 'checkout_at': None, 'confirmed_at': '2026-11-10', 'status': 'out'},
        ]
        self.assertEqual(self.client.get('/api/export/workbook').status_code, 200)

    def test_workbook_overdue_history_and_formula_safety(self):
        eq = [{"id": "e", "code": "=CMD()", "name": "Satellite kit", "warehouse_id": "QLD", "status": "checked_out", "current_loan_id": "l"}]
        loan = [{"id": "l", "equipment_id": "e", "status": "out", "checkout_at": "2026-11-01", "due_at": "2026-11-02", "driller_name": "Person", "collector_signature": [[1, 2]], "checkout_photos": ["private/path.jpg"]}]
        book = load_workbook(io.BytesIO(build_workbook(eq, loan, [], [], [], [], AT)))
        self.assertEqual(book['SIS Equipment Register']['A2'].data_type, 's')
        self.assertEqual(book['SIS Equipment Loan Tracker']['B2'].value, 'Overdue')
        self.assertEqual(book['SIS Equipment Handover Log'].max_column, 15)
        self.assertEqual(book['SIS Equipment Handover Log']['N2'].value, 'private/path.jpg')
    def test_attachment_migration(self):
        pod = dict(id="p", code="POD", name="Pod", warehouse_id="QLD", status="checked_out",
                   current_loan_id="loan", attached_to=dict(id="u", code="LGN137", removable=True))
        loan = dict(id="loan", equipment_id="p", status="out", rig_number="R11", driller_name="Tester")
        book = load_workbook(io.BytesIO(build_workbook([pod], [loan], [], [], [], [], AT,
                                                     trackers=[], handovers=[], kind="equipment")))
        self.assertEqual(list(book["SIS Equipment Links"].values)[1][3:9],
                         ("LGN137", "u", "Until return", "Attached", "R11", "Tester"))

    def test_return_creates_second_event(self):
        loan = [{"id": "l", "equipment_id": "e", "checkout_at": "2026-11-01", "return_at": "2026-11-03", "status": "returned"}]
        book = load_workbook(io.BytesIO(build_workbook([], loan, [], [], [], [], AT)))
        self.assertEqual(book['SIS Equipment Handover Log'].max_row, 3)
        self.assertEqual(book['SIS Equipment Handover Log']['C3'].value, 'Return')

if __name__ == '__main__': unittest.main()
