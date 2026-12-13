import { View } from "react-native"
import { useTheme } from "design/theme"

export function NetBar({ value, maximum }: { value: number; maximum: number }) {
  const { colors } = useTheme()
  const width = maximum ? (Math.abs(value) / maximum) * 50 : 0
  return (
    <View
      style={{
        height: 12,
        backgroundColor: colors.surfaceTertiary,
        position: "relative",
        overflow: "hidden",
      }}
    >
      <View
        style={{
          position: "absolute",
          left: "50%",
          top: 0,
          bottom: 0,
          width: 1,
          backgroundColor: colors.border,
        }}
      />
      <View
        style={{
          position: "absolute",
          left: `${value < 0 ? 50 - width : 50}%`,
          width: `${width}%`,
          top: 0,
          bottom: 0,
          backgroundColor: value < 0 ? colors.success : colors.info,
        }}
      />
    </View>
  )
}

