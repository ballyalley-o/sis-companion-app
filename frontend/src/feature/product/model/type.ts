export type ProductFormProps = { id?: string; wh?: string; addVariant?: boolean }
export type ProductDraft = {
  sku: string
  name: string
  description: string
  terms?: string[]
  unit: string
  reorder: string
}
export type VariantDraft = {
  key: string
  value: string
  sku: string
  quantity: string
  bin_id?: string
  bin_search?: string
  bin_open?: boolean
}
export type StockDraft = { bin: string; quantity: string; expected: number }
export type BinLocation = {
  id: string
  code: string
  active?: boolean
  on_map?: boolean
  name?: string
  location_name?: string
  aliases?: string[]
  location_kind?: "rack" | "container" | "yard" | "storeroom"
}
export type VariantSummary = { id: string; sku: string; name?: string; variant_value: string }
export type ProductRecord = {
  updated_at?: string
  id: string
  sku: string
  name: string
  description?: string
  terms?: string[]
  unit: string
  reorder_level: number
  variant_group_id?: string
  variant_group_name?: string
  variant_option?: string
  variant_value?: string
  variants?: VariantSummary[]
  locations: {
    bin_id: string
    bin_code?: string
    warehouse_id?: string
    qty: number
    used_qty?: number
    used_review?: boolean
    available_qty?: number
    reserved_qty?: number
  }[]
}

export type OpeningLocation = {
  warehouse_id: string
  bin_id: string
  bin_code: string
  quantity: number
}

export type SkuConflict = {
  id: string
  sku: string
  name: string
  archived?: boolean
  unit?: string
  variant_group_id?: string
  variant_group_name?: string
  variant_option?: string
  variant_value?: string
}
export type SkuCheck = {
  conflict: SkuConflict | null
  can_archive: boolean
  archive_blocker: string | null
}
