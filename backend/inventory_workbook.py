"""Portable, token-free Excel tables for Microsoft Lists staging imports."""
from io import BytesIO
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.worksheet.table import Table, TableStyleInfo
from openpyxl.utils import get_column_letter

STATUS = {"available": "Available", "checked_out": "Signed out", "maintenance": "Needs inspection"}

def loan_status(loan, at):
    if loan.get("status") == "out":
        return "Overdue" if loan.get("due_at") and loan["due_at"] < at else "Signed out"
    return "Returned"

def equipment_status(item, loan, at):
    if item.get("status") == "checked_out":
        return loan_status(loan, at) if loan else "Signed out"
    return item.get("registry_status") or STATUS.get(item.get("status"), item.get("status", ""))

def build_workbook(equipment, loans, products, stock, bins, movements, at):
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
    table("SIS Equipment Register", ["Kit id", "Home base", "Serial no.", "Equipment type", "Make/model", "Equipment name", "Status", "Attachments (pictures)", "Created by", "Storage location"], [
        [e["code"], e.get("warehouse_id", ""), e.get("serial_number", ""), e.get("equipment_type") or e.get("category", ""), e.get("make_model") or " / ".join(str(value) for value in [e.get("make"), e.get("model")] if value), e["name"], equipment_status(e, by_loan.get(e.get("current_loan_id")), at), e.get("photo_path", ""), e.get("created_by", ""), by_bin.get(e.get("home_bin_id"), {}).get("code", "")] for e in equipment if not e.get("archived")])
    table("SIS Equipment Loan Tracker", ["Title", "Equipment ID", "Equipment name", "Status", "Warehouse", "Storage bin", "Current holder", "Rig", "Collected at", "Due at", "Last handed to", "Loan ID", "Updated snapshot at"], [
        [e["code"], e["id"], e["name"], equipment_status(e, by_loan.get(e.get("current_loan_id")), at), e.get("warehouse_id", ""), by_bin.get(e.get("home_bin_id"), {}).get("code", ""),
         (by_loan.get(e.get("current_loan_id")) or {}).get("driller_name", ""), (by_loan.get(e.get("current_loan_id")) or {}).get("rig_number", ""),
         (by_loan.get(e.get("current_loan_id")) or {}).get("checkout_at", ""), (by_loan.get(e.get("current_loan_id")) or {}).get("due_at", ""),
         next((l.get("driller_name", "") for l in loans if l.get("equipment_id") == e["id"]), ""), e.get("current_loan_id") or "", at] for e in equipment if not e.get("archived")])
    events = []
    for l in loans:
        e = by_equipment.get(l["equipment_id"], {})
        for action, date, condition, notes, photos in [("Sign out", l.get("checkout_at"), l.get("checkout_condition"), l.get("checkout_notes"), l.get("checkout_photos", [])), ("Return", l.get("return_at"), l.get("return_condition"), l.get("return_notes"), l.get("return_photos", []))]:
            if date:
                events.append([f"{l['id']}:{action}", e.get("code", l.get("equipment_code", "")), l["equipment_id"], l["id"], action, date, l.get("warehouse_id", ""), l.get("driller_name", ""), l.get("rig_number", ""), l.get("due_at", ""), condition, notes, photos, bool(l.get("collector_signature")) if action == "Sign out" else False])
    table("SIS Equipment Handover Log", ["Title", "Kit ID", "Equipment ID", "Loan ID", "Action", "Date and time", "Warehouse", "Handed to or returned by", "Rig", "Due at", "Condition", "Notes", "Photo reference", "Collector signed"], events)
    table("Stock", ["Title", "Product ID", "Name", "Description", "Unit", "Reorder level", "Warehouse", "Bin ID", "Bin location", "Quantity"], [
        [by_product.get(s["product_id"], {}).get("sku", ""), s["product_id"], by_product.get(s["product_id"], {}).get("name", ""), by_product.get(s["product_id"], {}).get("description", ""), by_product.get(s["product_id"], {}).get("unit", ""), by_product.get(s["product_id"], {}).get("reorder_level", 0), s["warehouse_id"], s["bin_id"], by_bin.get(s["bin_id"], {}).get("code", ""), s["qty"]] for s in stock if s["product_id"] in by_product])
    table("Product", ["Title", "Product ID", "Name", "Description", "Unit", "Reorder level"], [[p["sku"], p["id"], p["name"], p.get("description", ""), p.get("unit", ""), p.get("reorder_level", 0)] for p in products])
    table("Stock Movement", ["Title", "Date and time", "SKU", "Product name", "Warehouse", "Bin location", "Quantity change", "Type", "Recorded by", "Reason"], [[m["id"], m.get("at"), m.get("sku"), m.get("product_name"), m.get("warehouse_id"), m.get("bin_code"), m.get("delta"), m.get("type"), m.get("user_name"), m.get("note")] for m in movements])
    guide = book.create_sheet("Read me")
    for line in ["SIS Companion export", f"Generated at {at} (UTC)", "Each data sheet is a named Excel table. Select the appropriate table in Microsoft Lists > New list > From Excel.", "This file creates staging lists; it does not update existing lists or recreate Lookup/Person columns automatically.", "Kit id is the stable equipment code in the Equipment Register. Other tables retain Title, Equipment ID and Loan ID for relationships.", "Equipment Register headings match the supplied schema. Loan Tracker and Handover Log headings remain provisional.", "Attachments (pictures) contains private photo storage references, not Microsoft Lists attachments. Upload pictures separately; photo files and signature drawings are not embedded.", "Created by is exported as text, not SharePoint system metadata. Historical equipment without a recorded creator leaves this blank.", "Custom registry statuses are non-loanable until set to Available. Signed out/Overdue are derived from the active loan.", "Collector signed records presence of a saved signature, not the signature itself. Return signatures are not captured by the current workflow.", "Storage bin is the home bin; a signed-out kit is with its holder/rig. It is not physically at the home bin.", "Reserved and In transit can be registry labels. They do not create a reservation, transfer record or receipt confirmation.", "Keep this workbook private: it contains staff names and equipment activity."]:
        guide.append([line])
    guide.column_dimensions["A"].width = 110
    for row in guide:
        row[0].alignment = Alignment(wrap_text=True)
    out = BytesIO()
    book.save(out)
    return out.getvalue()
