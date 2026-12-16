import type { ToolDetail } from "feature/rig/model/tool"
type Common = { name: string; quantity: number; unit: string; note: string }
export type RigEntry = Common &
  (
    | { kind: "pickup"; product_id: string; bin_id: string; bin_code: string; available: number }
    | {
        kind: "tool"
        category: string
        details: string
        identifier: string
        detail_fields: ToolDetail[]
      }
  )
export type BatchRequest = { client_ref: string; confirm: true; items: Record<string, unknown>[] }
export type BatchResult = {
  all_saved: boolean
  items: { index: number; status: "saved" | "failed"; error?: string }[]
}
export function batchRequest(entries: RigEntry[], client_ref: string): BatchRequest {
  return {
    client_ref,
    confirm: true,
    items: entries.map((entry) =>
      entry.kind === "pickup"
        ? {
            product_id: entry.product_id,
            bin_id: entry.bin_id,
            quantity: entry.quantity,
            note: entry.note,
          }
        : {
            name: entry.name,
            quantity: entry.quantity,
            unit: entry.unit,
            note: entry.note,
            category: entry.category,
            details: entry.details,
            identifier: entry.identifier,
            detail_fields: entry.detail_fields,
          },
    ),
  }
}
export function entryTotals(entries: RigEntry[]) {
  const totals = entries.reduce<Record<string, number>>(
    (sum, entry) => ({ ...sum, [entry.unit]: (sum[entry.unit] || 0) + entry.quantity }),
    {},
  )
  return Object.entries(totals)
    .map(([unit, quantity]) => `${Number(quantity.toFixed(6))} ${unit}`)
    .join(" · ")
}
