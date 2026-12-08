"""Recipient-scoped notification listing and per-user read receipts."""
from fastapi import Depends, HTTPException


def register_notification_routes(api, db, current_user, recipient_filter):
    @api.get("/notifications")
    async def listing(user=Depends(current_user)):
        docs = await db.notifications.find(recipient_filter(user), {"_id": 0}).sort("at", -1).to_list(200)
        for doc in docs:
            doc["read"] = user["id"] in doc.pop("read_by", [])
        return docs

    @api.get("/notifications/unread-count")
    async def unread(user=Depends(current_user)):
        return {"count": await db.notifications.count_documents({**recipient_filter(user), "read_by": {"$ne": user["id"]}})}

    @api.post("/notifications/read-all")
    async def read_all(user=Depends(current_user)):
        await db.notifications.update_many(recipient_filter(user), {"$addToSet": {"read_by": user["id"]}})
        return {"ok": True}

    @api.post("/notifications/{notification_id}/read")
    async def read_one(notification_id: str, user=Depends(current_user)):
        result = await db.notifications.update_one({**recipient_filter(user), "id": notification_id}, {"$addToSet": {"read_by": user["id"]}})
        if not result.matched_count:
            raise HTTPException(404, "Notification not found")
        return {"ok": True}
