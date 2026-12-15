import { useState, type ComponentProps } from "react"
import { View } from "react-native"
import { Body, Button, Field, Label } from "component/ui"
import { GoogleMapsAddress } from "component/google-maps-address"
import { useApi } from "lib/hook"
export type Preset = {
  id: string
  kind: "supplier" | "freight" | "address"
  name: string
  address: string
  warehouse_id?: string | null
  active: boolean
  version: number
}
export function PresetField({
  kind,
  warehouse,
  value = "",
  onChangeText,
  ...props
}: ComponentProps<typeof Field> & { kind: Preset["kind"]; warehouse?: string }) {
  const [open, setOpen] = useState(false)
  const data = useApi<{ items: Preset[]; suggestions: string[] }>(`/presets?kind=${kind}`)
  const term = value.trim().toLowerCase()
  const rows = [
    ...(data.data?.items || []).map((row) => ({
      key: row.id,
      label: row.name,
      value: kind === "address" ? row.address : row.name,
      warehouse: row.warehouse_id,
    })),
    ...(data.data?.suggestions || []).map((name) => ({
      key: `history-${name}`,
      label: name,
      value: name,
      warehouse: null,
    })),
  ]
  const options = rows
    .filter(
      (row, index) =>
        rows.findIndex((other) => other.value.toLowerCase() === row.value.toLowerCase()) ===
          index && [row.label, row.value].join(" ").toLowerCase().includes(term),
    )
    .sort((a, b) => Number(b.warehouse === warehouse) - Number(a.warehouse === warehouse))
    .slice(0, 6)
  return (
    <View style={{ gap: 6 }}>
      <Field
        {...props}
        value={value}
        onFocus={(event) => {
          setOpen(true)
          props.onFocus?.(event)
        }}
        onChangeText={(text) => {
          setOpen(true)
          onChangeText?.(text)
        }}
      />
      {open && !!options.length && (
        <View testID={`${props.testID || kind}-suggestions`} style={{ gap: 4 }}>
          <Label>{kind === "address" ? "Saved address" : "Suggested names"}</Label>
          {options.map((row) => (
            <Button
              key={row.key}
              testID={`preset-select-${row.key}`}
              title={kind === "address" ? `${row.label} · ${row.value}` : row.label}
              variant="secondary"
              onPress={() => {
                onChangeText?.(row.value)
                setOpen(false)
              }}
            />
          ))}
        </View>
      )}
      {open && <Button title="Hide suggestions" variant="ghost" onPress={() => setOpen(false)} />}
      {data.isError && open && <Body>Presets could not load. You can still type this field.</Body>}
      {kind === "address" && !!value.trim() && (
        <GoogleMapsAddress
          address={value}
          directions={false}
          testID={`${props.testID || "address"}-lookup`}
        />
      )}
    </View>
  )
}
