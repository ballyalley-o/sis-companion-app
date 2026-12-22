/** A portable label file for iOS sharing, Files and printer companion apps. */
export async function labelPdf(html: string): Promise<Blob> {
  const { jsPDF } = await import("jspdf")
  const document = new DOMParser().parseFromString(html, "text/html")
  const labels = Array.from(document.querySelectorAll<HTMLElement>(".l"))
  if (!labels.length) throw new Error("No labels were prepared for printing.")
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: [100, 30] })
  labels.forEach((label, index) => {
    if (index) pdf.addPage([100, 30], "landscape")
    const title = label.querySelector<HTMLElement>(".n")!
    const code = label.querySelector<HTMLElement>(".c")!
    const serial = label.querySelector<HTMLElement>(".serial")
    const qr = label.querySelector<HTMLImageElement>("img")!
    pdf.setFillColor("#F1F5F9")
    pdf.rect(0, 0, 100, 30, "F")
    pdf.setTextColor("#0F172A")
    pdf.setFont("helvetica", "bold")
    const fit = (text: string, size: number) => {
      pdf.setFontSize(size)
      const width = pdf.getTextWidth(text)
      const fitted = width > 64 ? (size * 64) / width : size
      pdf.setFontSize(fitted)
      return fitted
    }
    const titleSize = fit(title.textContent || "", Math.min(parseFloat(title.style.fontSize) || 26, 40))
    pdf.text(title.textContent || "", 5.5, serial ? 12 : 15)
    fit(code.textContent || "", Math.min(titleSize, parseFloat(code.style.fontSize) || 15, 19))
    pdf.text(code.textContent || "", 5.5, serial ? 19 : 23)
    if (serial) {
      pdf.setFont("helvetica", "normal")
      fit(serial.textContent || "", Math.min(titleSize, parseFloat(serial.style.fontSize) || 9, 9))
      pdf.text(serial.textContent || "", 5.5, 25)
    }
    pdf.addImage(qr.src, "PNG", 73, 3, 24, 24)
  })
  return pdf.output("blob")
}
