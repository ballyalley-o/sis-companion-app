import { printReturnLink } from "feature/print/service/preview.web"
import {
  varianceHtml,
  varianceFilename,
  type VarianceRow,
  type VarianceOptions,
} from "feature/count/model/variance"
import { drawVariancePdf } from "feature/count/model/variance-pdf"
import { exportVariance } from "feature/count/service/export-variance"
import type { CountRecord } from "feature/count/model/report"
export async function printVariance(
  count: CountRecord,
  rows: VarianceRow[],
  options: VarianceOptions,
) {
  const source = window,
    preview = window.open("", "_blank")
  if (!preview)
    throw new Error("Allow pop-ups to print or save this variance summary")
  preview.document.open()
  preview.document.write(varianceHtml(count, rows, options))
  preview.document.close()
  const toolbar = preview.document.createElement("div")
  toolbar.className = "tools"
  preview.document.body.prepend(toolbar)
  const add = (title: string, action: () => void) => {
    const button = preview.document.createElement("button")
    button.textContent = title
    button.onclick = action
    toolbar.appendChild(button)
  }
  add("Print / choose printer", () => {
    preview.focus()
    preview.print()
  })
  toolbar.appendChild(printReturnLink(preview, "Back to count", source))
  add("Download CSV", () => {
    void exportVariance(count, rows, options)
  })
  try {
    const { jsPDF } = await import("jspdf")
    if (preview.closed) return
    const doc = drawVariancePdf(
      new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" }),
      count,
      rows,
      options,
    )
    const blob = doc.output("blob"),
      url = URL.createObjectURL(blob)
    preview.addEventListener("pagehide", () => URL.revokeObjectURL(url), {
      once: true,
    })
    const link = preview.document.createElement("a")
    link.href = url
    link.target = "_blank"
    link.textContent = "Open PDF"
    toolbar.appendChild(link)
    add("Download PDF", () => {
      const download = preview.document.createElement("a")
      download.href = url
      download.download = varianceFilename(count, "pdf")
      download.click()
    })
  } catch {
    const note = preview.document.createElement("span")
    note.textContent =
      "PDF download unavailable. Choose Print, then Save as PDF."
    toolbar.appendChild(note)
  }
}
