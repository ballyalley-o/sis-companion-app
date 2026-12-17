import type { SupplierLine } from "lib/type/order"
export type SupplierDraft = Omit<SupplierLine, "qty"> & { qty: string }
export function supplierPayload(items: SupplierDraft[]): SupplierLine[] {
  if (
    items.length > 100 ||
    items.some(
      (item) =>
        !item.name.trim() ||
        (item.qty.trim() !== "" &&
          (!/^\d+(\.\d+)?$/.test(item.qty.trim()) ||
            Number(item.qty) <= 0 ||
            Number(item.qty) > 1000000)),
    )
  )
    throw new Error("Enter a supplier item name and a positive quantity, or leave quantity blank")
  return items.map((item) => ({
    ...item,
    name: item.name.trim(),
    supplier: item.supplier.trim(),
    note: item.note.trim(),
    qty: item.qty.trim() === "" ? null : Number(item.qty),
  }))
}
