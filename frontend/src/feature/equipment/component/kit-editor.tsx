import { Body, Button, ChipRow, Field, H3, Row } from "component/ui"
import { spacing, useTheme } from "design/theme"
import { KitCataloguePicker } from "feature/equipment/component/kit-catalogue-picker"
import { LENGTH_UNIT, kitAmount, validKit, type KitDraft } from "feature/equipment/model/setup"
import { useState } from "react"
import { View } from "react-native"

export function KitEditor({
  items,
  onChange,
  warehouse,
  parentId
}: {
  parentId?: string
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
              borderBottomColor: colors.border
            }}
          >
            <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <View style={{ flex: 1, minWidth: 150 }}>
                <Body style={{ fontWeight: "700" }}>{item.name}</Body>
                {item.equipment_id && <Body>{item.removable ? "Attached until return" : item.permanent ? "Permanently attached" : "Checklist only"}</Body>}
                {!!item.stock_sku && <Body>{item.stock_sku} · Stock reference</Body>}
                <Body>
                  {kitAmount(
                    { quantity_mode: item.quantity_mode, measurement_unit: item.measurement_unit },
                    Number(item.quantity)
                  )}
                </Body>
                {item.register_state && !Number(item.missing_quantity) && (
                  <Body>
                    Register · {item.register_state === "present" ? "Present" : "Unchecked"}
                  </Body>
                )}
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
            {item.equipment_id && (
              <>
                <ChipRow testIDPrefix={`attachment-${index}`} inset={0}
                  options={[{value:"removable", label:"Attached until return"}, {value:"optional", label:"Checklist only"}, {value:"fixed", label:"Permanently attached"}]}
                  value={item.removable ? "removable" : item.permanent ? "fixed" : "optional"}
                  onChange={mode => onChange(items.map((row,i) => i === index ? {...row, removable:mode === "removable", permanent:mode === "fixed"} : row))}
                />
                <Body>{item.removable ? "Currently fitted. Return this item separately or with the parent to unlink it." : item.permanent ? "Always goes out and returns with this parent. Detach before lending separately." : "Choose at sign-out. Can be returned separately."}</Body>
              </>
            )}
            {!item.equipment_id && (
              <ChipRow
                testIDPrefix={`kit-content-mode-${index}`}
                value={item.quantity_mode || "quantity"}
                options={[
                  { value: "quantity", label: "Quantity" },
                  { value: "measurement", label: "Measurement" }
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
                            missing_quantity: "0"
                          }
                        : value
                    )
                  )
                }
              />
            )}
            <Row style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
              <View style={{ flex: 1, minWidth: 170 }}>
                <Field
                  testID={`kit-content-name-${index}`}
                  label="Item"
                  editable={!item.equipment_id && !item.tool_id}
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
                  editable={!item.equipment_id}
                  onChangeText={(quantity) =>
                    onChange(
                      items.map((value, i) => (i === index ? { ...value, quantity } : value))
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
                            register_state: "unchecked",
                            missing_quantity:
                              (item.missing_quantity ?? "0") !== "0" ? "0" : item.quantity,
                            missing_note: value.missing_note || ""
                          }
                        : value
                    )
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
                        : value
                    )
                  )
                }
                options={LENGTH_UNIT.map((unit) => ({
                  value: unit,
                  label: unit === "in" ? "in (inch)" : unit
                }))}
              />
            )}
            {!Number(item.missing_quantity) && (
              <>
                <Body>Show on equipment register</Body>
                <ChipRow
                  testIDPrefix={`kit-register-${index}`}
                  inset={0}
                  value={item.register_state || "hidden"}
                  options={[
                    { value: "hidden", label: "Checklist only" },
                    { value: "present", label: "Present" },
                    { value: "unchecked", label: "Unchecked" }
                  ]}
                  onChange={(state) =>
                    onChange(
                      items.map((value, i) =>
                        i === index
                          ? {
                              ...value,
                              register_state:
                                state === "present" || state === "unchecked" ? state : undefined
                            }
                          : value
                      )
                    )
                  }
                />
              </>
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
                        i === index ? { ...value, missing_quantity } : value
                      )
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
                      items.map((value, i) => (i === index ? { ...value, missing_note } : value))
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
        )
      )}
      <KitCataloguePicker
        warehouse={warehouse}
        parentId={parentId}
        disabled={items.length >= 100 || active !== null}
        onSelect={(product, source) => {
          const link =
            source === "equipment"
              ? { equipment_id: product.id, removable: true }
              : source === "tool"
              ? { tool_id: product.id }
              : { stock_product_id: product.id, stock_sku: product.sku }
          const name =
            source === "stock" ? product.name : `${product.sku} · ${product.name}`.slice(0, 160)
          if (
            items.some(
              (item) =>
                item.name.trim().toLowerCase() === name.trim().toLowerCase() ||
                (source === "equipment"
                  ? item.equipment_id
                  : source === "tool"
                  ? item.tool_id
                  : item.stock_product_id) === product.id
            )
          )
            return false
          setAdding(true)
          setActive(items.length)
          onChange([...items, { name, quantity: "1", ...link }])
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
