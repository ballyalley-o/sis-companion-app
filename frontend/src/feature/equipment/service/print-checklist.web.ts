import { checklistHtml, type ChecklistEquipment } from "feature/equipment/model/checklist-form"
import { checklistPdf } from "feature/equipment/service/checklist-pdf.web"
export async function printEquipmentChecklist(e: ChecklistEquipment) {
  const source = window
  const returnUrl = source.location.href
  const preview = window.open("", "_blank")
  if (!preview)
    throw new Error("Allow pop-ups for SIS Companion, then choose Print contents checklist again.")
  preview.opener = null
  preview.document.open()
  preview.document.write(checklistHtml(e))
  preview.document.close()
  const bar = preview.document.createElement("div")
  bar.className = "print-toolbar"
  const back = preview.document.createElement("a")
  back.textContent = "Back to equipment"
  back.href = returnUrl
  back.onclick = (event) => {
    event.preventDefault()
    try {
      if (!source.closed && source.location.href === returnUrl) {
        source.focus()
        preview.close()
      }
    } catch {
      // The source tab may have navigated to another origin.
    }
    // Standalone browsers can ignore close(); retain a same-window return path.
    if (!preview.closed) preview.location.replace(returnUrl)
  }
  const form = preview.document.createElement("section")
  while (preview.document.body.firstChild) form.appendChild(preview.document.body.firstChild)
  preview.document.body.appendChild(form)
  const pdfView = preview.document.createElement("iframe")
  pdfView.title = "Printable equipment loan form"
  pdfView.hidden = true
  pdfView.style.cssText = "width:100%;height:85vh;border:0"
  preview.document.body.appendChild(pdfView)
  const showPdf = (visible: boolean) => {
    form.hidden = visible
    pdfView.hidden = !visible
    link.textContent = visible ? "Back to checklist" : "Open printable PDF"
  }
  const print = preview.document.createElement("button")
  print.textContent = "Choose printer / Print checklist"
  print.onclick = () => {
    showPdf(false)
    preview.focus()
    preview.print()
  }
  const link = preview.document.createElement("a")
  link.textContent = "Open printable PDF"
  link.hidden = true
  link.onclick = (event) => {
    event.preventDefault()
    showPdf(Boolean(pdfView.hidden))
  }
  const share = preview.document.createElement("button")
  share.textContent = "Share / Save PDF"
  share.disabled = true
  const notice = preview.document.createElement("p")
  notice.textContent = "On iPhone, use Share / Save PDF, then Share → Print. Use A4 paper."
  bar.append(back, print, share, link, notice)
  preview.document.body.prepend(bar)
  try {
    const blob = await checklistPdf(e)
    if (preview.closed) return
    const url = URL.createObjectURL(blob)
    link.href = url
    pdfView.src = url
    link.hidden = false
    share.disabled = false
    share.onclick = () => {
      const file = new File([blob], "SIS-equipment-checklist.pdf", { type: "application/pdf" })
      if (preview.navigator.canShare?.({ files: [file] }))
        void preview.navigator
          .share({ files: [file], title: "Equipment contents checklist" })
          .catch((error) => {
            if (error.name !== "AbortError")
              notice.textContent = "Open the printable PDF, then use Share → Print."
          })
      else showPdf(true)
    }
    preview.addEventListener("pagehide", () => URL.revokeObjectURL(url), { once: true })
  } catch {
    notice.textContent = "PDF could not be prepared. Use Print checklist or reopen in Safari."
  }
}
