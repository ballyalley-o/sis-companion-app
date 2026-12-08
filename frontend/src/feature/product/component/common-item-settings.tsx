import { useState } from "react"
import { Pressable, ScrollView, View } from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import {
  Body,
  Button,
  ErrorState,
  Field,
  H3,
  Icon,
  Label,
  Loading,
  Row,
  Sheet,
  useToast,
} from "component/ui"
import { spacing, useTheme } from "design/theme"

type Product = { id: string; sku: string; name: string }
type Preferences = { customized: boolean; products: Product[] }

export function CommonItemSettings({
  warehouse,
  kind,
}: {
  warehouse: string
  kind: "request" | "receive"
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const query = useQueryClient()
  const toast = useToast()
  const path = `/common-item-preferences?warehouse_id=${warehouse}&kind=${kind}`
  const preferences = useApi<Preferences>(open ? path : null)
  async function save(productIds: string[] | null) {
    setBusy(true)
    try {
      await api(path, { method: "PUT", body: { product_ids: productIds } })
      await query.invalidateQueries({
        predicate: (entry) =>
          entry.queryKey[0] === path ||
          (typeof entry.queryKey[0] === "string" &&
            entry.queryKey[0].startsWith(
              `/products/common?warehouse_id=${warehouse}&kind=${kind}`,
            )),
      })
      setOpen(false)
      toast(productIds === null ? "Automatic common items restored" : "Your common items saved")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save common items", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button
        testID="common-items-customize"
        title="Customize"
        variant="ghost"
        icon="pencil"
        onPress={() => setOpen(true)}
      />
      <Sheet
        visible={open}
        onClose={() => {
          if (!busy) setOpen(false)
        }}
        testID="common-items-settings"
      >
        <Row style={{ justifyContent: "space-between" }}>
          <H3>Your common items · {warehouse}</H3>
          <Button title="Back" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
        </Row>
        {preferences.isLoading ? (
          <Loading />
        ) : preferences.isError ? (
          <ErrorState message={preferences.error.message} onRetry={preferences.refetch} />
        ) : (
          preferences.data && (
            <CommonItemEditor
              key={`${warehouse}:${kind}:${open}`}
              initial={preferences.data}
              warehouse={warehouse}
              busy={busy}
              onSave={save}
            />
          )
        )}
      </Sheet>
    </>
  )
}

function CommonItemEditor({
  initial,
  warehouse,
  busy,
  onSave,
}: {
  initial: Preferences
  warehouse: string
  busy: boolean
  onSave: (ids: string[] | null) => void
}) {
  const { colors } = useTheme()
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState(initial.products)
  const products = useApi<Product[]>(
    `/products?warehouse_id=${warehouse}&q=${encodeURIComponent(search)}`,
  )
  return (
    <View style={{ gap: spacing.md }}>
      <Body>
        Choose up to 20 personal shortcuts for this warehouse. Saving an empty list hides common
        suggestions; Automatic uses frequently requested products.
      </Body>
      <Label>Selected ({selected.length}/20)</Label>
      <ScrollView style={{ maxHeight: 140 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: spacing.xs }}>
          {selected.map((product) => (
            <Button
              key={product.id}
              testID={`common-unpin-${product.id}`}
              title={`${product.name} · ${product.sku} — Remove`}
              variant="ghost"
              disabled={busy}
              onPress={() =>
                setSelected((current) => current.filter((item) => item.id !== product.id))
              }
            />
          ))}
        </View>
      </ScrollView>
      <Field
        testID="common-items-search"
        label="Find product"
        value={search}
        onChangeText={setSearch}
        placeholder="Product name or SKU"
      />
      {products.isLoading ? (
        <Loading />
      ) : products.isError ? (
        <ErrorState message={products.error.message} onRetry={products.refetch} />
      ) : (
        <ScrollView style={{ maxHeight: 260 }} keyboardShouldPersistTaps="handled">
          <View style={{ gap: spacing.xs }}>
            {products.data?.map((product) => {
              const checked = selected.some((item) => item.id === product.id)
              return (
                <Pressable
                  key={product.id}
                  testID={`common-pin-${product.id}`}
                  accessibilityRole="checkbox"
                  accessibilityLabel={`${product.name} ${product.sku}`}
                  accessibilityState={{ checked }}
                  disabled={busy || (!checked && selected.length >= 20)}
                  onPress={() =>
                    setSelected((current) =>
                      checked
                        ? current.filter((item) => item.id !== product.id)
                        : [...current, product],
                    )
                  }
                  style={{
                    padding: spacing.sm,
                    minHeight: 48,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.sm,
                  }}
                >
                  <Icon
                    name={checked ? "checkbox-marked" : "checkbox-blank-outline"}
                    size={24}
                    color={colors.onSurface}
                  />
                  <View style={{ flex: 1 }}>
                    <Body>{product.name}</Body>
                    <Label>{product.sku}</Label>
                  </View>
                </Pressable>
              )
            })}
            {!products.data?.length && <Body>No matching products.</Body>}
          </View>
        </ScrollView>
      )}
      <Row style={{ flexWrap: "wrap" }}>
        <Button
          testID="common-items-save"
          title="Save common items"
          loading={busy}
          onPress={() => onSave(selected.map((product) => product.id))}
        />
        <Button
          title="Use automatic suggestions"
          disabled={busy}
          variant="secondary"
          onPress={() => onSave(null)}
        />
      </Row>
    </View>
  )
}
