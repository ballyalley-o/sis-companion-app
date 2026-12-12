export type EquipmentPage = { scope: string; page: number }

export function equipmentPage(state: EquipmentPage, scope: string) {
  return state.scope === scope ? state.page : 1
}

export function changeEquipmentPage(state: EquipmentPage, scope: string, update: number | ((page: number) => number)): EquipmentPage {
  const current = equipmentPage(state, scope)
  return { scope, page: Math.max(1, typeof update === "function" ? update(current) : update) }
}
