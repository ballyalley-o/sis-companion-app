import { checklistRows, type ChecklistEquipment } from "feature/equipment/model/checklist-form"
export async function checklistPdf(e: ChecklistEquipment): Promise<Blob> {
  const { jsPDF } = await import("jspdf")
  const pdf = new jsPDF({ unit: "mm", format: "a4" })
  const clean = (value: unknown) =>
    String(value ?? "")
      .replace(/[–—]/g, "-")
      .replace(/×/g, "x")
      .replace(/[^\x20-\x7E\n]/g, "?")
  pdf.setDrawColor("#9ca8b2")
  pdf.setLineWidth(0.2)
  let y = 15
  const text = (value: unknown, x: number, at: number, size = 9, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal")
    pdf.setFontSize(size)
    pdf.text(clean(value), x, at)
  }
  const header = () => {
    text("SIS / WAREHOUSE OPERATIONS", 14, 15, 9, true)
    text("Equipment contents checklist", 14, 24, 17, true)
    y = 31
    const field = (value: string) => {
      pdf.setFontSize(9)
      const lines = pdf.splitTextToSize(clean(value), 182) as string[]
      lines.forEach((line, index) => text(line, 14, y + index * 4))
      y += lines.length * 4 + 3
    }
    field(e.name + (e.nickname ? ` - ${e.nickname}` : ""))
    field(`Kit ID: ${e.code} | Serial: ${e.serial_number || "Not recorded"}`)
    field(
      `Home: ${e.warehouse_id || "Not recorded"} | Storage: ${e.storage_location || "Not assigned"}`,
    )
  }
  const tableHeader = () => {
    const heads = ["Kit content", "Expected", "Sign out", "Return", "Notes"]
    const x = [14, 79, 104, 134, 164],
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
  header()
  text("Record no.: ____________________   Rig / department: ____________________", 14, y)
  y += 8
  tableHeader()
  const rows = checklistRows(e)
  for (const row of rows.length
    ? rows
    : [{ name: "No separate kit contents recorded", expected: "", missing: "" }]) {
    pdf.setFontSize(8)
    const name = pdf.splitTextToSize(
      clean(row.name + (row.missing ? `\n${row.missing}` : "")),
      60,
    ) as string[]
    const expected = pdf.splitTextToSize(clean(row.expected), 21) as string[]
    const height = Math.max(12, Math.max(name.length, expected.length) * 4 + 4)
    if (y + height > 270) page()
    const x = [14, 79, 104, 134, 164],
      w = [65, 25, 30, 30, 32]
    x.forEach((at, i) => pdf.rect(at, y, w[i], height))
    name.forEach((line, i) => text(line, 16, y + 5 + i * 4, 8))
    expected.forEach((line, i) => text(line, 81, y + 5 + i * 4, 8))
    text("[ ] ______", 106, y + 7, 8)
    text("[ ] ______", 136, y + 7, 8)
    y += height
  }
  if (y + 67 > 280) {
    pdf.addPage()
    header()
  }
  y += 8
  text("Condition / missing contents: ____________________________________________________", 14, y)
  y += 12
  text("Sign out - Released by: __________________  Collected by: __________________", 14, y)
  y += 10
  text("Collector signature: ________________________   Date: __________________", 14, y)
  y += 12
  text("Return - Returned by: __________________  Received by: __________________", 14, y)
  y += 10
  text("Receiver signature: ________________________   Date: __________________", 14, y)
  y += 10
  text("Record completed handovers in SIS Companion. Printing does not change the loan.", 14, y, 8)
  const pages = pdf.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page)
    text(`SIS Companion | ${e.code} | Page ${page} of ${pages}`, 14, 291, 8)
  }
  return pdf.output("blob")
}
