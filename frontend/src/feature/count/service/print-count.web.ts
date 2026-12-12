import { CountRecord, countHtml } from "feature/count/model/report"
export async function printCount(count: CountRecord) {
  const source = window
  const returnUrl = source.location.href
  const preview = window.open("", "_blank")
  if (!preview) throw new Error("Allow pop-ups to print or save this count")
  preview.document.open()
  preview.document.write(countHtml(count))
  preview.document.close()
  const toolbar = preview.document.createElement("div")
  toolbar.className = "tools"
  preview.document.body.prepend(toolbar)
  const button = preview.document.createElement("button")
  button.textContent = "Print / choose printer"
  button.onclick = () => {
    preview.focus()
    preview.print()
  }
  toolbar.appendChild(button)
  const back = preview.document.createElement("button")
  back.textContent = "Back to count"
  back.onclick = () => {
    try {
      if (!source.closed && source.location.href === returnUrl) {
        source.focus()
        preview.close()
      }
    } catch { /* The source tab may no longer be accessible. */ }
    if (!preview.closed) preview.location.replace(returnUrl)
  }
  toolbar.appendChild(back)
  try {
    const { jsPDF } = await import("jspdf")
    const pdf = new jsPDF({ unit: "mm", format: "a4" })
    let y = 15
    const write = (text: string, bold = false) => {
      pdf.setFont("helvetica", bold ? "bold" : "normal")
      pdf.setFontSize(bold ? 11 : 9)
      const lines = pdf.splitTextToSize(text.replace(/[—–]/g, "-"), 180) as string[]
      for (const line of lines) {
        if (y > 278) {
          pdf.addPage()
          y = 15
        }
        pdf.text(line, 15, y)
        y += 5
      }
    }
    write(`${count.number} - ${count.name}`, true)
    write(`${count.warehouse_id} | ${count.type} | ${count.status}`)
    write(`Created by ${count.created_by}`)
    write(count.status === "completed" ? "Completed count" : "IN PROGRESS - not posted")
    y += 4
    for (const line of count.lines) {
      write(`${line.name} (${line.sku})${line.found ? " - FOUND ITEM" : ""}`, true)
      write(
        `Bin ${line.bin_code} | System ${line.expected} | Counted ${line.counted ?? "-"} | Variance ${line.counted === null ? "-" : line.counted - line.expected}`,
      )
      if (line.note) write(`Note: ${line.note}`)
      y += 4
    }
    const blob = pdf.output("blob")
    const url = URL.createObjectURL(blob)
    preview.addEventListener("beforeunload", () => URL.revokeObjectURL(url), { once: true })
    const link = preview.document.createElement("a")
    link.textContent = "Open PDF"
    link.href = url
    link.target = "_blank"
    toolbar.appendChild(link)
    const save = preview.document.createElement("button")
    save.textContent = "Save / share PDF"
    save.onclick = () => {
      const file = new File([blob], `${count.number}.pdf`, { type: "application/pdf" })
      if (preview.navigator.canShare?.({ files: [file] }) && preview.navigator.share) {
        void preview.navigator.share({ files: [file], title: count.number }).catch(() => {})
      } else {
        const download = preview.document.createElement("a")
        download.href = url
        download.download = `${count.number}.pdf`
        download.click()
      }
    }
    toolbar.appendChild(save)
  } catch {
    const note = preview.document.createElement("span")
    note.textContent = "PDF download unavailable. Use Print and choose Save as PDF."
    toolbar.appendChild(note)
  }
}
