"""Apply the supplied QLD photo arrangement without changing bins or contents."""

from domain.warehouse.schema import LayoutIn
from domain.warehouse.service import WarehouseLayout
from domain.warehouse.repository import read_layout
from domain.warehouse.reference import PHOTO_POSITION


async def apply_photo_layout(db, user, audit, iso, nid):
    saved = await read_layout(db, "QLD")
    sections = []
    for row in saved["sections"]:
        position = PHOTO_POSITION.get(row["code"])
        sections.append(
            {**row, **dict(zip(["x", "y", "width", "height"], position))}
            if position and row.get("kind") in ["container", "yard"]
            else row
        )
    body = LayoutIn(title=saved["title"], expected_revision=saved["revision"], sections=sections)
    return await WarehouseLayout(db, audit, iso, nid).apply("QLD", body, user)
