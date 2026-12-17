import { View } from "react-native"
import { Body, Button, Field, H3 } from "component/ui"
import { PresetField } from "feature/preset/component/preset-field"
import type { SupplierLine } from "lib/type/order"
import { type SupplierDraft } from "feature/order/model/supplier-item"
export function SupplierItemEditor({
  items,
  onChange,
}: {
  items: SupplierDraft[]
  onChange: (items: SupplierDraft[]) => void
}) {
  const update = (index: number, field: keyof SupplierDraft, value: string) =>
    onChange(items.map((item, i) => (i === index ? { ...item, [field]: value } : item)))
  return (
    <View style={{ gap: 8 }}>
      <H3>From supplier</H3>
      <Body>
        Separate supplier-supplied goods, including items not in stock. These stay on the order
        only: excluded from warehouse stock, shortages, totals and every manifest.
      </Body>
      {items.map((item, index) => (
        <View key={index} style={{ gap: 8 }}>
          <Field
            testID={`supplier-name-${index}`}
            label={`Supplier item ${index + 1}`}
            value={item.name}
            onChangeText={(value) => update(index, "name", value)}
            maxLength={200}
          />
          <PresetField
            testID={`supplier-company-${index}`}
            kind="supplier"
            label="Supplier (optional)"
            value={item.supplier}
            onChangeText={(value) => update(index, "supplier", value)}
          />
          <Field
            testID={`supplier-qty-${index}`}
            label="Quantity (optional)"
            keyboardType="decimal-pad"
            value={item.qty}
            onChangeText={(value) => update(index, "qty", value)}
          />
          <Field
            testID={`supplier-note-${index}`}
            label="Note (optional)"
            placeholder="1 pallet, to be shipped from the supplier"
            value={item.note}
            onChangeText={(value) => update(index, "note", value)}
            maxLength={1000}
            multiline
          />
          <Button
            title="Remove supplier item"
            variant="ghost"
            onPress={() => onChange(items.filter((_, i) => i !== index))}
          />
        </View>
      ))}
      <Button
        title="Add supplier item"
        variant="secondary"
        disabled={items.length >= 100}
        onPress={() => onChange([...items, { name: "", supplier: "", qty: "", note: "" }])}
      />
    </View>
  )
}
export function SupplierItemRecord({ items = [] }: { items?: SupplierLine[] }) {
  if (!items.length) return null
  return (
    <View style={{ gap: 8 }}>
      <H3>From supplier · not on manifest</H3>
      {items.map((item, index) => (
        <View key={index} style={{ gap: 4 }}>
          <Body style={{ fontWeight: "700" }}>
            {item.name}
            {item.qty != null ? ` · ${item.qty}` : " · Quantity not specified"}
          </Body>
          {!!item.supplier && <Body>{item.supplier}</Body>}
          {!!item.note && <Body>{item.note}</Body>}
        </View>
      ))}
    </View>
  )
}
