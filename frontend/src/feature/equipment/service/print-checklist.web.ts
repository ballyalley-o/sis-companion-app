import { checklistHtml, type ChecklistEquipment } from "feature/equipment/model/checklist-form"
import { checklistPdf } from "feature/equipment/service/checklist-pdf.web"
export async function printEquipmentChecklist(e: ChecklistEquipment) {
  const preview = window.open("", "_blank")
  if (!preview)
    throw new Error("Allow pop-ups for SIS Companion, then choose Print contents checklist again.")
  preview.opener = null
  preview.document.open()
  preview.document.write(checklistHtml(e))
  preview.document.close()
  const bar = preview.document.createElement("div")
  bar.className = "print-toolbar"
  const print = preview.document.createElement("button")
  print.textContent = "Choose printer / Print checklist"
  print.onclick = () => {
    preview.focus()
    preview.print()
  }
  const link = preview.document.createElement("a")
  link.textContent = "Open printable PDF"
  link.hidden = true
  link.target = "_blank"
  link.rel = "noopener"
  const share = preview.document.createElement("button")
  share.textContent = "Share / Save PDF"
  share.disabled = true
  const notice = preview.document.createElement("p")
  notice.textContent = "On iPhone, use Share / Save PDF, then Share → Print. Use A4 paper."
  bar.append(print, share, link, notice)
  preview.document.body.prepend(bar)
  try {
    const blob = await checklistPdf(e)
    if (preview.closed) return
    const url = URL.createObjectURL(blob)
    link.href = url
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
      else link.click()
    }
    preview.addEventListener("pagehide", () => URL.revokeObjectURL(url), { once: true })
  } catch {
    notice.textContent = "PDF could not be prepared. Use Print checklist or reopen in Safari."
  }
}
