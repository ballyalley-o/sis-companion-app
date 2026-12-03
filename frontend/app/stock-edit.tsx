import { useEffect, useState } from "react"
import { ScrollView, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { isRegionalManager, isStaff, useAuth } from "state/auth"
import { PATH } from "route/path"
import { Body, Button, Card, ChipRow, ErrorState, Field, H3, Header, Label, Loading, useToast } from "component/ui"
import { spacing, useTheme } from "design/theme"

export default function StockEdit() {
  const { id, wh } = useLocalSearchParams<{ id?: string; wh?: string }>()
  const { user } = useAuth()
  const { colors } = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const toast = useToast()
  const qc = useQueryClient()
  const mode = useApi<{ provider: string }>("/inventory-mode")
  const product = useApi<any>(id ? `/products/${id}` : null)
  const [warehouse, setWarehouse] = useState(user?.warehouse_id || wh || "QLD")
  const bins = useApi<any[]>(`/bins?warehouse_id=${warehouse}`)
  const [sku, setSku] = useState("")
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [unit, setUnit] = useState("ea")
  const [reorder, setReorder] = useState("0")
  const [bin, setBin] = useState("")
  const [search, setSearch] = useState("")
  const [quantity, setQuantity] = useState("0")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (product.data) { setSku(product.data.sku); setName(product.data.name); setDescription(product.data.description || ""); setUnit(product.data.unit); setReorder(String(product.data.reorder_level)) } }, [product.data])
  const expected = product.data?.locations?.find((l: any) => l.bin_id === bin)?.qty || 0
  useEffect(() => { setQuantity(String(expected)) }, [bin, expected])
  const saveProduct = async () => {
    if (!name.trim() || !unit.trim() || !/^\d+$/.test(reorder)) return toast("Enter a name, unit and whole reorder quantity", "error")
    setBusy(true)
    try {
      const body = { name: name.trim(), description, unit: unit.trim(), reorder_level: Number(reorder) }
      const result = await api<any>(id ? `/products/${id}` : "/products", { method: id ? "PATCH" : "POST", body: id ? body : { ...body, sku: sku.trim().toUpperCase() } })
      await qc.invalidateQueries()
      if (!id) router.replace({ pathname: PATH.STOCK_EDIT, params: { id: result.id, wh: warehouse } })
      toast(id ? "Product updated" : "Product created. Choose a bin below to add stock.")
    } catch (error) { toast(error instanceof Error ? error.message : "Could not save product", "error") }
    finally { setBusy(false) }
  }
  const saveStock = async () => {
    if (!/^\d+$/.test(quantity) || reason.trim().length < 3 || !bin) return toast("Choose a bin, a whole quantity and a correction reason", "error")
    setBusy(true)
    try {
      await api(`/products/${id}/stock`, { method: "PUT", body: { warehouse_id: warehouse, bin_id: bin, quantity: Number(quantity), expected_quantity: expected, reason: reason.trim() } })
      await qc.invalidateQueries()
      toast("Stock updated. The warehouse locator now uses this bin.")
      setReason("")
    } catch (error) { toast(error instanceof Error ? error.message : "Could not update stock", "error") }
    finally { setBusy(false) }
  }
  return <View style={{ flex: 1, backgroundColor: colors.surface }}><Header title={id ? "Edit stock" : "Add product"} />
    {!isStaff(user) ? <Body>Warehouse staff access is required.</Body> : mode.isLoading || (id && product.isLoading) ? <Loading /> : mode.isError ? <ErrorState message={mode.error.message} onRetry={mode.refetch} /> : product.isError ? <ErrorState message={product.error.message} onRetry={product.refetch} /> : mode.data?.provider !== "internal" ? <Body>Internal stock editing is disabled while Zoho is enabled.</Body> : <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl, width: "100%", maxWidth: 900, alignSelf: "center" }}>
      <Card style={{ gap: spacing.md }}><H3>Product details</H3>
        <Field label="SKU" value={sku} onChangeText={setSku} editable={!id} maxLength={80} autoCapitalize="characters" />
        <Field label="Name" value={name} onChangeText={setName} maxLength={200} />
        <Field label="Description" value={description} onChangeText={setDescription} multiline maxLength={2000} />
        <Field label="Unit" value={unit} onChangeText={setUnit} maxLength={30} />
        <Field label="Reorder level" value={reorder} onChangeText={setReorder} keyboardType="number-pad" />
        <Button title={id ? "Save product" : "Create product"} onPress={saveProduct} loading={busy} disabled={!sku.trim() || !name.trim()} />
      </Card>
      {id && <Card style={{ gap: spacing.md }}><H3>Quantity & bin location</H3><Body>Enter the total quantity physically in the selected bin. Every change records a movement and reason. For new deliveries, use Receive stock.</Body>
        {!isRegionalManager(user) && <ChipRow testIDPrefix="stock-edit-warehouse" value={warehouse} onChange={value => { setWarehouse(value); setBin("") }} options={["QLD", "NSW"].map(value => ({ value, label: value }))} />}
        <Field label="Find bin" value={search} onChangeText={setSearch} placeholder="SEC1-L1-B1" />
        {bins.isError ? <ErrorState message={bins.error.message} onRetry={bins.refetch} /> : bins.isLoading ? <Loading /> : <ChipRow testIDPrefix="stock-edit-bin" value={bin} onChange={setBin} options={(bins.data || []).filter(b => !search || b.code.toLowerCase().includes(search.toLowerCase()) || b.id === bin).slice(0, 30).map(b => ({ value: b.id, label: b.code }))} />}
        <Label>Search to narrow bins; showing up to 30 matches</Label>
        <Body>Current recorded quantity: {expected} {unit}</Body>
        <Field label="Total quantity in this bin" value={quantity} onChangeText={setQuantity} keyboardType="number-pad" />
        <Field label="Reason for change" value={reason} onChangeText={setReason} maxLength={500} />
        <Button title="Update bin stock" onPress={saveStock} disabled={busy || !bin || !reason.trim()} />
        {bin && <Button title="View bin on map" variant="ghost" onPress={() => router.push({ pathname: PATH.WAREHOUSE_MAP, params: { product_id: id, bin_id: bin, wh: warehouse } })} />}
      </Card>}
    </ScrollView>}
  </View>
}
