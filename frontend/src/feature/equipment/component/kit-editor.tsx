import { View } from "react-native"
import { Body, Button, Field, H3, Row, ChipRow } from "component/ui"
import { spacing } from "design/theme"
import { LENGTH_UNIT, type KitDraft } from "feature/equipment/model/setup"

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
              testID={`kit-content-missing-${index}`}
              title={(item.missing_quantity ?? "0") !== "0" ? "Mark complete" : "Missing from kit"}
              icon="alert-circle-outline"
              variant="secondary"
              onPress={() =>
                onChange(
                  items.map((value, i) =>
                    i === index
                      ? {
                          ...value,
                          missing_quantity:
                            (item.missing_quantity ?? "0") !== "0" ? "0" : item.quantity,
                          missing_note: value.missing_note || "",
                        }
                      : value,
                  ),
                )
              }
            />
            <Button
              title="Remove"
              variant="ghost"
              onPress={() => onChange(items.filter((_, i) => i !== index))}
            />
          </Row>
          <Button
            testID={`kit-content-measurement-${index}`}
            title={item.measurement_unit ? "Remove length" : "Add length (optional)"}
            variant="ghost"
            onPress={() =>
              onChange(
                items.map((value, i) =>
                  i === index
                    ? {
                        ...value,
                        measurement_unit: item.measurement_unit ? undefined : "m",
                        measurement_value: "",
                      }
                    : value,
                ),
              )
            }
          />
          {item.measurement_unit && (
            <View style={{ gap: spacing.sm }}>
              <Field
                testID={`kit-content-length-${index}`}
                label="Length per item"
                keyboardType="decimal-pad"
                value={item.measurement_value || ""}
                onChangeText={(measurement_value) =>
                  onChange(
                    items.map((value, i) =>
                      i === index ? { ...value, measurement_value } : value,
                    ),
                  )
                }
              />
              <ChipRow
                testIDPrefix={`kit-content-unit-${index}`}
                value={item.measurement_unit}
                onChange={(unit) =>
                  onChange(
                    items.map((value, i) =>
                      i === index
                        ? { ...value, measurement_unit: unit as KitDraft["measurement_unit"] }
                        : value,
                    ),
                  )
                }
                options={LENGTH_UNIT.map((unit) => ({
                  value: unit,
                  label: unit === "in" ? "in (inch)" : unit,
                }))}
              />
              <Body>Length describes each item. Quantity is the number of pieces to check.</Body>
            </View>
          )}
          {(item.missing_quantity ?? "0") !== "0" && (
            <View style={{ gap: spacing.sm }}>
              <Field
                testID={`kit-content-missing-count-${index}`}
                label="Missing quantity"
                keyboardType="number-pad"
                value={item.missing_quantity || ""}
                onChangeText={(missing_quantity) =>
                  onChange(
                    items.map((value, i) => (i === index ? { ...value, missing_quantity } : value)),
                  )
                }
              />
              <Field
                testID={`kit-content-missing-note-${index}`}
                label="Missing item note (required)"
                value={item.missing_note || ""}
                maxLength={1000}
                onChangeText={(missing_note) =>
                  onChange(
                    items.map((value, i) => (i === index ? { ...value, missing_note } : value)),
                  )
                }
              />
            </View>
          )}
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
