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
  rigDepartment?: string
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
    `<tr${line ? "" : ' class="blank"'}><td>${line ? escape(line.name) : "&nbsp;"}${line?.note ? `<small>${escape(line.note)}</small>` : ""}</td><td>${escape(line?.reference)}</td><td>${line ? `${escape(line.quantity ?? "")} ${escape(line.unit)}` : ""}</td></tr>`
  const kind = form.kind === "return" ? "RETURN" : "TAKE"
  const field = (label: string, value = "", signature = false) =>
    `<div class="field${signature ? " signature" : ""}"><b>${escape(label)}</b><span>${escape(value)}</span></div>`
  const allocation = form.rigDepartment ?? [form.rig, form.department].filter(Boolean).join(" / ")
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${kind} stock request form</title><style>
  @page{size:A4 portrait;margin:12mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#202a31;margin:24px auto;max-width:186mm;padding:0 8px}h1{font-size:28px;line-height:1.1;margin:7px 0 12px}.brand{font-size:11px;font-weight:bold;letter-spacing:.8px}.kind{display:flex;gap:10px;margin:12px 0}.kind div{flex:1;border:1px solid #78838b;padding:9px;font-size:17px}.kind .selected{border:2px solid #202a31;font-weight:bold;background:#eef0f2}.tools{display:flex;gap:12px;padding:12px;background:#eee;position:sticky;top:0}.tools button,.tools a{font:14px Arial;padding:10px;color:#202a31}.meta,.sign{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0}.field{border:1px solid #78838b;min-height:48px;padding:6px;display:flex;flex-direction:column;gap:5px}.field b{font-size:10px;text-transform:uppercase}.field span{white-space:pre-wrap;overflow-wrap:anywhere;min-height:18px}.signature{min-height:65px}.sign{break-inside:avoid;margin-top:14px}table{width:100%;border-collapse:collapse;table-layout:fixed;margin:12px 0}th,td{text-align:left;padding:7px;border:1px solid #78838b;vertical-align:top;overflow-wrap:anywhere}th{background:#eef0f2}thead{display:table-header-group}tr{break-inside:avoid}small{display:block;color:#52606b;font-size:10px;line-height:1.35}.blank{height:30px}.sku{width:23%}.qty{width:21%}@media print{body{margin:0;width:185mm;max-width:100%;padding:0}.tools{display:none}}</style></head><body>
  <div class="brand">SIS COMPANION · ${escape(warehouse)} WAREHOUSE</div><h1>${kind} STOCK REQUEST</h1>
  <div class="kind"><div class="${kind === "TAKE" ? "selected" : ""}">${kind === "TAKE" ? "☑" : "☐"} TAKE</div><div class="${kind === "RETURN" ? "selected" : ""}">${kind === "RETURN" ? "☑" : "☐"} RETURN</div></div>
  <div class="meta">${field("Name", form.name)}${field("Rig / Department", allocation)}${field("Date", displayDate(date))}${field("Time", form.time)}</div>
  <table><thead><tr><th>Product / item</th><th class="sku">SKU</th><th class="qty">Qty / unit</th></tr></thead><tbody>${lines.map((line) => row(line)).join("")}${Array.from({ length: blanks }, () => row()).join("")}</tbody></table>
  <div class="sign">${field("Signature", "", true)}${field("Warehouse checked by", "", true)}</div>
  <small>Worksheet only. Submit the signed form to the warehouse team for approval and recording. Printing does not submit an app request or change stock. Complete any equipment sign-out procedure separately.</small></body></html>`
}
