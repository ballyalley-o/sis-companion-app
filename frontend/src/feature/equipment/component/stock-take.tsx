import { useState } from "react"
import { Pressable, View } from "react-native"
import { Body, Button, ErrorState, Field, H3, Icon, Loading } from "component/ui"
import { useTheme } from "design/theme"
import { useApi } from "lib/hook"
import type { KitContent } from "feature/equipment/model/setup"
import type { StockTakeDraft } from "feature/equipment/model/stock-take"
import { stockLinkedContents } from "feature/equipment/model/stock-take"

export function StockTake({
  contents,
  warehouse,
  items,
  onChange,
}: {
  contents: KitContent[]
  warehouse: string
  items: StockTakeDraft[]
  onChange: (items: StockTakeDraft[]) => void
}) {
  const linked = stockLinkedContents(contents)
  if (!linked.length) return null
  return (
    <View style={{ gap: 12 }} testID="checkout-stock-selection">
      <H3>Taking anything from stock now?</H3>
      <Body>
        Optional. Select only items being collected from warehouse stock with this sign-out. Leave
        items already in the kit unchecked. Items collected separately go through the usual Take
        request; do not deduct them again here.
      </Body>
      {linked.map((item, index) => (
        <StockTakeItem
          key={item.name}
          index={index}
          item={item}
          warehouse={warehouse}
          selected={items.find((row) => row.name === item.name)}
          onChange={(next) =>
            onChange([...items.filter((row) => row.name !== item.name), ...(next ? [next] : [])])
          }
        />
      ))}
    </View>
  )
}
function StockTakeItem({
  item,
  warehouse,
  selected,
  onChange,
  index,
}: {
  item: KitContent
  warehouse: string
  selected?: StockTakeDraft
  index: number
  onChange: (item?: StockTakeDraft) => void
}) {
  const { colors } = useTheme()
  const [expanded, setExpanded] = useState(false)
  const product = useApi<{
    unit: string
    locations: { bin_id: string; bin_code: string; warehouse_id: string; available_qty: number }[]
  }>(selected ? `/products/${item.stock_product_id}` : null)
  const locations = (product.data?.locations || []).filter(
    (loc) => loc.warehouse_id === warehouse && loc.available_qty > 0,
  )
  return (
    <View style={{ gap: 8, borderBottomWidth: 1, borderColor: colors.border, paddingBottom: 8 }}>
      <Pressable
        testID={`checkout-stock-select-${index}`}
        accessibilityRole="checkbox"
        accessibilityLabel={`Take ${item.name} from stock now`}
        accessibilityState={{ checked: !!selected }}
        onPress={() => {
          setExpanded(true)
          onChange(
            selected
              ? undefined
              : {
                  name: item.name,
                  product_id: item.stock_product_id!,
                  bin_id: "",
                  bin_code: "",
                  quantity: "",
                  unit: "",
                },
          )
        }}
        style={{ flexDirection: "row", alignItems: "center", minHeight: 44, gap: 8 }}
      >
        <Icon
          name={selected ? "checkbox-marked" : "checkbox-blank-outline"}
          size={24}
          color={colors.onSurface}
        />
        <Body>
          {item.name} · {item.stock_sku}
        </Body>
      </Pressable>
      {selected && (
        <>
          <Body>Only the amount entered below will be deducted on confirmed sign-out.</Body>
          {product.isFetching && <Loading />}
          {product.isError && (
            <ErrorState message={product.error.message} onRetry={product.refetch} />
          )}
          <Button
            title={selected.bin_id ? `${selected.bin_code} · Change source` : "Choose source bin"}
            variant="secondary"
            onPress={() => setExpanded(!expanded)}
          />
          {expanded &&
            locations.map((loc) => (
              <Button
                key={loc.bin_id}
                testID={`checkout-stock-bin-${index}-${loc.bin_id}`}
                title={`${loc.bin_code} · ${loc.available_qty} ${product.data?.unit} available`}
                variant="ghost"
                onPress={() => {
                  onChange({
                    ...selected,
                    bin_id: loc.bin_id,
                    bin_code: loc.bin_code,
                    unit: product.data?.unit || "ea",
                  })
                  setExpanded(false)
                }}
              />
            ))}
          {product.isSuccess && !locations.length && (
            <Body>
              No available stock in this warehouse. Leave this item unchecked if it is already in
              the kit.
            </Body>
          )}
          <Field
            testID={`checkout-stock-quantity-${index}`}
            label={`Quantity taken from stock${selected.unit ? ` (${selected.unit})` : ""}`}
            keyboardType={item.quantity_mode === "measurement" ? "decimal-pad" : "number-pad"}
            value={selected.quantity}
            onChangeText={(quantity) => onChange({ ...selected, quantity })}
          />
        </>
      )}
    </View>
  )
}
