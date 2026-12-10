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
  Row,
  EmptyState,
  ErrorState,
  Header,
  Icon,
  IconName,
  Label,
  Loading,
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

export default function Notifications({ embedded = false }: { embedded?: boolean }) {
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const qc = useQueryClient()
  const q = useApi<Notification[]>("/notifications")

  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)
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
    if (!n.ref) setExpanded((current) => (current === n.id ? null : n.id))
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
      {embedded ? (
        <Row style={{ paddingHorizontal: spacing.md, justifyContent: "space-between" }}>
          <Label>Recent activity</Label>{" "}
          <Pressable
            testID="notifications-read-all"
            accessibilityRole="button"
            accessibilityLabel="Mark all notifications as read"
            accessibilityState={{ disabled: busy || !q.data?.some((n) => !n.read) }}
            disabled={busy || !q.data?.some((n) => !n.read)}
            onPress={() => {
              void markRead()
            }}
            style={{
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
              opacity: busy || !q.data?.some((n) => !n.read) ? 0.4 : 1,
            }}
          >
            <Icon name="check-all" size={21} color={colors.onSurfaceSecondary} />
          </Pressable>
        </Row>
      ) : (
        <Header
          title="Notifications"
          right={
            <Pressable
              testID="notifications-read-all"
              accessibilityRole="button"
              accessibilityLabel="Mark all notifications as read"
              accessibilityState={{ disabled: busy || !q.data?.some((n) => !n.read) }}
              disabled={busy || !q.data?.some((n) => !n.read)}
              onPress={() => {
                void markRead()
              }}
              style={{
                width: 44,
                height: 44,
                alignItems: "center",
                justifyContent: "center",
                opacity: busy || !q.data?.some((n) => !n.read) ? 0.4 : 1,
              }}
            >
              <Icon name="check-all" size={21} color={colors.onSurfaceSecondary} />
            </Pressable>
          }
        />
      )}
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={(q.error as Error).message} onRetry={q.refetch} />
      ) : (
        <ScrollView
          contentContainerStyle={{
            padding: spacing.md,
            gap: spacing.xs,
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
              <View
                key={n.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  backgroundColor: n.read ? colors.surface : colors.surfaceSecondary,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderLeftWidth: n.read ? 1 : 3,
                  borderLeftColor: n.read ? colors.border : colors[k.color],
                  borderRadius: 4,
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${n.title}`}
                  disabled={busy}
                  onPress={() => {
                    void open(n)
                  }}
                  testID={`notification-${n.id}`}
                  style={{
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "flex-start",
                    gap: 10,
                    padding: 12,
                  }}
                >
                  <View style={{ paddingTop: 1 }}>
                    <Icon name={k.icon} size={18} color={n.read ? colors.muted : colors[k.color]} />
                  </View>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Body
                      style={{
                        color: colors.onSurface,
                        fontSize: 14,
                        lineHeight: 19,
                        fontWeight: n.read ? "500" : "700",
                      }}
                    >
                      {n.title}
                    </Body>
                    {!!n.body && (
                      <Body
                        numberOfLines={expanded === n.id ? undefined : 2}
                        style={{ color: colors.muted, fontSize: 12, lineHeight: 17 }}
                      >
                        {n.body}
                      </Body>
                    )}
                    <Label style={{ fontSize: 10, lineHeight: 14 }}>{fmtDate(n.at)}</Label>
                  </View>
                </Pressable>
                {!n.read && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Mark ${n.title} as read`}
                    testID={`notification-read-${n.id}`}
                    disabled={busy}
                    accessibilityState={{ disabled: busy }}
                    onPress={() => {
                      void markRead(n.id)
                    }}
                    style={({ pressed, hovered }) => ({
                      width: 44,
                      minHeight: 44,
                      marginRight: 4,
                      alignItems: "center",
                      justifyContent: "center",
                      opacity: busy ? 0.4 : 1,
                      backgroundColor: hovered || pressed ? colors.surfaceTertiary : "transparent",
                      borderRadius: 4,
                    })}
                  >
                    <Icon name="check" size={19} color={colors.onSurfaceSecondary} />
                  </Pressable>
                )}
              </View>
            )
          })}
        </ScrollView>
      )}
    </View>
  )
}
