export type Position = { x: number; y: number; width: number; height: number }
export function calendarPosition(anchor: Position, width: number, height: number) {
  const panelWidth = Math.min(360, width - 24)
  const below = anchor.y + anchor.height + 6
  const top = below + 580 <= height - 12 ? below : Math.max(12, anchor.y - 586)
  return {
    left: Math.max(12, Math.min(anchor.x, width - panelWidth - 12)),
    top,
    width: panelWidth,
    maxHeight: Math.max(100, height - top - 12),
  }
}
