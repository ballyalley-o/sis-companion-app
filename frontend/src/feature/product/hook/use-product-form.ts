import { v71Drafts } from "feature/draft/v71"
import { useCatalogueDraft } from "feature/draft/catalogue"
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
  normalizeSku,
  skuFailure,
  variantRows,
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
  SkuCheck,
} from "feature/product/model/type"

export function useProductForm(
  { id, wh, addVariant = false }: ProductFormProps,
  service = productService,
) {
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
  const baseline = {
    sku: product.data?.sku || "",
    name: product.data?.name || "",
    description: product.data?.description || "",
    terms: product.data?.terms || [],
    unit: product.data?.unit || "ea",
    reorder: String(product.data?.reorder_level || 0),
  }
  const form = draft || baseline
  const productDirty = Boolean(
    id &&
      JSON.stringify({
        ...form,
        sku: normalizeSku(form.sku),
        reorder: String(Number(form.reorder)),
      }) !==
        JSON.stringify({
          ...baseline,
          sku: normalizeSku(baseline.sku),
          reorder: String(Number(baseline.reorder)),
        }),
  )
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const change = (key: keyof ProductDraft, value: string | string[]) =>
    setDraft({ ...form, [key]: value })
  const recent = useApi<BinLocation | null>(`/location-preference?warehouse_id=${warehouse}`)
  const [binChoice, setBin] = useState<string | null>(null)
  const currentLocation = product.data?.locations?.find(
    (location) =>
      location.warehouse_id === warehouse &&
      bins.data?.some((candidate) => candidate.id === location.bin_id),
  )
  const defaultLocation =
    bins.data?.find((location) => location.id === currentLocation?.bin_id) ||
    bins.data?.find((location) => location.id === recent.data?.id)
  const bin = binChoice ?? defaultLocation?.id ?? ""
  const [searchChoice, setSearch] = useState<string | null>(null)
  const search = searchChoice ?? defaultLocation?.code ?? ""
  const [suggestionsOpen, setSuggestionsOpen] = useState(true)
  const [withVariant, setWithVariant] = useState(addVariant)
  const [baseValue, setBaseValue] = useState("")
  const [skuConfirm, setSkuConfirm] = useState(false)
  const [collision, setCollision] = useState<SkuCheck | null>(null)
  const [collisionSku, setCollisionSku] = useState("")
  const [collisionRow, setCollisionRow] = useState<string | null>(null)
  const [archiveReason, setArchiveReason] = useState("")
  const [groupName, setGroupName] = useState("")
  const [collisionOption, setCollisionOption] = useState("Length")
  const [otherValue, setOtherValue] = useState("")
  const [newValue, setNewValue] = useState("")
  const [newSku, setNewSku] = useState("")
  const [optionChoice, setOption] = useState("Length")
  const option = product.data?.variant_group_id
    ? product.data.variant_option || optionChoice
    : optionChoice
  const defaultVariants = () =>
    (id ? [""] : ["1m", "1.5m", "3m"]).map((value) => ({
      key: uid(),
      value,
      sku: "",
      quantity: "0",
    }))
  const [variants, setVariants] = useState<VariantDraft[]>(defaultVariants)
  const updateVariant = (key: string, change: Partial<VariantDraft>) =>
    setVariants((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)))
  const [starting, setStarting] = useState("0")
  const [opening, setOpening] = useState<OpeningLocation[]>([])
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [reference, setReference] = useState(() => uid())
  const expected = product.data?.locations?.find((location) => location.bin_id === bin)?.qty || 0
  const [stockDraft, setStockDraft] = useState<StockDraft | null>(null)
  const quantity = stockDraft?.bin === bin ? stockDraft.quantity : String(expected)
  const filtered = suggestBin(bins.data || [], search)
  const chooseWarehouse = (value: string) => {
    setVariants((rows) =>
      rows.map((row) => ({ ...row, bin_id: undefined, bin_search: "", bin_open: false })),
    )
    setWarehouse(value)
    setBin(null)
    setSearch(null)
    setSuggestionsOpen(false)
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
    void service
      .rememberLocation?.(warehouse, location.id)
      .then(() => recent.refetch())
      .catch(() => {})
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
    if (enabled && id && draft) return toast("Save product details before adding variants", "error")
    if (enabled && opening.length)
      return toast("Remove the saved starting locations before switching to variant entry", "error")
    setWithVariant(enabled)
    if (enabled && product.data?.variant_option) setOption(product.data.variant_option)
  }
  const chooseExistingLocation = (location: ProductRecord["locations"][number]) => {
    setWarehouse(location.warehouse_id || warehouse)
    setBin(location.bin_id)
    setSearch(location.bin_code || location.bin_id)
    setStockDraft(null)
    setSuggestionsOpen(false)
  }
  const snapshot = { field: form, bin, starting, opening, withVariant, variants, option, reference }
  const saved = useCatalogueDraft<typeof snapshot>("consumable", warehouse)
  const importDrafts = warehouse === "QLD" ? () => saved.addBatch(v71Drafts("consumable", name => ({
    field: { sku: "", name, description: "", unit: "ea", reorder: "0" },
    bin: "", starting: "0", opening: [], withVariant: false, variants: [], option: "Length", reference: uid(),
  }))) : undefined
  const resumeDraft = (draftId: string) => {
    if (id) return
    const value = saved.load(draftId)
    if (!value) return
    setDraft(value.field)
    setBin(value.bin)
    setSearch(bins.data?.find(row => row.id === value.bin)?.code ?? "")
    setStarting(value.starting)
    setOpening(value.opening)
    setWithVariant(value.withVariant)
    setVariants(value.variants)
    setOption(value.option)
    setReference(value.reference)
    setCollision(null)
    setSkuConfirm(false)
  }
  const saveProduct = async (confirmed = false) => {
    if (busy || (id && !withVariant && !productDirty)) return
    if (id && withVariant && !product.data?.variant_group_id && !baseValue.trim())
      return toast("Enter the existing product’s option value before adding variants", "error")
    const existingValue = product.data?.variant_group_id ? product.data.variant_value : baseValue
    if (
      id &&
      withVariant &&
      existingValue &&
      variants.some(
        (row) =>
          row.value.trim().toLowerCase() === existingValue.trim().toLowerCase() ||
          product.data?.variants?.some(
            (member) => member.variant_value.toLowerCase() === row.value.trim().toLowerCase(),
          ),
      )
    )
      return toast(
        "Add only new options; the existing product already has that option value",
        "error",
      )
    if (id && !withVariant && normalizeSku(form.sku) !== product.data?.sku && !confirmed) {
      setSkuConfirm(true)
      return
    }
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
      const checks = withVariant
        ? variants.map((row) => ({ sku: row.sku, key: row.key }))
        : [{ sku: form.sku, key: null }]
      for (const entry of checks) {
        const result = await service.checkSku(normalizeSku(entry.sku), withVariant ? undefined : id)
        if (result.conflict) {
          setGroupName(
            product.data?.variant_group_name || result.conflict.variant_group_name || form.name,
          )
          setCollisionOption(
            product.data?.variant_option || result.conflict.variant_option || option,
          )
          setOtherValue(result.conflict.variant_value || "")
          setNewValue(product.data?.variant_value || "")
          setArchiveReason("")
          setArchiveReason("")
          setNewSku("")
          setCollision(result)
          setCollisionSku(normalizeSku(entry.sku))
          setCollisionRow(entry.key)
          setSkuConfirm(false)
          return
        }
      }
      if (withVariant) {
        await service.createVariant({
          ...productDetails(form),
          ...(product.data?.variant_group_id
            ? { name: product.data.variant_group_name!, unit: product.data.unit }
            : {}),
          ...(id
            ? {
                parent_product_id: id,
                base_value: product.data?.variant_group_id
                  ? product.data.variant_value
                  : baseValue.trim(),
              }
            : {}),
          option: product.data?.variant_group_id ? product.data.variant_option! : option.trim(),
          warehouse_id: warehouse,
          bin_id: bin || null,
          client_ref: reference,
          variants: variantRows(variants),
        })
        void query.invalidateQueries()
        toast(
          `${variants.length} variants added to ${product.data?.variant_group_name || form.name.trim()} with separate SKUs and stock balances`,
        )
        if (id) {
          setReference(uid())
          setBaseValue("")
          setWithVariant(false)
          setVariants([{ key: uid(), value: "", sku: "", quantity: "0" }])
        } else router.replace(PATH.TAB_STOCK)
        return
      }
      const body = productDetails(form)
      let created: ProductRecord | undefined
      let updatedAt: string | undefined
      if (id) {
        const saved = await service.update(id, {
          ...body,
          ...(normalizeSku(form.sku) !== product.data?.sku
            ? {
                sku: normalizeSku(form.sku),
                expected_sku: product.data?.sku,
                confirm_sku_change: true as const,
              }
            : {}),
        })
        updatedAt = saved?.updated_at
      } else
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
      void query.invalidateQueries()
      if (id) {
        setDraft(null)
        setSavedAt(updatedAt || new Date().toISOString())
      }
      toast(
        id
          ? "Product updated"
          : `Product created with ${opening.reduce((sum, location) => sum + location.quantity, Number(starting))} ${form.unit} starting stock`,
      )
      if (created) saved.clear?.()
      if (created)
        router.replace({ pathname: PATH.STOCK_EDIT, params: { id: created.id, wh: warehouse } })
    } catch (error) {
      const conflict = skuFailure(error)
      if (conflict) {
        const check = await service.checkSku(conflict.sku, id).catch(() => ({
          conflict,
          can_archive: false,
          archive_blocker: "Refresh availability before archiving",
        }))
        setGroupName(product.data?.variant_group_name || conflict.variant_group_name || form.name)
        setCollisionOption(product.data?.variant_option || conflict.variant_option || option)
        setOtherValue(conflict.variant_value || "")
        setNewValue(product.data?.variant_value || "")
        setArchiveReason("")
        setArchiveReason("")
        setNewSku("")
        setCollision({ ...check, conflict })
        setCollisionSku(conflict.sku)
        setCollisionRow(
          withVariant
            ? variants.find((row) => normalizeSku(row.sku) === conflict.sku)?.key || null
            : null,
        )
        return
      }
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
  const resolveCollision = async (action: "archive" | "link") => {
    if (!collision?.conflict || busy) return
    const old = collision.conflict
    setBusy(true)
    let retry = false
    try {
      if (action === "archive") {
        if (user?.role !== "admin" || !collision.can_archive || archiveReason.trim().length < 3)
          return
        await service.archive(old.id, {
          expected_sku: collisionSku,
          reason: archiveReason.trim(),
          confirm: true,
        })
        retry = true
      } else {
        if (withVariant || opening.length) return
        if (
          !collisionOption.trim() ||
          !groupName.trim() ||
          !newValue.trim() ||
          !otherValue.trim() ||
          newValue.trim().toLowerCase() === otherValue.trim().toLowerCase()
        )
          return toast("Enter a group name, option and two distinct option values", "error")
        if (id) {
          await service.link(id, {
            other_product_id: old.id,
            option: collisionOption.trim(),
            group_name: groupName.trim(),
            product_value: newValue.trim(),
            other_value: otherValue.trim(),
            confirm: true,
          })
          setDraft(null)
        } else {
          if (!normalizeSku(newSku)) return toast("Enter a unique new SKU", "error")
          const check = await service.checkSku(normalizeSku(newSku))
          if (check.conflict) return toast("The new SKU is also in use. Choose another.", "error")
          await service.createVariant({
            ...productDetails(form),
            parent_product_id: old.id,
            base_value: otherValue.trim(),
            name: groupName.trim(),
            option: collisionOption.trim(),
            warehouse_id: warehouse,
            bin_id: bin || null,
            client_ref: reference,
            variants: [
              {
                value: newValue.trim(),
                sku: normalizeSku(newSku),
                quantity: Number(starting),
                ...(bin ? { bin_id: bin } : {}),
              },
            ],
          })
          router.replace(PATH.TAB_STOCK)
        }
        void query.invalidateQueries()
        toast("Products kept as variants with distinct SKUs. Existing stock is retained.")
      }
      setCollision(null)
      setArchiveReason("")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not resolve SKU collision", "error")
      const check = await service.checkSku(collisionSku, id).catch(() => null)
      if (check?.conflict) setCollision(check)
    } finally {
      setBusy(false)
    }
    if (retry) await saveProduct(true)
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
      void query.invalidateQueries()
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
      void query.invalidateQueries()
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
    if (user?.role !== "admin" || !layout.data || settingUp) return
    setSettingUp(true)
    try {
      await service.setupLocation(warehouse, layout.data.revision)
      void query.invalidateQueries()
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
    baseValue,
    setBaseValue,
    skuConfirm,
    setSkuConfirm,
    collision,
    setCollision: (value: SkuCheck | null) => {
      if (!busy) setCollision(value)
    },
    collisionOption,
    setCollisionOption,
    collisionRow,
    archiveReason,
    setArchiveReason,
    groupName,
    setGroupName,
    otherValue,
    setOtherValue,
    newValue,
    setNewValue,
    newSku,
    setNewSku,
    resolveCollision,
    id,
    user,
    productDirty,
    savedAt,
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
    draftDirty: saved.current ? JSON.stringify(saved.current.value) !== JSON.stringify(snapshot) :
      !!draft || !!binChoice || starting !== "0" || !!opening.length || withVariant,
    newDraft: () => {
      saved.reset()
      setDraft(null)
      setBin(null)
      setSearch(null)
      setSuggestionsOpen(true)
      setStarting("0")
      setOpening([])
      setWithVariant(false)
      setVariants(defaultVariants())
      setOption("Length")
      setReference(uid())
      setCollision(null)
      setSkuConfirm(false)
    },
    deleteDraft: saved.deleteDraft,
    drafts: saved.drafts,
    selectedDraft: saved.current,
    draftBusy: !saved.ready || saved.writing,
    importDrafts,
    saveDraft: (separate?: boolean) => !id && saved.save(snapshot, form.name, separate),
    resumeDraft,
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
