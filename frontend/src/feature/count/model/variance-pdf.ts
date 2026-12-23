import type { jsPDF } from "jspdf"
import type { CountRecord } from "feature/count/model/report"
import {
  varianceSummary,
  varianceValue,
  type VarianceRow,
  type VarianceOptions,
} from "feature/count/model/variance"
export function drawVariancePdf(
  doc: jsPDF,
  count: CountRecord,
  rows: VarianceRow[],
  options: VarianceOptions,
) {
  const widths = [62, 28, 20, 20, 20, 24, 99]
  const labels = [
    "Product / SKU",
    "Bin",
    "Expected",
    "Counted",
    "Variance",
    "Result",
    "Notes / counted by",
  ]
  const text = (value: unknown) => String(value ?? "").replace(/[—–]/g, "-")
  const summary = varianceSummary(count)
  let y = 12
  const write = (value: string, size = 9, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal")
    doc.setFontSize(size)
    const lines = doc.splitTextToSize(text(value), 273) as string[]
    for (const line of lines) {
      if (y + size * 0.4 > 185) {
        doc.addPage()
        y = 12
      }
      doc.text(line, 12, y)
      y += size * 0.4
    }
    y += 2
  }
  const header = () => {
    doc.setFont("helvetica", "bold")
    doc.setFontSize(9)
    let x = 12
    widths.forEach((width, i) => {
      doc.setFillColor(232, 237, 242)
      doc.setDrawColor(190, 197, 205)
      doc.rect(x, y, width, 8, "FD")
      doc.text(labels[i], x + 2, y + 5)
      x += width
    })
    y += 8
  }
  const nextPage = () => {
    doc.addPage()
    y = 12
    write(
      `${count.number} - ${count.warehouse_id} - Variance summary (continued)`,
      11,
      true,
    )
    header()
  }
  write("Stocktake variance summary", 16, true)
  write(`${count.number} - ${count.name}`, 10, true)
  write(
    `${count.warehouse_id} | ${count.type} | ${count.status === "completed" ? "Completed count" : "IN PROGRESS - not a final posted report"}`,
  )
  write(
    `Created: ${count.created_at} | Completed: ${count.completed_at || "Not completed"} | Created by: ${count.created_by}`,
    8,
  )
  write(
    `${summary.total} rows | ${summary.counted} counted | ${summary.shortages} shortage rows | ${summary.overages} overage rows | ${summary.matched} matched | ${summary.pending} uncounted`,
    8,
  )
  write(
    "Variance = counted minus the system snapshot at count start. Posted adjustments may differ if stock moved during counting.",
    8,
  )
  write(
    `View: ${options.scope === "all" ? "All rows" : "Variances only"} | Search: ${options.search || "None"} | ${rows.length} rows shown`,
    8,
  )
  header()
  for (const row of rows) {
    doc.setFont("helvetica", "normal")
    doc.setFontSize(8)
    const values = [
      `${row.name}\n${row.sku}`,
      row.bin,
      String(row.expected),
      row.counted === null ? "Uncounted" : String(row.counted),
      varianceValue(row.variance),
      row.status + (row.found ? " / Found" : ""),
      [row.note, row.countedBy, row.countedAt].filter(Boolean).join("\n"),
    ]
    const cells = values.map(
      (value, i) => doc.splitTextToSize(text(value), widths[i] - 4) as string[],
    )
    const length = Math.max(1, ...cells.map((cell) => cell.length))
    if (length * 4 + 4 <= 150 && y + length * 4 + 4 > 193) nextPage()
    let offset = 0
    while (offset < length) {
      let capacity = Math.floor((193 - y - 4) / 4)
      if (capacity < 1) {
        nextPage()
        capacity = Math.floor((193 - y - 4) / 4)
      }
      const amount = Math.min(capacity, length - offset),
        height = amount * 4 + 4
      let x = 12
      doc.setFont("helvetica", "normal")
      doc.setFontSize(8)
      doc.setDrawColor(190, 197, 205)
      cells.forEach((cell, i) => {
        doc.rect(x, y, widths[i], height)
        const part =
          offset > 0 && i < 6
            ? [...cell, ...(i === 0 ? ["(continued)"] : [])].slice(0, amount)
            : cell.slice(offset, offset + amount)
        if (part.length) doc.text(part, x + 2, y + 5)
        x += widths[i]
      })
      y += height
      offset += amount
      if (offset < length) nextPage()
    }
  }
  if (!rows.length) write("No rows in the selected view.")
  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(8)
    doc.text(
      "Read-only report - printing does not post stock adjustments.",
      12,
      202,
    )
    doc.text(`Page ${page} / ${pages}`, 285, 202, { align: "right" })
  }
  return doc
}
