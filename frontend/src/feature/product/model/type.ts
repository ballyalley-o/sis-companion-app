export type ProductFormProps = { id?: string; wh?: string }
export type ProductDraft = {
  sku: string
  name: string
  description: string
  unit: string
  reorder: string
}
export type VariantDraft = { key: string; value: string; sku: string; quantity: string }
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
export type ProductRecord = {
  id: string
  sku: string
  name: string
  description?: string
  unit: string
  reorder_level: number
  locations: { bin_id: string; bin_code?: string; warehouse_id?: string; qty: number }[]
}

export type OpeningLocation = {
  warehouse_id: string
  bin_id: string
  bin_code: string
  quantity: number
}
