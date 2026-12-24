export type EquipmentHandover = {
  id: string
  record_number?: string
  equipment_id: string
  equipment_code: string
  equipment_name?: string
  action: string
  event_time?: string
  handed_over_by?: string
  received_by?: string
  rig_number?: string
  destination?: string
  warehouse_id: string
  due_back?: string
  condition?: string
  kit_checklist?: { name: string; status: "present" | "missing"; reviewed?: boolean }[]
  stock_takes?: { name: string; sku: string; bin_code: string; quantity: number; unit: string }[]
  accessory_check?: string
  missing_items_damage?: string
  photo_reference?: string
  notes?: string
  photos?: string[]
  collector_signature?: [number, number][][] | null
  collector_signed?: boolean
  recorded_by?: string
  signature_waived?: boolean
  verification_status?: string
  indefinite?: boolean
  source?: string
  date_precision?: string
}

export function recordDate(value?: string | null) {
  if (!value) return "—"
  if (/^\d{4}-\d{2}-\d{2}$/.test(value))
    return new Date(`${value}T00:00:00`).toLocaleDateString("en-AU", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    })
  return new Date(value).toLocaleString("en-AU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}
