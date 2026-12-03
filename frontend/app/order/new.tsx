import { useRef, useState }                                                                                             from "react"
import { ScrollView, View }                                                                                             from "react-native"
import { useSafeAreaInsets }                                                                                            from "react-native-safe-area-context"
import { useRouter }                                                                                                    from "expo-router"
import { useQueryClient }                                                                                               from "@tanstack/react-query"
import { isRegionalManager, isStaff, useAuth }                                                                          from "state/auth"
import { PATH }                                                                                                         from "route/path"
import { api, uid }                                                                                                     from "lib/api"
import { useApi }                                                                                                       from "lib/hook"
import { Order, OrderPreview }                                                                                          from "lib/type/order"
import { Body, Button, Card, ChipRow, ErrorState, Field, H3, Header, Label, Loading, Row, Sheet, StatusPill, useToast } from "component/ui"
import { spacing, useTheme }                                                                                            from "design/theme"

type Product = { id: string; sku: string; name: string; unit: string; totals: Record<string, number> }
type Line = { product: Product; qty: string }

export default function NewOrder() {
  const { colors }                          = useTheme()
  const { user }                            = useAuth()
  const router                              = useRouter()
  const insets                              = useSafeAreaInsets()
  const query                               = useQueryClient()
  const toast                               = useToast()
  const reference                           = useRef(uid())
  const [recipient, setRecipient]           = useState("rig")
  const [warehouse, setWarehouse]           = useState(user?.warehouse_id || "QLD")
  const [orderNumber, setOrderNumber]       = useState("")
  const [representative, setRepresentative] = useState("")
  const [customer, setCustomer]             = useState("")
  const [rig, setRig]                       = useState("")
  const [dispatch, setDispatch]             = useState("collection")
  const [manifest, setManifest] = useState<Record<string, string>>({})
  const [freight, setFreight]               = useState("")
  const [address, setAddress]               = useState("")
  const [status, setStatus]                 = useState("ready")
  const [pallet, setPallet]                 = useState("0")
  const [stillage, setStillage]             = useState("0")
  const [notes, setNotes]                   = useState("")
  const [search, setSearch]                 = useState("")
  const [lines, setLines]                   = useState<Line[]>([])
  const [busy, setBusy]                     = useState(false)
  const [confirmation, setConfirmation]     = useState<{ preview: OrderPreview; body: Record<string, unknown> } | null>(null)
  const products                            = useApi<Product[]>(isStaff(user) ? `/products?warehouse_id=${warehouse}&q=${encodeURIComponent(search)}` : null)
  const productQty                          = (line: Line) => products.data?.find(p => p.id === line.product.id)?.totals[warehouse] ?? line.product.totals[warehouse] ?? 0
  const create                              = async (body: Record<string, unknown>, allow: boolean) => {
    setBusy(true)
    try {
      const order = await api<Order>("/orders", { method: "POST", body: { ...body, client_ref: reference.current, allow_waiting_stock: allow } })
      await query.invalidateQueries()
      setConfirmation(null)
      toast(order.status === "waiting_for_stock" ? "Order created — waiting for stock" : "Order created and stock allocated")
      router.replace({ pathname: PATH.ORDER_DETAIL, params: { id: order.id } })
    } catch (error) {
      if (error instanceof Error && (error.message.includes("Allocations were returned") || error.message.includes("earlier submission was cancelled"))) reference.current = uid()
      toast(error instanceof Error ? error.message : "Could not create order", "error")
      await products.refetch()
    } finally { setBusy(false) }
  }
  const review = async () => {
    if (!lines.length || lines.some(line => !/^\d+$/.test(line.qty) || Number(line.qty) < 1) || !/^\d+$/.test(pallet) || !/^\d+$/.test(stillage)) return toast("Add items with whole quantities and valid pallet/stillage totals", "error")
    setBusy(true)
    const body = { ...manifest, box_count: Number(manifest.box_count || 0), other_package_count: Number(manifest.other_package_count || 0), recipient_type: recipient, warehouse_id: warehouse, order_number: orderNumber, representative_name: representative, customer_name: recipient === "rig" ? "Legion Drilling" : customer, rig_number: recipient === "rig" ? rig : "", dispatch_type: dispatch, freight_handler: freight, delivery_address: dispatch !== "collection" ? address : "", status, pallet_count: Number(pallet), stillage_count: Number(stillage), notes, items: lines.map(line => ({ product_id: line.product.id, qty: Number(line.qty) })) }
    try {
      const preview = await api<OrderPreview>("/orders/preview", { method: "POST", body })
      if (preview.needs_po) setConfirmation({ preview, body })
      else await create(body, false)
    } catch (error) { toast(error instanceof Error ? error.message : "Could not review order", "error") }
    finally { setBusy(false) }
  }
  return <View style={{ flex: 1, backgroundColor: colors.surface }}><Header title="New order" subtitle="Rig / customer dispatch" />
    {!isStaff(user) ? <Body>Warehouse staff access is required.</Body> : <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl, width: "100%", maxWidth: 1160, alignSelf: "center" }}>
      <Card style={{ gap: spacing.lg }}><H3>Order details</H3>
        <Label>Order for</Label><ChipRow testIDPrefix="order-recipient" value={recipient} onChange={value => { setRecipient(value); setCustomer(""); setRig("") }} options={[{ value: "rig", label: "Internal rig" }, { value: "customer", label: "Customer" }]} />
        {!isRegionalManager(user) && <><Label>Dispatch warehouse</Label><ChipRow testIDPrefix="order-create-warehouse" value={warehouse} onChange={value => { setWarehouse(value); setLines([]) }} options={["QLD", "NSW"].map(value => ({ value, label: value }))} /></>}
        <Field label="Order no. (optional)" value={orderNumber} onChangeText={setOrderNumber} maxLength={100} />
        {recipient === "rig" ? <Field label="Rig no. (optional)" value={rig} onChangeText={setRig} maxLength={80} autoCapitalize="characters" /> : <Field label="Customer name" value={customer} onChangeText={setCustomer} maxLength={200} />}
        <Field label={recipient === "rig" ? "Rig representative" : "Customer representative"} value={representative} onChangeText={setRepresentative} maxLength={160} />
        <Label>Dispatch type</Label><ChipRow testIDPrefix="order-dispatch" value={dispatch} onChange={setDispatch} options={[{ value: "collection", label: "Customer collection" }, { value: "delivery", label: "SIS delivery" }, { value: "freight", label: "Freight" }]} />
        {([
          ["dispatch_date", "Collection / dispatch date (YYYY-MM-DD)"], ["contact_number", "Contact number"],
          ["vehicle_registration", "Vehicle registration"], ["connote_number", "Consignment / connote number"],
          ["pickup_address", "Pickup warehouse address"], ["box_count", "Boxes / cartons"],
          ["other_package_count", "Other package count"], ["other_package_description", "Other package description"],
        ] as const).map(([key, label]) => <Field key={key} label={label} value={manifest[key] || ""} onChangeText={value => setManifest(current => ({ ...current, [key]: value }))} />)}

        <Field label="Freight handler (optional)" value={freight} onChangeText={setFreight} maxLength={160} />
        {dispatch !== "collection" && <Field label="Delivery address" value={address} onChangeText={setAddress} multiline maxLength={1000} />}
        <Label>Status when fully stocked</Label><ChipRow testIDPrefix="order-initial-status" value={status} onChange={setStatus} options={[{ value: "ready", label: "Ready" }, { value: "on_hold", label: "On hold" }]} />
        <Body>Short orders require your confirmation and become Waiting for stock. The manifest ID is assigned automatically from 0014.</Body>
      </Card>
      <Card style={{ gap: spacing.md }}><H3>Items & available stock</H3><Field label="Find product" value={search} onChangeText={setSearch} placeholder="SKU or product name" />
        {products.isLoading && <Loading />}{products.isError && <ErrorState message={products.error.message} onRetry={products.refetch} />}
        <ScrollView style={{ maxHeight: 260 }} nestedScrollEnabled><View style={{ gap: spacing.sm }}>
          {(products.data || []).slice(0, 25).map(product => <Row key={product.id} style={{ justifyContent: "space-between", gap: spacing.md }}><View style={{ flex: 1 }}><Body>{product.sku} · {product.name}</Body><Label>{product.totals[warehouse] || 0} {product.unit} available</Label></View><Button title="Add" variant="ghost" disabled={lines.some(line => line.product.id === product.id)} onPress={() => setLines(current => [...current, { product, qty: "1" }])} /></Row>)}
          {!products.isLoading && !products.data?.length && <Body>No products found. Add products and receiving stock before building an order.</Body>}
        </View></ScrollView>
        {lines.map((line, index) => {
          const shortage = Math.max(0, Number(line.qty || 0) - productQty(line))
          return <Card key={line.product.id} style={{ gap: spacing.md, borderColor: shortage ? colors.error : colors.border }}>
            <H3>{line.product.sku} · {line.product.name}</H3><Body>Available: {productQty(line)} {line.product.unit}</Body>
            <Field label="Order quantity" value={line.qty} onChangeText={value => setLines(current => current.map((entry, i) => i === index ? { ...entry, qty: value } : entry))} keyboardType="number-pad" />
            {shortage > 0 && <Body style={{ color: colors.error, fontWeight: "800" }}>NEEDS PO — {shortage} {line.product.unit} short</Body>}
            <Button title="Remove line" variant="ghost" onPress={() => setLines(current => current.filter((_, i) => i !== index))} />
          </Card>
        })}
      </Card>
      <Card style={{ gap: spacing.md }}><H3>Manifest totals</H3><Body>Total items: {lines.reduce((sum, line) => sum + (Number(line.qty) || 0), 0)} units across {lines.length} product lines</Body>
        <Field label="Pallets" value={pallet} onChangeText={setPallet} keyboardType="number-pad" /><Field label="Stillages" value={stillage} onChangeText={setStillage} keyboardType="number-pad" /><Body>Total pallet/stillage: {(Number(pallet) || 0) + (Number(stillage) || 0)}</Body>
        <Field label="Notes" value={notes} onChangeText={setNotes} multiline maxLength={4000} />
        <Button title="Review & create order" icon="clipboard-check-outline" loading={busy} disabled={!lines.length || !representative.trim() || (recipient === "customer" && !customer.trim()) || (dispatch !== "collection" && !address.trim())} onPress={review} />
      </Card>
    </ScrollView>}
    <Sheet visible={Boolean(confirmation)} onClose={() => { if (!busy) setConfirmation(null) }}><H3>Some items NEED PO</H3><StatusPill status="waiting_for_stock" label="Waiting for stock" />
      {confirmation?.preview.items.filter(line => line.needs_po).map(line => <Body key={line.product_id}>{line.sku}: requested {line.qty}, available {line.available_qty}, short {line.short_qty} {line.unit}</Body>)}
      <Body>Create this order as Waiting for stock? No stock will be deducted or reserved until every item on this order is available. Stock will be checked again before the full order is allocated. No purchase order is sent automatically.</Body>
      <Button title="Create — waiting for stock" loading={busy} onPress={() => { if (confirmation) void create(confirmation.body, true) }} /><Button title="Cancel — do not create" variant="ghost" disabled={busy} onPress={() => setConfirmation(null)} />
    </Sheet>
  </View>
}
