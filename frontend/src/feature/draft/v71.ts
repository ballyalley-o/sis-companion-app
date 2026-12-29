// Missing catalogue candidates from the 18 December V71 / R23 count.
// The count belongs to the rig and must never become warehouse opening stock.
export const v71 = {
  tool: [
    ["HQ drill rod (0.5m)", 1],
    ['Wash-bore sub, 2 3/8 in female × female', 3],
    ["PCD wash-bore bit", 2],
    ["Blade wash-bore bit", 2],
    ["HQ overshot", 1],
    ["Trestle", 2],
    ["Wheel chock set", 1],
    ["HQ catcher spring", 2],
    ["HQ blow-out sub", 1],
    ["Water swivel seal kit", 1],
  ],
  equipment: [
    ["Ryobi drill", 2],
    ["Ryobi disc cutter", 1],
    ["Flexi trash pump", 1],
    ["Generator battery", 1],
    ["Ryobi battery", 2],
    ["Ryobi charger", 1],
  ],
  consumable: [
    ["Rod grease", 1],
    ["HQ core split", 21],
  ],
} as const

export function v71Drafts<T>(kind: keyof typeof v71, value: (name: string) => T) {
  return v71[kind].map(([name, count], index) => ({
    id: `v71-r23:${kind}:${index}`,
    title: name,
    note: `V71 / R23 · counted ${count} · review before creating`,
    value: value(name),
  }))
}
