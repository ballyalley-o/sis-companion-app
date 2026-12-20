import { useTheme } from "design/theme"
import { nextSort, Sort } from "./sort"
export function SortHeader({
  label,
  field,
  sort,
  onSort,
}: {
  label: string
  field: string
  sort: Sort
  onSort: (value: Sort) => void
}) {
  const { colors } = useTheme()
  const active = sort.key === field
  return (
    <button
      type="button"
      aria-label={`Sort by ${label}${active ? `, ${sort.direction === "asc" ? "ascending" : "descending"}` : ""}`}
      onClick={() => onSort(nextSort(sort, field))}
      style={{
        background: "none",
        border: 0,
        padding: "4px 0",
        minHeight: 28,
        color: active ? colors.onSurface : colors.muted,
        font: "inherit",
        fontWeight: 700,
        textAlign: "left",
        cursor: "pointer",
      }}
    >
      {label}{" "}
      <span aria-hidden="true">{active ? (sort.direction === "asc" ? "↑" : "↓") : "↕"}</span>
    </button>
  )
}
