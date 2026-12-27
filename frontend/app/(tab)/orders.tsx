import { HelpLink } from "component/help-link"
import { TabStrip } from "component/tab-strip"
import type { Sort } from "component/table/sort"
import { SortControl } from "component/table/sort-control"
import {
  Body,
  Button,
  Card,
  ChipRow,
  EmptyState,
  ErrorState,
  Field,
  H1,
  H3,
  Label,
  Loading,
  Row,
  StatusPill,
} from "component/ui"
import { usesNativeTab } from "config/navigation"
import { spacing, useTheme } from "design/theme"
import { useRouter } from "expo-router"
import { OrderTable } from "feature/order/component/order-table"
import { dispatchLabel, orderAttention, orderTitle } from "feature/order/model/order-list"
import { useFeatures } from "lib/feature"
import { fmtDate, useApi } from "lib/hook"
import { ORDER_STATUS, Order, OrderStatus, orderStatus } from "lib/type/order"
import { useState } from "react"
import { FlatList, Pressable, View, useWindowDimensions } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { PATH } from "route/path"
import { isRegionalManager, isStaff, useAuth } from "state/auth"

export default function OrderScreen() {
  const features = useFeatures()
  const { colors } = useTheme()
  const { user } = useAuth()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const desktop = width >= 1000
  const openOrder = (order: Order) =>
    router.push({ pathname: PATH.ORDER_DETAIL, params: { id: order.id } })
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")
  const [warehouse, setWarehouse] = useState(user?.warehouse_id || "")
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<Sort>({ key: "created_at", direction: "desc" })
  const changeSort = (value: Sort) => {
    setSort(value)
    setPage(1)
  }
  const path = `/orders?page=${page}&sort=${sort.key}&direction=${
    sort.direction
  }&q=${encodeURIComponent(search)}&status=${status}${
    warehouse ? `&warehouse_id=${warehouse}` : ""
  }`
  const q = useApi<{ items: Order[]; total: number; has_more: boolean }>(
    isStaff(user) ? path : null
  )
  if (!isStaff(user))
    return (
      <View style={{ padding: spacing.xl }}>
        <Body>Order management is available to warehouse staff.</Body>
      </View>
    )
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }} testID="dispatch-order-screen">
      <FlatList
        data={desktop ? [] : q.data?.items || []}
        keyExtractor={(order) => order.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: spacing.lg,
          paddingTop: insets.top + spacing.sm,
          paddingBottom: (usesNativeTab ? insets.bottom : 0) + spacing.xl,
          gap: spacing.md,
          width: "100%",
          maxWidth: 1520,
          alignSelf: "center",
        }}
        ListHeaderComponent={
          <View style={{ gap: spacing.md, marginBottom: spacing.sm }}>
            <Row style={{ flexWrap: "wrap", justifyContent: "space-between" }}>
              <View>
                <Row style={{ justifyContent: "space-between" }}>
                  <H1>Order</H1>
                  <HelpLink />
                </Row>
              </View>
              <Button title="New order" icon="plus" onPress={() => router.push(PATH.ORDER_NEW)} />
            </Row>
            <View
              style={{
                flexDirection: desktop ? "row" : "column",
                alignItems: desktop ? "center" : "stretch",
                gap: spacing.sm,
              }}
            >
              <View style={desktop && { flex: 1 }}>
                <Field
                  accessibilityLabel="Find order"
                  value={search}
                  onChangeText={(value) => {
                    setSearch(value)
                    setPage(1)
                  }}
                  placeholder="Order no., customer, rig or manifest"
                />
              </View>
              {!isRegionalManager(user) && (
                <ChipRow
                  inset={0}
                  testIDPrefix="order-warehouse"
                  value={warehouse}
                  onChange={(value) => {
                    setWarehouse(value)
                    setPage(1)
                  }}
                  options={[
                    { value: "", label: width < 380 ? "All" : "All warehouses" },
                    { value: "QLD", label: "QLD" },
                    { value: "NSW", label: "NSW" },
                  ]}
                />
              )}
            </View>
            <TabStrip
              testIDPrefix="order-status"
              value={status}
              onChange={(value) => {
                setStatus(value)
                setPage(1)
              }}
              options={[
                { value: "", label: "All" },
                ...(
                  [
                    "draft",
                    "preparing",
                    "waiting_for_stock",
                    "ready",
                    "on_hold",
                    "dispatched",
                    "completed",
                    "cancelled",
                  ] as OrderStatus[]
                ).map((value) => ({ value, label: ORDER_STATUS[value] })),
              ]}
            />
            <Row style={{ flexWrap: "wrap" }}>
              <SortControl
                prefix="order"
                value={sort}
                onChange={changeSort}
                options={[
                  { value: "order_number", label: "Order number" },
                  { value: "customer_name", label: "Customer / rig" },
                  { value: "warehouse_id", label: "Warehouse" },
                  { value: "dispatch_type", label: "Dispatch" },
                  { value: "status", label: "Status" },
                  { value: "total_item", label: "Item quantity" },
                  { value: "created_at", label: "Created" },
                ]}
              />
              <Label>Order count: {q.data?.total || 0}</Label>
              {features.enabled("zoho_purchase_orders") && (
                <Button
                  title="Purchase order"
                  variant="ghost"
                  onPress={() => router.push(PATH.PURCHASE_ORDER)}
                />
              )}
            </Row>
            {q.isLoading && <Loading />}
            {q.isError && <ErrorState message={q.error.message} onRetry={q.refetch} />}
            {desktop && !q.isLoading && !q.isError && !!q.data?.items.length && (
              <OrderTable
                orders={q.data.items}
                sort={sort}
                onSort={changeSort}
                onOpen={openOrder}
                onChangeStatus={(order) =>
                  router.push({
                    pathname: PATH.ORDER_DETAIL,
                    params: { id: order.id, change_status: "1" },
                  })
                }
              />
            )}
          </View>
        }
        ListEmptyComponent={
          !q.isLoading && !q.isError && !q.data?.items.length ? (
            <EmptyState
              title="No order recorded"
              text="Create a rig or customer order to allocate stock and print a manifest."
            />
          ) : undefined
        }
        renderItem={({ item: order }) => (
          <Card onPress={() => openOrder(order)} style={{ gap: spacing.md }}>
            <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <H3>{orderTitle(order)}</H3>
              <Pressable
                testID={`order-status-${order.id}`}
                accessibilityRole="button"
                accessibilityLabel="Change order status"
                onPress={(event) => {
                  event.stopPropagation()
                  router.push({
                    pathname: PATH.ORDER_DETAIL,
                    params: { id: order.id, change_status: "1" },
                  })
                }}
              >
                <StatusPill status={order.status} label={orderStatus(order)} />
                <Label>Change ▾</Label>
              </Pressable>
            </Row>
            <Label>Manifest {order.manifest_id || "pending"}</Label>
            <Body>
              {order.customer_name}
              {order.rig_number ? ` · ${order.rig_number}` : ""} · {order.representative_name}
            </Body>
            <Label>
              {order.warehouse_id} · {dispatchLabel(order)} · {fmtDate(order.created_at)}
            </Label>
            <Body>
              {order.total_item} stock items
              {order.manual_items?.length
                ? ` · ${order.manual_items.length} manual lines`
                : ""} · {order.total_pallet_stillage} pallet/stillage
            </Body>
            {!!orderAttention(order) && (
              <Body style={{ color: colors.error, fontWeight: "800" }}>
                {orderAttention(order)}
              </Body>
            )}
          </Card>
        )}
        ListFooterComponent={
          <Row style={{ justifyContent: "space-between", paddingVertical: spacing.lg }}>
            <Button
              title="Previous"
              disabled={page <= 1 || q.isFetching}
              variant="ghost"
              onPress={() => setPage((value) => value - 1)}
            />
            <Label>Page {page}</Label>
            <Button
              title="Next"
              disabled={!q.data?.has_more || q.isFetching}
              variant="ghost"
              onPress={() => setPage((value) => value + 1)}
            />
          </Row>
        }
      />
    </View>
  )
}
