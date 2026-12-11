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
        List each item and how many should be in the kit. Choose a piece quantity or a measured
        amount. Both are checked at sign-out and return.
      </Body>
      {items.map((item, index) => (
        <View key={index} style={{ gap: spacing.sm }}>
          <ChipRow
            testIDPrefix={`kit-content-mode-${index}`}
            value={item.quantity_mode || "quantity"}
            options={[
              { value: "quantity", label: "Quantity" },
              { value: "measurement", label: "Measurement" },
            ]}
            onChange={(mode) =>
              onChange(
                items.map((value, i) =>
                  i === index
                    ? {
                        ...value,
                        quantity_mode: mode as KitDraft["quantity_mode"],
                        quantity: mode === "quantity" ? "1" : "",
                        measurement_unit: mode === "measurement" ? "m" : undefined,
                        measurement_value: undefined,
                        missing_quantity: "0",
                      }
                    : value,
                ),
              )
            }
          />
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
                label={item.quantity_mode === "measurement" ? "Amount" : "Quantity"}
                keyboardType={item.quantity_mode === "measurement" ? "decimal-pad" : "number-pad"}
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
          {item.quantity_mode === "measurement" && (
            <ChipRow
              testIDPrefix={`kit-content-unit-${index}`}
              value={item.measurement_unit || "m"}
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
          )}
          {(item.missing_quantity ?? "0") !== "0" && (
            <View style={{ gap: spacing.sm }}>
              <Field
                testID={`kit-content-missing-count-${index}`}
                label={
                  item.quantity_mode === "measurement"
                    ? `Missing amount (${item.measurement_unit})`
                    : "Missing quantity"
                }
                keyboardType={item.quantity_mode === "measurement" ? "decimal-pad" : "number-pad"}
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
