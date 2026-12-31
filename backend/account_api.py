from warehouse import WarehouseId, WAREHOUSE_IDS
"""User self-service, rig account dashboards, and operational pallet records."""
import re
from rig_identity import rig_numbers
from search_terms import SearchTerms
from domain.storage.service import StorageService
from domain.storage.schema import StorageCreate, StorageMove
from typing import Literal, Optional
import bcrypt
from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field, field_validator, ConfigDict
from pymongo.errors import DuplicateKeyError
from account_policy import REGIONAL_ROLES, USER_ROLES, STATE_ROLES, RIG_ROLES, Role, assigned_rig_ids, can_view_rig
from account_assignment import assignment_values

NOPROJ = {"_id": 0}


class EquipmentColumns(BaseModel):
    model_config = ConfigDict(extra="forbid")
    hidden: list[Literal["allocation_label", "serial_number", "identifier", "warehouse_id",
                         "maintenance_status", "next_due", "loan_status", "accessories"]] = Field(max_length=8)


class ProfileIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=100)
    photo_path: Optional[str] = Field(default=None, max_length=500)

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, value):
        if not value.strip():
            raise ValueError("Enter a name")
        return value.strip()


class PasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=72)
    new_password: str = Field(min_length=12, max_length=72)

    @field_validator("current_password", "new_password")
    @classmethod
    def byte_limit(cls, value):
        if len(value.encode()) > 72:
            raise ValueError("Password must be at most 72 UTF-8 bytes")
        return value


class EmailIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=254)
    current_password: str = Field(min_length=1, max_length=72)

    @field_validator("email")
    @classmethod
    def email_address(cls, value):
        value = value.strip().lower()
        if not re.fullmatch(r"[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}", value) or ".." in value or value.startswith(".") or ".@" in value:
            raise ValueError("Enter a valid email address")
        return value

    @field_validator("current_password")
    @classmethod
    def password_bytes(cls, value):
        if len(value.encode()) > 72:
            raise ValueError("Password must be at most 72 UTF-8 bytes")
        return value


class AssignmentIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rig_id: Optional[str] = None
    rig_ids: Optional[list[str]] = Field(default=None, max_length=200)
    department: Optional[Literal["Maintenance", "SIS", "Legion", "Other"]] = None
    warehouse_id: Optional[WarehouseId] = None
    role: Role
    active: Optional[bool] = None


class RigProfileIn(BaseModel):
    classification: Literal["sonic", "geotechnical", "geoprobe"] | None = None
    nicknames: SearchTerms | None = None
    current_location: str = Field(default="", max_length=300)
    senior_driller_id: Optional[str] = None
    warehouse_id: WarehouseId
    base_area: str = Field(default="", max_length=200)
    supervisor_id: Optional[str] = None


class RigTransferIn(BaseModel):
    from_warehouse: WarehouseId
    to_warehouse: WarehouseId
    reason: str = Field(min_length=1, max_length=500)


class PalletIn(BaseModel):
    reference: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=1000)
    bin_id: str

    @field_validator("reference")
    @classmethod
    def reference_not_blank(cls, value):
        if not value.strip():
            raise ValueError("Enter a pallet reference")
        return value.strip().upper()


class PalletMoveIn(BaseModel):
    status: Literal["stored", "released"]
    bin_id: Optional[str] = None


def register_account_routes(api, db, current_user, roles, public_user, audit, make_token, iso, nid):
    storage = StorageService(db, lambda user, warehouse: None, audit, iso)
    async def rig_for(rig_id, user):
        rig = await db.rigs.find_one({"id": rig_id}, NOPROJ)
        if not rig:
            raise HTTPException(404, "Rig not found")
        if not can_view_rig(user, rig):
            raise HTTPException(403, "This rig is outside your account access")
        return rig

    async def supervisor_for(rig):
        if not rig.get("supervisor_id"):
            return None
        return await db.users.find_one({"id": rig["supervisor_id"], "active": True}, {"_id": 0, "id": 1, "name": 1, "role": 1, "warehouse_id": 1})

    @api.get("/account")
    async def account(user=Depends(current_user)):
        rigs = await db.rigs.find({"id": {"$in": assigned_rig_ids(user)}, "warehouse_id": user.get("warehouse_id")}, NOPROJ).sort("number", 1).to_list(200)
        if user["role"] == "senior_drilling_manager":
            rigs = await db.rigs.find({"warehouse_id": user.get("warehouse_id") or "unassigned"}, NOPROJ).sort("number", 1).to_list(200)
        supervisor_ids = list({rig["supervisor_id"] for rig in rigs if rig.get("supervisor_id")})
        supervisors = await db.users.find({"id": {"$in": supervisor_ids}, "active": True}, {"_id": 0, "id": 1, "name": 1, "role": 1, "warehouse_id": 1}).to_list(200)
        by_id = {supervisor["id"]: supervisor for supervisor in supervisors}
        rigs = [{**rig, "supervisor": by_id.get(rig.get("supervisor_id"))} for rig in rigs]
        rig = rigs[0] if len(rigs) == 1 else None
        return {"user": public_user(user), "rig": rig, "rigs": rigs, "supervisor": await supervisor_for(rig) if rig else None}


    @api.get("/account/equipment-columns")
    async def equipment_columns(user=Depends(current_user)):
        return {"hidden": user.get("hidden_equipment_columns")}

    @api.put("/account/equipment-columns")
    async def save_equipment_columns(body: EquipmentColumns, user=Depends(current_user)):
        hidden = sorted(set(body.hidden))
        await db.users.update_one({"id": user["id"]}, {"$set": {"hidden_equipment_columns": hidden}})
        return {"hidden": hidden}

    @api.patch("/account")
    async def update_profile(body: ProfileIn, user=Depends(current_user)):
        if body.photo_path and not await db.files.find_one({"storage_path": body.photo_path, "owner_id": user["id"], "is_deleted": False, "content_type": {"$in": ["image/jpeg", "image/png", "image/webp"]}}):
            raise HTTPException(403, "Choose a photo uploaded by your account")
        await db.users.update_one({"id": user["id"]}, {"$set": body.model_dump(exclude_unset=True)})
        await audit(user, "account.profile", "user", user["id"], {})
        return public_user(await db.users.find_one({"id": user["id"]}, NOPROJ))

    @api.post("/account/password")
    async def change_password(body: PasswordIn, user=Depends(current_user)):
        old_hash = user.get("password_hash")
        if not old_hash or not bcrypt.checkpw(body.current_password.encode(), old_hash.encode()):
            raise HTTPException(400, "Current password is incorrect or password sign-in is not configured")
        if body.current_password == body.new_password:
            raise HTTPException(422, "Choose a different password")
        result = await db.users.update_one({"id": user["id"], "password_hash": old_hash}, {"$set": {"password_hash": bcrypt.hashpw(body.new_password.encode(), bcrypt.gensalt()).decode()}, "$inc": {"token_version": 1}})
        if not result.modified_count:
            raise HTTPException(409, "Account changed; sign in again before retrying")
        fresh = await db.users.find_one({"id": user["id"]}, NOPROJ)
        await audit(user, "account.password", "user", user["id"], {})
        return {"access_token": make_token(fresh), "user": public_user(fresh)}

    @api.post("/account/email")
    async def change_email(body: EmailIn, user=Depends(roles("admin"))):
        old_hash = user.get("password_hash")
        if not old_hash or not bcrypt.checkpw(body.current_password.encode(), old_hash.encode()):
            raise HTTPException(400, "Current password is incorrect or password sign-in is not configured")
        if body.email == user.get("email"):
            raise HTTPException(422, "Enter a different email address")
        try:
            result = await db.users.update_one({"id": user["id"], "role": "admin", "active": True, "email": user["email"], "password_hash": old_hash}, {"$set": {"email": body.email}, "$inc": {"token_version": 1}})
        except DuplicateKeyError:
            raise HTTPException(409, "That email address is already in use")
        if not result.modified_count:
            raise HTTPException(409, "Account changed; sign in again before retrying")
        fresh = await db.users.find_one({"id": user["id"]}, NOPROJ)
        await audit(user, "account.email", "user", user["id"], {"previous_email": user["email"], "email": body.email})
        return {"access_token": make_token(fresh), "user": public_user(fresh)}

    @api.patch("/users/{uid}/assignment")
    async def assignment(uid: str, body: AssignmentIn, user=Depends(roles("admin"))):
        target = await db.users.find_one({"id": uid}, NOPROJ)
        if not target:
            raise HTTPException(404, "User not found")
        if uid == user["id"] and (body.role != "admin" or body.active is False):
            raise HTTPException(409, "Another administrator must change your own admin role")
        values = await assignment_values(db, body)
        manages = await db.rigs.find({"supervisor_id": uid}, NOPROJ).to_list(200)
        if manages and (body.role != "senior_drilling_manager" or any(r.get("warehouse_id") != body.warehouse_id for r in manages)):
            raise HTTPException(409, "Reassign this user's supervised rigs before changing their role or region")
        if body.active is not None:
            values["active"] = body.active
        await db.users.update_one({"id": uid}, {"$set": values, "$inc": {"token_version": 1}})
        await audit(user, "user.assignment", "user", uid, values)
        fresh = await db.users.find_one({"id": uid}, NOPROJ)
        result = public_user(fresh)
        if uid == user["id"]:
            result["access_token"] = make_token(fresh)
        return result

    @api.get("/rig-accounts")
    async def rig_accounts(user=Depends(current_user)):
        if user["role"] not in USER_ROLES or (user["role"] in STATE_ROLES and user.get("warehouse_id") not in WAREHOUSE_IDS):
            raise HTTPException(403, "Valid account and warehouse assignment required")
        query = {}
        if user["role"] in (*RIG_ROLES, "fitter", "maintenance_manager"):
            query = {"id": {"$in": assigned_rig_ids(user)}, "warehouse_id": user.get("warehouse_id")}
        elif user["role"] in REGIONAL_ROLES:
            query = {"warehouse_id": user.get("warehouse_id")}
        return await db.rigs.find(query, NOPROJ).sort("number", 1).to_list(200)

    @api.patch("/rig-accounts/{rig_id}")
    async def rig_profile(rig_id: str, body: RigProfileIn, user=Depends(roles("manager", "admin"))):
        rig = await db.rigs.find_one({"id": rig_id}, NOPROJ)
        if not rig:
            raise HTTPException(404, "Rig not found")
        # Existing unassigned rigs can be configured only by an administrator or GM.
        if user["role"] in REGIONAL_ROLES and (rig.get("warehouse_id") != user.get("warehouse_id") or body.warehouse_id != user.get("warehouse_id")):
            raise HTTPException(403, "Rig is outside your warehouse")
        if rig.get("warehouse_id") and rig["warehouse_id"] != body.warehouse_id:
            raise HTTPException(409, "Cross-warehouse rig transfers require a separate reviewed migration")
        if body.supervisor_id:
            supervisor = await db.users.find_one({"id": body.supervisor_id, "role": "senior_drilling_manager", "active": True, "warehouse_id": body.warehouse_id}, NOPROJ)
            if not supervisor:
                raise HTTPException(422, "Select an active Senior Drilling Manager in this warehouse")
        if body.senior_driller_id:
            senior = await db.users.find_one({"id": body.senior_driller_id, "role": "senior_driller", "active": True, "warehouse_id": body.warehouse_id}, NOPROJ)
            if not senior or rig_id not in assigned_rig_ids(senior):
                raise HTTPException(422, "Choose an active senior driller assigned to this rig")
        changes = body.model_dump(exclude_unset=True)
        if "nicknames" in changes and changes["nicknames"] is None:
            changes.pop("nicknames")
        changes["updated_at"] = iso()
        if "current_location" in body.model_fields_set and body.current_location.strip() != rig.get("current_location", ""):
            changes["location_updated_at"] = iso()
        result = await db.rigs.update_one(
            {"id": rig_id, "warehouse_id": rig.get("warehouse_id"), "updated_at": rig.get("updated_at")},
            {"$set": changes},
        )
        if not result.matched_count:
            raise HTTPException(409, "Rig changed. Refresh and try again.")
        await audit(user, "rig.profile", "rig", rig_id, body.model_dump())
        return await db.rigs.find_one({"id": rig_id}, NOPROJ)

    @api.post("/rig-accounts/{rig_id}/transfer")
    async def transfer_rig(rig_id: str, body: RigTransferIn, user=Depends(roles("admin"))):
        rig = await rig_for(rig_id, user)
        source = rig.get("warehouse_id")
        if source != body.from_warehouse:
            raise HTTPException(409, "Rig home warehouse changed. Refresh and review the transfer again.")
        if source == body.to_warehouse or not body.reason.strip():
            raise HTTPException(422, "Choose a different home warehouse and enter a reason")
        _, aliases = await rig_history_aliases(rig)
        event = {
            "id": nid(), "at": iso(), "action": "rig.warehouse_transfer",
            "user_name": user["name"], "user_id": user["id"], "from_warehouse": source,
            "to_warehouse": body.to_warehouse, "reason": body.reason.strip(), "aliases": aliases,
        }
        result = await db.rigs.update_one(
            {"id": rig_id, "warehouse_id": source, "updated_at": rig.get("updated_at")},
            {"$set": {
                "warehouse_id": body.to_warehouse, "updated_at": event["at"],
                "supervisor_id": None, "senior_driller_id": None,
                "warehouse_transfers": [*rig.get("warehouse_transfers", []), event],
            }},
        )
        if not result.modified_count:
            raise HTTPException(409, "Rig changed. Refresh and review the transfer again.")
        return await db.rigs.find_one({"id": rig_id}, NOPROJ)

    @api.get("/rig-supervisors")
    async def rig_supervisors(user=Depends(roles("manager", "admin"))):
        query = {"role": "senior_drilling_manager", "active": True}
        if user["role"] in REGIONAL_ROLES:
            query["warehouse_id"] = user.get("warehouse_id")
        return await db.users.find(query, {"_id": 0, "id": 1, "name": 1, "warehouse_id": 1}).sort("name", 1).to_list(200)

    async def rig_history_aliases(rig):
        linked = await db.equipment.find_one({"rig_id": rig["id"]}, {"identifier": 1, "legion_id": 1})
        numbers = rig_numbers(rig, linked or {})
        others = await db.rigs.find({"warehouse_id": rig.get("warehouse_id")}, NOPROJ).to_list(1000)
        claimed = {value.casefold() for other in others if other["id"] != rig["id"] for value in rig_numbers(other, {})}
        legacy = [value for value in numbers if value.casefold() not in claimed]
        return numbers, legacy

    @api.get("/rig-accounts/{rig_id}")
    async def rig_account(rig_id: str, user=Depends(current_user)):
        rig = await rig_for(rig_id, user)
        numbers, legacy = await rig_history_aliases(rig)
        transfers = rig.get("warehouse_transfers", [])
        current = rig.get("warehouse_id")
        warehouses = list(dict.fromkeys([current, *(entry["from_warehouse"] for entry in transfers)]))

        def history_query(date_field):
            return {"$or": [
                {"warehouse_id": {"$in": warehouses}, "rig_id": rig_id},
                {"warehouse_id": current, "rig_id": {"$in": [None, ""]}, "rig_number": {"$in": legacy}},
                *({"warehouse_id": entry["from_warehouse"], "rig_id": {"$in": [None, ""]},
                   "rig_number": {"$in": entry["aliases"]}, date_field: {"$lte": entry["at"]}}
                  for entry in transfers if entry["aliases"]),
            ]}

        trips = await db.trips.find(history_query("start_date"), {"_id": 0, "id": 1, "number": 1, "site": 1, "start_date": 1, "end_date": 1, "status": 1, "driller_id": 1}).sort("start_date", -1).to_list(100)
        upcoming = await db.trips.find({**history_query("start_date"), "end_date": {"$gte": iso()[:10]}, "status": {"$nin": ["cancelled", "rejected"]}}, {"_id": 0, "id": 1, "number": 1, "site": 1, "start_date": 1, "end_date": 1, "status": 1, "driller_id": 1}).sort("start_date", 1).to_list(100)
        loan_fields = {"_id": 0, "id": 1, "equipment_id": 1, "equipment_code": 1, "equipment_name": 1, "driller_name": 1, "status": 1, "checkout_at": 1, "due_at": 1, "return_at": 1}
        loan_scope = history_query("checkout_at")
        # Keep all open loans visible even when newer returns fill the history page.
        active = await db.equipment_loans.find({**loan_scope, "status": {"$in": ["out", "import_pending"]}}, loan_fields).sort("checkout_at", -1).to_list(None)
        recent = await db.equipment_loans.find(loan_scope, loan_fields).sort("checkout_at", -1).to_list(100)
        loans = list({loan["id"]: loan for loan in [*recent, *active]}.values())
        requests = await db.stock_requests.find(history_query("created_at"), {"_id": 0, "id": 1, "number": 1, "type": 1, "status": 1, "created_at": 1, "submitted_by_id": 1}).sort("created_at", -1).to_list(100)
        movements = await db.movements.find(history_query("at"), {"_id": 0, "id": 1, "at": 1, "type": 1, "sku": 1, "bin_code": 1, "delta": 1}).sort("at", -1).to_list(100)
        pallets = await db.pallet_allocations.find({"rig_id": rig_id}, NOPROJ).sort("updated_at", -1).to_list(200)
        crew = await db.users.find({"$or": [{"rig_id": rig_id}, {"rig_ids": rig_id}], "role": {"$in": list(RIG_ROLES)}, "active": True, "warehouse_id": rig.get("warehouse_id")}, {"_id": 0, "id": 1, "name": 1, "role": 1}).sort("name", 1).to_list(200)
        history = await db.audit_logs.find({"entity": "rig", "entity_id": rig_id}, {"_id": 0, "id": 1, "at": 1, "action": 1, "user_name": 1}).sort("at", -1).to_list(100)
        history = sorted([*history, *transfers], key=lambda entry: entry.get("at", ""), reverse=True)[:100]
        allocated = await db.equipment.find({"allocation.kind": "rig", "allocation.rig_id": rig_id, "archived": {"$ne": True}}, {"_id": 0, "id": 1, "code": 1, "name": 1, "allocation": 1, "serial_number": 1, "created_at": 1, "updated_at": 1, "allocation_version": 1, "status": 1, "asset_status": 1, "registry_status": 1, "current_loan_id": 1, "stock_operation_id": 1}).sort("code", 1).to_list(None)
        return {"allocated_equipment": allocated, "rig": rig, "number_history": numbers, "supervisor": await supervisor_for(rig), "crew": crew, "trips": trips, "upcoming": upcoming, "loans": loans, "requests": requests, "movements": movements, "pallets": pallets, "history": history}

    @api.post("/rig-accounts/{rig_id}/pallet")
    async def allocate_pallet(rig_id: str, body: PalletIn, user=Depends(roles("manager", "admin"))):
        rig = await rig_for(rig_id, user)
        if await db.pallet_allocations.find_one({'rig_id':rig_id,'reference':body.reference.upper()}):
            raise HTTPException(409,'Pallet reference already exists')
        return await storage.create(StorageCreate(**body.model_dump(),warehouse_id=rig['warehouse_id'],rig_id=rig_id,confirm=True),user)

    @api.patch("/rig-accounts/{rig_id}/pallet/{pallet_id}")
    async def move_pallet(rig_id: str, pallet_id: str, body: PalletMoveIn, user=Depends(roles("manager", "admin"))):
        await rig_for(rig_id, user)
        pallet = await db.pallet_allocations.find_one({'id':pallet_id,'rig_id':rig_id},NOPROJ)
        if not pallet:raise HTTPException(404,'Pallet allocation not found')
        action = 'release' if body.status == 'released' else 'move' if pallet['status']=='stored' else 'store'
        if action != 'release' and not body.bin_id:
            raise HTTPException(422,'Choose a destination bin')
        return await storage.move(pallet_id,StorageMove(action=action,bin_id=None if action=='release' else body.bin_id,expected_version=pallet.get('version',0),reason='Rig account storage update',collected_by=user['name'] if action=='release' else '',confirm=True),user)
