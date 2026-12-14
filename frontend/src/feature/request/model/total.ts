export function requestTotal(lines: { qty: number; unit?: string }[]) {
  const units = new Map<string, number>()
  for (const line of lines) {
    const unit = line.unit || "ea"
    units.set(unit, (units.get(unit) || 0) + line.qty)
  }
  return [...units].map(([unit, qty]) => `${qty} ${unit}`).join(" · ")
}
