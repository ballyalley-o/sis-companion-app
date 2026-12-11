export const LENGTH_UNIT = ["m", "cm", "mm", "in", "ft"] as const
export type LengthUnit = (typeof LENGTH_UNIT)[number]
export const measurementLabel = (item: {
  measurement_value?: number
  measurement_unit?: string
}) =>
  item.measurement_value != null && item.measurement_unit
    ? ` (${item.measurement_value} ${item.measurement_unit})`
    : ""
export type KitDraft = {
  name: string
  quantity: string
  measurement_value?: string
  measurement_unit?: LengthUnit
  missing_quantity?: string
  missing_note?: string
}
export type KitContent = {
  name: string
  quantity: number
  measurement_value?: number
  measurement_unit?: LengthUnit
  missing_quantity?: number
  missing_note?: string
}
export function kitDraft(e: { kit_items?: KitContent[]; kit_contents?: string[] }): KitDraft[] {
  const items: KitContent[] =
    e.kit_items || (e.kit_contents || []).map((name) => ({ name, quantity: 1 }))
  return items.map((item) => ({
    name: item.name,
    quantity: String(item.quantity),
    measurement_value: item.measurement_value == null ? "" : String(item.measurement_value),
    measurement_unit: item.measurement_unit,
    missing_quantity: String(item.missing_quantity || 0),
    missing_note: item.missing_note || "",
  }))
}
export const validKit = (items: KitDraft[]) =>
  items.length <= 100 &&
  items.every(
    (item) =>
      item.name.trim() &&
      item.name.trim().length <= 160 &&
      (!item.measurement_unit
        ? !item.measurement_value
        : LENGTH_UNIT.includes(item.measurement_unit) &&
          Boolean(item.measurement_value?.trim()) &&
          Number.isFinite(Number(item.measurement_value)) &&
          Number(item.measurement_value) > 0 &&
          Number(item.measurement_value) <= 1000000) &&
      /^[1-9]\d{0,3}$|^10000$/.test(item.quantity) &&
      /^(0|[1-9]\d{0,3}|10000)$/.test(item.missing_quantity ?? "0") &&
      Number(item.missing_quantity || 0) <= Number(item.quantity) &&
      (!Number(item.missing_quantity) || Boolean(item.missing_note?.trim())),
  ) &&
  new Set(items.map((item) => item.name.trim().toLowerCase())).size === items.length
export const kitPayload = (items: KitDraft[]) =>
  items.map((item) => ({
    name: item.name.trim(),
    quantity: Number(item.quantity),
    ...(item.measurement_unit
      ? {
          measurement_value: Number(item.measurement_value),
          measurement_unit: item.measurement_unit,
        }
      : { measurement_value: null, measurement_unit: null }),
    ...(Number(item.missing_quantity)
      ? {
          missing_quantity: Number(item.missing_quantity),
          missing_note: item.missing_note?.trim() || "",
        }
      : {}),
  }))
export function equipmentProfile(e: Record<string, any>) {
  const text = `${e.category || e.equipment_type || ""} ${e.name || ""}`
  return {
    registration:
      e.track_registration ??
      Boolean(
        e.registration_number ||
          e.registration_expiry ||
          /\b(vehicle|truck|trailer|ute)\b/i.test(text),
      ),
    service:
      e.track_service ??
      Boolean(
        e.last_serviced ||
          e.next_service_date ||
          e.maintenance_status ||
          /\b(vehicle|truck|rig|compressor|vacuum|telehandler)\b/i.test(text),
      ),
  }
}
