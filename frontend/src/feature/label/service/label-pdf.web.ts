import { assetLayout, type AssetLabelData, type AssetLabelSize } from "feature/label/model/asset"
/** A portable label file for iOS sharing, Files and printer companion apps. */
export async function labelPdf(html: string): Promise<Blob> {
  const { jsPDF } = await import("jspdf")
  const document = new DOMParser().parseFromString(html, "text/html")
  const assetMeta = document.querySelector('meta[name="asset-label"]')
  if (assetMeta) {
    const size = assetMeta.getAttribute("content") as AssetLabelSize
    const format = [
      Number(assetMeta.getAttribute("data-width")),
      Number(assetMeta.getAttribute("data-height")),
    ]
    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format })
    const assets = Array.from(document.querySelectorAll<HTMLElement>(".asset"))
    if (!assets.length) throw new Error("No asset labels selected")
    const paired = assetMeta.getAttribute("data-columns") === "2"
    assets.forEach((node, index) => {
      const right = paired && index % 2 === 1
      if (index && !right) pdf.addPage(format, "landscape")
      const offset = right ? format[0] - 38 : 0
      const asset = JSON.parse(node.dataset.asset!) as AssetLabelData
      if (asset.calibration) {
        const width = paired ? 38 : format[0]
        pdf.setLineWidth(0.2)
        pdf.rect(offset + 2.1, 2.1, width - 4.2, format[1] - 4.2)
        pdf.setFontSize(8)
        pdf.text(asset.code + " · 2 mm", offset + width / 2, format[1] / 2 + 1, { align: "center" })
        return
      }
      const layout = assetLayout(asset, size, (text, font, bold) => {
        pdf.setFont("helvetica", bold ? "bold" : "normal")
        pdf.setFontSize(font)
        return pdf.getTextWidth(text)
      })
      for (const line of layout.lines) {
        pdf.setFont("helvetica", line.bold ? "bold" : "normal")
        pdf.setFontSize(line.size)
        pdf.text(line.text, offset + line.x, line.y)
      }
      pdf.addImage(asset.data_uri, "PNG", offset + layout.qrX, layout.qrY, layout.qr, layout.qr)
    })
    return pdf.output("blob")
  }
  const labels = Array.from(document.querySelectorAll<HTMLElement>(".l"))
  if (!labels.length) throw new Error("No labels were prepared for printing.")
  const meta = document.querySelector?.('meta[name="label-layout"]')
  const shipping = meta?.getAttribute?.("content") === "shipping"
  const sheet = !!meta
  const height = shipping ? Number(meta!.getAttribute("data-height")) : 297
  const count = shipping ? Number(meta!.getAttribute("data-count")) : 16
  const format: string | number[] = shipping ? [100, height] : sheet ? "a4" : [100, 30]
  const orientation = sheet ? "portrait" : "landscape"
  const pdf = new jsPDF({ orientation, unit: "mm", format })
  labels.forEach((label, index) => {
    if (index && (!sheet || index % count === 0)) pdf.addPage(format, orientation)
    const x = shipping ? 0 : sheet ? 3 + (index % 2) * 104 : 0
    const baseY = shipping
      ? ((index % count) * height) / count
      : sheet
        ? 10 + Math.floor((index % 16) / 2) * 34
        : 0
    const y = baseY + (shipping ? (height / count - 30) / 2 : 0)
    const title = label.querySelector<HTMLElement>(".n")!
    const code = label.querySelector<HTMLElement>(".c")!
    const serial = label.querySelector<HTMLElement>(".serial")
    const qr = label.querySelector<HTMLImageElement>("img")!
    pdf.setFillColor("#F1F5F9")
    pdf.rect(x, y, 100, 30, "F")
    if (sheet) {
      pdf.setDrawColor("#64748b")
      pdf.setLineDashPattern([1, 1], 0)
      pdf.rect(x, baseY, 100, shipping ? height / count : 30, "S")
      pdf.setLineDashPattern([], 0)
    }
    pdf.setTextColor("#0F172A")
    pdf.setFont("helvetica", "bold")
    const fit = (text: string, size: number) => {
      pdf.setFontSize(size)
      const width = pdf.getTextWidth(text)
      const fitted = width > 64 ? (size * 64) / width : size
      pdf.setFontSize(fitted)
      return fitted
    }
    const titleSize = fit(
      title.textContent || "",
      Math.min(parseFloat(title.style.fontSize) || 26, 40),
    )
    pdf.text(title.textContent || "", x + 5.5, y + (serial ? 12 : 15))
    fit(code.textContent || "", Math.min(titleSize, parseFloat(code.style.fontSize) || 15, 19))
    pdf.text(code.textContent || "", x + 5.5, y + (serial ? 19 : 23))
    if (serial) {
      pdf.setFont("helvetica", "normal")
      fit(serial.textContent || "", Math.min(titleSize, parseFloat(serial.style?.fontSize) || 9, 9))
      pdf.text(serial.textContent || "", x + 5.5, y + 25)
    }
    pdf.addImage(qr.src, "PNG", x + 73, y + 3, 24, 24)
  })
  return pdf.output("blob")
}
