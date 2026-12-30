import { Body } from "component/ui"
import { radius, spacing, useTheme } from "design/theme"
import type { RecordRow } from "feature/equipment/model/record"
import { View } from "react-native"

export function KitHighlight({ row }: { row: RecordRow }) {
  const { colors } = useTheme()
  if (!row.kit_highlights?.length) return null
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, marginTop: 4 }}>
      {row.kit_highlights.map(({ name, state, quantity, unit }) => (
        <Body
          key={name}
          style={{
            color:
              state === "missing"
                ? colors.error
                : state === "unchecked"
                ? colors.warning
                : colors.success,
            backgroundColor: colors.surfaceTertiary,
            borderRadius: radius.pill,
            paddingHorizontal: spacing.sm,
            paddingVertical: 2,
            fontSize: 11,
            lineHeight: 16,
            fontWeight: "700",
            flexShrink: 1
          }}
        >
          {state === "present" ? "✓ " : state === "unchecked" ? "Unchecked · " : "Missing · "}
          {name}
          {unit ? ` · ${quantity} ${unit}` : quantity > 1 ? ` × ${quantity}` : ""}
        </Body>
      ))}
    </View>
  )
}
