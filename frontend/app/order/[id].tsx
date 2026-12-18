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
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const toast = useToast()
  const query = useQueryClient()
  const q = useApi<Order>(`/orders/${id}`)
  const [busy, setBusy] = useState(false)
  const [printing, setPrinting] = useState(false)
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
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update order", "error")
      await q.refetch()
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
            {!order.pending_operation && !order.attention_required && (
              <Row style={{ flexWrap: "wrap" }}>
                {order.status === "ready" && (
                  <>
                    <Button
                      title={
                        order.dispatch_type === "collection" ? "Mark collected" : "Mark dispatched"
                      }
                      loading={busy}
                      onPress={() => action("status", { status: "dispatched" })}
                    />
                    <Button
                      title="Put on hold"
                      variant="secondary"
                      disabled={busy}
                      onPress={() => action("status", { status: "on_hold" })}
                    />
                  </>
                )}
                {order.status === "on_hold" && (
                  <Button
                    title="Mark ready"
                    loading={busy}
                    onPress={() => action("status", { status: "ready" })}
                  />
                )}
                {order.status === "dispatched" && (
                  <Button
                    title="Mark completed"
                    loading={busy}
                    onPress={() => action("status", { status: "completed" })}
                  />
                )}
              </Row>
            )}
            {["draft", "preparing", "processing", "waiting_for_stock", "ready", "on_hold"].includes(
              order.status,
            ) && (
              <Button
                title="Cancel order & return allocations"
                variant="danger"
                disabled={busy}
                onPress={() => setCancelOpen(true)}
              />
            )}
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
