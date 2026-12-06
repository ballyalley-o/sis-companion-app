import type { ProductDraft, VariantDraft } from "feature/product/model/type"

export const isWholeNumber = (value: string) => /^\d+$/.test(value)
export const isQuantity = (value: string) => isWholeNumber(value) && Number(value) <= 100000000
export const productDetails = (draft: ProductDraft) => ({
  name: draft.name.trim(),
  description: draft.description,
  unit: draft.unit.trim(),
  reorder_level: Number(draft.reorder),
})

export function validateProduct(draft: ProductDraft, variant: boolean) {
  if (
    (!variant && !draft.sku.trim()) ||
    !draft.name.trim() ||
    !draft.unit.trim() ||
    !isWholeNumber(draft.reorder)
  )
    return "Enter SKU, name, unit and a whole reorder quantity"
  return null
}

export function validateVariant(option: string, rows: VariantDraft[], bin: string) {
  const validRow = rows.every(
    (row) => row.value.trim() && row.sku.trim() && isQuantity(row.quantity),
  )
  const distinctSku = new Set(rows.map((row) => row.sku.trim().toUpperCase())).size === rows.length
  const distinctValue =
    new Set(rows.map((row) => row.value.trim().toLowerCase())).size === rows.length
  const validLocation = !rows.some((row) => Number(row.quantity) > 0) || !!bin
  return option.trim() && validRow && distinctSku && distinctValue && validLocation
    ? null
    : "Enter distinct variant options and SKUs, whole quantities, and a bin for starting stock"
}
