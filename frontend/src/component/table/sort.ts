const textOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })

export type Sort = { key: string; direction: "asc" | "desc" }
export type SortValue = string | number | null | undefined
export const nextSort = (current: Sort, key: string): Sort => ({
  key,
  direction: current.key === key && current.direction === "asc" ? "desc" : "asc",
})
export function sortRows<T>(rows: T[], sort: Sort, value: (row: T, key: string) => SortValue) {
  return [...rows].sort((a, b) => {
    const left = value(a, sort.key),
      right = value(b, sort.key)
    const missing = (v: SortValue) => v == null || v === ""
    if (missing(left) || missing(right)) return Number(missing(left)) - Number(missing(right))
    const result =
      typeof left === "number" && typeof right === "number"
        ? left - right
        : textOrder.compare(String(left), String(right))
    return sort.direction === "asc" ? result : -result
  })
}
