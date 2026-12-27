import { InteractionStyle } from "design/interaction"
import { UpdateNotice } from "component/update-notice"
import { bindWebViewport } from "lib/tool/web-viewport"
import { QueryClientProvider } from "@tanstack/react-query"
import { useFonts } from "expo-font"
import { Stack } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { useEffect } from "react"
import { LogBox, Platform, View } from "react-native"
import { KeyboardProvider } from "react-native-keyboard-controller"
import { SafeAreaProvider } from "react-native-safe-area-context"

import { ErrorBoundary } from "component/error-boundary"
import { queryClient } from "state/query-client"
import { AuthProvider } from "state/auth"
import { ToastProvider } from "component/ui"
import { loadColorScheme, useTheme } from "design/theme"

// Disable logbox errors etc so that users can see the app
// and agent works as expected.
LogBox.ignoreAllLogs(true)

export default function RootLayout() {
  const { colors, scheme } = useTheme()
  useEffect(() => { void loadColorScheme() }, [])
  useEffect(() => {
    if (Platform.OS !== "web") return
    return bindWebViewport(window, document)
  }, [])
  useEffect(() => {
    if (Platform.OS !== "web") return
    document.documentElement.style.backgroundColor = colors.surface
    document.body.style.backgroundColor = colors.surface
    document.documentElement.style.colorScheme = scheme
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", colors.surface)
    document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.setAttribute("content", scheme === "dark" ? "black-translucent" : "default")
  }, [colors.surface, scheme])
  // Prewarm icon + brand fonts so icons render in Expo Go (Android) too.
  const [loaded, error] = useFonts({
    MaterialDesignIcons: require("@react-native-vector-icons/material-design-icons/fonts/MaterialDesignIcons.ttf"),
    "BarlowCondensed-Bold": require("../asset/font/BarlowCondensed-Bold.ttf"),
    "BarlowCondensed-SemiBold": require("../asset/font/BarlowCondensed-SemiBold.ttf"),
    Manrope: require("../asset/font/Manrope.ttf"),
  })
  if (!loaded && !error) return <View style={{ flex: 1, backgroundColor: colors.surface }} />

  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <KeyboardProvider>
            <AuthProvider>
              <ToastProvider>
                <InteractionStyle />
                <StatusBar style={scheme === "light" ? "dark" : "light"} />
                <UpdateNotice />
                <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface } }}><Stack.Screen name="notifications" options={{ presentation: Platform.OS === "web" ? "transparentModal" : "card", animation: "none", contentStyle: { backgroundColor: "transparent" } }} /></Stack>
              </ToastProvider>
            </AuthProvider>
          </KeyboardProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  )
}
