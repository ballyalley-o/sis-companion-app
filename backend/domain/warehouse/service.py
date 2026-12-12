"""Publish validated plans without replacing bin identities or moving stock."""

from fastapi import HTTPException
from .identity import canonical_location, layout_codes
from .repository import WarehouseRepository


class WarehouseLayout:
    def __init__(self, db, audit, iso, nid, repository=None):
        self.repository = repository or WarehouseRepository(db)
        self.audit, self.iso, self.nid = audit, iso, nid

    async def apply(self, warehouse, body, user):
        # Locks cannot be stolen mid-publication; only their owner can release them.
        async with self.repository.lock(warehouse, self.nid(), self.iso()):
            current = await self.repository.read(warehouse)
            if current["revision"] != body.expected_revision:
                raise HTTPException(409, "The layout changed. Refresh before saving your edits.")
            sections = []
            for section in body.sections:
                document = section.model_dump()
                if "aliases" not in section.model_fields_set:
                    document["aliases"] = next((old.get("aliases", []) for old in current["sections"] if old["code"] == section.code), [])
                sections.append(document)
            positions = layout_codes(sections)
            removed = sorted(set(layout_codes(current["sections"])) - set(positions)) if current.get("configured") else []
            if removed and (set(removed) != set(body.confirmed_removed_bins) or len(body.removal_reason.strip()) < 3):
                raise HTTPException(409, f"Confirm removal of {len(removed)} map locations and provide a reason before saving. Existing bin records will be retained.")
            bins = await self.repository.bins(warehouse)
            by_code = {}
            for b in bins:
                try:
                    code = canonical_location(b["code"])
                except ValueError:
                    continue
                if code in by_code and by_code[code]["id"] != b["id"]:
                    raise HTTPException(
                        409, f"{code} has duplicate legacy bins. Resolve those before publishing."
                    )
                by_code[code] = b
            # Normalize existing rack labels even when no longer on the drawing.
            # Historical records keep their original text; links retain the ID.
            for code, old in by_code.items():
                if old["code"] != code:
                    await self.repository.normalise(old, code)
            previous_names = {row["code"]: row.get("name", "") for row in current["sections"]}
            added = 0
            for code, section in positions.items():
                old = by_code.get(code)
                if old:
                    # Never replace an ID or overwrite quantity/history when a
                    # section changes position in the drawing.
                    update = {
                        "code": code,
                        "active": old.get("active", True),
                        "layout_managed": True,
                        "location_kind": section.get("kind", "rack"),
                        "section_code": section["code"],
                    }
                    if section.get("kind", "rack") != "rack":
                        previous_name = previous_names.get(section["code"], "")
                        if old.get("name", "") in ("", previous_name):
                            update["name"] = section.get("name", "")
                    aliases = list(
                        set(old.get("aliases", []) + ([old["code"]] if old["code"] != code else []))
                    )
                    update["aliases"] = aliases
                    await self.repository.update_bin(old["id"], update)
                else:
                    await self.repository.insert_bin(
                        {
                            "id": self.nid(),
                            "warehouse_id": warehouse,
                            "code": code,
                            "zone": section["area"],
                            "description": section["aisle"],
                            "name": (
                                section.get("name", "")
                                if section.get("kind", "rack") != "rack"
                                else ""
                            ),
                            "active": True,
                            "layout_managed": True,
                            "location_kind": section.get("kind", "rack"),
                            "section_code": section["code"],
                        }
                    )
                    added += 1
            revision = current["revision"] + 1
            document = {
                "warehouse_id": warehouse,
                "title": body.title,
                "revision": revision,
                "configured": True,
                "sections": sections,
                "updated_by": user["name"],
                "updated_at": self.iso(),
            }
            await self.repository.publish(warehouse, document, self.nid())
            await self.audit(
                user,
                "warehouse.layout_update",
                "warehouse",
                warehouse,
                {"revision": revision, "created_bins": added, "position_count": len(positions), "removed_map_locations": removed, "removal_reason": body.removal_reason if removed else "", "section_codes_before": [row["code"] for row in current["sections"]], "section_codes_after": [row["code"] for row in sections]},
            )
            return {**document, "created_bins": added}
