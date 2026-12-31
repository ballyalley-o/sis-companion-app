import { useTheme } from "design/theme"
import { Pressable, Text, View } from "react-native"

export function PageNumber({
  page,
  pages,
  onChange,
  busy = false,
}: {
  page: number
  pages: number
  onChange: (n: number) => void
  busy?: boolean
}) {
  const { colors } = useTheme()
  if (pages <= 1 && page <= 1) return null
  const slots = [...new Set([1, page - 1, page, page + 1, pages])]
    .filter((n) => n > 0 && n <= pages)
    .sort((a, b) => a - b)
  function link(n: number, label: string, hint: string) {
    const selected = n === page,
      disabled = busy || n < 1 || n > pages || selected
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={hint}
        accessibilityState={{ selected, disabled }}
        disabled={disabled}
        onPress={() => onChange(n)}
        style={{
          minWidth: 34,
          minHeight: 36,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 4,
          backgroundColor: selected ? colors.onSurface : "transparent",
          opacity: disabled && !selected ? 0.45 : 1,
        }}
      >
        <Text
          style={{
            fontSize: 14,
            fontWeight: "600",
            color: selected ? colors.surface : colors.onSurface,
          }}
        >
          {label}
        </Text>
      </Pressable>
    )
  }
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 6,
      }}
    >
      {link(page - 1, "‹", "Previous page")}
      {slots.map((n, i) => (
        <View key={n} style={{ flexDirection: "row", alignItems: "center" }}>
          {n - slots[i - 1] > 1 && <Text style={{ color: colors.muted }}>…</Text>}
          {link(n, String(n), "Page " + n + " of " + pages)}
        </View>
      ))}
      {link(page + 1, "›", "Next page")}
    </View>
  )
}
