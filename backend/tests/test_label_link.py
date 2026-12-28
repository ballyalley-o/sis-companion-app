import unittest
from unittest.mock import AsyncMock, Mock
from fastapi import HTTPException
from pymongo.errors import BulkWriteError

import label_link


class LabelTest(unittest.IsolatedAsyncioTestCase):
    async def test_concurrent_print_keeps_winning_token(self):
        db = Mock()
        db.label_links.find.return_value.to_list = AsyncMock(side_effect=[
            [], [{"_id": "equipment:abc", "token": "AbC_1-23"}],
        ])
        db.label_links.insert_many = AsyncMock(side_effect=BulkWriteError({"writeErrors": [{"code": 11000}]}))
        urls = await label_link.links(db, "https://example.org", "equipment", ["abc", "abc"])
        self.assertEqual(urls, {"abc": "https://example.org/q/AbC_1-23"})
        db.label_links.insert_many.assert_awaited_once()

    async def test_invalid_token_and_warehouse_access(self):
        db = Mock()
        with self.assertRaises(HTTPException) as error:
            await label_link.resolve(db, "invalid", {}, None, None)
        self.assertEqual(error.exception.status_code, 404)
        db.label_links.find_one = AsyncMock(return_value={"kind": "bin", "record_id": "old"})
        resolve_bin = AsyncMock(return_value={"active": True, "id": "new", "warehouse_id": "NSW", "code": "B1"})
        guard = Mock(side_effect=HTTPException(403))
        with self.assertRaises(HTTPException) as error:
            await label_link.resolve(db, "AbC_1-23", {}, guard, resolve_bin)
        self.assertEqual(error.exception.status_code, 403)
        guard.assert_called_once_with({}, "NSW")
