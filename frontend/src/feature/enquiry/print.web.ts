import { printReturnLink } from "feature/print/service/preview.web"

export async function printEnquiry(html: string) {
  const preview = window.open("", "_blank")
  if (!preview) throw new Error("Allow pop-ups to preview the report")
  preview.opener = null
  preview.document.open()
  preview.document.write(html)
  preview.document.close()
  const nav = preview.document.createElement("nav")
  const print = preview.document.createElement("button")
  print.textContent = "Print / save PDF"
  print.onclick = () => preview.print()
  nav.append(printReturnLink(preview, "Back to Inventory enquiry", window), print)
  preview.document.body.prepend(nav)
}
