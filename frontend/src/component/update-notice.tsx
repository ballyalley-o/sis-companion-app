import { useEffect, useState } from "react"
import { Platform, View } from "react-native"
import { RELEASE } from "config/release.config"
import { Body, Button, Row } from "component/ui"
import { spacing, useTheme } from "design/theme"
export function UpdateNotice() {
  const [available, setAvailable] = useState(false)
  const { colors } = useTheme()
  useEffect(() => {
    if (__DEV__ || Platform.OS !== "web" || !RELEASE.build || RELEASE.build === "development")
      return
    let active = true
    const check = async () => {
      try {
        const response = await fetch("/release.json", { cache: "no-store" })
        if (!response.ok) return
        const remote = await response.json()
        if (active && typeof remote.build === "string") setAvailable(remote.build !== RELEASE.build)
      } catch {
        /* Offline users keep their current session. */
      }
    }
    void check()
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void check()
    }, 60000)
    const focus = () => {
      if (document.visibilityState === "visible") void check()
    }
    document.addEventListener("visibilitychange", focus)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener("visibilitychange", focus)
    }
  }, [])
  if (!available) return null
  return (
    <View
      style={{
        padding: spacing.sm,
        backgroundColor: colors.surfaceTertiary,
        borderBottomWidth: 1,
        borderColor: colors.border,
      }}
    >
      <Row style={{ flexWrap: "wrap" }}>
        <Body>A new version is available. Save your work before reloading.</Body>
        <Button
          title="Reload app"
          variant="secondary"
          onPress={() => {
            if (Platform.OS === "web") window.location.reload()
          }}
        />
      </Row>
    </View>
  )
}
