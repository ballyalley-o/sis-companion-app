import { printReturnLink, isIosBrowser } from "feature/print/service/preview.web"
import type { LabelPrintJob, LabelPrinter } from "./print-job"
import { labelPdf } from "./label-pdf.web"

export function createLabelPrintJob(_printerUrl?: string): LabelPrintJob {
  const source = window
  const returnUrl = source.location.href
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
        "@media screen { body { background:#e2e8f0;padding:16px } .l { margin:16px auto } .print-toolbar { position:sticky;top:0;z-index:10;max-width:600px;margin:0 auto;padding:16px;background:white;font:16px Arial;color:#0f172a } .print-toolbar button,.print-toolbar a { min-height:44px;padding:10px 18px;font:inherit } } @media print { .print-toolbar { display:none!important } }"
      preview.document.head.appendChild(style)
      const labels = preview.document.createElement("section")
      while (preview.document.body.firstChild) labels.appendChild(preview.document.body.firstChild)
      preview.document.body.appendChild(labels)
      const pdfView = preview.document.createElement("iframe")
      pdfView.title = "Printable QR labels"
      pdfView.hidden = true
      pdfView.style.cssText = "width:100%;height:85vh;border:0"
      preview.document.body.appendChild(pdfView)
      const showPdf = (visible: boolean) => {
        labels.hidden = visible
        pdfView.hidden = !visible
        fileLink.textContent = visible ? "Back to labels" : "Open printable PDF"
      }
      const toolbar = preview.document.createElement("div")
      toolbar.className = "print-toolbar"
      const button = preview.document.createElement("button")
      button.textContent = "Choose printer / Print labels"
      button.disabled = true
      button.onclick = () => {
        showPdf(false)
        preview.focus()
        preview.print()
      }
      const text = preview.document.createElement("p")
      text.textContent =
        "Choose an available printer in the system dialog. Set 100 × 30 mm paper and 100% scale; disable headers and footers."
      const fileLink = preview.document.createElement("a")
      fileLink.textContent = "Open printable PDF"
      fileLink.style.cssText = "display:inline-block;padding:12px;font:inherit"
      fileLink.hidden = true
      fileLink.onclick = (event) => {
        event.preventDefault()
        showPdf(Boolean(pdfView.hidden))
      }
      const share = preview.document.createElement("button")
      share.textContent = "Share / Save PDF"
      share.disabled = true
      const feedback = preview.document.createElement("p")
      share.onclick = () => {
        const file = new File([pdfBlob!], "SIS-QR-labels.pdf", { type: "application/pdf" })
        if (preview.navigator.canShare?.({ files: [file] })) {
          preview.navigator.share({ files: [file], title: "SIS QR labels" }).catch((error) => {
            if (error.name !== "AbortError")
              feedback.textContent = "Open the printable PDF instead, then use Share → Print."
          })
        } else {
          showPdf(true)
          feedback.textContent = "In the PDF, use Share → Print, or save it to Files."
        }
      }
      let pdfBlob: Blob | undefined
      text.textContent =
        "On iPhone: Share / Save PDF → Print, or open the PDF in Files and use Share → Print. Your printer must support AirPrint, or use its manufacturer's app. Desktop: choose Print labels. Label size: 100 × 30 mm."
      if (html.includes('name="label-layout" content="a4"'))
        text.textContent =
          "A4 portrait · 100% / actual size · disable headers and footers. Cut along the dashed borders. On iPhone use Share / Save PDF → Print."
      if (html.includes('content="shipping"'))
        text.textContent =
          "Shipping label paper · actual size / 100% · disable headers and footers. Cut along the dashed horizontal guides. On iPhone use Share / Save PDF → Print."
      const assetMeta = preview.document.querySelector?.('meta[name="asset-label"]')
      if (assetMeta)
        text.textContent = `Asset label · ${assetMeta.getAttribute("data-width")} × ${assetMeta.getAttribute("data-height")} mm · actual size / 100% · no margins, headers or footers. On iPhone use Share / Save PDF → Print.`
      const back = printReturnLink(preview, "Back to app", source, returnUrl)
      toolbar.append(button, share, fileLink, back, text, feedback)
      preview.document.body.prepend(toolbar)
      await Promise.all(Array.from(preview.document.images).map((image) => image.decode()))
      if (preview.closed) throw new Error("The print preview was closed. Choose Print again.")
      try {
        pdfBlob = await labelPdf(html)
        pdfUrl = URL.createObjectURL(pdfBlob)
        fileLink.href = pdfUrl
        pdfView.src = pdfUrl
        fileLink.hidden = false
        preview.addEventListener(
          "pagehide",
          () => {
            if (pdfUrl) URL.revokeObjectURL(pdfUrl)
          },
          { once: true },
        )
        share.disabled = false
      } catch {
        fileLink.textContent = "PDF unavailable"
        feedback.textContent =
          "Could not prepare the PDF. Try Print labels or reopen this page in Safari."
      }
      button.disabled = false
      preview.focus()
      // iOS Home Screen apps can silently ignore window.print(). Keep sharing explicit.
      const ios = isIosBrowser(navigator)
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
