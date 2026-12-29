import { warehouseLabel } from "config/warehouse"
import { rigOptionLabel } from "feature/rig/model/label"
export type AllocationRow = {
  id: string
  item_kind?: string
  item_id: string
  code: string
  name: string
  serial: string
  unit: string
  holder_type?: "rig" | "warehouse"
  rig_id: string
  rig_number: string
  warehouse_id: string
  quantity: number
  basis: string
}
export type AllocationReport = {
  snapshot_id?: string
  search?: string
  rig_id?: string | null
  rig_number?: string | null
  kind: string
  generated_at: string
  warehouse_id?: string | null
  rig_count: number
  rows: AllocationRow[]
  basis: string
}
export type GroupedAllocation = AllocationRow & {
  holders: {
    holder_type?: "rig" | "warehouse"
    rig_id: string
    rig_number: string
    quantity: number
    warehouse_id: string
  }[]
}
export function groupAllocations(rows: AllocationRow[]): GroupedAllocation[] {
  const grouped = new Map<string, GroupedAllocation>()
  for (const row of rows) {
    const key = `${row.item_kind || ""}:${row.item_id}:${row.unit}`
    let item = grouped.get(key)
    if (!item) {
      item = { ...row, id: key, quantity: 0, holders: [] }
      grouped.set(key, item)
    }
    item.quantity += row.quantity
    const holder = item.holders.find(
      (holder) =>
        holder.rig_id === row.rig_id &&
        holder.warehouse_id === row.warehouse_id &&
        holder.holder_type === row.holder_type,
    )
    if (holder) holder.quantity += row.quantity
    else
      item.holders.push({
        holder_type: row.holder_type,
        rig_id: row.rig_id,
        rig_number: row.rig_number,
        quantity: row.quantity,
        warehouse_id: row.warehouse_id,
      })
  }
  for (const item of grouped.values())
    item.holders.sort(
      (a, b) =>
        Number(a.holder_type !== "warehouse") - Number(b.holder_type !== "warehouse") ||
        holderName(a).localeCompare(holderName(b), undefined, {
          numeric: true,
        }),
    )
  return [...grouped.values()]
}
export const holderName = (holder: {
  holder_type?: string
  rig_number: string
  warehouse_id: string
}) =>
  holder.holder_type === "warehouse"
    ? `${warehouseLabel(holder.warehouse_id)} warehouse`
    : rigOptionLabel(holder.rig_number)
export const heldByRigs = (row: GroupedAllocation) =>
  row.holders
    .map(
      (holder) => `${holderName(holder)}: ${holder.quantity} ${row.unit} (${warehouseLabel(holder.warehouse_id)})`,
    )
    .join(" · ")
export const escapeReport = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  )
export const reportTitle = (kind: string) =>
  kind === "all" ? "Rig inventory — tool, consumable & equipment" : `${kind === "equipment" ? "Equipment" : kind === "tool" ? "Tool" : "Product"} allocations by rig`
export const allocationTotals = (rows: AllocationRow[]) =>
  rows.reduce<Record<string, number>>((totals, row) => {
    totals[row.unit] = (totals[row.unit] || 0) + row.quantity
    return totals
  }, {})
export function allocationHtml(
  report: AllocationReport,
  rows: GroupedAllocation[],
  search: string,
) {
  const e = escapeReport
  return `<!doctype html><html><head><meta charset="utf-8"/><title>${e(reportTitle(report.kind))}</title><style>@page{size:A4 landscape;margin:12mm}body{font:11px Arial;color:#17212b}h1{font-size:22px}p{line-height:1.4}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{padding:6px;border-bottom:1px solid #ccd3d8;text-align:left;overflow-wrap:anywhere}th{background:#edf0f2}thead{display:table-header-group}tr{break-inside:avoid}small{color:#58636d}.tools{padding:12px;background:#eef1f3}.tools button,.tools a{padding:10px;display:inline-block}@media print{.tools{display:none}}</style></head><body><h1>${e(reportTitle(report.kind))}</h1><p>${report.rig_number ? e(rigOptionLabel(report.rig_number)) + " · " : ""}${e(warehouseLabel(report.warehouse_id || "All accessible warehouses"))} · Generated ${e(report.generated_at)} · ${rows.length} items${search ? ` · Filter: ${e(search)}` : ""}</p><table><thead><tr><th style="width:14%">Code</th><th style="width:30%">Item / serial</th><th style="width:42%">Held by rigs / warehouses</th><th style="width:14%">Total</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${e(row.code)}</td><td>${e(row.name)}${row.serial ? `<br/><small>${e(row.serial)}</small>` : ""}</td><td>${row.holders.map((holder) => `${e(holderName(holder))}: ${holder.quantity} ${e(row.unit)} (${e(warehouseLabel(holder.warehouse_id))})`).join("<br/>")}</td><td>${row.quantity} ${e(row.unit)}</td></tr>`).join("")}</tbody></table><p>Totals: ${
    Object.entries(allocationTotals(rows))
      .map(([unit, quantity]) => `${quantity} ${e(unit)}`)
      .join(" · ") || "No allocations"
  }</p><p><small>${e(report.basis)}</small></p></body></html>`
}
