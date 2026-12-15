import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  Body,
  Button,
  Card,
  ChipRow,
  ErrorState,
  Field,
  H3,
  Label,
  Loading,
  Sheet,
  useToast,
} from "component/ui"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import type { Preset } from "feature/preset/component/preset-field"
export function PresetSetting() {
  const query = useQueryClient(),
    toast = useToast(),
    data = useApi<{ items: Preset[] }>("/presets?include_inactive=true")
  const [kind, setKind] = useState<Preset["kind"]>("supplier"),
    [open, setOpen] = useState(false),
    [editing, setEditing] = useState<Preset | null>(null)
  const [name, setName] = useState(""),
    [address, setAddress] = useState(""),
    [warehouse, setWarehouse] = useState(""),
    [active, setActive] = useState("true"),
    [busy, setBusy] = useState(false)
  const start = (row: Preset | null) => {
    setEditing(row)
    setName(row?.name || "")
    setAddress(row?.address || "")
    setWarehouse(row?.warehouse_id || "")
    setActive(String(row?.active ?? true))
    setOpen(true)
  }
  const save = async () => {
    if (busy || !name.trim()) return
    setBusy(true)
    try {
      await api(editing ? `/presets/${editing.id}` : "/presets", {
        method: editing ? "PUT" : "POST",
        body: {
          kind,
          name,
          address,
          warehouse_id: warehouse || null,
          active: active === "true",
          expected_version: editing?.version || 0,
        },
      })
      await query.invalidateQueries()
      setOpen(false)
      toast("Preset saved")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save preset", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card testID="preset-setting" style={{ gap: 12 }}>
      <H3>Supplier, freight & address presets</H3>
      <Body>
        Manage the names suggested in forms. Existing orders and receipts keep their saved details.
      </Body>
      <ChipRow
        testIDPrefix="preset-kind"
        value={kind}
        onChange={(value) => setKind(value as Preset["kind"])}
        options={[
          { value: "supplier", label: "Supplier" },
          { value: "freight", label: "Freight" },
          { value: "address", label: "Site address" },
        ]}
      />
      <Button testID="preset-add" title="Add preset" icon="plus" onPress={() => start(null)} />
      {data.isLoading ? (
        <Loading />
      ) : data.isError ? (
        <ErrorState message={data.error.message} onRetry={data.refetch} />
      ) : (
        data.data?.items
          .filter((row) => row.kind === kind)
          .map((row) => (
            <Button
              key={row.id}
              testID={`preset-edit-${row.id}`}
              title={`${row.name}${!row.active ? " · inactive" : ""}${row.address ? ` · ${row.address}` : ""}`}
              variant="secondary"
              onPress={() => start(row)}
            />
          ))
      )}
      <Sheet
        visible={open}
        onClose={() => {
          if (!busy) setOpen(false)
        }}
      >
        <H3>
          {editing ? "Edit" : "Add"} {kind} preset
        </H3>
        <Field
          testID="preset-name"
          label="Name"
          value={name}
          onChangeText={setName}
          maxLength={160}
        />
        <Field
          testID="preset-address"
          label={kind === "address" ? "Address" : "Address (optional)"}
          value={address}
          onChangeText={setAddress}
          maxLength={1000}
          multiline
        />
        <Label>Home warehouse (optional)</Label>
        <ChipRow
          testIDPrefix="preset-warehouse"
          value={warehouse}
          onChange={setWarehouse}
          options={[
            { value: "", label: "Both / not set" },
            { value: "QLD", label: "QLD" },
            { value: "NSW", label: "NSW" },
          ]}
        />
        <ChipRow
          testIDPrefix="preset-active"
          value={active}
          onChange={setActive}
          options={[
            { value: "true", label: "Active" },
            { value: "false", label: "Inactive" },
          ]}
        />
        <Button
          testID="preset-save"
          title="Save preset"
          disabled={!name.trim() || (kind === "address" && !address.trim())}
          loading={busy}
          onPress={save}
        />
        <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
      </Sheet>
    </Card>
  )
}
