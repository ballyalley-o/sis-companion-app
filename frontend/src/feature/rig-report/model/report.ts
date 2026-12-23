import { rigLabel } from "feature/rig/model/label"
export type AllocationRow = {
  id: string
  item_id: string
  code: string
  name: string
  serial: string
  unit: string
  rig_id: string
  rig_number: string
  warehouse_id: string
  quantity: number
  basis: string
}
export type AllocationReport = {
  kind: string
  generated_at: string
  warehouse_id?: string | null
  rig_count: number
  rows: AllocationRow[]
  basis: string
}
export const escapeReport = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  )
export const reportTitle = (kind: string) =>
  `${kind === "equipment" ? "Equipment" : kind === "tool" ? "Tool" : "Product"} allocations by rig`
export const allocationTotals = (rows: AllocationRow[]) =>
  rows.reduce<Record<string, number>>((totals, row) => {
    totals[row.unit] = (totals[row.unit] || 0) + row.quantity
    return totals
  }, {})
export function allocationHtml(report: AllocationReport, rows: AllocationRow[], search: string) {
  const e = escapeReport
  return `<!doctype html><html><head><meta charset="utf-8"/><title>${e(reportTitle(report.kind))}</title><style>@page{size:A4 landscape;margin:12mm}body{font:11px Arial;color:#17212b}h1{font-size:22px}p{line-height:1.4}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{padding:6px;border-bottom:1px solid #ccd3d8;text-align:left;overflow-wrap:anywhere}th{background:#edf0f2}thead{display:table-header-group}tr{break-inside:avoid}small{color:#58636d}.tools{padding:12px;background:#eef1f3}.tools button,.tools a{padding:10px;display:inline-block}@media print{.tools{display:none}}</style></head><body><h1>${e(reportTitle(report.kind))}</h1><p>${e(report.warehouse_id || "All accessible warehouses")} · Generated ${e(report.generated_at)} · ${rows.length} item/rig lines${search ? ` · Filter: ${e(search)}` : ""}</p><table><thead><tr><th style="width:16%">Code</th><th style="width:32%">Item / serial</th><th>Rig</th><th>Warehouse</th><th>Quantity</th><th>Basis</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${e(row.code)}</td><td>${e(row.name)}${row.serial ? `<br/><small>${e(row.serial)}</small>` : ""}</td><td>${e(rigLabel(row.rig_number))}</td><td>${e(row.warehouse_id)}</td><td>${row.quantity} ${e(row.unit)}</td><td>${e(row.basis)}</td></tr>`).join("")}</tbody></table><p>Totals: ${
    Object.entries(allocationTotals(rows))
      .map(([unit, quantity]) => `${quantity} ${e(unit)}`)
      .join(" · ") || "No allocations"
  }</p><p><small>${e(report.basis)}</small></p></body></html>`
}
