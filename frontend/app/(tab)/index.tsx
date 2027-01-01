import { useState }                                                                                                           from "react"
import { Platform, Pressable, RefreshControl, ScrollView, View, useWindowDimensions }                                         from "react-native"
import { useRouter, type Href }                                                                                               from "expo-router"
import { useSafeAreaInsets }                                                                                                  from "react-native-safe-area-context"
import { warehouseOptions }                                                                                                   from "config/warehouse"
import { usesNativeTab }                                                                                                      from "config/navigation"
import { isRegionalManager, roleLabel, canReviewRequest, isStaff, useAuth }                                                   from "state/auth"
import { PATH }                                                                                                               from 'route/path'
import { HelpLink }                                                                                                           from "component/help-link"
import { AppearanceShortcut }                                                                                                 from "component/appearance-shortcut"
import { Body, Button, Card, ChipRow, ErrorState, H1, H3, Icon, IconButton, IconName, Label, Loading, Mono, Row, StatusPill } from "component/ui"
import { fmtDate, useApi }                                                                                                    from "lib/hook"
import { fonts, makeStyles, radius, spacing, useTheme }                                                                       from "design/theme"


const useStyles = makeStyles((c, d) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: spacing.lg, gap: spacing.xs },
  heading: { gap: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, paddingHorizontal: spacing.lg },
  tile: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: d.action + 8, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  tileText: { fontSize: d.body, fontWeight: "700", color: c.onSurface },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, paddingHorizontal: spacing.lg },
  stat: { flex: 1, minWidth: 84, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, padding: d.inset, borderLeftWidth: 3, gap: 2 },
  statNum: { fontFamily: fonts.display, fontSize: d.title, color: c.onSurface, fontVariant: ["tabular-nums"] },
  section: { gap: spacing.sm, flexGrow: 1, flexBasis: "47%", minWidth: 0 },
  rowItem: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: c.divider, gap: spacing.md },
}))

function Tile({ icon, label, onPress, primary, testID, desktop }: { icon: IconName; label: string; onPress: () => void; primary?: boolean; testID: string; desktop?: boolean }) {
  const s = useStyles()
  const { colors } = useTheme()
  const wide = useWindowDimensions().width >= 1320
  return (
    <Pressable accessibilityRole="button" testID={testID} onPress={onPress} style={({ pressed }) => [s.tile, { flexBasis: desktop ? wide ? "12%" : "23%" : "46%", flexGrow: 1, minWidth: 0 }, primary && { backgroundColor: colors.selection, borderColor: colors.borderStrong }, pressed && { opacity: 0.75 }]}>
      <Icon name={icon} size={20} color={primary ? colors.brandPrimary : colors.onSurfaceSecondary} />
      <Body style={[s.tileText, primary && { color: colors.onSelection }]}>{label}</Body>
    </Pressable>
  )
}

export default function Home() {
  const s            = useStyles()
  const { colors }   = useTheme()
  const insets       = useSafeAreaInsets()
  const router       = useRouter()
  const { user }     = useAuth()
  const { width }    = useWindowDimensions()
  const desktop      = Platform.OS === "web" && width >= 1000
  const staff        = isStaff(user)
  const reviewer     = canReviewRequest(user)
  const [wh, setWh]  = useState<string>(user?.role === "admin" ? "ALL" : user?.warehouse_id || "ALL")
  const q            = useApi<any>(`/dashboard${wh !== "ALL" && !isRegionalManager(user) ? `?warehouse_id=${wh}` : ""}`)
  const unread       = useApi<{ count: number }>("/notifications/unread-count")
  const bottomChrome = usesNativeTab ? insets.bottom : 0
  const d            = q.data

  return (
    <View style={s.root} testID="dashboard-screen">
      <View testID="dashboard-floating-controls" pointerEvents="box-none" style={{ position: "absolute", top: insets.top + spacing.sm, right: insets.right + spacing.lg, zIndex: 20 }}>
        <Row style={{ gap: 2, padding: spacing.xs, backgroundColor: colors.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, boxShadow: "0 2px 6px rgba(0,0,0,0.08)", elevation: 6 }}><HelpLink /><AppearanceShortcut /><IconButton testID="dashboard-notifications-button" icon="bell" label="Notifications" badge={unread.data?.count} onPress={() => router.push(PATH.NOTIFICATION)} /></Row>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: bottomChrome + spacing.xl, gap: spacing.lg, width: "100%", alignSelf: "center" }}
        refreshControl={<RefreshControl tintColor={colors.brandPrimary} refreshing={q.isRefetching} onRefresh={() => { q.refetch(); unread.refetch() }} />}>
        <View style={[s.header, { paddingTop: insets.top + spacing.lg, paddingRight: desktop ? 180 : spacing.lg, flexDirection: desktop ? "row-reverse" : "column", alignItems: desktop ? "center" : "stretch", justifyContent: "flex-end", gap: spacing.lg }]}>
          {(!desktop || (d?.zoho_mode && d.zoho_mode !== "internal")) && <View style={!desktop && { minHeight: 45, paddingRight: 150, justifyContent: "center" }}>
            <StatusPill status={d?.zoho_mode || "mock"} label={d?.zoho_mode === "internal" ? "Internal inventory" : d?.zoho_mode === "live" ? "Zoho live" : "Zoho mock"} testID="dashboard-zoho-status" />
          </View>}
          <View style={[s.heading, desktop && { flexShrink: 1 }]}>
            <Label>{`${roleLabel(user?.role)}${isRegionalManager(user) ? ` · ${user.warehouse_id}` : ""}`}</Label>
            <H1 testID="dashboard-user-name">{user?.name}</H1>
          </View>
        </View>

        {!isRegionalManager(user) && (
          <ChipRow testIDPrefix="dashboard-wh" value={wh} onChange={setWh}
            options={[{ label: "All sites", value: "ALL" }, ...warehouseOptions]} />
        )}

        <View style={s.grid}>
          <Tile desktop={desktop} testID="quick-scan-bin" icon="qrcode-scan" label="Scan bin" primary onPress={() => router.push(PATH.SCAN)} />
          <Tile desktop={desktop} testID="quick-search-stock" icon="magnify" label="Search stock" onPress={() => router.push(PATH.TAB_STOCK)} />
          <Tile desktop={desktop} testID="quick-equipment" icon="excavator" label="Equipment" onPress={() => router.push(PATH.TAB_EQUIPMENT)} />
          {staff && <Tile desktop={desktop} testID="quick-order" icon="clipboard-list-outline" label="Order" onPress={() => router.push(PATH.TAB_ORDER)} />}
          <Tile desktop={desktop} testID="quick-new-stock-request" icon="clipboard-plus-outline" label="New stock request" onPress={() => router.push(PATH.REQUEST_NEW)} />
          {!staff && <Tile desktop={desktop} testID="quick-my-requests" icon="clipboard-list-outline" label="My requests" onPress={() => router.push(PATH.REQUEST)} />}
          <Tile desktop={desktop} testID="quick-trips" icon="calendar-month" label="Trips" onPress={() => router.push(PATH.TRIP)} />
          {staff && <Tile desktop={desktop} testID="quick-inventory" icon="clipboard-search-outline" label="Inventory" onPress={() => router.push(PATH.INVENTORY_ENQUIRY as Href)} />}
        </View>

        {q.isLoading ? <Loading /> : q.isError ? <ErrorState message={(q.error as Error).message} onRetry={q.refetch} /> : d && (
          <>
            <View style={s.stats}>
              <Pressable accessibilityRole="button" testID="stat-pending" style={[s.stat, { borderLeftColor: colors.warning }]} onPress={() => router.push(PATH.REQUEST)}>
                <Body style={s.statNum}>{d.pending_requests}</Body><Label>{reviewer ? "To approve" : "Pending"}</Label>
              </Pressable>
              <Pressable accessibilityRole="button" testID="stat-low-stock" style={[s.stat, { borderLeftColor: colors.error }]} onPress={() => router.push(PATH.REPORT)}>
                <Body style={s.statNum}>{d.low_stock_count}</Body><Label>Low stock</Label>
              </Pressable>
              <Pressable accessibilityRole="button" testID="stat-overdue" style={[s.stat, { borderLeftColor: d.equipment_overdue ? colors.error : colors.success }]} onPress={() => router.push({ pathname: PATH.TAB_EQUIPMENT, params: { filter: "overdue" } })}>
                <Body style={s.statNum}>{d.equipment_overdue}</Body><Label>Overdue</Label>
              </Pressable>
              {reviewer && d.pending_requests > 0 && (
                <Button style={desktop ? { alignSelf: "center" } : { width: "100%" }} testID="dashboard-review-approvals" title={`Review ${d.pending_requests} request${d.pending_requests > 1 ? "s" : ""}`} icon="gavel" onPress={() => router.push(PATH.REQUEST)} />
              )}
            </View>

            {staff && (d.ready_order_count || 0) > 0 && (
              <View style={{ paddingHorizontal: spacing.lg, gap: spacing.sm }} testID="dashboard-ready-order">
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
            <View style={{ gap: spacing.sm, paddingHorizontal: spacing.lg }}>
              <H3>Equipment</H3>
              <Row style={{ flexWrap: "wrap" }}>
                <Card style={{ flex: 1, minWidth: 84 }}><Body style={s.statNum}>{d.equipment_available}</Body><Label>Available</Label></Card>
                <Card style={{ flex: 1, minWidth: 84 }}><Body style={s.statNum}>{d.equipment_out}</Body><Label>Signed out</Label></Card>
                <Card style={{ flex: 1, minWidth: 84 }}><Body style={s.statNum}>{d.my_equipment_out}</Body><Label>With me</Label></Card>
              </Row>
            </View>

            <View style={{ flexDirection: desktop ? "row" : "column", alignItems: desktop ? "flex-start" : "stretch", gap: spacing.lg, paddingHorizontal: spacing.lg }}>
              <View style={desktop ? s.section : { gap: spacing.sm }}>
                <Row style={{ justifyContent: "space-between" }}>
                  <H3>Low-stock alerts</H3>
                  <Pressable testID="dashboard-see-low-stock" onPress={() => router.push(PATH.REPORT)} hitSlop={10}><Label style={{ color: colors.brandPrimary }}>See all</Label></Pressable>
                </Row>
                <Card>
                  {d.low_stock.length === 0 ? (
                    <Row><Icon name="check-decagram" size={18} color={colors.success} /><Body>All stock above reorder levels.</Body></Row>
                  ) : d.low_stock.map((x: any, i: number) => (
                    <View key={x.product_id + x.warehouse_id} style={[s.rowItem, i === d.low_stock.length - 1 && { borderBottomWidth: 0 }]} testID={`low-stock-item-${x.sku}`}>
                      <View style={{ flex: 1 }}>
                        <Mono>{x.sku}</Mono>
                        <Body numberOfLines={1}>{x.name}</Body>
                      </View>
                      <View style={{ alignItems: "flex-end", gap: spacing.xs, maxWidth: "48%" }}>
                        <StatusPill numeric status="low" label={`${x.qty} / ${x.reorder_level}`} />
                        <Label>{x.warehouse_id}</Label>
                      </View>
                    </View>
                  ))}
                </Card>
              </View>

              <View style={desktop ? s.section : { gap: spacing.sm }}>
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
            </View>
          </>
        )}
      </ScrollView>
    </View>
  )
}
