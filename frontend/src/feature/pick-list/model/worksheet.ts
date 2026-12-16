import { displayDate } from "feature/date/model/date"
export type PickLine = {
  name: string
  reference: string
  unit: string
  quantity: number | null
  note: string
}
export type PickTemplate = {
  revision: number
  lines: PickLine[]
  customized: boolean
  blank_rows?: number
}
export type RequestForm = {
  name?: string
  rig?: string
  department?: string
  time?: string
  kind?: "take" | "return"
  blankRows?: number
}
const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  )
export function pickHtml(
  warehouse: string,
  lines: PickLine[],
  date: string,
  form: RequestForm = {},
) {
  const blanks = Math.max(0, Math.min(20, Math.floor(form.blankRows ?? 6)))
  const row = (line?: PickLine) =>
    `<tr${line ? "" : ' class="blank"'}><td>${line ? escape(line.name) : "&nbsp;"}${line?.note ? `<small>${escape(line.note)}</small>` : ""}</td><td>${escape(line?.reference)}</td><td>${line ? `${escape(line.quantity ?? "________")} ${escape(line.unit)}` : ""}</td></tr>`
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Warehouse stock request</title><style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#202a31;margin:24px}h1{font-size:21px;margin:8px 0}.tools{display:flex;gap:12px;padding:12px;background:#eee;position:sticky;top:0}.tools button,.tools a{font:14px Arial;padding:10px;color:#202a31}.meta{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:16px 0}.meta div{border-bottom:1px solid #aab3b9;min-height:25px}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{text-align:left;padding:6px 8px;border:1px solid #aab3b9;vertical-align:top;overflow-wrap:anywhere}th{background:#eef0f2}thead{display:table-header-group}tr{break-inside:avoid}small{display:block;color:#52606b}.blank{height:28px}.sku{width:24%}.qty{width:17%}.sign{break-inside:avoid;margin-top:20px;line-height:2.4}@media print{body{margin:0}.tools{display:none}}</style></head><body><h1>SIS Companion · Warehouse stock request</h1><p>${escape(warehouse)} · ${form.kind === "return" ? "☐ Take &nbsp; ☑ Return" : "☑ Take &nbsp; ☐ Return"}</p><div class="meta"><div>Name: ${escape(form.name) || "____________________________"}</div><div>Date: ${escape(displayDate(date)) || "________________"} &nbsp; Time: ${escape(form.time) || "________"}</div><div>Rig: ${escape(form.rig) || "____________________________"}</div><div>Department: ${escape(form.department) || "_______________________"}</div></div><table><thead><tr><th>Product / item</th><th class="sku">SKU</th><th class="qty">Qty / unit</th></tr></thead><tbody>${lines.map((line) => row(line)).join("")}${Array.from({ length: blanks }, () => row()).join("")}</tbody></table><div class="sign">Signature: ____________________________________<br>Warehouse checked by: __________________________</div><p><small>Worksheet only. Submit the signed form to the warehouse team for approval and recording. Printing does not submit an app request or change stock. Complete any equipment sign-out procedure separately.</small></p></body></html>`
}
