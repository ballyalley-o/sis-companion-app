import { Redirect, useLocalSearchParams, useRouter } from "expo-router"
import { View } from "react-native"
import { Body, Button, Header, Loading } from "component/ui"
import { spacing, useTheme } from "design/theme"
import { labelDestination, type LabelTarget } from "feature/label/model/destination"
import { useApi } from "lib/hook"
import { PATH } from "route/path"
import { useAuth } from "state/auth"

export default function ScanLabel() {
  const { token } = useLocalSearchParams<{ token: string }>()
  const { user, ready } = useAuth()
  const router = useRouter()
  const { colors } = useTheme()
  const valid = typeof token === "string" && /^[A-Za-z0-9_-]{8}$/.test(token)
  const lookup = useApi<LabelTarget>(ready && user && valid ? `/scan/q/${token}` : null)

  if (!ready) return <Loading />
  if (valid && !user) return <Redirect href={{ pathname: PATH.LOGIN, params: { returnTo: `/q/${token}` } }} />
  if (valid && lookup.isFetching) return <Loading />
  if (valid && !lookup.isError && lookup.data) return <Redirect href={labelDestination(lookup.data)} />

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header title="QR label" />
      <View style={{ padding: spacing.lg, gap: spacing.md }}>
        <Body>{lookup.error?.message || "This QR label is invalid."}</Body>
        {valid && <Button title="Try again" onPress={() => void lookup.refetch()} />}
        <Button title="Home" variant="ghost" onPress={() => router.replace(PATH.TAB)} />
      </View>
    </View>
  )
}
