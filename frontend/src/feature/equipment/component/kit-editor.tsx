import { View } from "react-native"
import { Body, Button, Field, H3, Row } from "component/ui"
import { spacing } from "design/theme"
import type { KitDraft } from "feature/equipment/model/setup"

export function KitEditor({
  items,
  onChange,
}: {
  items: KitDraft[]
  onChange: (items: KitDraft[]) => void
}) {
  return (
    <View style={{ gap: spacing.sm }}>
      <H3>Kit contents</H3>
      <Body>
        List each item and how many should be in the kit. These quantities are checked at sign-out
        and return.
      </Body>
      {items.map((item, index) => (
        <View key={index} style={{ gap: spacing.sm }}>
          <Row style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
            <View style={{ flex: 1, minWidth: 170 }}>
              <Field
                testID={`kit-content-name-${index}`}
                label="Item"
                value={item.name}
                maxLength={160}
                onChangeText={(name) =>
                  onChange(items.map((value, i) => (i === index ? { ...value, name } : value)))
                }
              />
            </View>
            <View style={{ width: 88 }}>
              <Field
                testID={`kit-content-quantity-${index}`}
                label="Quantity"
                keyboardType="number-pad"
                value={item.quantity}
                onChangeText={(quantity) =>
                  onChange(items.map((value, i) => (i === index ? { ...value, quantity } : value)))
                }
              />
            </View>
            <Button
              title="Remove"
              variant="ghost"
              onPress={() => onChange(items.filter((_, i) => i !== index))}
            />
          </Row>
        </View>
      ))}
      <Button
        testID="kit-content-add"
        title="Add content item"
        icon="plus"
        variant="secondary"
        disabled={items.length >= 100}
        onPress={() => onChange([...items, { name: "", quantity: "1" }])}
      />
    </View>
  )
}
