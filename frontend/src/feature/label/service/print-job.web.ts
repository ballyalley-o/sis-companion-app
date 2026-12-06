import type { LabelPrintJob, LabelPrinter } from "./print-job"

export function createLabelPrintJob(_printerUrl?: string): LabelPrintJob {
  // Reserve the window during the click, before fetching QR data, to avoid popup blockers.
  const preview = window.open("", "_blank")
  if (!preview) throw new Error("Allow pop-ups for SIS Companion, then choose Print again.")
  preview.opener = null
  preview.document.title = "SIS Companion · Preparing labels"
  preview.document.body.textContent = "Preparing QR labels…"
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
      toolbar.append(button, text)
      preview.document.body.prepend(toolbar)
      await Promise.all(Array.from(preview.document.images).map((image) => image.decode()))
      if (preview.closed) throw new Error("The print preview was closed. Choose Print again.")
      button.disabled = false
      preview.focus()
      preview.print()
    },
    close() {
      if (!preview.closed) preview.close()
    },
  }
}

export async function selectLabelPrinter(): Promise<LabelPrinter> {
  throw new Error("Choose your printer in the system print dialog.")
}
