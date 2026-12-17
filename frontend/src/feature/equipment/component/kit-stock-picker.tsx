import { useState } from "react"
import { ScrollView, View } from "react-native"
import { Body, Button, ErrorState, Field, Loading, Row } from "component/ui"
import { useApi } from "lib/hook"

type Product = {
  id: string
  sku: string
  name: string
  unit: string
  totals: Record<string, number>
}
export function KitStockPicker({
  warehouse,
  disabled,
  onSelect,
}: {
  warehouse?: string
  disabled: boolean
  onSelect: (product: Product) => boolean
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [duplicate, setDuplicate] = useState(false)
  const product = useApi<Product[]>(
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
            Copy a stock product into this checklist, then set its kit quantity or measurement. This
            does not reserve or deduct stock.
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
            {(product.data || []).slice(0, 25).map((row) => (
              <Row key={row.id}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Body>{row.name}</Body>
                  <Body>
                    {row.sku} ·{" "}
                    {warehouse ? `${row.totals?.[warehouse] || 0} ${row.unit} available` : row.unit}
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
            {search.trim().length >= 2 && product.isSuccess && !product.data?.length && (
              <Body>No matching stock products.</Body>
            )}
          </ScrollView>
        </>
      )}
    </View>
  )
}
