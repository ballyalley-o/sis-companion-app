import { printReturnLink } from "feature/print/service/preview.web"
import { rigOptionLabel } from "feature/rig/model/label"
import {
  allocationHtml,
  allocationTotals,
  reportTitle,
  type AllocationReport,
  type GroupedAllocation,
} from "../model/report"
export async function printAllocations(
  report: AllocationReport,
  rows: GroupedAllocation[],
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
    const columns = [12, 50, 125, 242],
      widths = [34, 71, 113, 40]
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
      ;["Code", "Item / serial", "Held by rigs", "Total"].forEach((value, i) =>
        pdf.text(value, columns[i], 28),
      )
      y = 34
    }
    newPage()
    for (const row of rows) {
      const cells = [
        row.code,
        row.name + (row.serial ? `\n${row.serial}` : ""),
        row.holders
          .map(
            (holder) =>
              `${rigOptionLabel(holder.rig_number)}: ${holder.quantity} ${row.unit} (${holder.warehouse_id})`,
          )
          .join("\n"),
        `${row.quantity} ${row.unit}`,
      ]
      const wrapped = cells.map((value, i) => pdf.splitTextToSize(value, widths[i]) as string[])
      const maxLines = Math.max(...wrapped.map((lines) => lines.length))
      for (let offset = 0; offset < maxLines; offset += 32) {
        const cells = wrapped.map((lines, i) =>
          i < 2 && offset > 0 ? lines : lines.slice(offset, offset + 32),
        )
        const height = Math.max(...cells.map((lines) => lines.length)) * 4 + 4
        if (y + height > 192) newPage()
        cells.forEach((lines, i) => {
          if (lines.length) pdf.text(lines, columns[i], y)
        })
        y += height
        pdf.setDrawColor(210)
        pdf.line(12, y - 2, 285, y - 2)
      }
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
