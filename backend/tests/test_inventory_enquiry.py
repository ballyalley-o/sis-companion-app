"""Warehouse availability stays independent of optional rig balances."""
import hashlib
import unittest
from types import SimpleNamespace
from unittest.mock import Mock

from inventory_enquiry import inventory_enquiry
from test_account_api import Collection, Cursor


class InventoryEnquiryTest(unittest.IsolatedAsyncioTestCase):
    async def test_rig_scope_and_independent_dates(self):
        db = SimpleNamespace(**{name: Collection() for name in (
            "rigs", "bins", "tools", "tool_stock", "products", "stock", "trips",
            "rig_consumable_opening", "equipment", "equipment_loans",
        )})
        db.rigs.rows = [dict(id=rig, number=rig, warehouse_id="QLD") for rig in ("R11", "R18", "R21")]
        db.bins.rows = [dict(id="bin", code="GPC07", warehouse_id="QLD", active=True)]
        db.tools.rows = [dict(id="t", name="Jack", code="T12")]
        db.tool_stock.rows = [dict(tool_id="t", warehouse_id="QLD", bin_id="bin", qty=5,
                                   transfer_reserved=1, rig_tool_holdings={
                                       hashlib.sha256(rig["id"].encode()).hexdigest(): 2 for rig in db.rigs.rows
                                   })]
        db.tool_movements = Mock()
        db.tool_movements.aggregate.return_value = Cursor([
            {"_id": {"item": "t", "rig": "R11"}, "at": "2026-12-01"},
            {"_id": {"item": "t", "rig": "R18"}, "at": "2026-12-20"},
        ])
        db.equipment.rows = [dict(id="e", warehouse_id="QLD", code="E1", name="Kit",
                                  allocation={"kind": "rig", "label": "R18"}, status="available")]
        args = (db, {"role": "admin"}, "QLD", lambda: "2026-12-28", ["approved"])
        warehouse = await inventory_enquiry(*args)
        db.tool_movements.aggregate.assert_not_called()
        tool, = warehouse["rows"]
        self.assertEqual((tool["available"], tool["allocated"], tool["total"]), (4, 1, 5))
        self.assertEqual(tool["holders"], [])

        combined = await inventory_enquiry(*args, include_rigs=True)
        tool, kit = combined["rows"]
        self.assertEqual((tool["available"], tool["allocated"], tool["total"]), (4, 7, 11))
        self.assertEqual({h["rig"]: h["last_movement"] for h in tool["holders"]},
                         {"R11": "2026-12-01", "R18": "2026-12-20", "R21": None})
        self.assertEqual(kit["status"], "Allocated")
        self.assertIsNone(kit["rig_event"]["at"])
