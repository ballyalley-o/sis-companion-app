import { isRegionalManager, roleLabel, canReviewRequest, isStaff, useAuth } from "state/auth"
import { HelpLink } from "component/help-link"
import { AppearanceShortcut } from "component/appearance-shortcut"
import { PATH } from 'route/path'
import { useState } from "react"
import { Platform, Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from "react-native"
import { useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { fmtDate, useApi } from "lib/hook"
import { usesNativeTab } from "config/navigation"
import { Body, Button, Card, ChipRow, ErrorState, H1, H3, Icon, IconButton, IconName, Label, Loading, Mono, Row, StatusPill } from "component/ui"
import { fonts, makeStyles, radius, spacing, useTheme } from "design/theme"


const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: spacing.lg, gap: spacing.md },
  heading: { gap: 2 },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, paddingHorizontal: spacing.lg },
  tile: { width: "47.5%", minHeight: 112, borderRadius: radius.md, padding: spacing.lg, justifyContent: "space-between", borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  tileText: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface, textTransform: "uppercase", letterSpacing: 0.5 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, paddingHorizontal: spacing.lg },
  stat: { flex: 1, minWidth: 130, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, padding: spacing.md, borderLeftWidth: 4, gap: 2 },
  statNum: { fontFamily: fonts.display, fontSize: 34, color: c.onSurface },
  section: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  rowItem: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider, gap: spacing.md },
}))

function Tile({ icon, label, onPress, primary, testID, desktop }: { icon: IconName; label: string; onPress: () => void; primary?: boolean; testID: string; desktop?: boolean }) {
  const s = useStyles()
  const { colors } = useTheme()
  return (
    <Pressable testID={testID} onPress={onPress} style={({ pressed }) => [s.tile, { width: desktop ? "31%" : "100%", flexBasis: desktop ? "31%" : "46%", flexGrow: 1, maxWidth: desktop ? "33%" : "100%", minWidth: 130 }, primary && { backgroundColor: colors.selection, borderColor: colors.borderStrong }, pressed && { transform: [{ scale: 0.97 }] }]}>
      <Icon name={icon} size={36} color={primary ? colors.brandPrimary : colors.onSurfaceSecondary} />
      <Body style={[s.tileText, primary && { color: colors.onSelection }]}>{label}</Body>
    </Pressable>
  )
}

export default function Home() {
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { user } = useAuth()
  const { width } = useWindowDimensions()
  const desktop = Platform.OS === "web" && width >= 1000
  const staff = isStaff(user)
  const reviewer = canReviewRequest(user)
  const [wh, setWh] = useState<string>(user?.role === "admin" ? "ALL" : user?.warehouse_id || "ALL")
  const q = useApi<any>(`/dashboard${wh !== "ALL" && !isRegionalManager(user) ? `?warehouse_id=${wh}` : ""}`)
  const unread = useApi<{ count: number }>("/notifications/unread-count")
  const bottomChrome = usesNativeTab ? insets.bottom : 0
  const d = q.data

  return (
    <View style={s.root} testID="dashboard-screen">
      <View testID="dashboard-floating-controls" pointerEvents="box-none" style={{ position: "absolute", top: insets.top + spacing.sm, right: insets.right + spacing.lg, zIndex: 20 }}>
        <Row style={{ gap: spacing.sm, padding: spacing.xs, backgroundColor: colors.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, boxShadow: "0 4px 16px rgba(0,0,0,0.16)", elevation: 6 }}><HelpLink /><AppearanceShortcut /><IconButton testID="dashboard-notifications-button" icon="bell" badge={unread.data?.count} onPress={() => router.push(PATH.NOTIFICATION)} /></Row>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: bottomChrome + spacing.xl, gap: spacing.lg, width: "100%", maxWidth: desktop ? 1520 : undefined, alignSelf: "center" }}
        refreshControl={<RefreshControl tintColor={colors.brandPrimary} refreshing={q.isRefetching} onRefresh={() => { q.refetch(); unread.refetch() }} />}>
        <View style={[s.header, { paddingTop: insets.top + 76 }]}>
          <View style={s.topRow}>
            <StatusPill status={d?.zoho_mode || "mock"} label={d?.zoho_mode === "internal" ? "Internal inventory" : d?.zoho_mode === "live" ? "Zoho live" : "Zoho mock"} testID="dashboard-zoho-status" />
          </View>
          <View style={s.heading}>
            <Label>{`${roleLabel(user?.role)}${isRegionalManager(user) ? ` · ${user.warehouse_id}` : ""}`}</Label>
            <H1 testID="dashboard-user-name">{user?.name}</H1>
          </View>
        </View>

        {!isRegionalManager(user) && (
          <ChipRow testIDPrefix="dashboard-wh" value={wh} onChange={setWh}
            options={[{ label: "All sites", value: "ALL" }, { label: "Queensland", value: "QLD" }, { label: "New South Wales", value: "NSW" }]} />
        )}

        <View style={[s.grid, desktop && { gap: spacing.lg }]}>
          <Tile desktop={desktop} testID="quick-scan-bin" icon="qrcode-scan" label="Scan bin" primary onPress={() => router.push(PATH.SCAN)} />
          <Tile desktop={desktop} testID="quick-search-stock" icon="magnify" label="Search stock" onPress={() => router.push(PATH.TAB_STOCK)} />
          <Tile desktop={desktop} testID="quick-equipment" icon="tools" label="Equipment" onPress={() => router.push(PATH.TAB_EQUIPMENT)} />
          {staff && <Tile desktop={desktop} testID="quick-order" icon="clipboard-list-outline" label="Order" onPress={() => router.push(PATH.TAB_ORDER)} />}
          <Tile desktop={desktop} testID="quick-new-stock-request" icon="clipboard-plus-outline" label="New stock request" onPress={() => router.push(PATH.REQUEST_NEW)} />
          {!staff && <Tile desktop={desktop} testID="quick-my-requests" icon="clipboard-list-outline" label="My requests" onPress={() => router.push(PATH.REQUEST)} />}
          <Tile desktop={desktop} testID="quick-trips" icon="calendar-month" label="Trips" onPress={() => router.push(PATH.TRIP)} />
          <Tile desktop={desktop} testID="quick-account" icon="account-circle-outline" label="My account" onPress={() => router.push(PATH.ACCOUNT)} />
        </View>

        {q.isLoading ? <Loading /> : q.isError ? <ErrorState message={(q.error as Error).message} onRetry={q.refetch} /> : d && (
          <>
            <View style={s.stats}>
              <Pressable testID="stat-pending" style={[s.stat, { borderLeftColor: colors.warning }]} onPress={() => router.push(PATH.REQUEST)}>
                <Body style={s.statNum}>{d.pending_requests}</Body><Label>{reviewer ? "To approve" : "Pending"}</Label>
              </Pressable>
              <Pressable testID="stat-low-stock" style={[s.stat, { borderLeftColor: colors.error }]} onPress={() => router.push(PATH.REPORT)}>
                <Body style={s.statNum}>{d.low_stock_count}</Body><Label>Low stock</Label>
              </Pressable>
              <Pressable testID="stat-overdue" style={[s.stat, { borderLeftColor: d.equipment_overdue ? colors.error : colors.success }]} onPress={() => router.push({ pathname: PATH.TAB_EQUIPMENT, params: { filter: "overdue" } })}>
                <Body style={s.statNum}>{d.equipment_overdue}</Body><Label>Overdue</Label>
              </Pressable>
            </View>

            {staff && (d.ready_order_count || 0) > 0 && (
                <View style={s.section} testID="dashboard-ready-order">
                  <H3>Ready order · {d.ready_order_count}</H3>
                  {(d.ready_orders || []).map((order: any) => (
                    <Card
                      key={order.id}
                      onPress={() =>
                        router.push({ pathname: PATH.ORDER_DETAIL, params: { id: order.id } })
                      }
                    >
                      <Body style={{ fontWeight: "700" }}>
                        {order.order_number || `Manifest ${order.manifest_id}`}
                      </Body>
                      <Label>
                        {order.customer_name || order.rig_number || "Rig order"} ·{" "}
                        {order.warehouse_id} · {order.dispatch_type}
                      </Label>
                    </Card>
                  ))}
                </View>
              )}
              {reviewer && d.pending_requests > 0 && (
              <View style={{ paddingHorizontal: spacing.lg }}>
                <Button testID="dashboard-review-approvals" title={`Review ${d.pending_requests} request${d.pending_requests > 1 ? "s" : ""}`} icon="gavel" onPress={() => router.push(PATH.REQUEST)} />
              </View>
            )}

            <View style={s.section}>
              <Row style={{ justifyContent: "space-between" }}>
                <H3>Low-stock alerts</H3>
                <Pressable testID="dashboard-see-low-stock" onPress={() => router.push(PATH.REPORT)} hitSlop={10}><Label style={{ color: colors.brandPrimary }}>See all</Label></Pressable>
              </Row>
              <Card>
                {d.low_stock.length === 0 ? (
                  <Row><Icon name="check-decagram" size={28} color={colors.success} /><Body>All systems go — stock above reorder levels.</Body></Row>
                ) : d.low_stock.map((x: any, i: number) => (
                  <View key={x.product_id + x.warehouse_id} style={[s.rowItem, i === d.low_stock.length - 1 && { borderBottomWidth: 0 }]} testID={`low-stock-item-${x.sku}`}>
                    <View style={{ flex: 1 }}>
                      <Mono>{x.sku}</Mono>
                      <Body numberOfLines={1}>{x.name}</Body>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <StatusPill status="low" label={`${x.qty} / ${x.reorder_level}`} />
                      <Label>{x.warehouse_id}</Label>
                    </View>
                  </View>
                ))}
              </Card>
            </View>

            <View style={s.section}>
              <H3>Equipment</H3>
              <Row style={{ flexWrap: "wrap" }}>
                <Card style={{ flex: 1, minWidth: 130 }}><Body style={s.statNum}>{d.equipment_available}</Body><Label>Available</Label></Card>
                <Card style={{ flex: 1, minWidth: 130 }}><Body style={s.statNum}>{d.equipment_out}</Body><Label>Signed out</Label></Card>
                <Card style={{ flex: 1, minWidth: 130 }}><Body style={s.statNum}>{d.my_equipment_out}</Body><Label>With me</Label></Card>
              </Row>
            </View>

            <View style={s.section}>
              <H3>Recent movements</H3>
              <Card>
                {d.recent_movements.length === 0 ? <Body>No stock movements yet.</Body> : d.recent_movements.map((m: any, i: number) => (
                  <View key={m.id} style={[s.rowItem, i === d.recent_movements.length - 1 && { borderBottomWidth: 0 }]}>
                    <View style={{ flex: 1 }}>
                      <Body style={{ color: colors.onSurface, fontWeight: "700" }} numberOfLines={1}>{m.sku} · {m.bin_code}</Body>
                      <Label>{fmtDate(m.at)} · {m.driller_name || m.user_name}</Label>
                    </View>
                    <Mono style={{ color: m.delta < 0 ? colors.warning : colors.success }}>{m.delta > 0 ? `+${m.delta}` : m.delta}</Mono>
                  </View>
                ))}
              </Card>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  )
}
