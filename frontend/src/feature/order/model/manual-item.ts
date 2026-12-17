import type { ManualLine } from "lib/type/order"
export type ManualDraft = Omit<ManualLine, "qty"> & { qty: string }
export function manualPayload(items: ManualDraft[]): ManualLine[] {
  if (
    items.length > 100 ||
    items.some(
      (item) =>
        !item.name.trim() ||
        item.name.trim().length > 200 ||
        !item.unit.trim() ||
        !/^\d+(\.\d+)?$/.test(item.qty.trim()) ||
        Number(item.qty) <= 0 ||
        Number(item.qty) > 1000000,
    )
  )
    throw new Error("Enter a product name, unit and positive quantity for each manual line")
  return items.map((item) => ({
    ...item,
    name: item.name.trim(),
    sku: item.sku.trim(),
    qty: Number(item.qty),
    unit: item.unit.trim(),
    note: item.note.trim(),
  }))
}
