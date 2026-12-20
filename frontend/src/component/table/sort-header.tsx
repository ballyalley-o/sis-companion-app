import { Pressable, Text } from "react-native"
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
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Sort by ${label}${active ? `, ${sort.direction === "asc" ? "ascending" : "descending"}` : ""}`}
      onPress={() => onSort(nextSort(sort, field))}
      style={{ minHeight: 32, justifyContent: "center" }}
    >
      <Text
        style={{ color: active ? colors.onSurface : colors.muted, fontSize: 12, fontWeight: "700" }}
      >
        {label} {active ? (sort.direction === "asc" ? "↑" : "↓") : "↕"}
      </Text>
    </Pressable>
  )
}
