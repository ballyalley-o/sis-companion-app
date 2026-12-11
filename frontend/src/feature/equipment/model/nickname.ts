export type EquipmentNickname = { nicknames?: string[]; nickname?: string }
export const equipmentNicknames = (equipment: EquipmentNickname): string[] =>
  equipment.nicknames ?? (equipment.nickname ? [equipment.nickname] : [])
