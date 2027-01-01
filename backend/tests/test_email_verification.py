import unittest
from unittest.mock import AsyncMock, patch
from fastapi import HTTPException
from email_verification import verify, requests


class VerificationTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.user = dict(id="a", email="a@example.org", verification_required=True)
        self.users = AsyncMock()
        self.users.update_one.return_value.modified_count = 1

    async def invoke(self, code=None, status=403):
        with self.assertRaises(HTTPException) as caught:
            await verify(self.users, self.user, code, "test")
        self.assertEqual(caught.exception.status_code, status)

    @patch("email_verification.configured", return_value=True)
    @patch("email_verification.deliver")
    async def test_code_and_resend(self, deliver, configured):
        await self.invoke()
        code = deliver.call_args.args[1]
        challenge = self.users.update_one.call_args.args[1]["$set"]["verification"]
        self.assertEqual(challenge["expires"] - challenge["sent"], 600)
        self.assertEqual(challenge["remaining"], 5)
        self.users.update_one.return_value.modified_count = 0
        await self.invoke()
        deliver.assert_called_once()
        self.users.find_one_and_update.return_value = {"verification": challenge}
        await self.invoke("000000" if code != "000000" else "000001", 422)
        self.assertTrue(self.user["verification_required"])
        self.users.update_one.return_value.modified_count = 1
        await verify(self.users, self.user, code, "test")
        self.assertNotIn("verification_required", self.user)
        await verify(self.users, self.user, None, "test")
        deliver.assert_called_once()

    @patch("email_verification.configured", return_value=True)
    @patch("email_verification.deliver", side_effect=requests.RequestException)
    async def test_failed_send(self, *_):
        await self.invoke(status=503)
        self.assertIn("$unset", self.users.update_one.call_args.args[1])
        self.assertTrue(self.user["verification_required"])
