"""Portable, token-free Excel tables for Microsoft Lists staging imports."""
from io import BytesIO
from equipment_schema import HEADER, TRACKER_HEADER, HANDOVER_HEADER, registry_values, tracker_values, handover_values
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.worksheet.table import Table, TableStyleInfo
from openpyxl.utils import get_column_letter

from equipment_circulation import STATUS, loan_status, equipment_status

def build_workbook(equipment, loans, products, stock, bins, movements, at, trackers=None, handovers=None, *, kind="combined", tools=(), holdings=()):
    book = Workbook()
    book.remove(book.active)
    by_bin = {b["id"]: b for b in bins}
    by_product = {p["id"]: p for p in products}
    by_equipment = {e["id"]: e for e in equipment}
    by_loan = {l["id"]: l for l in loans}
    def table(title, header, rows):
        if len(rows) > 5000:
            raise ValueError(f"{title} exceeds 5,000 rows; export a single warehouse or use a managed migration")
        sheet = book.create_sheet(title)
        sheet.append(header)
        for row in rows:
            def clean(value):
                if isinstance(value, list):
                    value = "; ".join(str(v) for v in value)
                if isinstance(value, str):
                    return "".join(c for c in value if c in "\n\r\t" or ord(c) >= 32)[:32767]
                return value
            sheet.append([clean(value) for value in row])
        if not rows:
            sheet.append([None] * len(header))
        # Force user-provided text to literal strings, never Excel formulas.
        for row in sheet:
            for cell in row:
                if isinstance(cell.value, str):
                    cell.value = "".join(c for c in cell.value if c in "\n\r\t" or ord(c) >= 32)[:32767]
                    cell.data_type = "s"
                cell.alignment = Alignment(vertical="top", wrap_text=True)
        for cell in sheet[1]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="26313C")
        sheet.freeze_panes = "A2"
        for col in range(1, len(header) + 1):
            sheet.column_dimensions[get_column_letter(col)].width = min(48, max(18, len(header[col - 1]) + 4))
        name = "Table" + str(len(book.worksheets))
        t = Table(displayName=name, ref=f"A1:{get_column_letter(len(header))}{sheet.max_row}")
        t.tableStyleInfo = TableStyleInfo(name="TableStyleMedium2", showRowStripes=True)
        sheet.add_table(t)
        sheet.sheet_properties.pageSetUpPr.fitToPage = True
        sheet.page_setup.orientation = "landscape"
        sheet.page_setup.paperSize = sheet.PAPERSIZE_A4
        sheet.page_setup.fitToWidth = 1
        sheet.page_setup.fitToHeight = 0
        sheet.print_title_rows = "1:1"

    if kind == "tool":
        by_tool = {t["id"]: t for t in tools}
        tool_stock = [row for row in stock if row["tool_id"] in by_tool]
        table("Tool", ["Code", "Name", "Category", "Unit", "Minimum available", "Nicknames"], [
            [t["code"], t["name"], t.get("category"), t.get("unit"), t.get("minimum_quantity"), t.get("aliases")]
            for t in tools
        ])
        table("Tool by bin", ["Code", "Name", "Warehouse", "Location", "Quantity", "Unit"], [
            [t["code"], t["name"], row["warehouse_id"], by_bin.get(row.get("bin_id"), {}).get("code"),
             row.get("qty", 0), t.get("unit")] for row in tool_stock for t in [by_tool[row["tool_id"]]] if row.get("bin_id") or row.get("qty")
        ])
        table("Tool by rig", ["Code", "Name", "Warehouse", "Rig", "Quantity", "Unit"], [
            [h["code"], h["name"], h["warehouse_id"], h["rig_number"], h["quantity"], h["unit"]]
            for h in holdings if h.get("rig_id") and h["item_id"] in by_tool
        ])
    if kind in ("equipment", "combined"):
        table("SIS Equipment Register", HEADER, [registry_values(e, by_bin) for e in equipment if not e.get("archived")])
        # Callers with database access supply the linked read model. Standalone
        # migrations/tests can still build a workbook from plain equipment/loan lists.
        if trackers is None or handovers is None:
            from equipment_handover import native_event, tracker_row
            if trackers is None:
                trackers = [{**e, **tracker_row(e, next((l for l in loans if l.get("equipment_id") == e["id"]), None), at)} for e in equipment if not e.get("archived") and (e.get("loan_tracker") or e.get("registry_events") or any(l.get("equipment_id") == e["id"] for l in loans))]
            if handovers is None:
                handovers = [event for equipment_row in equipment for event in equipment_row.get("registry_events", [])] + [event for loan in loans for returned in (False, True) if (event := native_event(loan, returned))]
        table("SIS Equipment Loan Tracker", TRACKER_HEADER, [tracker_values(row) for row in trackers])
        table("SIS Equipment Handover Log", HANDOVER_HEADER, [handover_values(row) for row in handovers])
        links = []
        for asset in equipment:
            if asset.get("archived"):
                continue
            parent = asset.get("attached_to") or {}
            loan = by_loan.get(asset.get("current_loan_id")) or {}
            mode = ("Until return" if parent.get("removable") else "Permanent") if parent else ""
            links.append([asset["code"], asset["id"], asset.get("previous_codes") or [],
                          parent.get("code"), parent.get("id"), mode,
                          equipment_status(asset, loan, at), loan.get("rig_number"), loan.get("driller_name"),
                          (asset.get("allocation") or {}).get("label") or asset.get("allocation_label"),
                          asset.get("warehouse_id"), at])
        table("SIS Equipment Links", ["Kit ID", "Asset key", "Previous codes", "Parent Kit ID",
              "Parent asset key", "Attachment mode", "Status", "Current rig", "Current holder",
              "Allocation", "Home warehouse", "Snapshot UTC"], links)
    if kind in ("stock", "combined"):
        table("Stock", ["Title", "Product ID", "Name", "Description", "Unit", "Reorder level", "Warehouse", "Bin ID", "Bin location", "Quantity"], [
            [by_product.get(s["product_id"], {}).get("sku", ""), s["product_id"], by_product.get(s["product_id"], {}).get("name", ""), by_product.get(s["product_id"], {}).get("description", ""), by_product.get(s["product_id"], {}).get("unit", ""), by_product.get(s["product_id"], {}).get("reorder_level", 0), s["warehouse_id"], s["bin_id"], by_bin.get(s["bin_id"], {}).get("code", ""), s["qty"]] for s in stock if s["product_id"] in by_product])
        table("Product", ["Title", "Product ID", "Name", "Description", "Unit", "Reorder level"], [[p["sku"], p["id"], p["name"], p.get("description", ""), p.get("unit", ""), p.get("reorder_level", 0)] for p in products])
        table("Stock Movement", ["Title", "Date and time", "SKU", "Product name", "Warehouse", "Bin location", "Quantity change", "Type", "Recorded by", "Reason", "Rig", "Department"], [[m["id"], m.get("at"), m.get("sku"), m.get("product_name"), m.get("warehouse_id"), m.get("bin_code"), m.get("delta"), m.get("type"), m.get("user_name"), m.get("note"), m.get("rig_number"), m.get("department")] for m in movements])
    if kind == "combined":
        guide = book.create_sheet("Read me")
        for line in ["SIS Companion export", f"Generated at {at} (UTC)", "Each data sheet is a named Excel table. Select the appropriate table in Microsoft Lists > New list > From Excel.", "This file creates staging lists; it does not update existing lists or recreate Lookup/Person columns automatically.", "Use SIS Equipment Links to match Kit ID to stable Asset key. Resolve Parent asset key against the same register. The tracker links each Kit ID to its latest Record no. (RN) in the handover log.", "Equipment Register uses the 12 supplied CSV headings. Active/Inactive is lifecycle status; loan availability is in the Loan Tracker. Loan Tracker and Handover Log use the supplied 9 and 15 column headings.", "Attachments is the reported CSV count (or at least one when a photo is stored in the app). CSV counts do not import photo files. Photo files and signature drawings are not embedded.", "Created by remains app audit metadata and is not a column in the supplied registry CSV schema.", "Custom registry statuses are non-loanable until set to Available. Signed out/Overdue are derived from the active loan.", "Collector signatures, when supplied, are visible in app handover details; drawings are not embedded in these supplied CSV/Excel schemas. Return signatures are not captured by the current workflow.", "Storage bin is the home bin; a signed-out kit is with its holder/rig. It is not physically at the home bin.", "Reserved and In transit can be registry labels. They do not create a reservation, transfer record or receipt confirmation.", "Keep this workbook private: it contains staff names and equipment activity."]:
            guide.append([line])
        guide.column_dimensions["A"].width = 110
        for row in guide:
            row[0].alignment = Alignment(wrap_text=True)
    out = BytesIO()
    book.save(out)
    return out.getvalue()
