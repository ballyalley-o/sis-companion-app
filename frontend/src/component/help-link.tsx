import { Alert, Linking, Pressable } from "react-native"
import { usePathname } from "expo-router"
import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons"
import { GLOBAL } from "config/global.config"
import { useDensity, useTheme } from "design/theme"
import { helpTopic, helpUrl } from "lib/tool/help"

export function HelpLink() {
    const pathname = usePathname()
    const { colors } = useTheme()
    const d = useDensity()
    const topic = helpTopic(pathname)
    const url = helpUrl(GLOBAL.DOCUMENTATION_URL, topic)
    if (!url) return null
    return <Pressable testID={`help-${topic}`} accessibilityRole="link" accessibilityLabel="Help for this screen, opens in browser" onPress={() => {
        Linking.openURL(url).catch(() => Alert.alert("Help centre unavailable", "Please try again or contact your administrator."))
    }} style={{ width: d.action, height: d.action, flexShrink: 0, alignItems: "center", justifyContent: "center" }}>
        <MaterialDesignIcons name="help-circle-outline" size={d.icon} color={colors.onSurfaceSecondary} />
    </Pressable>
}
