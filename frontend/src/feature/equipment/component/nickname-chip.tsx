import { View } from "react-native"
import { Body } from "component/ui"
import { spacing, useTheme } from "design/theme"
import { equipmentNicknames, type EquipmentNickname } from "feature/equipment/model/nickname"
export function NicknameChip({ equipment }: { equipment: EquipmentNickname }) {
  const { colors } = useTheme()
  const names = equipmentNicknames(equipment)
  if (!names.length) return null
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
      {names.map((name) => (
        <Body
          key={name}
          style={{
            fontSize: 13,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surfaceTertiary,
            borderRadius: 6,
            flexShrink: 1,
          }}
        >
          {name}
        </Body>
      ))}
    </View>
  )
}
