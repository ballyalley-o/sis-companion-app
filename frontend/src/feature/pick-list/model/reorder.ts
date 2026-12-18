export function moveLine<T>(items: T[], from: number, to: number): T[] {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from >= items.length ||
    to >= items.length ||
    from === to
  )
    return items
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}
export function dropIndex(positions: { y: number; height: number }[], from: number, dy: number) {
  if (!positions[from]) return from
  const center = positions[from].y + positions[from].height / 2 + dy
  let target = from,
    distance = Infinity
  positions.forEach((position, index) => {
    if (!position) return
    const next = Math.abs(center - position.y - position.height / 2)
    if (next < distance) {
      distance = next
      target = index
    }
  })
  return target
}
