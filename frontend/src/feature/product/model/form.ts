import type { ProductDraft, VariantDraft } from "feature/product/model/type"

export const isWholeNumber = (value: string) => /^\d+$/.test(value)
export const isQuantity = (value: string) => isWholeNumber(value) && Number(value) <= 100000000
export const productDetails = (draft: ProductDraft) => ({
  name: draft.name.trim(),
  ...(draft.terms ? { terms: draft.terms } : {}),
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
  if (rows.some((row) => row.bin_search?.trim() && !row.bin_id))
    return "Select a suggested variant bin, or clear its field to use the shared bin"
  const validRow = rows.every(
    (row) => row.value.trim() && row.sku.trim() && isQuantity(row.quantity),
  )
  const distinctSku = new Set(rows.map((row) => row.sku.trim().toUpperCase())).size === rows.length
  const distinctValue =
    new Set(rows.map((row) => row.value.trim().toLowerCase())).size === rows.length
  const validLocation =
    !rows.some((row) => Number(row.quantity) > 0) ||
    rows.every((row) => Number(row.quantity) === 0 || !!(row.bin_id || bin))
  return rows.length > 0 &&
    option.trim() &&
    validRow &&
    distinctSku &&
    distinctValue &&
    validLocation
    ? null
    : "Enter distinct variant options and SKUs, whole quantities, and a bin for starting stock"
}

export const normalizeSku = (sku: string) => sku.trim().toUpperCase()

export function skuFailure(error: unknown) {
  const failure = error as {
    detail?: { code?: string; product?: import("./type").SkuConflict }
    details?: { code?: string; product?: import("./type").SkuConflict }
  }
  const detail = failure?.detail || failure?.details
  return detail?.code === "sku_conflict" ? detail.product : undefined
}

export function variantRows(rows: VariantDraft[]) {
  return rows.map(({ value, sku, quantity, bin_id }) => ({
    value: value.trim(),
    sku: normalizeSku(sku),
    quantity: Number(quantity),
    ...(bin_id ? { bin_id } : {}),
  }))
}
