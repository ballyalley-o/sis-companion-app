import { SkuField } from "feature/product/component/sku-field"
import { Pressable, View, useWindowDimensions } from "react-native"
import { Body, Button, Field, Icon, Row } from "component/ui"
import { useTheme } from "design/theme"
import type { ManualLine } from "lib/type/order"
import type { ManualDraft } from "feature/order/model/manual-item"
export function ManualItemEditor({
  items,
  onChange,
}: {
  items: ManualDraft[]
  onChange: (items: ManualDraft[]) => void
}) {
  const desktop = useWindowDimensions().width >= 900
  const { colors } = useTheme()
  const update = (index: number, changes: Partial<ManualDraft>) =>
    onChange(items.map((item, i) => (i === index ? { ...item, ...changes } : item)))
  return (
    <View style={{ gap: 12 }}>
      {items.map((item, index) => (
        <View
          key={index}
          testID={`order-manual-row-${index}`}
          style={{ gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.border }}
        >
          <Row style={{ flexWrap: "wrap", alignItems: "flex-end" }}>
            <View style={{ flexGrow: 1, flexBasis: desktop ? 240 : "100%", minWidth: 0 }}>
              <Field
                testID={`order-manual-name-${index}`}
                label={`Manual product ${index + 1}`}
                value={item.name}
                maxLength={200}
                onChangeText={(name) => update(index, { name })}
                placeholder="Product not in the stock catalogue"
              />
            </View>
            <View style={{ width: desktop ? 150 : "40%" }}>
              <SkuField
                testID={`order-manual-sku-${index}`}
                label="SKU (optional)"
                name={item.name}
                value={item.sku}
                maxLength={100}
                onChangeText={(sku) => update(index, { sku })}
              />
            </View>
            <View style={{ width: 88 }}>
              <Field
                testID={`order-manual-qty-${index}`}
                label="Quantity"
                value={item.qty}
                keyboardType="decimal-pad"
                onChangeText={(qty) => update(index, { qty })}
              />
            </View>
            <View style={{ width: 72 }}>
              <Field
                label="Unit"
                value={item.unit}
                maxLength={40}
                onChangeText={(unit) => update(index, { unit })}
              />
            </View>
            <Button
              title="Remove"
              variant="ghost"
              onPress={() => onChange(items.filter((_, i) => i !== index))}
            />
          </Row>
          <Field
            label="Note (optional)"
            value={item.note}
            maxLength={1000}
            onChangeText={(note) => update(index, { note })}
          />
          <Pressable
            testID={`order-manual-manifest-${index}`}
            accessibilityRole="checkbox"
            accessibilityLabel={`Include manual product ${index + 1} on manifest`}
            accessibilityState={{ checked: item.include_manifest }}
            onPress={() => update(index, { include_manifest: !item.include_manifest })}
            style={{ flexDirection: "row", gap: 8, alignItems: "center", minHeight: 44 }}
          >
            <Icon
              name={item.include_manifest ? "checkbox-marked" : "checkbox-blank-outline"}
              size={22}
              color={colors.onSurface}
            />
            <Body>Include on manifest</Body>
          </Pressable>
          <Body style={{ fontSize: 12 }}>
            Manual line · no stock deduction or automatic purchase order
          </Body>
        </View>
      ))}
      <Button
        testID="order-add-manual"
        title="Add manual product line"
        icon="plus"
        variant="secondary"
        disabled={items.length >= 100}
        onPress={() =>
          onChange([
            ...items,
            { name: "", sku: "", qty: "1", unit: "ea", note: "", include_manifest: true },
          ])
        }
      />
      <Body style={{ fontSize: 12 }}>
        For products outside the stock catalogue. Use product search for catalogue stock.
        Supplier-direct goods can still be added under From supplier.
      </Body>
    </View>
  )
}
export function ManualItemRecord({ items = [] }: { items?: ManualLine[] }) {
  return (
    <>
      {items.map((item, index) => (
        <View key={index} style={{ gap: 4, paddingVertical: 6 }}>
          <Body style={{ fontWeight: "700" }}>
            {item.name} · {item.qty} {item.unit}
          </Body>
          <Body>
            {item.sku ? `${item.sku} · ` : ""}Manual line ·{" "}
            {item.include_manifest ? "On manifest" : "Order only"}
          </Body>
          {!!item.note && <Body>{item.note}</Body>}
        </View>
      ))}
    </>
  )
}
