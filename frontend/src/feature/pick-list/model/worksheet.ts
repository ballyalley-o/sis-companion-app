import { displayDate } from "feature/date/model/date"
export type PickLine = {
  name: string
  reference: string
  unit: string
  quantity: number | null
  note: string
}
export type PickTemplate = { revision: number; lines: PickLine[]; customized: boolean }
const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  )
export function pickHtml(warehouse: string, lines: PickLine[], date: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Common pick list</title><style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#202a31;margin:24px}h1{font-size:22px;margin:8px 0}.tools{display:flex;gap:12px;padding:12px;background:#eee;position:sticky;top:0}.tools button,.tools a{font:14px Arial;padding:10px;color:#202a31}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{text-align:left;padding:7px;border:1px solid #b8c1c7;vertical-align:top}thead{display:table-header-group}tr{break-inside:avoid}small{display:block;color:#52606b}.check{width:30px}.qty{width:65px}@media print{body{margin:0}.tools{display:none}}</style></head><body><h1>SIS Companion · Common pick list</h1><p>${escape(warehouse)} · ${escape(displayDate(date))}</p><p>Rig / department: _____________________ &nbsp; Picked by: _____________________</p><table><thead><tr><th class="check">✓</th><th>Product / tool</th><th class="qty">Required</th><th class="qty">Picked</th><th>Note / bin</th></tr></thead><tbody>${lines.map((line) => `<tr><td>☐</td><td>${escape(line.name)}<small>${escape(line.reference)}</small></td><td>${escape(line.quantity ?? "")} ${escape(line.unit)}</td><td></td><td>${escape(line.note)}</td></tr>`).join("")}</tbody></table><p>Checked by: _____________________ &nbsp; Date: _____________________</p><p><small>Worksheet only. This does not submit a stock request, allocate inventory or sign out equipment. Complete the relevant request / sign-out procedure in SIS Companion.</small></p></body></html>`
}
