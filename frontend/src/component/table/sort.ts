const textOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })

export type Sort = { key: string; direction: "asc" | "desc" }
export type SortValue = string | number | null | undefined
export const nextSort = (current: Sort, key: string): Sort => ({
  key,
  direction: current.key === key && current.direction === "asc" ? "desc" : "asc",
})
export function compareAudit(a: SortValue, b: SortValue, direction: Sort["direction"]) {
  const time = (value: SortValue) => {
    if (typeof value === "number") return value * 1000
    if (!value) return NaN
    const micros = value.match(/\.\d{3}(\d{1,3})/)?.[1] ?? ""
    return Date.parse(value) * 1000 + Number(micros.padEnd(3, "0"))
  }
  const left = time(a)
  const right = time(b)
  if (!Number.isFinite(left) || !Number.isFinite(right))
    return Number.isFinite(right) ? 1 : Number.isFinite(left) ? -1 : 0
  return direction === "desc" ? right - left : left - right
}

export function sortRows<T>(rows: T[], sort: Sort, value: (row: T, key: string) => SortValue) {
  return [...rows].sort((a, b) => {
    const left = value(a, sort.key),
      right = value(b, sort.key)
    if (sort.key === "created_at" || sort.key === "updated_at")
      return compareAudit(left, right, sort.direction)
    const missing = (v: SortValue) => v == null || v === ""
    if (missing(left) || missing(right)) return Number(missing(left)) - Number(missing(right))
    const result =
      typeof left === "number" && typeof right === "number"
        ? left - right
        : textOrder.compare(String(left), String(right))
    return sort.direction === "asc" ? result : -result
  })
}
