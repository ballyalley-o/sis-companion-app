export const LENGTH_UNIT = ["m", "cm", "mm", "in", "ft"] as const
export type LengthUnit = (typeof LENGTH_UNIT)[number]
export type QuantityMode = "quantity" | "measurement"
type Measurement = {
  quantity_mode?: QuantityMode
  measurement_value?: number
  measurement_unit?: LengthUnit
}
export const measurementLabel = (item: Measurement) =>
  item.measurement_value != null && item.measurement_unit
    ? ` (${item.measurement_value} ${item.measurement_unit})`
    : ""
export const kitAmount = (item: Measurement, amount: number) =>
  item.quantity_mode === "measurement"
    ? `${amount} ${item.measurement_unit}`
    : `${amount}${measurementLabel(item)}`
export type KitDraft = {
  tool_id?: string
  removable?: boolean
  permanent?: boolean
  equipment_id?: string
  stock_product_id?: string
  stock_sku?: string
  stock_bin_id?: string
  stock_bin_code?: string
  stock_unit?: string
  stock_issued_quantity?: number
  name: string
  quantity: string
  quantity_mode?: QuantityMode
  measurement_value?: string
  measurement_unit?: LengthUnit
  register_state?: "present" | "unchecked"
  missing_quantity?: string
  missing_note?: string
}
export type KitContent = Measurement & {
  tool_id?: string
  removable?: boolean
  permanent?: boolean
  equipment_id?: string
  stock_product_id?: string
  stock_sku?: string
  stock_bin_id?: string
  stock_bin_code?: string
  stock_unit?: string
  stock_issued_quantity?: number
  name: string
  quantity: number
  register_state?: "present" | "unchecked"
  missing_quantity?: number
  missing_note?: string
}
export function kitDraft(e: { kit_items?: KitContent[]; kit_contents?: string[] }): KitDraft[] {
  return (e.kit_items || (e.kit_contents || []).map((name) => ({ name, quantity: 1 }))).map(
    (item: KitContent) => ({
      name: item.name,
      tool_id: item.tool_id,
      equipment_id: item.equipment_id,
      permanent: item.permanent,
      removable: item.removable,
      stock_product_id: item.stock_product_id,
      stock_sku: item.stock_sku,
      stock_bin_id: item.stock_bin_id,
      stock_bin_code: item.stock_bin_code,
      stock_unit: item.stock_unit,
      stock_issued_quantity: item.stock_issued_quantity,
      quantity: String(item.quantity),
      measurement_value:
        item.measurement_value == null ? undefined : String(item.measurement_value),
      quantity_mode: item.quantity_mode || "quantity",
      measurement_unit:
        item.quantity_mode === "measurement" || item.measurement_value != null
          ? item.measurement_unit
          : undefined,
      register_state: item.register_state,
      missing_quantity: String(item.missing_quantity || 0),
      missing_note: item.missing_note || "",
    })
  )
}
const amountValid = (text: string, measured: boolean, zero = false) =>
  text.trim() !== "" &&
  /^\d+(\.\d+)?$/.test(text) &&
  Number.isFinite(Number(text)) &&
  Number(text) >= (zero ? 0 : measured ? Number.MIN_VALUE : 1) &&
  Number(text) <= (measured ? 1000000 : 10000) &&
  (measured || Number.isInteger(Number(text)))
export const validKit = (items: KitDraft[]) =>
  items.length <= 100 &&
  items.every((item) => {
    const measured = item.quantity_mode === "measurement"
    return (
      item.name.trim() &&
      item.name.trim().length <= 160 &&
      amountValid(item.quantity, measured) &&
      (!measured ||
        Boolean(item.measurement_unit && LENGTH_UNIT.includes(item.measurement_unit))) &&
      amountValid(item.missing_quantity ?? "0", measured, true) &&
      Number(item.missing_quantity || 0) <= Number(item.quantity) &&
      (!Number(item.missing_quantity) || Boolean(item.missing_note?.trim()))
    )
  }) &&
  new Set(items.map((item) => item.name.trim().toLowerCase())).size === items.length
export const kitPayload = (items: KitDraft[]) =>
  items.map((item) => ({
    name: item.name.trim(),
    ...(item.register_state ? { register_state: item.register_state } : {}),
    ...(item.tool_id ? { tool_id: item.tool_id } : {}),
    ...(item.equipment_id ? { equipment_id: item.equipment_id, ...(item.removable ? { removable: true } : item.permanent ? { permanent: true } : {}) } : {}),
    ...(item.stock_product_id
      ? { stock_product_id: item.stock_product_id, stock_sku: item.stock_sku || "" }
      : {}),
    ...(item.stock_issued_quantity
      ? {
          stock_bin_id: item.stock_bin_id,
          stock_bin_code: item.stock_bin_code,
          stock_unit: item.stock_unit,
          stock_issued_quantity: item.stock_issued_quantity,
        }
      : {}),
    quantity: Number(item.quantity),
    quantity_mode: item.quantity_mode || "quantity",
    measurement_value:
      item.quantity_mode === "measurement" || !item.measurement_value
        ? null
        : Number(item.measurement_value),
    measurement_unit:
      item.quantity_mode === "measurement" || item.measurement_value ? item.measurement_unit : null,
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
          /\b(vehicle|truck|trailer|ute)\b/i.test(text)
      ),
    service:
      e.track_service ??
      Boolean(
        e.last_serviced ||
          e.next_service_date ||
          e.maintenance_status ||
          /\b(vehicle|truck|rig|compressor|vacuum|telehandler)\b/i.test(text)
      ),
  }
}
