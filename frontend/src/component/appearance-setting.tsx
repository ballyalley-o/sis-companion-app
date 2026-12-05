import { View } from "react-native"
import { Body, Card, ChipRow, H3 } from "component/ui"
import { setColorScheme, spacing, useTheme } from "design/theme"

export function AppearanceSetting() {
  const { preference } = useTheme()
  return <Card testID="appearance-setting" style={{ gap: spacing.md }}>
    <H3>Appearance</H3>
    <Body>Warm white and silver, or a darker workspace. Saved on this device.</Body>
    <View style={{ marginHorizontal: -spacing.lg }}>
      <ChipRow testIDPrefix="appearance" value={preference} onChange={setColorScheme} options={[
        { value: "light", label: "Light" },
        { value: "dark", label: "Dark" },
        { value: "system", label: "System" },
      ]} />
    </View>
  </Card>
}
