import type { KitContent } from "feature/equipment/model/setup"
import type { KitItem } from "feature/equipment/component/kit-checklist"
export type StockTakeDraft = {
  name: string
  product_id: string
  bin_id: string
  bin_code: string
  quantity: string
  unit: string
}
export function stockTakePayload(items: StockTakeDraft[], checklist: KitItem[]) {
  return items.map((item) => {
    const check = checklist.find((row) => row.name === item.name)
    const quantity = Number(item.quantity)
    if (
      !item.bin_id ||
      !item.quantity.trim() ||
      !/^\d+(\.\d+)?$/.test(item.quantity) ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity > (check?.counted_quantity || 0) ||
      (check?.quantity_mode !== "measurement" && !Number.isInteger(quantity))
    )
      throw new Error(
        `Choose a source bin and quantity actually taken for ${item.name}; it cannot exceed the checked present quantity`,
      )
    return { name: item.name, product_id: item.product_id, bin_id: item.bin_id, quantity }
  })
}
export const stockLinkedContents = (items: KitContent[] = []) =>
  items.filter((item) => item.stock_product_id)
