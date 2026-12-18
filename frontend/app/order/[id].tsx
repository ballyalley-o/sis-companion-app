import { statusActions } from "feature/order/model/status-action"
import { ManualItemRecord } from "feature/order/component/manual-item"
import { SupplierItemRecord } from "feature/order/component/supplier-item"
import { PackageDimensionRecord } from "feature/order/component/package-dimension"
import { useRef, useState } from "react"
import { ScrollView, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useQueryClient } from "@tanstack/react-query"
import { PATH } from "route/path"
import { api, uid } from "lib/api"
import { useApi, fmtDate } from "lib/hook"
import { Order, orderStatus, ORDER_STATUS } from "lib/type/order"
import { printOrderManifest } from "lib/tool/order-manifest"
import {
  Body,
  Button,
  Card,
  ErrorState,
  H3,
  Header,
  Label,
  Loading,
  Row,
  Sheet,
  StatusPill,
  useToast,
} from "component/ui"
import { spacing, useTheme } from "design/theme"

export default function OrderDetail() {
  const { id, change_status } = useLocalSearchParams<{ id: string; change_status?: string }>()
  const router = useRouter()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const toast = useToast()
  const query = useQueryClient()
  const q = useApi<Order>(`/orders/${id}`)
  const [busy, setBusy] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [statusOpen, showStatus] = useState(false)
  const setStatusOpen = (visible: boolean) => {
    showStatus(visible)
    if (!visible) router.setParams({ change_status: undefined })
  }
  const [cancelOpen, setCancelOpen] = useState(false)
  const allocationRef = useRef(uid())
  const order = q.data
  const action = async (path: string, body?: unknown) => {
    setBusy(true)
    try {
      const updated = await api<Order>(`/orders/${id}/${path}`, {
        method: "POST",
        ...(body ? { body } : {}),
      })
      await query.invalidateQueries()
      if (path === "allocate") allocationRef.current = uid()
      setCancelOpen(false)
      toast(
        updated.status === "waiting_for_stock"
          ? "Still waiting for the full order — no stock deducted"
          : "Order updated",
      )
      return true
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update order", "error")
      await q.refetch()
      return false
    } finally {
      setBusy(false)
    }
  }
  const print = async () => {
    if (!order || printing) return
    setPrinting(true)
    try {
      await printOrderManifest(order)
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not print", "error")
    } finally {
      setPrinting(false)
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header
        title={`Manifest ${order?.manifest_id || "pending"}`}
        subtitle={order?.order_number ? `Order no. ${order.order_number}` : "Rig / customer order"}
      />
      {order && (
        <Row style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.md, flexWrap: "wrap" }}>
          <Button
            testID="order-back-button"
            title="Back to orders"
            variant="secondary"
            icon="arrow-left"
            onPress={() => router.replace(PATH.TAB_ORDER)}
          />
          {["draft", "preparing", "ready", "on_hold", "waiting_for_stock"].includes(order.status) &&
            !order.pending_operation &&
            !order.attention_required && (
              <Button
                title="Edit order"
                icon="pencil"
                variant="secondary"
                disabled={busy}
                onPress={() =>
                  router.push({ pathname: PATH.ORDER_NEW, params: { edit: order.id } })
                }
              />
            )}
          <Button
            testID="order-change-status"
            title="Change status"
            icon="clipboard-check-outline"
            variant="secondary"
            disabled={busy}
            onPress={() => setStatusOpen(true)}
          />
          <Button
            testID="order-print-button"
            title="Print manifest / PDF"
            icon="printer"
            loading={printing}
            onPress={() => {
              void print()
            }}
          />
        </Row>
      )}
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={q.error.message} onRetry={q.refetch} />
      ) : (
        order && (
          <ScrollView
            contentContainerStyle={{
              padding: spacing.lg,
              paddingBottom: insets.bottom + spacing.xl,
              gap: spacing.lg,
              width: "100%",
              maxWidth: 1160,
              alignSelf: "center",
            }}
          >
            <Card style={{ gap: spacing.md }}>
              <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <H3>
                  {order.customer_name}
                  {order.rig_number ? ` · ${order.rig_number}` : ""}
                </H3>
                <StatusPill status={order.status} label={orderStatus(order)} />
              </Row>
              <Body>
                {order.representative_name} · {order.warehouse_id}
              </Body>
              <Label>
                {order.dispatch_type === "collection"
                  ? "Customer collection"
                  : order.dispatch_type === "freight"
                    ? "Freight"
                    : "SIS delivery"}
              </Label>
              {order.dispatch_type !== "collection" && <Body>{order.delivery_address}</Body>}
              <Body>Freight handler: {order.freight_handler || "Not recorded"}</Body>
              <Body>
                Created {fmtDate(order.created_at)} by {order.created_by}
              </Body>
              {order.dispatch_date && (
                <Body>Collection / dispatch date: {order.dispatch_date}</Body>
              )}
              {order.contact_number && <Body>Contact: {order.contact_number}</Body>}
              {order.vehicle_registration && <Body>Vehicle: {order.vehicle_registration}</Body>}
              {order.connote_number && <Body>Connote: {order.connote_number}</Body>}
              {order.pickup_address && <Body>Pickup: {order.pickup_address}</Body>}
              <Button
                title="Refresh"
                variant="ghost"
                onPress={() => {
                  void q.refetch()
                }}
              />
            </Card>
            {(order.status === "processing" ||
              order.attention_required ||
              order.pending_operation) && (
              <Card style={{ gap: spacing.md, borderColor: colors.warning }}>
                <H3>Processing needs review</H3>
                <Body>
                  Stock operations are recorded per bin so retries do not deduct the same allocation
                  twice. Retry this order rather than creating a duplicate. If an interrupted server
                  left its lock in place, an administrator must recover it with the API stopped.
                </Body>
                <Button
                  title="Retry interrupted operation"
                  loading={busy}
                  onPress={() => action("retry")}
                />
              </Card>
            )}
            {order.status === "waiting_for_stock" && (
              <Card style={{ gap: spacing.md, borderColor: colors.error }}>
                <H3>
                  {order.items.some((line) => line.needs_po)
                    ? "NEEDS PO — waiting for stock"
                    : "Waiting for full-order allocation"}
                </H3>
                <Body>
                  Arrange purchasing, receive stock into this warehouse, then allocate the full
                  order below. Waiting orders do not deduct or reserve stock; every line must be
                  available before fulfillment. This does not create or send a supplier PO.
                </Body>
                <Button
                  title="Allocate received stock"
                  loading={busy}
                  onPress={() => action("allocate", { client_ref: allocationRef.current })}
                />
              </Card>
            )}
            <H3>Order items</H3>
            {order.items.map((line) => (
              <Card
                key={line.product_id}
                style={{
                  gap: spacing.sm,
                  borderColor:
                    line.needs_po && order.status !== "cancelled" ? colors.error : colors.border,
                }}
              >
                <H3>
                  {line.sku} · {line.name}
                </H3>
                <Body>
                  Ordered: {line.qty} {line.unit} · Allocated: {line.allocated_qty || 0} ·
                  Outstanding: {line.remaining_qty ?? line.qty}
                </Body>
                {line.needs_po && order.status !== "cancelled" && (
                  <Body style={{ color: colors.error, fontWeight: "800" }}>
                    NEEDS PO — {line.short_qty ?? line.remaining_qty} {line.unit}
                  </Body>
                )}
                <Label>
                  {order.allocations
                    .filter((a) => a.product_id === line.product_id)
                    .map((a) => `${a.bin_code}: ${a.qty}${a.returned ? " returned" : " allocated"}`)
                    .join(" · ") || "No stock allocated"}
                </Label>
              </Card>
            ))}
            <Card style={{ gap: spacing.md }}>
              <ManualItemRecord items={order.manual_items} />
              <SupplierItemRecord items={order.supplier_items} />
              <H3>Totals & notes</H3>
              <Body>
                Warehouse stock: {order.total_item} across {order.item_line_count} product lines
              </Body>
              <Body>
                Pallets: {order.pallet_count} · Stillages: {order.stillage_count} · Total:{" "}
                {order.total_pallet_stillage}
              </Body>
              <PackageDimensionRecord rows={order.package_dimensions} />
              <Body>{order.notes || "No notes"}</Body>
            </Card>
            <Card style={{ gap: spacing.md }}>
              <H3>Order history</H3>
              {order.history.map((entry, index) => (
                <View key={index}>
                  <Body>
                    {ORDER_STATUS[entry.status]} · {entry.by}
                  </Body>
                  <Label>
                    {fmtDate(entry.at)} · {entry.action}
                  </Label>
                </View>
              ))}
            </Card>
          </ScrollView>
        )
      )}
      <Sheet
        visible={(statusOpen || change_status === "1") && !!order}
        onClose={() => {
          if (!busy) setStatusOpen(false)
        }}
        testID="order-status-sheet"
        maxWidth={520}
      >
        <H3>Change order status</H3>
        {order && (
          <>
            <StatusPill status={order.status} label={orderStatus(order)} />
            {statusActions(order).map((option) => (
              <Button
                key={option.label}
                title={option.label}
                loading={busy}
                onPress={async () => {
                  if (await action(option.path, option.body)) setStatusOpen(false)
                }}
              />
            ))}
            {["draft", "preparing"].includes(order.status) && (
              <>
                <Body>Review the items before changing planning status or allocating stock.</Body>
                <Button
                  title="Edit & review status"
                  disabled={busy}
                  onPress={() => {
                    setStatusOpen(false)
                    router.push({ pathname: PATH.ORDER_NEW, params: { edit: order.id } })
                  }}
                />
              </>
            )}
            {order.status === "waiting_for_stock" &&
              !order.pending_operation &&
              !order.attention_required && (
                <>
                  <Body>
                    The entire stock order must be available before it can become Ready. Check and
                    allocate deducts stock only when all items are available.
                  </Body>
                  <Button
                    title="Check stock & allocate"
                    loading={busy}
                    onPress={async () => {
                      if (await action("allocate", { client_ref: allocationRef.current }))
                        setStatusOpen(false)
                    }}
                  />
                </>
              )}
            {["draft", "preparing", "waiting_for_stock", "ready", "on_hold"].includes(
              order.status,
            ) &&
              !order.pending_operation &&
              !order.attention_required && (
                <Button
                  title="Cancel order"
                  variant="danger"
                  disabled={busy}
                  onPress={() => {
                    setStatusOpen(false)
                    setCancelOpen(true)
                  }}
                />
              )}
            {["completed", "cancelled", "aborted"].includes(order.status) && (
              <Body>This order is final. Its history is available below.</Body>
            )}
          </>
        )}
        <Button
          title="Close"
          variant="ghost"
          disabled={busy}
          onPress={() => setStatusOpen(false)}
        />
      </Sheet>
      <Sheet
        visible={cancelOpen}
        onClose={() => {
          if (!busy) setCancelOpen(false)
        }}
      >
        <H3>Cancel this order?</H3>
        <Body>
          Allocated stock will be returned to its original bins once. Cancellation is unavailable
          after collection or dispatch.
        </Body>
        <Button
          title="Confirm cancel"
          loading={busy}
          variant="danger"
          onPress={() => action("cancel")}
        />
        <Button
          title="Keep order"
          variant="ghost"
          disabled={busy}
          onPress={() => setCancelOpen(false)}
        />
      </Sheet>
    </View>
  )
}
