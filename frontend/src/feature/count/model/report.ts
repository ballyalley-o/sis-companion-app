export type CountLine = {
  id: string
  product_id: string
  sku: string
  name: string
  bin_id: string
  bin_code: string
  expected: number
  counted: number | null
  note?: string
  found?: boolean
  counted_at?: string
  counted_by?: string
}
export type CountRecord = {
  id: string
  number: string
  name: string
  warehouse_id: string
  type: string
  status: string
  created_by: string
  created_at: string
  completed_at?: string
  bin_ids?: string[]
  lines: CountLine[]
}
export function escapeCount(value: unknown) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  )
}
export function countHtml(count: CountRecord) {
  const e = escapeCount
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(count.number)}</title><style>@page{size:A4 landscape;margin:12mm}body{font:12px Arial;color:#202830;background:white;margin:0}h1{font-size:22px}table{width:100%;border-collapse:collapse}th,td{padding:7px;border:1px solid #aab4bf;text-align:left;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}th{background:#e8edf2}thead{display:table-header-group}tr{break-inside:avoid}small{color:#596573}.tools{padding:12px;background:#e8edf2;display:flex;gap:12px;flex-wrap:wrap}button,a{font:inherit;padding:8px} @media print{.tools{display:none}}</style></head><body><h1>${e(count.number)} · ${e(count.name)}</h1><p>${e(count.warehouse_id)} · ${e(count.type)} · ${e(count.status)} · Created by ${e(count.created_by)}</p><p>${count.status === "completed" ? "Completed stock count" : "IN PROGRESS — quantities have not been posted"} · ${count.lines.filter((line) => line.counted !== null).length}/${count.lines.length} recorded</p><table><thead><tr><th>Product / SKU</th><th>Bin</th><th>System</th><th>Counted</th><th>Variance</th><th>Notes / findings</th></tr></thead><tbody>${count.lines.map((line) => `<tr><td>${e(line.name)}<br><small>${e(line.sku)}</small></td><td>${e(line.bin_code)}</td><td>${e(line.expected)}</td><td>${line.counted === null ? "—" : e(line.counted)}</td><td>${line.counted === null ? "—" : e(line.counted - line.expected)}</td><td>${line.found ? "FOUND ITEM\n" : ""}${e(line.note || "")}</td></tr>`).join("")}</tbody></table><p>Read-only report. Printing does not post stock adjustments.</p></body></html>`
}
