import type { WarehouseLayout } from "lib/tool/warehouse-map"
import { suggestBin } from "lib/tool/bin-search"
import { useState } from "react"
import { Pressable, ScrollView, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useQueryClient } from "@tanstack/react-query"
import { api, uid } from "lib/api"
import { useApi } from "lib/hook"
import { isRegionalManager, isStaff, useAuth } from "state/auth"
import { PATH } from "route/path"
import { Body, Button, Card, ChipRow, ErrorState, Field, H3, Header, Label, Loading, useToast } from "component/ui"
import { spacing, useTheme } from "design/theme"

type Draft = { sku: string; name: string; description: string; unit: string; reorder: string }
export default function StockEdit() {
  const params = useLocalSearchParams<{ id?: string; wh?: string }>()
  return <StockForm key={`${params.id || "new"}:${params.wh || ""}`} id={params.id} wh={params.wh} />
}
function StockForm({ id, wh }: { id?: string; wh?: string }) {
  const { user } = useAuth()
  const { colors } = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const toast = useToast()
  const query = useQueryClient()
  const mode = useApi<{ provider: string }>("/inventory-mode")
  const product = useApi<any>(id ? `/products/${id}` : null)
  const [warehouse, setWarehouse] = useState(isRegionalManager(user) ? user.warehouse_id || "QLD" : wh || user?.warehouse_id || "QLD")
  const bins = useApi<any[]>(`/bins?warehouse_id=${warehouse}`)
  const layout = useApi<WarehouseLayout>(`/warehouse-layout/${warehouse}`)
  const [settingUp, setSettingUp] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const form = draft || { sku: product.data?.sku || "", name: product.data?.name || "", description: product.data?.description || "", unit: product.data?.unit || "ea", reorder: String(product.data?.reorder_level || 0) }
  const change = (key: keyof Draft, value: string) => setDraft({ ...form, [key]: value })
  const [bin, setBin] = useState("")
  const [search, setSearch] = useState("")
  const [suggestionsOpen, setSuggestionsOpen] = useState(true)
  const [withVariant, setWithVariant] = useState(false)
  const [option, setOption] = useState("Length")
  const [variants, setVariants] = useState(() => ["1m", "1.5m", "3m"].map(value => ({ key: uid(), value, sku: "", quantity: "0" })))
  const updateVariant = (key: string, change: Partial<{ value: string; sku: string; quantity: string }>) => setVariants(current => current.map(row => row.key === key ? { ...row, ...change } : row))
  const [starting, setStarting] = useState("0")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [reference] = useState(() => uid())
  const expected = product.data?.locations?.find((location: any) => location.bin_id === bin)?.qty || 0
  const [stockDraft, setStockDraft] = useState<{ bin: string; quantity: string; expected: number } | null>(null)
  const quantity = stockDraft?.bin === bin ? stockDraft.quantity : String(expected)
  const filtered = suggestBin(bins.data || [], search)
  const saveProduct = async () => {
    if ((!withVariant && !form.sku.trim()) || !form.name.trim() || !form.unit.trim() || !/^\d+$/.test(form.reorder)) return toast("Enter SKU, name, unit and a whole reorder quantity", "error")
    if (!id && !withVariant && (!/^\d+$/.test(starting) || Number(starting) > 100000000 || (Number(starting) > 0 && !bin))) return toast("Enter a whole starting quantity and choose its bin", "error")
    if (withVariant && (!option.trim() || variants.some(row => !row.value.trim() || !row.sku.trim() || !/^\d+$/.test(row.quantity) || Number(row.quantity) > 100000000) || new Set(variants.map(row => row.sku.trim().toUpperCase())).size !== variants.length || new Set(variants.map(row => row.value.trim().toLowerCase())).size !== variants.length || (variants.some(row => Number(row.quantity) > 0) && !bin))) return toast("Enter distinct variant options and SKUs, whole quantities, and a bin for starting stock", "error")
    setBusy(true)
    try {
      if (withVariant && !id) {
        await api('/product-variant', { method: 'POST', body: { name: form.name.trim(), description: form.description, unit: form.unit.trim(), reorder_level: Number(form.reorder), option: option.trim(), warehouse_id: warehouse, bin_id: bin || null, client_ref: reference, variants: variants.map(({ value, sku, quantity }) => ({ value: value.trim(), sku: sku.trim().toUpperCase(), quantity: Number(quantity) })) } })
        await query.invalidateQueries()
        toast(`${variants.length} variants created with separate SKUs and stock balances`)
        router.replace(PATH.TAB_STOCK)
        return
      }
      const body = { name: form.name.trim(), description: form.description, unit: form.unit.trim(), reorder_level: Number(form.reorder) }
      const result = await api<any>(id ? `/products/${id}` : "/products", { method: id ? "PATCH" : "POST", body: id ? body : { ...body, sku: form.sku.trim().toUpperCase(), client_ref: reference, opening_stock: { warehouse_id: warehouse, bin_id: bin || null, quantity: Number(starting) } } })
      await query.invalidateQueries()
      toast(id ? "Product updated" : `Product created with ${starting} ${form.unit} starting stock`)
      if (!id) router.replace({ pathname: PATH.STOCK_EDIT, params: { id: result.id, wh: warehouse } })
    } catch (error) { toast(error instanceof Error ? error.message : "Could not save product. Retry without changing the details.", "error") }
    finally { setBusy(false) }
  }
  const saveStock = async () => {
    if (!/^\d+$/.test(quantity) || reason.trim().length < 3 || !bin) return toast("Choose a bin, a whole quantity and a correction reason", "error")
    setBusy(true)
    try {
      await api(`/products/${id}/stock`, { method: "PUT", body: { warehouse_id: warehouse, bin_id: bin, quantity: Number(quantity), expected_quantity: stockDraft?.bin === bin ? stockDraft.expected : expected, reason: reason.trim() } })
      await query.invalidateQueries()
      setStockDraft(null)
      setReason("")
      toast("Stock updated. The warehouse locator uses this bin.")
    } catch (error) { toast(error instanceof Error ? error.message : "Could not update stock", "error"); void product.refetch() }
    finally { setBusy(false) }
  }
  const setupLocations = async () => {
    if (!layout.data || settingUp) return
    setSettingUp(true)
    try {
      await api(`/warehouse-layout/${warehouse}/setup`, { method: "POST", body: { expected_revision: layout.data.revision, sec4_revision: warehouse === "QLD", include_outdoor: warehouse === "QLD" } })
      await query.invalidateQueries()
      await bins.refetch()
      toast("Warehouse bins are ready. Select a matching location below.")
      setSuggestionsOpen(true)
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not set up locations"
      toast(message === "Not Found" ? "Update the Render backend to the latest version, then retry warehouse setup." : message, "error")
    } finally { setSettingUp(false) }
  }
  const location = <>
    {!isRegionalManager(user) && <ChipRow testIDPrefix="stock-edit-warehouse" value={warehouse} onChange={value => { setWarehouse(value); setBin(""); setSearch(""); setSuggestionsOpen(true); setStockDraft(null) }} options={["QLD", "NSW"].map(value => ({ value, label: value }))} />}
    <Field testID="stock-bin-search" label="Bin location" value={search} onFocus={() => setSuggestionsOpen(true)} onChangeText={value => {
      setSearch(value)
      setBin("")
      setStockDraft(null)
      setSuggestionsOpen(true)
    }} placeholder="Type SEC1, L1-B1, GPC07 or Yard" autoCapitalize="characters" autoCorrect={false} />
    {bins.isError ? <ErrorState message={bins.error.message} onRetry={bins.refetch} /> : bins.isLoading ? <Loading /> : suggestionsOpen && <View testID="stock-bin-suggestions" style={{ borderWidth: 1, borderColor: colors.border, flexShrink: 0 }}>
      <Label style={{ padding: 12 }}>{warehouse} · {filtered.length} matching locations</Label>
        {filtered.slice(0, 12).map(location => <Pressable key={location.id} testID={`stock-bin-suggestion-${location.code}`} accessibilityRole="button" accessibilityLabel={`Select ${location.code}`} onPress={() => {
          setBin(location.id)
          setSearch(location.code)
          setStockDraft(null)
          setSuggestionsOpen(false)
        }} style={{ minHeight: 48, padding: 12, gap: 4, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary }}>
          <Body style={{ color: colors.onSurface, fontWeight: "700" }}>{location.code}</Body>
          {!!location.location_kind && <Label>{location.location_kind === "container" ? "Container" : location.location_kind === "yard" ? "Yard" : "Rack"}</Label>}
          {!!(location.name || location.location_name) && <Body style={{ fontSize: 12 }}>{location.name || location.location_name}</Body>}
          {!location.on_map && <Body style={{ fontSize: 12 }}>Active location · outside the current map</Body>}
        </Pressable>)}
        {!filtered.length && <Body style={{ padding: 12 }}>No matching active locations in {warehouse}. Check the warehouse, refresh locations or create the bin first.</Body>}
    </View>}
    {!!bin && <Body>Selected location: {search} · {warehouse}</Body>}
    {suggestionsOpen && filtered.length > 12 && <Label>Showing 12 of {filtered.length} matches · keep typing to narrow the list</Label>}
    {suggestionsOpen && !bins.isLoading && !bins.isError && !filtered.length && <Body>{(bins.data || []).length} active bins loaded from the connected backend for {warehouse}. The map preview may show positions that have not been published as database bins.</Body>}
    {(user?.role === "admin" || user?.role === "manager") && (!layout.data?.configured || (!filtered.length && !!search.trim()) || (warehouse === "QLD" && (layout.data?.sections.some(section => section.code === "SEC4" && !section.first_bay_per_level?.length) || !layout.data?.sections.some(section => section.kind === "yard") || layout.data?.container_presets?.some(code => !layout.data?.sections.some(section => section.code === code))))) && <>
      <Body>{warehouse === "QLD" ? "Publish QLD rack bins, Yard and the 13 supplied containers, including SEC4 revision 02. Custom container placement is kept. Existing bin IDs, quantities and history are preserved; removed positions remain outside the map." : "Publish missing bins from this warehouse's saved plan. Configure its own layout first."}</Body>
      {layout.isError && <ErrorState message={layout.error.message} onRetry={layout.refetch} />}
      <Button testID="stock-setup-locations" title={warehouse === "QLD" ? "Set up QLD rack, yard & container locations" : "Set up warehouse bins"} variant="secondary" loading={settingUp} disabled={!layout.data || layout.isLoading} onPress={setupLocations} />
    </>}
    <Button title="Refresh locations" variant="ghost" onPress={() => { void bins.refetch() }} />
    <Button title="Set up or edit warehouse bins" variant="secondary" onPress={() => router.push({ pathname: PATH.WAREHOUSE_LAYOUT, params: { wh: warehouse } })} />
  </>
  return <View style={{ flex: 1, backgroundColor: colors.surface }}><Header title={id ? "Edit stock" : "Add product & starting stock"} />
    {!isStaff(user) ? <Body>Warehouse staff access is required.</Body> : mode.isLoading || (id && product.isLoading) ? <Loading /> : mode.isError ? <ErrorState message={mode.error.message} onRetry={mode.refetch} /> : product.isError ? <ErrorState message={product.error.message} onRetry={product.refetch} /> : mode.data?.provider !== "internal" ? <Body>Internal stock editing is disabled while Zoho is enabled.</Body> : <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl, width: "100%", maxWidth: 900, alignSelf: "center" }}>
      <Card style={{ gap: spacing.md }}><H3>Product details</H3>
        {!id && <ChipRow testIDPrefix="product-mode" value={withVariant ? "variant" : "single"} options={[{ value: "single", label: "Single product" }, { value: "variant", label: "Product with variants" }]} onChange={value => setWithVariant(value === "variant")} />}
        {(!withVariant || !!id) && <Field label="SKU" value={form.sku} onChangeText={value => change("sku", value)} editable={!id} maxLength={80} autoCapitalize="characters" />}
        <Field label="Name" value={form.name} onChangeText={value => change("name", value)} maxLength={withVariant ? 110 : 200} />
        <Field label="Description" value={form.description} onChangeText={value => change("description", value)} multiline maxLength={2000} />
        <Field label="Unit" value={form.unit} onChangeText={value => change("unit", value)} maxLength={30} />
        <Field label="Reorder level" value={form.reorder} onChangeText={value => change("reorder", value)} keyboardType="number-pad" />
        {id && <Button title="Save product" onPress={saveProduct} loading={busy} />}
      </Card>
      {!id && withVariant && <Card style={{ gap: spacing.md }}>
        <H3>Variant options</H3>
        <Body>One SKU and stock balance per option. Example: 50mm PVC screen in 1m, 1.5m and 3m lengths. Change the suggested lengths to suit your product.</Body>
        <Field label="Option name" value={option} onChangeText={setOption} placeholder="Length, size or colour" maxLength={40} />
        {variants.map((row, index) => <Card key={row.key} style={{ gap: spacing.sm }}>
          <Label>Variant {index + 1}</Label>
          <Field testID={`variant-value-${index}`} label={option || "Option value"} value={row.value} onChangeText={value => updateVariant(row.key, { value })} maxLength={80} />
          <Field testID={`variant-sku-${index}`} label="Variant SKU" value={row.sku} onChangeText={sku => updateVariant(row.key, { sku })} autoCapitalize="characters" maxLength={80} />
          <Field testID={`variant-quantity-${index}`} label="Starting quantity" value={row.quantity} onChangeText={quantity => updateVariant(row.key, { quantity })} keyboardType="number-pad" />
          <Button title={`Remove variant ${index + 1}`} variant="ghost" disabled={variants.length === 1 || busy} onPress={() => setVariants(current => current.filter(value => value.key !== row.key))} />
        </Card>)}
        <Button title="Add variant" variant="secondary" disabled={variants.length >= 30 || busy} onPress={() => setVariants(current => [...current, { key: uid(), value: "", sku: "", quantity: "0" }])} />
      </Card>}
      <Card style={{ gap: spacing.md }}><H3>{id ? "Quantity & bin location" : "Starting stock"}</H3>
        <Body>{id ? "Enter the quantity physically in the selected bin. Changes record a movement and reason. For new deliveries, use Receive stock." : "Enter your current stock and its location now. Leave the quantity at zero if you do not have any yet."}</Body>
        {location}
        {id ? <>
          <Body>Current recorded quantity: {expected} {form.unit}</Body>
          <Field label="Total quantity in this bin" value={quantity} onChangeText={value => setStockDraft({ bin, expected: stockDraft?.bin === bin ? stockDraft.expected : expected, quantity: value })} keyboardType="number-pad" />
          <Field label="Reason for change" value={reason} onChangeText={setReason} maxLength={500} />
          <Button title="Update bin stock" onPress={saveStock} disabled={busy || !bin || !reason.trim()} />
          {bin && <Button title="View bin on map" variant="ghost" onPress={() => router.push({ pathname: PATH.WAREHOUSE_MAP, params: { product_id: id, bin_id: bin, wh: warehouse } })} />}
        </> : <>
          {!withVariant && <Field testID="starting-stock-input" label="Starting stock level" value={starting} onChangeText={setStarting} keyboardType="number-pad" />}
          {withVariant && <Body>The selected warehouse and bin apply to all starting variant quantities. Quantities remain separate for each SKU. If a save is interrupted, retry with the same details to complete remaining variants.</Body>}
          <Button title={withVariant ? "Create variants & stock" : "Create product & stock"} onPress={saveProduct} loading={busy} disabled={(!withVariant && !form.sku.trim()) || !form.name.trim()} />
        </>}
      </Card>
    </ScrollView>}
  </View>
}
