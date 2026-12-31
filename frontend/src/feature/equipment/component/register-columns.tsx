import { useQueryClient } from "@tanstack/react-query"
import { Body, Button, H3, Row, Sheet, useToast } from "component/ui"
import { columns, type Column } from "feature/equipment/model/record"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { useState } from "react"
import { View } from "react-native"

const defaults = ["identifier", "maintenance_status", "next_due"]
export const registerColumns: Column[] = [
  ...columns.registry.slice(0, 2),
  { id: "accessories", label: "Accessories", value: row => row.kit_highlights?.map(item => item.name).join(", ") },
  ...columns.registry.slice(2),
]
const choices = registerColumns.slice(2).map(column => ({ key: column.sortKey || column.id!, label: column.label }))
type Preference = { hidden: string[] | null }

export function useRegisterColumns(account?: string) {
  const path = "/account/equipment-columns?scope=" + encodeURIComponent(account || "")
  const saved = useApi<Preference>(account ? path : null)
  const hidden = saved.data?.hidden ?? defaults
  const visible = (column: Column) => !hidden.includes(column.sortKey || column.id || "")
  return { path, saved, hidden, visible }
}

export function RegisterColumns({ setting }: { setting: ReturnType<typeof useRegisterColumns> }) {
  const { path, saved, hidden } = setting
  const query = useQueryClient()
  const toast = useToast()
  const [draft, setDraft] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const close = () => {
    if (!busy) setDraft(null)
  }
  async function save() {
    if (!draft || busy) return
    setBusy(true)
    try {
      await query.cancelQueries({ queryKey: [path] })
      const result = await api<Preference>(path, { method: "PUT", body: { hidden: draft } })
      query.setQueryData([path], result)
      setDraft(null)
      toast("Equipment columns saved")
    } catch {
      toast("Could not save columns. Try again.", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button title="Columns" icon="view-column" variant="secondary"
        onPress={() => setDraft(hidden)} disabled={saved.isLoading} />
      <Sheet visible={draft !== null} onClose={close}>
        <View style={{ gap: 12 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <H3>Equipment columns</H3>
            <Button compact variant="ghost" title="Cancel" onPress={close} disabled={busy} />
          </Row>
          {saved.isError ? (
            <Button title="Retry loading your layout" onPress={() => { close(); void saved.refetch() }} />
          ) : (
            <>
              <Body>Choose what appears in your register. Kit ID, equipment name and actions always stay visible.</Body>
              {choices.map(({ key, label }) => {
                const off = draft?.includes(key)
                return (
                  <Button key={key} compact title={label} disabled={busy}
                    icon={off ? "checkbox-blank-outline" : "checkbox-marked"}
                    variant={off ? "ghost" : "secondary"}
                    onPress={() => setDraft(current => !current ? null : off
                      ? current.filter(value => value !== key) : [...current, key])} />
                )
              })}
              <Row style={{ justifyContent: "space-between" }}>
                <Button title="Reset to defaults" variant="ghost" disabled={busy} onPress={() => setDraft(defaults)} />
                <Button title="Save layout" loading={busy} disabled={busy} onPress={save} />
              </Row>
            </>
          )}
        </View>
      </Sheet>
    </>
  )
}
