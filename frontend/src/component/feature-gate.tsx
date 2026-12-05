import type { ReactNode } from "react"
import { View } from "react-native"
import { Redirect, usePathname, useRouter } from "expo-router"
import { Body, Button, ErrorState, Header, Loading } from "component/ui"
import { type Feature, useFeatures } from "lib/feature"
import { useAuth } from "state/auth"
import { PATH } from "route/path"
import { spacing, useTheme } from "design/theme"

export function FeatureGate({ feature, children }: { feature: Feature; children: ReactNode }) {
  const { user, ready } = useAuth()
  const path = usePathname()
  const settings = useFeatures()
  const { colors } = useTheme()
  const router = useRouter()
  if (!ready) return <Loading />
  if (!user) return <Redirect href={{ pathname: PATH.LOGIN, params: { returnTo: path } }} />
  if (settings.data && settings.enabled(feature)) return children
  return <View style={{ flex: 1, backgroundColor: colors.surface }}>
    <Header title="App feature" />
    {settings.isLoading ? <Loading /> : settings.isError ? <ErrorState message={settings.error.message} onRetry={settings.refetch} /> : <View style={{ padding: spacing.lg, gap: spacing.lg }}>
      <Body>This feature is currently disabled by your administrator. Its records have been kept.</Body>
      <Button title="Back to Home" onPress={() => router.replace(PATH.TAB)} />
    </View>}
  </View>
}
