import { useState } from "react"
import { PATH } from "route/path"
import { Pressable, RefreshControl, ScrollView, View } from "react-native"
import { useRouter } from "expo-router"
import { useQueryClient } from "@tanstack/react-query"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { api } from "lib/api"
import { fmtDate, useApi } from "lib/hook"
import {
  Body,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Header,
  Icon,
  IconName,
  Label,
  Loading,
  Row,
  useToast,
} from "component/ui"
import { makeStyles, spacing, useTheme } from "design/theme"

const useStyles = makeStyles((c) => ({ root: { flex: 1, backgroundColor: c.surface } }))
type Notification = {
  id: string
  title: string
  body: string
  at: string
  kind: string
  read: boolean
  ref?: { type: string; id: string }
}

const KIND: Record<
  string,
  { icon: IconName; color: "success" | "error" | "warning" | "info" | "brandPrimary" }
> = {
  success: { icon: "check-circle", color: "success" },
  error: { icon: "close-octagon", color: "error" },
  warning: { icon: "alert", color: "warning" },
  request: { icon: "clipboard-text-clock", color: "brandPrimary" },
  info: { icon: "information", color: "info" },
}

export default function Notifications() {
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const qc = useQueryClient()
  const q = useApi<Notification[]>("/notifications")

  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const markRead = async (id?: string) => {
    if (busy) return false
    setBusy(true)
    try {
      await api(id ? `/notifications/${id}/read` : "/notifications/read-all", { method: "POST" })
      await qc.invalidateQueries()
      return true
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not mark notifications read", "error")
      return false
    } finally {
      setBusy(false)
    }
  }
  const open = async (n: Notification) => {
    if (!n.read && !(await markRead(n.id))) return
    if (n.ref?.type === "request")
      router.push({ pathname: PATH.REQUEST_DETAIL, params: { id: n.ref.id } })
    else if (n.ref?.type === "equipment")
      router.push({ pathname: PATH.EQUIPMENT_DETAIL, params: { id: n.ref.id } })
    else if (n.ref?.type === "count")
      router.push({ pathname: PATH.COUNT_DETAIL, params: { id: n.ref.id } })
    else if (n.ref?.type === "product")
      router.push({ pathname: PATH.PRODUCT_DETAIL, params: { id: n.ref.id } })
    else if (n.ref?.type === "trip")
      router.push({ pathname: PATH.TRIP_DETAIL, params: { id: n.ref.id } })
    else if (n.ref?.type === "reorder") router.push(PATH.REORDER)
  }

  return (
    <View style={s.root} testID="notifications-screen">
      <Header
        title="Notifications"
        right={
          <Button
            testID="notifications-read-all"
            title="Mark all read"
            icon="check-all"
            variant="ghost"
            loading={busy}
            disabled={!q.data?.some((n) => !n.read)}
            onPress={() => {
              void markRead()
            }}
          />
        }
      />
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={(q.error as Error).message} onRetry={q.refetch} />
      ) : (
        <ScrollView
          contentContainerStyle={{
            padding: spacing.lg,
            gap: spacing.md,
            paddingBottom: insets.bottom + spacing.xl,
          }}
          refreshControl={
            <RefreshControl
              tintColor={colors.brandPrimary}
              refreshing={q.isRefetching}
              onRefresh={() => {
                void q.refetch()
              }}
            />
          }
        >
          {(q.data || []).length === 0 && <EmptyState icon="bell-check" title="All caught up" />}
          {(q.data || []).map((n) => {
            const k = KIND[n.kind] || KIND.info
            return (
              <View key={n.id}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${n.title}`}
                  disabled={busy}
                  onPress={() => {
                    void open(n)
                  }}
                  testID={`notification-${n.id}`}
                >
                  <Card
                    style={
                      !n.read ? { borderLeftWidth: 4, borderLeftColor: colors[k.color] } : undefined
                    }
                  >
                    <Row style={{ alignItems: "flex-start" }}>
                      <Icon name={k.icon} size={28} color={colors[k.color]} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Body
                          style={{ color: colors.onSurface, fontWeight: n.read ? "500" : "800" }}
                        >
                          {n.title}
                        </Body>
                        <Body style={{ fontSize: 13 }}>{n.body}</Body>
                        <Label>{fmtDate(n.at)}</Label>
                      </View>
                    </Row>
                  </Card>
                </Pressable>
                {!n.read && (
                  <Button
                    title="Mark as read"
                    testID={`notification-read-${n.id}`}
                    variant="ghost"
                    disabled={busy}
                    onPress={() => {
                      void markRead(n.id)
                    }}
                  />
                )}
              </View>
            )
          })}
        </ScrollView>
      )}
    </View>
  )
}
