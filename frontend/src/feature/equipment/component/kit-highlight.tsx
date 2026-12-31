import { Body, Icon } from "component/ui"
import { spacing, useTheme } from "design/theme"
import { AccessoryTip } from "feature/equipment/component/accessory-tip"
import { accessory } from "feature/equipment/model/accessory"
import type { RecordRow } from "feature/equipment/model/record"
import { View } from "react-native"

export function KitHighlight({ row, compact = false }: { row: RecordRow; compact?: boolean }) {
  const { colors } = useTheme()
  if (!row.kit_highlights?.length) return null
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: spacing.xs,
        marginTop: compact ? 0 : 4
      }}
    >
      {!compact && <Body style={{ fontSize: 12, color: colors.muted }}>Accessories</Body>}
      {row.kit_highlights.map((item) => {
        const { icon, name, detail } = accessory(item, row.kit_items)
        const color =
          item.state === "missing"
            ? colors.error
            : item.state === "unchecked"
            ? colors.warning
            : colors.success
        return (
          <AccessoryTip key={item.name} name={name} detail={detail}>
            <View
              style={{
                width: compact ? 26 : 32,
                height: compact ? 26 : 32,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.surfaceTertiary,
                borderRadius: 4
              }}
            >
              <Icon name={icon} size={compact ? 16 : 19} color={color} />
              {item.state !== "present" && (
                <View
                  style={{
                    position: "absolute",
                    right: 0,
                    bottom: 0,
                    borderRadius: 7,
                    backgroundColor: colors.surfaceTertiary
                  }}
                >
                  <Icon
                    name={item.state === "missing" ? "alert-circle" : "help-circle"}
                    size={13}
                    color={color}
                  />
                </View>
              )}
            </View>
          </AccessoryTip>
        )
      })}
    </View>
  )
}
