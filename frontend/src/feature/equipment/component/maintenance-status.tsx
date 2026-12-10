import { View } from "react-native"
import { Body, Icon } from "component/ui"
import { useTheme } from "design/theme"
import { maintenanceDisplay } from "feature/equipment/model/maintenance"

export function MaintenanceStatus({ status, overdue }: { status?: string; overdue?: boolean }) {
  const { colors } = useTheme()
  const { label, tone } = maintenanceDisplay(status, overdue)
  return (
    <View
      accessibilityLabel={[label, status && status !== label ? `Recorded condition: ${status}` : ""]
        .filter(Boolean)
        .join(". ")}
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        maxWidth: "100%",
        gap: 5,
        borderRadius: 3,
        paddingHorizontal: 6,
        paddingVertical: 3,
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
  )
}
