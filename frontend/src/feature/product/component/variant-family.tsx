import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "expo-router"
import {
  Body,
  Button,
  Card,
  ErrorState,
  Field,
  H3,
  Label,
  Loading,
  Sheet,
  useToast,
} from "component/ui"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { PATH } from "route/path"
import { spacing } from "design/theme"
import type { ProductRecord } from "feature/product/model/type"

type FamilyProduct = Pick<
  ProductRecord,
  | "id"
  | "name"
  | "unit"
  | "variant_group_id"
  | "variant_group_name"
  | "variant_option"
  | "variant_value"
> & {
  variants?: { id: string; sku: string; variant_value: string }[]
}
type Candidate = FamilyProduct & { sku: string }
export function VariantFamily({
  product,
  warehouse,
}: {
  product: FamilyProduct
  warehouse?: string
}) {
  const router = useRouter()
  const query = useQueryClient()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [candidate, setCandidate] = useState<Candidate | null>(null)
  const [value, setValue] = useState("")
  const [busy, setBusy] = useState(false)
  const results = useApi<Candidate[]>(
    open && search.trim().length >= 2 ? `/products?q=${encodeURIComponent(search.trim())}` : null,
  )
  if (
    !product.variant_group_id ||
    !product.variant_group_name ||
    !product.variant_option ||
    !product.variant_value
  )
    return null
  const family = product.variant_group_name
  const matches = (results.data || []).filter(
    (item) => item.id !== product.id && !item.variant_group_id && item.unit === product.unit,
  )
  const duplicate = product.variants?.some(
    (item) => item.variant_value.toLowerCase() === value.trim().toLowerCase(),
  )
  const close = () => {
    if (!busy) {
      setOpen(false)
      setSearch("")
      setCandidate(null)
      setValue("")
    }
  }
  const link = async () => {
    if (!candidate || !value.trim() || duplicate || busy) return
    setBusy(true)
    try {
      await api(`/products/${product.id}/variant-link`, {
        method: "POST",
        body: {
          other_product_id: candidate.id,
          group_name: family,
          option: product.variant_option,
          product_value: product.variant_value,
          other_value: value.trim(),
          confirm: true,
        },
      })
      await query.invalidateQueries()
      setOpen(false)
      setSearch("")
      setCandidate(null)
      setValue("")
      toast(`${candidate.sku} added to ${family} as ${value.trim()}`)
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not link product", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card style={{ gap: spacing.md }} testID="product-variant-family">
      <Label>Product family</Label>
      <H3>{family}</H3>
      <Body>
        {product.variant_option}:{" "}
        {(product.variants || []).map((item) => item.variant_value).join(" · ") ||
          product.variant_value}
      </Body>
      <Body>
        New options join this family alongside the existing variants. Each SKU keeps its own stock
        and history.
      </Body>
      <Button
        testID="family-add-new"
        title="Create new variant in this family"
        variant="secondary"
        onPress={() =>
          router.push({
            pathname: PATH.STOCK_EDIT,
            params: { id: product.id, variant: "1", ...(warehouse ? { wh: warehouse } : {}) },
          })
        }
      />
      <Button
        testID="family-link-existing"
        title="Add existing product to this family"
        variant="ghost"
        onPress={() => setOpen(true)}
      />
      <Sheet visible={open} onClose={close}>
        <H3>Add existing product</H3>
        <Label>
          Family: {family} · {product.variant_option}
        </Label>
        <Button title="Cancel" variant="ghost" disabled={busy} onPress={close} />
        {!candidate ? (
          <>
            <Field
              testID="family-product-search"
              label="Find existing SKU or product"
              value={search}
              onChangeText={setSearch}
              maxLength={100}
            />
            {results.isLoading ? (
              <Loading />
            ) : results.isError ? (
              <ErrorState message={results.error.message} onRetry={results.refetch} />
            ) : (
              matches.map((item) => (
                <Button
                  key={item.id}
                  testID={`family-select-${item.sku}`}
                  title={`${item.name} · ${item.sku}`}
                  variant="secondary"
                  onPress={() => setCandidate(item)}
                />
              ))
            )}
            {search.trim().length >= 2 &&
              !results.isLoading &&
              !results.isError &&
              !matches.length && (
                <Body>
                  No matching ungrouped products with unit {product.unit}. Products already in
                  another family must be reviewed separately.
                </Body>
              )}
          </>
        ) : (
          <>
            <Body>
              {candidate.name} · {candidate.sku}
            </Body>
            <Button
              title="Choose another product"
              variant="ghost"
              disabled={busy}
              onPress={() => {
                setCandidate(null)
                setValue("")
              }}
            />
            <Field
              testID="family-option-value"
              label={`${product.variant_option} value (for example HQ)`}
              value={value}
              onChangeText={setValue}
              maxLength={80}
              editable={!busy}
            />
            {!!duplicate && <Body>This option is already in the family.</Body>}
            <Body>
              Confirm: add {candidate.sku} as {value.trim() || "the entered option"} under {family}.
              Its SKU, stock, bins and transaction history will be kept.
            </Body>
            <Button
              testID="family-confirm-link"
              title="Confirm add to family"
              loading={busy}
              disabled={!value.trim() || duplicate}
              onPress={link}
            />
          </>
        )}
      </Sheet>
    </Card>
  )
}
