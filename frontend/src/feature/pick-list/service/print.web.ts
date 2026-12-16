import { printReturnLink } from "feature/print/service/preview.web"
import { pickHtml, type PickLine } from "feature/pick-list/model/worksheet"
export async function printPickList(warehouse: string, lines: PickLine[], date: string) {
  const source = window,
    preview = window.open("", "_blank")
  if (!preview) throw new Error("Allow pop-ups to preview this pick list")
  preview.document.open()
  preview.document.write(pickHtml(warehouse, lines, date))
  preview.document.close()
  const toolbar = preview.document.createElement("div")
  toolbar.className = "tools"
  const print = preview.document.createElement("button")
  print.textContent = "Print / save PDF"
  print.onclick = () => {
    preview.focus()
    preview.print()
  }
  toolbar.append(print, printReturnLink(preview, "Back to pick list", source))
  preview.document.body.prepend(toolbar)
}
