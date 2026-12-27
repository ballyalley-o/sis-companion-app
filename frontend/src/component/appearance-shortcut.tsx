import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons"
import { Pressable } from "react-native"
import { radius, setColorScheme, useDensity, useTheme } from "design/theme"

export function AppearanceShortcut() {
  const { colors, scheme } = useTheme()
  const d = useDensity()
  const next = scheme === "dark" ? "light" : "dark"
  return <Pressable testID="dashboard-appearance-button" accessibilityRole="button" accessibilityLabel={`Switch to ${next} appearance`} accessibilityHint="Choose System under More, Settings, Appearance." onPress={() => setColorScheme(next)} style={({ pressed }) => ({ width: d.action, height: d.action, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, opacity: pressed ? 0.65 : 1 })}>
    <MaterialDesignIcons name={next === "light" ? "weather-sunny" : "weather-night"} size={d.icon} color={colors.onSurface} />
  </Pressable>
}
