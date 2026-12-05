import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons"
import { Pressable } from "react-native"
import { radius, setColorScheme, useTheme } from "design/theme"

export function AppearanceShortcut() {
  const { colors, scheme } = useTheme()
  const next = scheme === "dark" ? "light" : "dark"
  return <Pressable testID="dashboard-appearance-button" accessibilityRole="button" accessibilityLabel={`Switch to ${next} appearance`} accessibilityHint="Choose System under More, Settings, Appearance." onPress={() => setColorScheme(next)} style={({ pressed }) => ({ width: 48, height: 48, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, opacity: pressed ? 0.65 : 1 })}>
    <MaterialDesignIcons name={next === "light" ? "weather-sunny" : "weather-night"} size={24} color={colors.onSurface} />
  </Pressable>
}
