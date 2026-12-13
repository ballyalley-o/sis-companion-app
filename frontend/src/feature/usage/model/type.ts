export type Period = "week" | "month" | "year"
export type Quantity = { issued: number; returned: number; net: number }
export type Material = {
  product_id: string
  name: string
  sku: string
  unit: string
  issued: number
  returned: number
  lines: number
}
export type Detail = Quantity & {
  rig_id: string
  rig: string
  product_id: string
  name: string
  sku: string
  unit: string
}
export type Report = {
  start: string
  end_exclusive: string
  timezone: string
  basis: string
  selected_product_id: string | null
  unit: string | null
  mixed_units: boolean
  summary: {
    rig_count: number
    material_count: number
    movement_lines: number
    unassigned_lines: number
  }
  materials: Material[]
  rigs: { id: string; number: string }[]
  ranking: (Quantity & { rig_id: string; rig: string; unit: string })[]
  trend: (Quantity & { period: string })[]
  detail: Detail[]
  pricing: { message: string }
}
