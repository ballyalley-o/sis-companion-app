import { equipmentNicknames } from "feature/equipment/model/nickname"
import { checklistRows, type ChecklistEquipment } from "feature/equipment/model/checklist-form"
export async function checklistPdf(e: ChecklistEquipment): Promise<Blob> {
  const { jsPDF } = await import("jspdf")
  const pdf = new jsPDF({ unit: "mm", format: "a4" })
  const clean = (value: unknown) =>
    String(value ?? "")
      .replace(/[–—]/g, "-")
      .replace(/×/g, "x")
      .replace(/[^\x20-\x7E\n]/g, "?")
  pdf.setDrawColor("#85949f")
  pdf.setLineWidth(0.2)
  let y = 15
  const text = (value: unknown, x: number, at: number, size = 9, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal")
    pdf.setFontSize(size)
    pdf.setTextColor("#202830")
    pdf.text(clean(value), x, at)
  }
  const line = (x: number, at: number, width: number) => pdf.line(x, at, x + width, at)
  const field = (label: string, value: string, x: number, at: number) => {
    text(label, x, at, 8, true)
    pdf.setFontSize(9)
    const lines = pdf.splitTextToSize(clean(value), 82) as string[]
    lines.slice(0, 2).forEach((part, i) => text(part, x, at + 5 + i * 4, 9))
    line(x, at + 11, 84)
  }
  const header = (first = false) => {
    text("SIS / WAREHOUSE OPERATIONS", 14, 15, 9, true)
    text("Record no.", 164, 13, 8, true)
    line(162, 24, 34)
    text("Equipment Loan Form", 14, 30, 28, true)
    pdf.setFontSize(9)
    const name = pdf.splitTextToSize(
      clean(
        e.name + (equipmentNicknames(e).length ? ` - ${equipmentNicknames(e).join(", ")}` : ""),
      ),
      182,
    ) as string[]
    name.forEach((part, i) => text(part, 14, 38 + i * 4, 9))
    y = 44 + name.length * 4
    if (first) {
      const pairs: [[string, string], [string, string]][] = [
        [
          ["Kit ID", e.code],
          ["Warehouse", e.warehouse_id || ""],
        ],
        [
          ["Rig no.", ""],
          ["Serial no.", e.serial_number || "Not recorded"],
        ],
        [
          ["Planned collection date", ""],
          ["Expected return date", ""],
        ],
        [
          ["Handed over by", ""],
          ["Received by / current holder", ""],
        ],
      ]
      pairs.forEach((pair) => {
        field(pair[0][0], pair[0][1], 14, y)
        field(pair[1][0], pair[1][1], 112, y)
        y += 17
      })
    } else {
      text(`Kit ID: ${e.code}`, 14, y, 8)
      y += 7
    }
    text("Kit contents and accessory check", 14, y, 9, true)
    y += 4
  }
  const tableHeader = () => {
    const heads = ["Kit content", "Expected", "Sign out", "Return", "Notes"],
      x = [14, 79, 104, 134, 164],
      w = [65, 25, 30, 30, 32]
    heads.forEach((value, i) => {
      pdf.setFillColor(237, 240, 242)
      pdf.rect(x[i], y, w[i], 9, "FD")
      text(value, x[i] + 2, y + 6, 8, true)
    })
    y += 9
  }
  const page = () => {
    pdf.addPage()
    header()
    tableHeader()
  }
  header(true)
  tableHeader()
  const rows = checklistRows(e)
  for (const row of rows.length
    ? rows
    : [{ name: "No separate kit contents recorded", expected: "", missing: "" }]) {
    pdf.setFontSize(8)
    const name = pdf.splitTextToSize(
        clean(row.name + (row.missing ? `\n${row.missing}` : "")),
        60,
      ) as string[],
      expected = pdf.splitTextToSize(clean(row.expected), 21) as string[]
    const height = Math.max(10, Math.max(name.length, expected.length) * 4 + 4)
    if (y + height > 270) page()
    const x = [14, 79, 104, 134, 164],
      w = [65, 25, 30, 30, 32]
    x.forEach((at, i) => pdf.rect(at, y, w[i], height))
    name.forEach((part, i) => text(part, 16, y + 5 + i * 4, 8))
    expected.forEach((part, i) => text(part, 81, y + 5 + i * 4, 8))
    text("[ ] ______", 106, y + 7, 8)
    text("[ ] ______", 136, y + 7, 8)
    y += height
  }
  if (y + 82 > 282) {
    pdf.addPage()
    text("Equipment Loan Form - confirmation", 14, 20, 16, true)
    text(`Kit ID: ${e.code}`, 14, 29, 9)
    y = 35
  }
  y += 8
  text("Condition and accessory check", 14, y, 8, true)
  line(14, y + 8, 182)
  y += 17
  text("Missing items, damage or notes", 14, y, 8, true)
  line(14, y + 8, 182)
  y += 24
  text("I confirm I received the kit and accessories recorded above.", 14, y, 9)
  y += 13
  field("Receiver signature", "", 14, y)
  field("Date signed", "", 112, y)
  y += 19
  text(
    "Record the completed handover in SIS Companion. Printing does not change the loan.",
    14,
    y,
    7,
  )
  const pages = pdf.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page)
    text(`SIS Companion | ${e.code} | Page ${page} of ${pages}`, 14, 291, 8)
  }
  return pdf.output("blob")
}
