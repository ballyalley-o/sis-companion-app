import { useEffect } from "react"
import * as WebBrowser from "expo-web-browser"
import { useRouter } from "expo-router"
import { View } from "react-native"
import { Body, Button, Header } from "component/ui"
import { PATH } from "route/path"
import { spacing, useTheme } from "design/theme"

export default function MicrosoftCallback() {
  const router = useRouter()
  const { colors } = useTheme()
  useEffect(() => { WebBrowser.maybeCompleteAuthSession() }, [])
  return <View style={{ flex: 1, backgroundColor: colors.surface }}><Header title="Microsoft sign-in" back={false} />
    <View style={{ padding: spacing.xl, gap: spacing.lg }}><Body>Completing Microsoft sign-in. If this window stays open, return to the window where you started.</Body><Button title="Return to sign in" onPress={() => router.replace(PATH.LOGIN)} /></View>
  </View>
}
