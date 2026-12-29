import { View } from "react-native"
import { Body } from "component/ui"
import { radius, spacing, useTheme } from "design/theme"
import { equipmentNicknames, type EquipmentNickname } from "feature/equipment/model/nickname"
export function NicknameChip({
  equipment,
  compact = false,
}: {
  equipment: EquipmentNickname
  compact?: boolean
}) {
  const { colors } = useTheme()
  const names = equipmentNicknames(equipment)
  if (!names.length) return null
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
      {names.map((name) => (
        <Body
          key={name}
          style={{
            fontSize: compact ? 11 : 13,
            lineHeight: compact ? 15 : 18,
            paddingHorizontal: compact ? spacing.sm : 10,
            paddingVertical: compact ? 2 : 6,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surfaceTertiary,
            borderRadius: radius.pill,
            flexShrink: 1,
          }}
        >
          {name}
        </Body>
      ))}
    </View>
  )
}
