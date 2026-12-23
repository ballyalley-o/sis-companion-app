import { printReturnLink } from "feature/print/service/preview.web"
import { rigLabel } from "feature/rig/model/label"
import {
  allocationHtml,
  allocationTotals,
  reportTitle,
  type AllocationReport,
  type AllocationRow,
} from "../model/report"
export async function printAllocations(
  report: AllocationReport,
  rows: AllocationRow[],
  search: string,
) {
  const source = window,
    preview = window.open("", "_blank")
  if (!preview) throw new Error("Allow pop-ups to print this allocation report")
  preview.opener = null
  preview.document.open()
  preview.document.write(allocationHtml(report, rows, search))
  preview.document.close()
  const toolbar = preview.document.createElement("div")
  toolbar.className = "tools"
  const button = preview.document.createElement("button")
  button.textContent = "Print / choose printer"
  button.onclick = () => {
    preview.focus()
    preview.print()
  }
  toolbar.append(button, printReturnLink(preview, "Back to allocation report", source))
  preview.document.body.prepend(toolbar)
  try {
    const { jsPDF } = await import("jspdf"),
      pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" })
    let y = 0
    // Draw each text column separately so long names wrap within their own cell.
    const columns = [12, 58, 145, 180, 213, 245],
      widths = [42, 83, 31, 29, 28, 38]
    const newPage = () => {
      if (y) pdf.addPage()
      pdf.setFontSize(15)
      pdf.text(reportTitle(report.kind), 12, 14)
      pdf.setFontSize(8)
      pdf.text(
        `${report.warehouse_id || "All accessible warehouses"} | ${report.generated_at}`,
        12,
        20,
      )
      ;["Code", "Item / serial", "Rig", "Warehouse", "Quantity", "Basis"].forEach((value, i) =>
        pdf.text(value, columns[i], 28),
      )
      y = 34
    }
    newPage()
    for (const row of rows) {
      const cells = [
        row.code,
        row.name + (row.serial ? `\n${row.serial}` : ""),
        rigLabel(row.rig_number),
        row.warehouse_id,
        `${row.quantity} ${row.unit}`,
        row.basis,
      ]
      const wrapped = cells.map((value, i) => pdf.splitTextToSize(value, widths[i]) as string[])
      const height = Math.max(...wrapped.map((lines) => lines.length)) * 4 + 4
      if (y + height > 192) newPage()
      wrapped.forEach((lines, i) => pdf.text(lines, columns[i], y))
      y += height
      pdf.setDrawColor(210)
      pdf.line(12, y - 2, 285, y - 2)
    }
    const foot = [
      `Filter: ${search || "None"}`,
      `Totals: ${
        Object.entries(allocationTotals(rows))
          .map(([unit, n]) => `${n} ${unit}`)
          .join(" | ") || "No allocations"
      }`,
      report.basis,
    ]
    for (const line of foot) {
      for (const part of pdf.splitTextToSize(line, 270)) {
        if (y + 5 > 195) newPage()
        pdf.text(part, 12, y)
        y += 4
      }
      y += 3
    }
    if (preview.closed) return
    const blob = pdf.output("blob"),
      url = URL.createObjectURL(blob),
      link = preview.document.createElement("a")
    link.textContent = "Save / open PDF"
    link.href = url
    link.download = `SIS-${report.kind}-rig-allocations.pdf`
    toolbar.append(link)
    preview.addEventListener("pagehide", () => URL.revokeObjectURL(url), { once: true })
  } catch {
    const text = preview.document.createElement("p")
    text.textContent = "PDF generation failed. Use Print / choose printer and Save as PDF instead."
    toolbar.append(text)
  }
}
