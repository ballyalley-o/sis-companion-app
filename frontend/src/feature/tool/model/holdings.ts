import { warehouseLabel } from "config/warehouse"
import { sortRows } from "component/table/sort"
import { rigLabel } from "feature/rig/model/label"
export type ToolHoldings = {
  tool_id: string
  name: string
  code: string
  unit: string
  warehouse_id: string
  recorded: boolean
  warehouse_quantity: number
  rig_quantity: number
  total_quantity: number
  rigs: { rig_id: string; rig_number: string; quantity: number }[]
  restricted_quantity: number
  unlinked_quantity: number
  recorded_at: string
}
export function holdingRows(data: ToolHoldings) {
  return [
    {
      key: "warehouse",
      label: `${warehouseLabel(data.warehouse_id)} warehouse`,
      quantity: data.warehouse_quantity,
    },
    ...sortRows(data.rigs, { key: "rig", direction: "asc" }, (rig) => rigLabel(rig.rig_number)).map(
      (rig) => ({
        key: `rig:${rig.rig_id}`,
        label: rigLabel(rig.rig_number),
        quantity: rig.quantity,
      }),
    ),
    ...(data.restricted_quantity
      ? [
          {
            key: "restricted",
            label: "Other rigs (restricted)",
            quantity: data.restricted_quantity,
          },
        ]
      : []),
    ...(data.unlinked_quantity
      ? [{ key: "unlinked", label: "Unlinked rig holding", quantity: data.unlinked_quantity }]
      : []),
  ]
}
export function holdingsHtml(data: ToolHoldings) {
  const escape = (value: unknown) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
    )
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SIS Companion · Tool holdings</title><style>@page{size:A4 portrait;margin:15mm}body{font:13px Arial,sans-serif;color:#202830;background:#fff;margin:0}h1{font-size:23px;margin-bottom:8px}p{line-height:1.5}table{width:100%;border-collapse:collapse;margin-top:20px}thead{display:table-header-group}th,td{border-bottom:1px solid #cbd2d8;padding:9px;text-align:left;overflow-wrap:anywhere}th{background:#edf0f2}th:last-child,td:last-child{text-align:right}tr{break-inside:avoid}tfoot{font-weight:bold}.print-toolbar{padding:12px;background:#edf0f2;display:flex;gap:8px;flex-wrap:wrap}.print-toolbar button,.print-toolbar a{font:inherit;padding:10px;min-height:44px}.notice{font-size:11px;color:#596573}@media print{.print-toolbar{display:none!important}}</style></head><body><h1>SIS Companion · Tool holdings</h1><p><strong>${escape(data.name)}</strong><br>${escape(data.code)} · ${escape(warehouseLabel(data.warehouse_id))} · Unit: ${escape(data.unit)}<br>Recorded at: ${escape(data.recorded_at)}</p><table><thead><tr><th>Location / rig</th><th>Quantity (${escape(data.unit)})</th></tr></thead><tbody>${holdingRows(
    data,
  )
    .map((row) => `<tr><td>${escape(row.label)}</td><td>${escape(row.quantity)}</td></tr>`)
    .join(
      "",
    )}</tbody><tfoot><tr><td>Total owned · ${escape(warehouseLabel(data.warehouse_id))}</td><td>${escape(data.total_quantity)} ${escape(data.unit)}</td></tr></tfoot></table><p class="notice">Recorded holdings in the selected warehouse ledger. Printing does not change stock or allocations. Restricted rig details remain hidden.</p></body></html>`
}
