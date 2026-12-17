import { useState } from "react"
import { ScrollView, View } from "react-native"
import { Body, Button, ErrorState, Field, Loading, Row } from "component/ui"
import { useApi } from "lib/hook"

export type StockProduct = {
  id: string
  sku: string
  name: string
  unit: string
  totals: Record<string, number>
  locations: { bin_id: string; bin_code: string; warehouse_id: string; available_qty: number }[]
  source?: { bin_id: string; bin_code: string; available_qty: number }
}
export function KitStockPicker({
  warehouse,
  disabled,
  onSelect,
}: {
  warehouse?: string
  disabled: boolean
  onSelect: (product: StockProduct) => boolean
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [duplicate, setDuplicate] = useState(false)
  const product = useApi<StockProduct[]>(
    open && search.trim().length >= 2
      ? `/products?q=${encodeURIComponent(search.trim())}${warehouse ? `&warehouse_id=${encodeURIComponent(warehouse)}` : ""}`
      : null,
  )
  return (
    <View style={{ gap: 8 }}>
      <Button
        title={open ? "Close stock search" : "Add from stock"}
        variant="secondary"
        disabled={disabled}
        onPress={() => setOpen(!open)}
        testID="kit-stock-open"
      />
      {open && (
        <>
          <Body>
            Select the product and source bin, then set the amount going into the kit. You will
            review and confirm the stock deduction when saving.
          </Body>
          <Field
            label="Find stock product"
            value={search}
            onChangeText={(value) => {
              setSearch(value)
              setDuplicate(false)
            }}
            placeholder="Type at least 2 letters or SKU"
            testID="kit-stock-search"
          />
          {product.isFetching && <Loading />}
          {product.isError && (
            <ErrorState message={product.error.message} onRetry={product.refetch} />
          )}
          {duplicate && <Body>This product is already in the kit. Edit its existing row.</Body>}
          <ScrollView
            style={{ maxHeight: 220 }}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {(product.data || [])
              .slice(0, 25)
              .flatMap((product) =>
                (product.locations || [])
                  .filter((loc) => loc.warehouse_id === warehouse && loc.available_qty > 0)
                  .map((source) => ({ ...product, source })),
              )
              .map((row) => (
                <Row key={`${row.id}-${row.source?.bin_id}`}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Body>{row.name}</Body>
                    <Body>
                      {row.sku} · {row.source?.bin_code} · {row.source?.available_qty} {row.unit}{" "}
                      available
                    </Body>
                  </View>
                  <Button
                    title="Select"
                    variant="ghost"
                    onPress={() => {
                      if (onSelect(row)) {
                        setOpen(false)
                        setSearch("")
                        setDuplicate(false)
                      } else setDuplicate(true)
                    }}
                  />
                </Row>
              ))}
            {search.trim().length >= 2 &&
              product.isSuccess &&
              !(product.data || []).some((row) =>
                row.locations?.some(
                  (loc) => loc.warehouse_id === warehouse && loc.available_qty > 0,
                ),
              ) && <Body>No stock products with available source bins.</Body>}
          </ScrollView>
        </>
      )}
    </View>
  )
}
