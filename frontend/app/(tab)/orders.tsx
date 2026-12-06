import { HelpLink } from "component/help-link"
import { useFeatures } from "lib/feature"
import { useState } from "react"
import { FlatList, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useRouter } from "expo-router"
import { isRegionalManager, isStaff, useAuth } from "state/auth"
import { useApi, fmtDate } from "lib/hook"
import { Order, OrderStatus, ORDER_STATUS, orderStatus } from "lib/type/order"
import { PATH } from "route/path"
import { Body, Button, Card, ChipRow, EmptyState, ErrorState, Field, H1, H3, Label, Loading, Row, StatusPill } from "component/ui"
import { spacing, useTheme } from "design/theme"
import { usesNativeTab } from "config/navigation"

export default function Orders() {
  const features = useFeatures()
  const { colors } = useTheme()
  const { user } = useAuth()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")
  const [warehouse, setWarehouse] = useState(user?.warehouse_id || "")
  const [page, setPage] = useState(1)
  const path = `/orders?page=${page}&q=${encodeURIComponent(search)}&status=${status}${warehouse ? `&warehouse_id=${warehouse}` : ""}`
  const q = useApi<{ items: Order[]; total: number; has_more: boolean }>(isStaff(user) ? path : null)
  if (!isStaff(user)) return <View style={{ padding: spacing.xl }}><Body>Order management is available to warehouse staff.</Body></View>
  return <View style={{ flex: 1, backgroundColor: colors.surface }} testID="dispatch-order-screen">
    <FlatList data={q.data?.items || []} keyExtractor={order => order.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, paddingTop: insets.top + spacing.sm, paddingBottom: (usesNativeTab ? insets.bottom : 0) + spacing.xl, gap: spacing.md, width: "100%", maxWidth: 1300, alignSelf: "center" }}
      ListHeaderComponent={<View style={{ gap: spacing.lg, marginBottom: spacing.md }}>
        <Row style={{ flexWrap: "wrap", justifyContent: "space-between" }}><View><Row style={{ justifyContent: "space-between" }}><H1>Orders</H1><HelpLink /></Row><Body>Legion rig & customer dispatches</Body></View><Button title="New order" icon="plus" onPress={() => router.push(PATH.ORDER_NEW)} /></Row>
        <Field label="Find order" value={search} onChangeText={value => { setSearch(value); setPage(1) }} placeholder="Manifest, order no., customer or rig" />
        {!isRegionalManager(user) && <ChipRow testIDPrefix="order-warehouse" value={warehouse} onChange={value => { setWarehouse(value); setPage(1) }} options={[{ value: "", label: "All warehouses" }, { value: "QLD", label: "QLD" }, { value: "NSW", label: "NSW" }]} />}
        <ChipRow testIDPrefix="order-status" value={status} onChange={value => { setStatus(value); setPage(1) }} options={[{ value: "", label: "All orders" }, ...(["waiting_for_stock", "ready", "on_hold", "dispatched", "completed", "cancelled"] as OrderStatus[]).map(value => ({ value, label: ORDER_STATUS[value] }))]} />
        <Row style={{ flexWrap: "wrap" }}><Label>{q.data?.total || 0} orders</Label>{features.enabled("zoho_purchase_orders") && <Button title="Purchase orders" variant="ghost" onPress={() => router.push(PATH.PURCHASE_ORDER)} />}</Row>
        {q.isLoading && <Loading />}
        {q.isError && <ErrorState message={q.error.message} onRetry={q.refetch} />}
      </View>}
      ListEmptyComponent={!q.isLoading && !q.isError ? <EmptyState title="No orders yet" text="Create a rig or customer order to allocate stock and print a manifest." /> : undefined}
      renderItem={({ item: order }) => <Card onPress={() => router.push({ pathname: PATH.ORDER_DETAIL, params: { id: order.id } })} style={{ gap: spacing.md }}>
        <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}><H3>Manifest {order.manifest_id || "pending"}</H3><StatusPill status={order.status} label={orderStatus(order)} /></Row>
        <Body>{order.customer_name}{order.rig_number ? ` · ${order.rig_number}` : ""} · {order.representative_name}</Body>
        <Label>{order.warehouse_id} · {order.dispatch_type === "collection" ? "Customer collection" : "Delivery"} · {fmtDate(order.created_at)}</Label>
        <Body>{order.total_item} items · {order.total_pallet_stillage} pallet/stillage{order.order_number ? ` · Order no. ${order.order_number}` : ""}</Body>
        {(order.status === "waiting_for_stock" || order.attention_required) && <Body style={{ color: colors.error, fontWeight: "800" }}>{order.attention_required ? "Processing interrupted — review order" : (order.items.some(line => line.needs_po) ? "NEEDS PO — waiting for full stock availability" : "Waiting for full-order allocation")}</Body>}
      </Card>}
      ListFooterComponent={<Row style={{ justifyContent: "space-between", paddingVertical: spacing.lg }}><Button title="Previous" disabled={page <= 1 || q.isFetching} variant="ghost" onPress={() => setPage(value => value - 1)} /><Label>Page {page}</Label><Button title="Next" disabled={!q.data?.has_more || q.isFetching} variant="ghost" onPress={() => setPage(value => value + 1)} /></Row>}
    />
  </View>
}
