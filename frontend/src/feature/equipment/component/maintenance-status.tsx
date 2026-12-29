import { Body, Icon } from "component/ui"
import { badgeStyle, useDensity, useTheme } from "design/theme"
import { maintenanceDisplay } from "feature/equipment/model/maintenance"
import { View } from "react-native"

export function MaintenanceStatus({ status, overdue }: { status?: string; overdue?: boolean }) {
  const density = useDensity()
  const { colors } = useTheme()
  const { label, tone } = maintenanceDisplay(status, overdue)
  return (
    <View style={{ flexDirection: "row", maxWidth: "100%", flexShrink: 1 }}>
      <View
        accessibilityLabel={[
          label,
          status && status !== label ? `Recorded condition: ${status}` : "",
        ]
          .filter(Boolean)
          .join(". ")}
        style={{
          ...badgeStyle,
          minHeight: density.badge,
          backgroundColor: tone === "muted" ? "transparent" : `${colors[tone]}18`,
        }}
      >
        {tone !== "muted" && (
          <Icon
            name={tone === "success" ? "check-circle-outline" : "alert-circle-outline"}
            size={13}
            color={colors[tone]}
          />
        )}
        <Body style={{ fontSize: 12, lineHeight: 16, color: colors[tone], flexShrink: 1 }}>
          {label}
        </Body>
      </View>
    </View>
  )
}
