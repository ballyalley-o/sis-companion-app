type RigReference = { number?: string; legion_id?: string }
export function rigNumber(rig: RigReference | string) {
  const value = String(typeof rig === "string" ? rig : rig.number || rig.legion_id || "").trim()
  const match = /^(?:(?:RIG[\s-]*|LGN0|R)[\s-]*)?0*(\d+)$/i.exec(value)
  return match ? String(Number(match[1])) : value
}
export function rigLabel(rig: RigReference | string) {
  const number = rigNumber(rig)
  return /^\d+$/.test(number) ? `RIG-${number.padStart(2, "0")}` : number || "Rig account"
}
export function rigOptionLabel(rig: RigReference | string) {
  const number = rigNumber(rig)
  return /^\d+$/.test(number) ? `R${number.padStart(2, "0")}` : number || "Rig"
}
export function requestRigLabel(rig: RigReference | string) {
  return `Rig no.: ${rigNumber(rig) || "Not selected"}`
}
export function ownerLabel(label: string, kind?: string) {
  return kind === "rig" || /^(?:RIG[\s-]*|LGN0|R)\d+$/i.test(label) ? rigLabel(label) : label
}
