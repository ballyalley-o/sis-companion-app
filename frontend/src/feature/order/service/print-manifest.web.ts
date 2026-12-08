import type { Order } from "lib/type/order"
import { fitManifest } from "feature/order/model/manifest-layout"
import { manifestPdf } from "./manifest-pdf.web"

export async function printManifest(order: Order, html: string) {
  const preview = window.open("", "_blank")
  if (!preview)
    throw new Error("Allow pop-ups for SIS Companion, then choose Print manifest again.")
  preview.opener = null
  preview.document.open()
  preview.document.write(html)
  preview.document.close()
  const document = preview.document
  const paper = document.createElement("div")
  paper.className = "manifest-paper"
  while (document.body.firstChild) paper.appendChild(document.body.firstChild)
  const scroll = document.createElement("div")
  scroll.className = "manifest-scroll"
  scroll.appendChild(paper)
  document.body.appendChild(scroll)
  const style = document.createElement("style")
  style.textContent =
    "@media screen { body { background:#e2e8f0 } .manifest-toolbar { position:sticky;top:0;z-index:10;display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:12px;background:#fff;border-bottom:1px solid #94a3b8;font:15px Arial } .manifest-toolbar button,.manifest-toolbar a { box-sizing:border-box;min-height:44px;padding:12px;color:#182633;font:inherit } .manifest-toolbar p { flex-basis:100%;margin:0;line-height:1.5 } .manifest-scroll { overflow-x:auto;padding:16px } .manifest-paper { min-width:920px;padding:20px;background:white } } @media print { .manifest-toolbar { display:none!important } .manifest-scroll { overflow:visible;padding:0 } .manifest-paper { min-width:0;padding:0 } }"
  document.head.appendChild(style)
  const toolbar = document.createElement("nav")
  toolbar.className = "manifest-toolbar"
  toolbar.setAttribute("aria-label", "Manifest actions")
  const back = document.createElement("a")
  back.textContent = "Back to order"
  back.href = `${window.location.origin}/order/${encodeURIComponent(order.id)}`
  back.onclick = (event) => {
    event.preventDefault()
    preview.close()
    if (!preview.closed) preview.location.href = back.href
  }
  const print = document.createElement("button")
  print.textContent = "Choose printer / Print manifest"
  let printed = false
  print.onclick = () => {
    printed = true
    fitManifest(document)
    preview.focus()
    preview.print()
  }
  const share = document.createElement("button")
  share.textContent = "Share / Save PDF"
  share.disabled = true
  const file = document.createElement("a")
  file.textContent = "Open PDF"
  file.target = "_blank"
  file.rel = "noopener"
  file.hidden = true
  const feedback = document.createElement("p")
  feedback.textContent =
    "Preparing PDF… Desktop: choose Print. iPhone Home Screen app: Share / Save PDF, then Print, or open the PDF in Files."
  toolbar.append(back, print, share, file, feedback)
  document.body.prepend(toolbar)
  fitManifest(document)
  preview.addEventListener("beforeprint", () => fitManifest(document))
  let pdf: Blob | undefined
  let pdfUrl: string | undefined
  share.onclick = () => {
    if (!pdf) return
    const attachment = new File([pdf], `SIS-manifest-${order.manifest_id || "draft"}.pdf`, {
      type: "application/pdf",
    })
    if (preview.navigator.canShare?.({ files: [attachment] })) {
      preview.navigator
        .share({ files: [attachment], title: "SIS dispatch manifest" })
        .catch((error) => {
          if (error.name !== "AbortError")
            feedback.textContent = "Open the PDF instead, then use Share → Print."
        })
    } else {
      file.click()
      feedback.textContent = "Use the PDF viewer's Print or Share action, or save it to Files."
    }
  }
  try {
    pdf = await manifestPdf(order)
    if (preview.closed) return
    pdfUrl = URL.createObjectURL(pdf)
    file.href = pdfUrl
    file.hidden = false
    share.disabled = false
    feedback.textContent =
      "Print or save this manifest. On iPhone, use Share / Save PDF → Print. Printing does not dispatch the order or change stock."
    preview.addEventListener(
      "pagehide",
      () => {
        if (pdfUrl) URL.revokeObjectURL(pdfUrl)
      },
      { once: true },
    )
  } catch {
    feedback.textContent =
      "PDF could not be prepared. Choose Print manifest, or try again in Safari."
  }
  if (preview.closed) return
  await document.fonts?.ready
  fitManifest(document)
  preview.focus()
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  if (!ios && !printed) {
    printed = true
    preview.print()
  }
}
