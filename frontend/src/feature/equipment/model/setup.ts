export type KitDraft = { name: string; quantity: string }
export type KitContent = { name: string; quantity: number }
export function kitDraft(e: { kit_items?: KitContent[]; kit_contents?: string[] }): KitDraft[] {
  return (e.kit_items || (e.kit_contents || []).map((name) => ({ name, quantity: 1 }))).map(
    (item) => ({ name: item.name, quantity: String(item.quantity) }),
  )
}
export const validKit = (items: KitDraft[]) =>
  items.length <= 100 &&
  items.every(
    (item) =>
      item.name.trim() &&
      item.name.trim().length <= 160 &&
      /^[1-9]\d{0,3}$|^10000$/.test(item.quantity),
  ) &&
  new Set(items.map((item) => item.name.trim().toLowerCase())).size === items.length
export const kitPayload = (items: KitDraft[]) =>
  items.map((item) => ({ name: item.name.trim(), quantity: Number(item.quantity) }))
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
