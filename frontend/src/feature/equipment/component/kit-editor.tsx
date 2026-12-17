import { useState } from "react"
import { View } from "react-native"
import { Body, Button, Field, H3, Row, ChipRow } from "component/ui"
import { KitStockPicker } from "feature/equipment/component/kit-stock-picker"
import { spacing, useTheme } from "design/theme"
import { LENGTH_UNIT, kitAmount, validKit, type KitDraft } from "feature/equipment/model/setup"

export function KitEditor({
  items,
  onChange,
  warehouse,
}: {
  warehouse?: string
  items: KitDraft[]
  onChange: (items: KitDraft[]) => void
}) {
  const { colors } = useTheme()
  const [adding, setAdding] = useState(false)
  const [active, setActive] = useState<number | null>(null)
  return (
    <View style={{ gap: spacing.sm }}>
      <H3>Kit contents</H3>
      <Body>
        List each item and how many should be in the kit. Choose a piece quantity or a measured
        amount. Both are checked at sign-out and return.
      </Body>
      {items.map((item, index) =>
        active !== index ? (
          <View
            key={index}
            testID={`kit-content-row-${index}`}
            style={{
              gap: spacing.sm,
              paddingVertical: spacing.sm,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
            }}
          >
            <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <View style={{ flex: 1, minWidth: 150 }}>
                <Body style={{ fontWeight: "700" }}>{item.name}</Body>
                {!!item.stock_sku && (
                  <Body>
                    {item.stock_sku} ·{" "}
                    {item.issue_from_stock
                      ? `Will deduct from ${item.stock_bin_code}`
                      : item.stock_issued_quantity
                        ? `Issued from ${item.stock_bin_code}`
                        : "Stock reference"}
                  </Body>
                )}
                <Body>
                  {kitAmount(
                    { quantity_mode: item.quantity_mode, measurement_unit: item.measurement_unit },
                    Number(item.quantity),
                  )}
                </Body>
                {!!Number(item.missing_quantity) && (
                  <Body>
                    Missing: {item.missing_quantity}{" "}
                    {item.quantity_mode === "measurement" ? item.measurement_unit : ""} ·{" "}
                    {item.missing_note}
                  </Body>
                )}
              </View>
              <Button
                title="Edit"
                testID={`kit-content-edit-${index}`}
                disabled={active !== null}
                variant="ghost"
                onPress={() => {
                  setAdding(false)
                  setActive(index)
                }}
              />
              <Button
                title="Remove"
                disabled={active !== null}
                variant="ghost"
                onPress={() => onChange(items.filter((_, i) => i !== index))}
              />
            </Row>
          </View>
        ) : (
          <View key={index} style={{ gap: spacing.sm }}>
            {item.issue_from_stock && (
              <Body>
                {item.stock_sku} · Source: {item.stock_bin_code} · {item.stock_available}{" "}
                {item.stock_unit} available. Will deduct{" "}
                {Number(item.quantity) - Number(item.missing_quantity || 0)} {item.stock_unit} on
                confirmed save.
              </Body>
            )}
            {item.issue_from_stock &&
              item.stock_available != null &&
              Number(item.quantity) - Number(item.missing_quantity || 0) > item.stock_available && (
                <Body>
                  Not enough available in this bin. Reduce the present quantity or choose another
                  source.
                </Body>
              )}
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
                    onChange(
                      items.map((value, i) => (i === index ? { ...value, quantity } : value)),
                    )
                  }
                />
              </View>
              <Button
                testID={`kit-content-missing-${index}`}
                title={
                  (item.missing_quantity ?? "0") !== "0" ? "Mark complete" : "Missing from kit"
                }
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
                onPress={() => {
                  onChange(items.filter((_, i) => i !== index))
                  setActive(null)
                }}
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
                      items.map((value, i) =>
                        i === index ? { ...value, missing_quantity } : value,
                      ),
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
            <Button
              title={adding ? "Add to list" : "Update item"}
              testID={`kit-content-done-${index}`}
              disabled={!validKit(items)}
              onPress={() => setActive(null)}
            />
          </View>
        ),
      )}
      <KitStockPicker
        warehouse={warehouse}
        disabled={items.length >= 100 || active !== null}
        onSelect={(product) => {
          if (
            items.some(
              (item) =>
                item.stock_product_id === product.id ||
                item.name.trim().toLowerCase() === product.name.trim().toLowerCase(),
            )
          )
            return false
          setAdding(true)
          setActive(items.length)
          onChange([
            ...items,
            {
              name: product.name,
              quantity: "1",
              stock_product_id: product.id,
              stock_sku: product.sku,
              stock_bin_id: product.source?.bin_id,
              stock_bin_code: product.source?.bin_code,
              stock_unit: product.unit.toLowerCase().trim(),
              stock_available: product.source?.available_qty,
              issue_from_stock: true,
              ...(LENGTH_UNIT.includes(product.unit.toLowerCase().trim() as any)
                ? {
                    quantity_mode: "measurement" as const,
                    measurement_unit: product.unit
                      .toLowerCase()
                      .trim() as KitDraft["measurement_unit"],
                  }
                : {}),
            },
          ])
          return true
        }}
      />
      <Button
        testID="kit-content-add"
        title="Add content item"
        icon="plus"
        variant="secondary"
        disabled={items.length >= 100 || active !== null}
        onPress={() => {
          setAdding(true)
          setActive(items.length)
          onChange([...items, { name: "", quantity: "1" }])
        }}
      />
    </View>
  )
}
