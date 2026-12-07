import { useState } from "react"
import { useRouter } from "expo-router"
import { useQueryClient } from "@tanstack/react-query"
import { uid } from "lib/api"
import { useApi } from "lib/hook"
import { isRegionalManager, useAuth } from "state/auth"
import { PATH } from "route/path"
import { useToast } from "component/ui"
import { suggestBin } from "lib/tool/bin-search"
import type { WarehouseLayout } from "lib/tool/warehouse-map"
import { productService } from "feature/product/service/product"
import {
  isQuantity,
  productDetails,
  validateProduct,
  validateVariant,
} from "feature/product/model/form"
import type {
  ProductFormProps,
  ProductDraft,
  VariantDraft,
  StockDraft,
  BinLocation,
  ProductRecord,
  OpeningLocation,
} from "feature/product/model/type"

export function useProductForm({ id, wh }: ProductFormProps, service = productService) {
  const { user } = useAuth()
  const router = useRouter()
  const toast = useToast()
  const query = useQueryClient()
  const mode = useApi<{ provider: string }>("/inventory-mode")
  const product = useApi<ProductRecord>(id ? `/products/${id}` : null)
  const [warehouse, setWarehouse] = useState(
    isRegionalManager(user) ? user.warehouse_id || "QLD" : wh || user?.warehouse_id || "QLD",
  )
  const bins = useApi<BinLocation[]>(`/bins?warehouse_id=${warehouse}`)
  const layout = useApi<WarehouseLayout>(`/warehouse-layout/${warehouse}`)
  const [settingUp, setSettingUp] = useState(false)
  const [draft, setDraft] = useState<ProductDraft | null>(null)
  const form = draft || {
    sku: product.data?.sku || "",
    name: product.data?.name || "",
    description: product.data?.description || "",
    unit: product.data?.unit || "ea",
    reorder: String(product.data?.reorder_level || 0),
  }
  const change = (key: keyof ProductDraft, value: string) => setDraft({ ...form, [key]: value })
  const [bin, setBin] = useState("")
  const [search, setSearch] = useState("")
  const [suggestionsOpen, setSuggestionsOpen] = useState(true)
  const [withVariant, setWithVariant] = useState(false)
  const [option, setOption] = useState("Length")
  const [variants, setVariants] = useState(() =>
    ["1m", "1.5m", "3m"].map((value) => ({ key: uid(), value, sku: "", quantity: "0" })),
  )
  const updateVariant = (key: string, change: Partial<VariantDraft>) =>
    setVariants((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)))
  const [starting, setStarting] = useState("0")
  const [opening, setOpening] = useState<OpeningLocation[]>([])
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [reference] = useState(() => uid())
  const expected = product.data?.locations?.find((location) => location.bin_id === bin)?.qty || 0
  const [stockDraft, setStockDraft] = useState<StockDraft | null>(null)
  const quantity = stockDraft?.bin === bin ? stockDraft.quantity : String(expected)
  const filtered = suggestBin(bins.data || [], search)
  const chooseWarehouse = (value: string) => {
    setWarehouse(value)
    setBin("")
    setSearch("")
    setSuggestionsOpen(true)
    setStockDraft(null)
  }
  const searchLocation = (value: string) => {
    setSearch(value)
    setBin("")
    setStockDraft(null)
    setSuggestionsOpen(true)
  }
  const chooseLocation = (location: BinLocation) => {
    setBin(location.id)
    setSearch(location.code)
    setStockDraft(null)
    setSuggestionsOpen(false)
  }
  const showSuggestions = () => setSuggestionsOpen(true)
  const addOpening = () => {
    const selected = bins.data?.find((location) => location.id === bin)
    if (!selected || !isQuantity(starting) || Number(starting) <= 0)
      return toast("Choose a location and enter its positive starting quantity", "error")
    if (opening.some((location) => location.bin_id === bin && location.warehouse_id === warehouse))
      return toast(
        "This starting location is already listed. Remove it before entering a replacement quantity.",
        "error",
      )
    setOpening((current) => [
      ...current,
      { warehouse_id: warehouse, bin_id: bin, bin_code: selected.code, quantity: Number(starting) },
    ])
    chooseWarehouse(warehouse)
    setStarting("0")
  }
  const removeOpening = (identity: string) =>
    setOpening((current) => current.filter((location) => location.bin_id !== identity))
  const chooseProductMode = (enabled: boolean) => {
    if (enabled && opening.length)
      return toast("Remove the saved starting locations before switching to variant entry", "error")
    setWithVariant(enabled)
  }
  const chooseExistingLocation = (location: ProductRecord["locations"][number]) => {
    setWarehouse(location.warehouse_id || warehouse)
    setBin(location.bin_id)
    setSearch(location.bin_code || location.bin_id)
    setStockDraft(null)
    setSuggestionsOpen(false)
  }
  const saveProduct = async () => {
    const error =
      validateProduct(form, withVariant) ||
      (!id && !withVariant && (!isQuantity(starting) || (Number(starting) > 0 && !bin))
        ? "Enter a whole starting quantity and choose its bin"
        : null) ||
      (withVariant ? validateVariant(option, variants, bin) : null)
    if (error) return toast(error, "error")
    if (
      !id &&
      !withVariant &&
      opening.some((location) => location.bin_id === bin && location.warehouse_id === warehouse) &&
      Number(starting) > 0
    )
      return toast(
        "This starting location is already listed. Remove it before entering a replacement quantity.",
        "error",
      )
    setBusy(true)
    try {
      if (withVariant && !id) {
        await service.createVariant({
          ...productDetails(form),
          option: option.trim(),
          warehouse_id: warehouse,
          bin_id: bin || null,
          client_ref: reference,
          variants: variants.map(({ value, sku, quantity }) => ({
            value: value.trim(),
            sku: sku.trim().toUpperCase(),
            quantity: Number(quantity),
          })),
        })
        await query.invalidateQueries()
        toast(`${variants.length} variants created with separate SKUs and stock balances`)
        router.replace(PATH.TAB_STOCK)
        return
      }
      const body = productDetails(form)
      let created: ProductRecord | undefined
      if (id) await service.update(id, body)
      else
        created = await service.create({
          ...body,
          sku: form.sku.trim().toUpperCase(),
          client_ref: reference,
          ...(opening.length
            ? {
                opening_locations: [
                  ...opening.map(({ warehouse_id, bin_id, quantity }) => ({
                    warehouse_id,
                    bin_id,
                    quantity,
                  })),
                  ...(Number(starting) > 0
                    ? [{ warehouse_id: warehouse, bin_id: bin, quantity: Number(starting) }]
                    : []),
                ],
              }
            : {
                opening_stock: {
                  warehouse_id: warehouse,
                  bin_id: bin || null,
                  quantity: Number(starting),
                },
              }),
        })
      await query.invalidateQueries()
      toast(
        id
          ? "Product updated"
          : `Product created with ${opening.reduce((sum, location) => sum + location.quantity, Number(starting))} ${form.unit} starting stock`,
      )
      if (created)
        router.replace({ pathname: PATH.STOCK_EDIT, params: { id: created.id, wh: warehouse } })
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : "Could not save product. Retry without changing the details.",
        "error",
      )
    } finally {
      setBusy(false)
    }
  }
  const saveStock = async () => {
    if (!/^\d+$/.test(quantity) || reason.trim().length < 3 || !bin)
      return toast("Choose a bin, a whole quantity and a correction reason", "error")
    setBusy(true)
    try {
      await service.correctStock(id!, {
        warehouse_id: warehouse,
        bin_id: bin,
        quantity: Number(quantity),
        expected_quantity: stockDraft?.bin === bin ? stockDraft.expected : expected,
        reason: reason.trim(),
      })
      await query.invalidateQueries()
      setStockDraft(null)
      setReason("")
      toast("Stock updated. The warehouse locator uses this bin.")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update stock", "error")
      void product.refetch()
    } finally {
      setBusy(false)
    }
  }
  const [removal, setRemoval] = useState<{
    bin_id: string
    bin_code: string
    warehouse_id: string
    quantity: number
    reference: string
  } | null>(null)
  const [removalReason, setRemovalReason] = useState("")
  const [removing, setRemoving] = useState(false)
  const openRemoval = () => {
    const selected = product.data?.locations.find((location) => location.bin_id === bin)
    if (!id || !selected) return
    setRemoval({
      bin_id: bin,
      bin_code: selected.bin_code || search,
      warehouse_id: selected.warehouse_id || warehouse,
      quantity: selected.qty,
      reference: uid(),
    })
    setRemovalReason("")
  }
  const closeRemoval = () => {
    if (!removing) setRemoval(null)
  }
  const removeLocation = async () => {
    if (!id || !removal || removing || removalReason.trim().length < 3) return
    setRemoving(true)
    try {
      await service.removeLocation(id, {
        warehouse_id: removal.warehouse_id,
        bin_id: removal.bin_id,
        expected_quantity: removal.quantity,
        reason: removalReason.trim(),
        client_ref: removal.reference,
      })
      await query.invalidateQueries()
      chooseWarehouse(warehouse)
      setRemoval(null)
      setRemovalReason("")
      toast("Product removed from this bin. The reason and quantity are recorded in stock history.")
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : "Could not remove this location. Retry with the same reason.",
        "error",
      )
    } finally {
      setRemoving(false)
    }
  }
  const setupLocations = async () => {
    if (!layout.data || settingUp) return
    setSettingUp(true)
    try {
      await service.setupLocation(warehouse, layout.data.revision)
      await query.invalidateQueries()
      await bins.refetch()
      toast("Warehouse bins are ready. Select a matching location below.")
      setSuggestionsOpen(true)
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not set up locations"
      toast(
        message === "Not Found"
          ? "Update the Render backend to the latest version, then retry warehouse setup."
          : message,
        "error",
      )
    } finally {
      setSettingUp(false)
    }
  }
  return {
    id,
    user,
    router,
    mode,
    product,
    warehouse,
    bins,
    layout,
    settingUp,
    change,
    bin,
    search,
    suggestionsOpen,
    withVariant,
    setWithVariant: chooseProductMode,
    option,
    setOption,
    variants,
    setVariants,
    updateVariant,
    starting,
    setStarting,
    reason,
    setReason,
    busy,
    expected,
    stockDraft,
    setStockDraft,
    quantity,
    filtered,
    saveProduct,
    saveStock,
    setupLocations,
    field: form,
    removal,
    removalReason,
    setRemovalReason,
    removing,
    openRemoval,
    closeRemoval,
    removeLocation,
    chooseWarehouse,
    searchLocation,
    chooseLocation,
    showSuggestions,
    opening,
    addOpening,
    removeOpening,
    chooseExistingLocation,
  }
}

export type ProductForm = ReturnType<typeof useProductForm>
