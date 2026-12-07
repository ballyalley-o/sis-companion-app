import type { LabelPrintJob, LabelPrinter } from "./print-job"
import { labelPdf } from "./label-pdf.web"

export function createLabelPrintJob(_printerUrl?: string): LabelPrintJob {
  // Reserve the window during the click, before fetching QR data, to avoid popup blockers.
  const preview = window.open("", "_blank")
  if (!preview) throw new Error("Allow pop-ups for SIS Companion, then choose Print again.")
  preview.opener = null
  preview.document.title = "SIS Companion · Preparing labels"
  preview.document.body.textContent = "Preparing QR labels…"
  let pdfUrl: string | undefined
  return {
    async print(html) {
      if (preview.closed) throw new Error("The print preview was closed. Choose Print again.")
      preview.document.open()
      preview.document.write(html)
      preview.document.close()
      preview.document.title = "SIS Companion · QR labels"
      const style = preview.document.createElement("style")
      style.textContent =
        "@media screen { body { background:#e2e8f0;padding:16px } .l { margin:16px auto } .print-toolbar { max-width:600px;margin:0 auto;padding:16px;background:white;font:16px Arial;color:#0f172a } .print-toolbar button { min-height:44px;padding:10px 18px;font:inherit } } @media print { .print-toolbar { display:none!important } }"
      preview.document.head.appendChild(style)
      const toolbar = preview.document.createElement("div")
      toolbar.className = "print-toolbar"
      const button = preview.document.createElement("button")
      button.textContent = "Choose printer / Print labels"
      button.disabled = true
      button.onclick = () => {
        preview.focus()
        preview.print()
      }
      const text = preview.document.createElement("p")
      text.textContent =
        "Choose an available printer in the system dialog. Set 100 × 30 mm paper and 100% scale; disable headers and footers."
      const fileLink = preview.document.createElement("a")
      fileLink.textContent = "Open printable PDF"
      fileLink.style.cssText = "display:inline-block;padding:12px;font:inherit"
      fileLink.target = "_blank"
      fileLink.rel = "noopener"
      const share = preview.document.createElement("button")
      share.textContent = "Share / Save PDF"
      share.disabled = true
      const feedback = preview.document.createElement("p")
      share.onclick = () => {
        const file = new File([pdfBlob!], "SIS-bin-labels.pdf", { type: "application/pdf" })
        if (preview.navigator.canShare?.({ files: [file] })) {
          preview.navigator.share({ files: [file], title: "SIS bin labels" }).catch((error) => {
            if (error.name !== "AbortError")
              feedback.textContent = "Open the printable PDF instead, then use Share → Print."
          })
        } else {
          fileLink.click()
          feedback.textContent = "In the PDF, use Share → Print, or save it to Files."
        }
      }
      let pdfBlob: Blob | undefined
      text.textContent =
        "On iPhone: Share / Save PDF → Print, or open the PDF in Files and use Share → Print. Your printer must support AirPrint, or use its manufacturer's app. Desktop: choose Print labels. Label size: 100 × 30 mm."
      toolbar.append(button, share, fileLink, text, feedback)
      preview.document.body.prepend(toolbar)
      await Promise.all(Array.from(preview.document.images).map((image) => image.decode()))
      if (preview.closed) throw new Error("The print preview was closed. Choose Print again.")
      try {
        pdfBlob = await labelPdf(html)
        pdfUrl = URL.createObjectURL(pdfBlob)
        fileLink.href = pdfUrl
        share.disabled = false
      } catch {
        fileLink.textContent = "PDF unavailable"
        feedback.textContent =
          "Could not prepare the PDF. Try Print labels or reopen this page in Safari."
      }
      button.disabled = false
      preview.focus()
      // iOS Home Screen apps can silently ignore window.print(). Keep sharing explicit.
      const ios =
        /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
      if (!ios) preview.print()
    },
    close() {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl)
      if (!preview.closed) preview.close()
    },
  }
}

export async function selectLabelPrinter(): Promise<LabelPrinter> {
  throw new Error("Choose your printer in the system print dialog.")
}
