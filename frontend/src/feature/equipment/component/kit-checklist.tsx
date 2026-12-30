import {
  measurementLabel,
  kitAmount,
  type LengthUnit,
  type QuantityMode,
} from "feature/equipment/model/setup"
import { useState } from "react"
import { Pressable, View } from "react-native"
import { Body, Button, Chip, Field, H3, Icon, Row } from "component/ui"
import { spacing, useTheme } from "design/theme"

export type KitItem = {
  name: string
  quantity_mode?: QuantityMode
  measurement_value?: number
  measurement_unit?: LengthUnit
  expected_quantity?: number
  counted_quantity?: number
  status?: "present" | "missing"
  reviewed?: boolean
}
export function KitChecklist({
  items,
  onChange,
  returning = false,
  linked = false,
  emptyConfirmed,
  onEmptyConfirm,
}: {
  items: KitItem[]
  onChange: (items: KitItem[]) => void
  returning?: boolean
  linked?: boolean
  emptyConfirmed: boolean
  onEmptyConfirm: (checked: boolean) => void
}) {
  const { colors } = useTheme()
  const [name, setName] = useState("")
  const [amountText, setAmountText] = useState<Record<string, string>>({})
  return (
    <View style={{ gap: spacing.md }} testID="equipment-kit-checklist">
      <H3>{returning ? "Kit contents on return" : "Kit contents at sign-out"}</H3>
      <Body>
        Tick each item after physically checking it, then mark anything missing. Every listed item
        must be checked before you can confirm.
      </Body>
      {!items.length && (
        <Body>
          {linked ? "Equipment is selected above." : "No kit contents configured."} Add any tools or accessories supplied with this equipment
          below.
        </Body>
      )}
      {!!items.length && (
        <Body>
          {items.filter((item) => item.reviewed).length} / {items.length} items checked
        </Body>
      )}
      {items.map((item, index) => (
        <View key={item.name} style={{ gap: spacing.sm }}>
          <Pressable
            testID={`kit-reviewed-${index}`}
            accessibilityRole="checkbox"
            accessibilityLabel={`Checked ${item.name}`}
            accessibilityState={{ checked: Boolean(item.reviewed) }}
            onPress={() =>
              onChange(
                items.map((entry, i) =>
                  i === index
                    ? {
                        ...entry,
                        reviewed: !entry.reviewed,
                        status: entry.status || "present",
                        counted_quantity:
                          entry.counted_quantity ??
                          (amountText[entry.name] !== undefined
                            ? undefined
                            : entry.status === "missing"
                              ? 0
                              : entry.expected_quantity || 1),
                      }
                    : entry,
                ),
              )
            }
            style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 48 }}
          >
            <Icon
              name={item.reviewed ? "checkbox-marked" : "checkbox-blank-outline"}
              size={24}
              color={colors.onSurface}
            />
            <Body style={{ fontWeight: "700", flex: 1, flexShrink: 1 }}>
              {item.name}— {kitAmount(item, item.expected_quantity || 1)}
            </Body>
          </Pressable>
          <Field
            testID={`kit-counted-${index}`}
            label={
              item.quantity_mode === "measurement"
                ? `Amount physically present (${item.measurement_unit})`
                : "Quantity physically present"
            }
            keyboardType={item.quantity_mode === "measurement" ? "decimal-pad" : "number-pad"}
            value={
              amountText[item.name] ??
              (item.counted_quantity === undefined ? "" : String(item.counted_quantity))
            }
            onChangeText={(text) => {
              if (!(item.quantity_mode === "measurement" ? /^\d*(\.\d*)?$/ : /^\d*$/).test(text))
                return
              setAmountText((current) => ({ ...current, [item.name]: text }))
              const counted_quantity =
                text === "" || text === "." || text.endsWith(".") ? undefined : Number(text)
              onChange(
                items.map((entry, i) =>
                  i === index
                    ? {
                        ...entry,
                        counted_quantity,
                        reviewed: false,
                        status:
                          counted_quantity === undefined
                            ? undefined
                            : counted_quantity === (entry.expected_quantity || 1)
                              ? "present"
                              : "missing",
                      }
                    : entry,
                ),
              )
            }}
          />
          <Row>
            <Chip
              testID={`kit-present-${index}`}
              label="Present"
              selected={item.status === "present"}
              onPress={() => {
                setAmountText((current) => {
                  const next = { ...current }
                  delete next[item.name]
                  return next
                })
                onChange(
                  items.map((entry, i) =>
                    i === index
                      ? {
                          ...entry,
                          status: "present",
                          counted_quantity: entry.expected_quantity || 1,
                          reviewed: false,
                        }
                      : entry,
                  ),
                )
              }}
            />
            <Chip
              testID={`kit-missing-${index}`}
              label="Missing"
              selected={item.status === "missing"}
              onPress={() => {
                setAmountText((current) => {
                  const next = { ...current }
                  delete next[item.name]
                  return next
                })
                onChange(
                  items.map((entry, i) =>
                    i === index
                      ? { ...entry, status: "missing", counted_quantity: 0, reviewed: false }
                      : entry,
                  ),
                )
              }}
            />
          </Row>
        </View>
      ))}
      {!items.length && (
        <Pressable
          testID="kit-empty-confirmed"
          accessibilityRole="checkbox"
          accessibilityLabel="No separate kit contents to check"
          accessibilityState={{ checked: emptyConfirmed }}
          onPress={() => onEmptyConfirm(!emptyConfirmed)}
          style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 48 }}
        >
          <Icon
            name={emptyConfirmed ? "checkbox-marked" : "checkbox-blank-outline"}
            size={24}
            color={colors.onSurface}
          />
          <Body>I confirm there are no other contents to check.</Body>
        </Pressable>
      )}
      <Field
        testID="kit-item-name"
        label="Additional tool / accessory"
        placeholder="e.g. Power cable"
        value={name}
        onChangeText={setName}
        maxLength={160}
      />
      <Button
        title="Add checklist item"
        variant="secondary"
        disabled={
          !name.trim() ||
          items.length >= 100 ||
          items.some((item) => item.name.toLowerCase() === name.trim().toLowerCase())
        }
        onPress={() => {
          onChange([...items, { name: name.trim() }])
          setName("")
        }}
      />
    </View>
  )
}

export function KitCheckRecord({
  items,
  returning = false,
  linked = false,
}: {
  items?: KitItem[]
  returning?: boolean
  linked?: boolean
}) {
  if (!items?.length) return null
  return (
    <View style={{ gap: spacing.sm }}>
      <H3>{returning ? "Contents on return" : "Contents at sign-out"}</H3>
      {items.map((item) => (
        <Body key={item.name}>
          • {item.name}
          {measurementLabel(item)}
          {item.expected_quantity !== undefined
            ? ` · ${item.counted_quantity ?? (item.status === "missing" ? 0 : item.expected_quantity)}/${item.expected_quantity}${item.quantity_mode === "measurement" ? ` ${item.measurement_unit}` : ""}`
            : ""}{" "}
          — {item.status === "missing" ? "Missing" : "Present"}
        </Body>
      ))}
    </View>
  )
}
