import { ManualItemEditor, ManualItemRecord } from "feature/order/component/manual-item"
import { manualPayload, type ManualDraft } from "feature/order/model/manual-item"
import { supplierPayload, type SupplierDraft } from "feature/order/model/supplier-item"
import { SupplierItemEditor, SupplierItemRecord } from "feature/order/component/supplier-item"
import { warehouseIds, warehouseLabel } from "config/warehouse"
import { DateField } from "component/date-field"
import { PresetField } from "feature/preset/component/preset-field"
import { PackageDimensionEditor } from "feature/order/component/package-dimension"
import { packageDraft, readPackageDimensions } from "feature/order/model/package-dimension"
import { ConsignmentScanner } from "feature/order/component/consignment-scanner"
import { useRef, useState } from "react"
import { ScrollView, View, useWindowDimensions } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQueryClient } from "@tanstack/react-query"
import { isRegionalManager, isStaff, useAuth } from "state/auth"
import { PATH } from "route/path"
import { api, uid } from "lib/api"
import { useApi } from "lib/hook"
import { Order, OrderPreview } from "lib/type/order"
import {
  Body,
  Button,
  Card,
  ChipRow,
  ErrorState,
  Field,
  H3,
  IconButton,
  Header,
  Label,
  Loading,
  Row,
  Sheet,
  StatusPill,
  useToast,
} from "component/ui"
import { spacing, useTheme } from "design/theme"

type Product = {
  id: string
  sku: string
  name: string
  unit: string
  totals: Record<string, number>
}
type Line = { product: Product; qty: string }

export default function NewOrder() {
  const { edit } = useLocalSearchParams<{ edit?: string }>()
  const existing = useApi<Order>(edit ? `/orders/${edit}` : null)
  const router = useRouter()
  if (edit && existing.isLoading) return <Loading />
  if (edit && existing.isError)
    return <ErrorState message={existing.error.message} onRetry={existing.refetch} />
  if (edit && !existing.data) return <Loading />
  if (
    edit &&
    existing.data &&
    (!["draft", "preparing", "ready", "on_hold", "waiting_for_stock"].includes(
      existing.data.status,
    ) ||
      existing.data.pending_operation ||
      existing.data.attention_required)
  )
    return (
      <View style={{ padding: spacing.lg }}>
        <Body>This order cannot be edited. Return to the order to review its status.</Body>
        <Button title="Back to order" onPress={() => router.back()} />
      </View>
    )
  return <OrderForm key={edit || "new"} original={existing.data} edit={edit} />
}

function OrderForm({ original: initial, edit }: { original?: Order; edit?: string }) {
  const [original] = useState(initial)
  const { colors } = useTheme()
  const compact = useWindowDimensions().width < 760
  const [packingOpen, setPackingOpen] = useState(false)
  const [dispatchOpen, setDispatchOpen] = useState(false)
  const [reviewed, setReviewed] = useState<{
    body: Record<string, unknown>
    preview: OrderPreview
  } | null>(null)
  const { user } = useAuth()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const query = useQueryClient()
  const toast = useToast()
  const reference = useRef(uid())
  const [recipient, setRecipient] = useState<string>(original?.recipient_type || "rig")
  const [warehouse, setWarehouse] = useState<string>(
    original?.warehouse_id || user?.warehouse_id || "QLD",
  )
  const [orderNumber, setOrderNumber] = useState<string>(original?.order_number || "")
  const [representative, setRepresentative] = useState<string>(original?.representative_name || "")
  const [destination, setDestination] = useState(original?.destination_site || "")
  const [customer, setCustomer] = useState<string>(original?.customer_name || "")
  const [rig, setRig] = useState<string>(original?.rig_number || "")
  const [dispatch, setDispatch] = useState<string>(original?.dispatch_type || "collection")
  const [manifest, setManifest] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (
        [
          "dispatch_date",
          "contact_number",
          "vehicle_registration",
          "connote_number",
          "pickup_address",
          "box_count",
          "other_package_count",
          "other_package_description",
        ] as const
      ).map((key) => [key, String(original?.[key] ?? "")]),
    ),
  )
  const [freight, setFreight] = useState<string>(original?.freight_handler || "")
  const [address, setAddress] = useState<string>(original?.delivery_address || "")
  const [status, setStatus] = useState<string>(
    ["draft", "preparing", "on_hold"].includes(original?.status || "")
      ? original!.status
      : original?.requested_status || "ready",
  )
  const [pallet, setPallet] = useState<string>(String(original?.pallet_count || 0))
  const [stillage, setStillage] = useState<string>(String(original?.stillage_count || 0))
  const [manualItems, setManualItems] = useState<ManualDraft[]>(
    (original?.manual_items || []).map((item) => ({ ...item, qty: String(item.qty) })),
  )
  const [supplierItems, setSupplierItems] = useState<SupplierDraft[]>(
    (original?.supplier_items || []).map((item) => ({
      ...item,
      qty: item.qty == null ? "" : String(item.qty),
    })),
  )
  const [notes, setNotes] = useState<string>(original?.notes || "")
  const [search, setSearch] = useState("")
  const [lines, setLines] = useState<Line[]>(
    () =>
      original?.items.map((line) => ({
        product: {
          id: line.product_id,
          sku: line.sku,
          name: line.name,
          unit: line.unit,
          totals: {},
        },
        qty: String(line.qty),
      })) || [],
  )
  const [dimensions, setDimensions] = useState(() => packageDraft(original?.package_dimensions))
  const packageCounts = {
    pallet: Number(pallet),
    stillage: Number(stillage),
    carton: Number(manifest.box_count || 0),
    other: Number(manifest.other_package_count || 0),
  }
  const [scannerOpen, setScannerOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmation, setConfirmation] = useState<{
    preview: OrderPreview
    body: Record<string, unknown>
  } | null>(null)
  const products = useApi<Product[]>(
    isStaff(user) ? `/products?warehouse_id=${warehouse}&q=${encodeURIComponent(search)}` : null,
  )
  const productQty = (line: Line) =>
    (products.data?.find((p) => p.id === line.product.id)?.totals[warehouse] ??
      line.product.totals[warehouse] ??
      0) +
    (original?.warehouse_id === warehouse
      ? original.items.find((item) => item.product_id === line.product.id)?.allocated_qty || 0
      : 0)
  const create = async (body: Record<string, unknown>, allow: boolean) => {
    setBusy(true)
    try {
      const order = await api<Order>(edit ? `/orders/${edit}` : "/orders", {
        method: edit ? "PUT" : "POST",
        body: {
          ...body,
          client_ref: reference.current,
          allow_waiting_stock: allow,
          ...(edit ? { expected_updated_at: original?.updated_at } : {}),
        },
      })
      await query.invalidateQueries()
      setReviewed(null)
      setConfirmation(null)
      toast(
        edit
          ? "Order updated"
          : order.status === "waiting_for_stock"
            ? "Order created — waiting for stock"
            : ["draft", "preparing"].includes(order.status)
              ? "Order saved; stock unchanged"
              : "Order created and stock allocated",
      )
      router.replace({ pathname: PATH.ORDER_DETAIL, params: { id: order.id } })
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes("Allocations were returned") ||
          error.message.includes("earlier submission was cancelled"))
      )
        reference.current = uid()
      toast(error instanceof Error ? error.message : "Could not create order", "error")
      await products.refetch()
    } finally {
      setBusy(false)
    }
  }
  const review = async () => {
    if (
      (status !== "draft" && !lines.length && !supplierItems.length && !manualItems.length) ||
      lines.some((line) => !/^\d+$/.test(line.qty) || Number(line.qty) < 1) ||
      !/^\d+$/.test(pallet) ||
      !/^\d+$/.test(stillage)
    )
      return toast("Add items with whole quantities and valid pallet/stillage totals", "error")
    let manualItemPayload
    try {
      manualItemPayload = manualPayload(manualItems)
    } catch (error) {
      return toast(error instanceof Error ? error.message : "Check manual lines", "error")
    }
    let supplierItemPayload
    try {
      supplierItemPayload = supplierPayload(supplierItems)
    } catch (error) {
      return toast(error instanceof Error ? error.message : "Check supplier items", "error")
    }
    let packageDimensions
    try {
      packageDimensions = readPackageDimensions(dimensions, packageCounts)
    } catch (error) {
      return toast(error instanceof Error ? error.message : "Check package dimensions", "error")
    }
    setBusy(true)
    const body = {
      package_dimensions: packageDimensions,
      ...manifest,
      box_count: Number(manifest.box_count || 0),
      other_package_count: Number(manifest.other_package_count || 0),
      destination_site: recipient === "warehouse" ? destination : "",
      recipient_type: recipient,
      warehouse_id: warehouse,
      order_number: orderNumber,
      representative_name: representative,
      customer_name: recipient === "rig" ? "Legion Drilling" : customer,
      rig_number: recipient === "rig" ? rig : "",
      dispatch_type: dispatch,
      freight_handler: freight,
      delivery_address: dispatch !== "collection" ? address : "",
      status,
      pallet_count: Number(pallet),
      stillage_count: Number(stillage),
      notes,
      supplier_items: supplierItemPayload,
      manual_items: manualItemPayload,
      items: lines.map((line) => ({ product_id: line.product.id, qty: Number(line.qty) })),
    }
    try {
      const preview = await api<OrderPreview>(
        edit ? `/orders/${edit}/edit-preview` : "/orders/preview",
        { method: "POST", body },
      )
      if (preview.needs_po && !["draft", "preparing"].includes(status))
        setConfirmation({ preview, body })
      else setReviewed({ body, preview })
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not review order", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header
        title={edit ? "Edit order" : "New order"}
        subtitle="Rig, customer or warehouse dispatch"
      />
      {!isStaff(user) ? (
        <Body>Warehouse staff access is required.</Body>
      ) : (
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: spacing.lg,
            gap: spacing.md,
            paddingBottom: insets.bottom + spacing.xl,
            width: "100%",
            maxWidth: 1160,
            alignSelf: "center",
          }}
        >
          <Card style={{ gap: spacing.md }}>
            <H3>Order details</H3>
            <Label>Order for</Label>
            <ChipRow
              testIDPrefix="order-recipient"
              value={recipient}
              onChange={(value) => {
                setRecipient(value)
                setCustomer("")
                setRig("")
              }}
              options={[
                { value: "rig", label: "Internal rig" },
                { value: "customer", label: "Customer" },
                { value: "warehouse", label: "Warehouse / site" },
              ]}
            />
            {!isRegionalManager(user) && (
              <>
                <Label>Dispatch warehouse</Label>
                <ChipRow
                  testIDPrefix="order-create-warehouse"
                  value={warehouse}
                  onChange={(value) => {
                    setWarehouse(value)
                    setLines([])
                  }}
                  options={warehouseIds.map((value) => ({ value, label: warehouseLabel(value) }))}
                />
              </>
            )}
            <Field
              testID="order-number-input"
              label="Order no. (optional)"
              value={orderNumber}
              onChangeText={setOrderNumber}
              maxLength={100}
            />
            {recipient === "rig" ? (
              <Field
                label="Rig no. (optional)"
                value={rig}
                onChangeText={setRig}
                maxLength={80}
                autoCapitalize="characters"
              />
            ) : recipient === "customer" ? (
              <Field
                label="Customer name"
                value={customer}
                onChangeText={setCustomer}
                maxLength={200}
              />
            ) : null}
            <Field
              testID="order-representative-input"
              label={
                recipient === "rig"
                  ? "Rig representative"
                  : recipient === "warehouse"
                    ? "Receiving representative"
                    : "Customer representative"
              }
              value={representative}
              onChangeText={setRepresentative}
              maxLength={160}
            />
            <Label>Dispatch type</Label>
            <ChipRow
              testIDPrefix="order-dispatch"
              value={dispatch}
              onChange={setDispatch}
              options={[
                { value: "collection", label: "Customer collection" },
                { value: "delivery", label: "SIS delivery" },
                { value: "freight", label: "Freight" },
              ]}
            />
            <Button
              title={
                dispatchOpen
                  ? "Hide dispatch detail"
                  : "Dispatch detail (date, contact, consignment, address)"
              }
              variant="ghost"
              icon={dispatchOpen ? "chevron-up" : "chevron-down"}
              onPress={() => setDispatchOpen(!dispatchOpen)}
            />
            {dispatchOpen &&
              (
                [
                  ["dispatch_date", "Collection / dispatch date (YYYY-MM-DD)"],
                  ["contact_number", "Contact number"],
                  ["vehicle_registration", "Vehicle registration"],
                  ["connote_number", "Consignment / connote number"],
                  ["pickup_address", "Pickup warehouse address"],
                ] as const
              ).map(([key, label]) => (
                <View key={key} style={{ gap: spacing.sm }}>
                  {key === "pickup_address" ? (
                    <PresetField
                      kind="address"
                      warehouse={warehouse}
                      testID="order-pickup-address"
                      label={label}
                      value={manifest[key] || ""}
                      onChangeText={(value) =>
                        setManifest((current) => ({ ...current, [key]: value }))
                      }
                      maxLength={1000}
                    />
                  ) : key === "dispatch_date" ? (
                    <DateField
                      testID="order-dispatch-date"
                      label="Collection / dispatch date"
                      value={manifest[key] || ""}
                      onChangeText={(value) =>
                        setManifest((current) => ({ ...current, [key]: value }))
                      }
                    />
                  ) : (
                    <Field
                      testID={key === "connote_number" ? "order-consignment-input" : undefined}
                      label={label}
                      value={manifest[key] || ""}
                      maxLength={key === "connote_number" ? 160 : undefined}
                      onChangeText={(value) =>
                        setManifest((current) => ({ ...current, [key]: value }))
                      }
                    />
                  )}
                  {key === "connote_number" && (
                    <Button
                      testID="order-scan-consignment"
                      title="Scan barcode / QR"
                      icon="barcode-scan"
                      variant="secondary"
                      onPress={() => setScannerOpen(true)}
                    />
                  )}
                </View>
              ))}

            {dispatch === "freight" && (
              <PresetField
                testID="order-freight-input"
                kind="freight"
                label="Freight handler (optional)"
                value={freight}
                onChangeText={setFreight}
                maxLength={160}
              />
            )}
            {dispatch !== "collection" && (
              <PresetField
                kind="address"
                warehouse={warehouse}
                testID="order-delivery-address"
                label="Delivery address"
                value={address}
                onChangeText={setAddress}
                multiline
                maxLength={1000}
              />
            )}
            {recipient === "warehouse" && (
              <>
                <Label>Destination warehouse / site</Label>
                <ChipRow
                  testIDPrefix="order-destination"
                  value={destination}
                  onChange={setDestination}
                  options={warehouseIds.map((value) => ({ value, label: warehouseLabel(value) }))}
                />
                <Body>
                  Each warehouse has its own stock. This order uses the selected dispatch warehouse;
                  use a stock transfer to record dispatch and receipt between warehouses.
                </Body>
              </>
            )}
            <Label>Order stage</Label>
            <ChipRow
              testIDPrefix="order-initial-status"
              value={status}
              onChange={setStatus}
              options={[
                { value: "draft", label: "Draft" },
                { value: "preparing", label: "Preparing" },
                { value: "ready", label: "Ready" },
                { value: "on_hold", label: "On hold" },
              ]}
            />
            <Body>
              Short orders require your confirmation and become Waiting for stock.{" "}
              {edit
                ? "The manifest ID stays the same. Changes are recorded in order history."
                : "The manifest ID is assigned automatically from 0014."}
            </Body>
          </Card>
          <Card style={{ gap: spacing.md }}>
            <H3>Items & available stock</H3>
            <Field
              testID="order-product-search"
              label="Find product"
              value={search}
              onChangeText={setSearch}
              placeholder="SKU or product name"
            />
            {products.isLoading && <Loading />}
            {products.isError && (
              <ErrorState message={products.error.message} onRetry={products.refetch} />
            )}
            <ScrollView style={{ maxHeight: 260 }} nestedScrollEnabled>
              <View style={{ gap: spacing.sm }}>
                {(products.data || []).slice(0, 25).map((product) => (
                  <Row
                    key={product.id}
                    style={{ justifyContent: "space-between", gap: spacing.md }}
                  >
                    <View style={{ flex: 1 }}>
                      <Body>
                        {product.sku} · {product.name}
                      </Body>
                      <Label>
                        {product.totals[warehouse] || 0} {product.unit} available
                      </Label>
                    </View>
                    <Button
                      title="Add"
                      variant="ghost"
                      disabled={lines.some((line) => line.product.id === product.id)}
                      onPress={() => setLines((current) => [...current, { product, qty: "1" }])}
                    />
                  </Row>
                ))}
                {!products.isLoading && !products.data?.length && (
                  <Body>
                    No catalogue products found. Use Add manual product line below for a product outside stock.
                  </Body>
                )}
              </View>
            </ScrollView>
            {lines.map((line, index) => {
              const shortage = Math.max(0, Number(line.qty || 0) - productQty(line))
              return (
                <View
                  key={line.product.id}
                  style={{
                    borderBottomWidth: 1,
                    borderColor: shortage ? colors.error : colors.border,
                    paddingVertical: 8,
                    gap: 4,
                  }}
                >
                  <Row style={{ gap: 8, alignItems: "center", flexWrap: "nowrap" }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Body style={{ fontWeight: "700", fontSize: 14 }}>{line.product.name}</Body>
                      <Label>
                        {line.product.sku} · {productQty(line)} {line.product.unit} available
                      </Label>
                    </View>
                    <View style={{ width: compact ? 88 : 110 }}>
                      <Field
                        testID={`order-qty-${line.product.id}`}
                        label="Quantity"
                        value={line.qty}
                        keyboardType="number-pad"
                        onChangeText={(value) =>
                          setLines((current) =>
                            current.map((entry, i) =>
                              i === index ? { ...entry, qty: value } : entry,
                            ),
                          )
                        }
                      />
                    </View>
                    <IconButton
                      testID={`order-remove-${line.product.id}`}
                      icon="close"
                      onPress={() => setLines((current) => current.filter((_, i) => i !== index))}
                    />
                  </Row>
                  {shortage > 0 && (
                    <Body style={{ fontSize: 12, color: colors.error }}>
                      NEEDS PO · {shortage} {line.product.unit} short
                    </Body>
                  )}
                </View>
              )
            })}
            <ManualItemEditor items={manualItems} onChange={setManualItems} />
          </Card>
          <Card style={{ gap: spacing.md }}>
            <H3>Manifest totals</H3>
            <Body>
              Warehouse stock: {lines.reduce((sum, line) => sum + (Number(line.qty) || 0), 0)} units
              across {lines.length} stock product lines
              {manualItems.length
                ? ` · ${manualItems.length} manual lines (${manualItems.filter((item) => item.include_manifest).length} on manifest)`
                : ""}
            </Body>
            <Button
              title={packingOpen ? "Hide packing detail" : "Packing & dimensions (optional)"}
              variant="ghost"
              icon={packingOpen ? "chevron-up" : "chevron-down"}
              onPress={() => setPackingOpen(!packingOpen)}
            />
            {packingOpen && (
              <View style={{ gap: 8 }}>
                <Field
                  testID="order-package-count-pallet"
                  label="Pallets"
                  value={pallet}
                  onChangeText={setPallet}
                  keyboardType="number-pad"
                />
                <Field
                  testID="order-package-count-stillage"
                  label="Stillages"
                  value={stillage}
                  onChangeText={setStillage}
                  keyboardType="number-pad"
                />
                <Field
                  testID="order-package-count-carton"
                  label="Cartons / boxes"
                  value={manifest.box_count || "0"}
                  onChangeText={(box_count) =>
                    setManifest((current) => ({ ...current, box_count }))
                  }
                  keyboardType="number-pad"
                />
                <Field
                  testID="order-package-count-other"
                  label="Other package count"
                  value={manifest.other_package_count || "0"}
                  onChangeText={(other_package_count) =>
                    setManifest((current) => ({ ...current, other_package_count }))
                  }
                  keyboardType="number-pad"
                />
                <Field
                  label="Other package description"
                  value={manifest.other_package_description || ""}
                  onChangeText={(other_package_description) =>
                    setManifest((current) => ({ ...current, other_package_description }))
                  }
                  maxLength={200}
                />
                <PackageDimensionEditor
                  value={dimensions}
                  counts={packageCounts}
                  onChange={setDimensions}
                />
              </View>
            )}
            <Body>
              {["draft", "preparing"].includes(status)
                ? "Draft and Preparing orders do not deduct or reserve stock."
                : "Stock is allocated only when the full order is available."}
            </Body>
            <Body>Total pallet/stillage: {(Number(pallet) || 0) + (Number(stillage) || 0)}</Body>
            <SupplierItemEditor items={supplierItems} onChange={setSupplierItems} />
            <Field label="Notes" value={notes} onChangeText={setNotes} multiline maxLength={4000} />
            <Button
              title={
                status === "draft"
                  ? "Save draft"
                  : status === "preparing"
                    ? "Save preparing order"
                    : edit
                      ? "Review & save changes"
                      : "Review & create order"
              }
              icon="clipboard-check-outline"
              loading={busy}
              disabled={
                status !== "draft" &&
                ((!lines.length && !supplierItems.length && !manualItems.length) ||
                  !representative.trim() ||
                  (recipient === "customer" && !customer.trim()) ||
                  (recipient === "warehouse" && !destination) ||
                  (dispatch !== "collection" && !address.trim()))
              }
              onPress={review}
            />
          </Card>
        </ScrollView>
      )}
      <Sheet
        visible={Boolean(reviewed)}
        onClose={() => {
          if (!busy) setReviewed(null)
        }}
        testID="order-review-sheet"
      >
        <H3>Review order</H3>
        <Label>
          {orderNumber || "No order reference"} · {status.replaceAll("_", " ")}
        </Label>
        <Body>
          {warehouse} →{" "}
          {recipient === "warehouse"
            ? destination
            : recipient === "rig"
              ? `Rig ${rig || "unassigned"}`
              : customer}{" "}
          · {dispatch}
        </Body>
        <ManualItemRecord items={reviewed?.body.manual_items as Order["manual_items"]} />
        <SupplierItemRecord items={reviewed?.body.supplier_items as Order["supplier_items"]} />
        {reviewed?.preview.items.map((line) => (
          <Row key={line.product_id} style={{ justifyContent: "space-between", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Body style={{ fontSize: 14 }}>{line.name}</Body>
              <Label>{line.sku}</Label>
            </View>
            <Body>
              {line.qty} {line.unit}
            </Body>
          </Row>
        ))}
        <Body>
          {reviewed?.preview.total_item || 0} stock units · {lines.length} stock lines ·{" "}
          {Number(pallet) + Number(stillage)} pallet/stillage
        </Body>
        <Body>
          {["draft", "preparing"].includes(status)
            ? "Stock remains unchanged. Edit and review as Ready to allocate stock."
            : "The full order will be allocated from available stock."}
        </Body>
        <Button
          testID="order-confirm-save"
          title="Confirm & save"
          loading={busy}
          onPress={() => {
            if (reviewed) void create(reviewed.body, false)
          }}
        />
        <Button
          title="Keep editing"
          variant="ghost"
          disabled={busy}
          onPress={() => setReviewed(null)}
        />
      </Sheet>
      <Sheet
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        testID="order-consignment-scanner-sheet"
      >
        {scannerOpen && (
          <ConsignmentScanner
            initial={manifest.connote_number || ""}
            onCancel={() => setScannerOpen(false)}
            onUse={(value) => {
              setManifest((current) => ({ ...current, connote_number: value }))
              setScannerOpen(false)
            }}
          />
        )}
      </Sheet>
      <Sheet
        visible={Boolean(confirmation)}
        onClose={() => {
          if (!busy) setConfirmation(null)
        }}
      >
        <H3>Some items NEED PO</H3>
        <StatusPill status="waiting_for_stock" label="Waiting for stock" />
        {confirmation?.preview.items
          .filter((line) => line.needs_po)
          .map((line) => (
            <Body key={line.product_id}>
              {line.sku}: requested {line.qty}, available {line.available_qty}, short{" "}
              {line.short_qty} {line.unit}
            </Body>
          ))}
        <Body>
          {edit
            ? "Save these changes as Waiting for stock?"
            : "Create this order as Waiting for stock?"}{" "}
          Any previous allocation will be returned. No stock will be deducted or reserved until
          every item on this order is available. Stock will be checked again before the full order
          is allocated. No purchase order is sent automatically.
        </Body>
        <Button
          title={edit ? "Save — waiting for stock" : "Create — waiting for stock"}
          loading={busy}
          onPress={() => {
            if (confirmation) void create(confirmation.body, true)
          }}
        />
        <Button
          title={edit ? "Keep editing" : "Cancel — do not create"}
          variant="ghost"
          disabled={busy}
          onPress={() => setConfirmation(null)}
        />
      </Sheet>
    </View>
  )
}
