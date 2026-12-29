import { warehouseLabel } from "config/warehouse"
import { holdingsHtml, holdingRows, type ToolHoldings } from "feature/tool/model/holdings"
import { printReturnLink } from "feature/print/service/preview.web"
export async function printHoldings(data: ToolHoldings) {
  const source = window
  const preview = window.open("", "_blank")
  if (!preview) throw new Error("Allow pop-ups, then choose Print breakdown again")
  preview.document.open()
  preview.document.write(holdingsHtml(data))
  preview.document.close()
  const toolbar = preview.document.createElement("div")
  toolbar.className = "print-toolbar"
  const back = printReturnLink(preview, "Back to Tool inventory", source)
  const print = preview.document.createElement("button")
  print.textContent = "Print / choose printer"
  print.onclick = () => {
    preview.focus()
    preview.print()
  }
  toolbar.append(back, print)
  preview.document.body.prepend(toolbar)
  try {
    const { jsPDF } = await import("jspdf")
    if (preview.closed) return
    const pdf = new jsPDF({ unit: "mm", format: "a4" })
    let y = 18
    const write = (text: string, bold = false) => {
      pdf.setFont("helvetica", bold ? "bold" : "normal")
      pdf.setFontSize(bold ? 12 : 10)
      for (const line of pdf.splitTextToSize(text.replace(/[—–]/g, "-"), 180) as string[]) {
        if (y > 278) {
          pdf.addPage()
          y = 18
        }
        pdf.text(line, 15, y)
        y += 6
      }
    }
    write("SIS Companion - Tool holdings", true)
    write(`${data.name} (${data.code})`, true)
    write(`${warehouseLabel(data.warehouse_id)} | Unit: ${data.unit}`)
    write(`Recorded at: ${data.recorded_at}`)
    y += 4
    for (const row of holdingRows(data)) write(`${row.label}: ${row.quantity} ${data.unit}`)
    y += 4
    write(`Total owned (${warehouseLabel(data.warehouse_id)}): ${data.total_quantity} ${data.unit}`, true)
    const blob = pdf.output("blob")
    const url = URL.createObjectURL(blob)
    const link = preview.document.createElement("a")
    link.textContent = "Open PDF"
    link.href = url
    link.target = "_blank"
    const share = preview.document.createElement("button")
    share.textContent = "Save / share PDF"
    share.onclick = () => {
      const file = new File([blob], "SIS-tool-holdings.pdf", { type: "application/pdf" })
      if (preview.navigator.canShare?.({ files: [file] }) && preview.navigator.share)
        void preview.navigator.share({ files: [file], title: "Tool holdings" }).catch(() => {})
      else {
        const download = preview.document.createElement("a")
        download.href = url
        download.download = "SIS-tool-holdings.pdf"
        download.click()
      }
    }
    const note = preview.document.createElement("span")
    note.textContent = "On iPhone, use Save / share PDF, then Share → Print."
    toolbar.append(link, share, note)
    preview.addEventListener("pagehide", () => URL.revokeObjectURL(url), { once: true })
  } catch {
    const note = preview.document.createElement("span")
    note.textContent = "PDF download unavailable. Use Print and choose Save as PDF."
    toolbar.append(note)
  }
}
