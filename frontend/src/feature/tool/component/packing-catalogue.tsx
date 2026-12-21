import { memo, useState } from "react"
import { Pressable, View } from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { Body, Button, ErrorState, H3, Label, Loading, Row, Sheet, useToast } from "component/ui"

type Definition = {
  key: string
  name: string
  kind: string
  category: string
  unit: string
  suggested_quantity: number | null
  note: string
}
type Catalogue = {
  title: string
  revision: string
  note: string
  items: Definition[]
  excluded: { name: string; category: string }[]
}
export const PackingCatalogue = memo(function PackingCatalogue() {
  const q = useApi<Catalogue>("/tool-catalogue/packing-list")
  const query = useQueryClient(),
    toast = useToast()
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [excluded, setExcluded] = useState(false)
  const [selection, setSelection] = useState<string[] | null>(null)
  const items = Array.isArray(q.data?.items) ? q.data.items : []
  const selected = selection || items.map((row) => row.key)
  const save = async () => {
    if (busy || !q.data || !selected.length) return
    setBusy(true)
    try {
      const result = await api<{ added: number; existing: number; conflict: number }>(
        "/tool-catalogue/packing-list/import",
        { method: "POST", body: { revision: q.data.revision, keys: selected, confirm: true } },
      )
      await query.invalidateQueries()
      setOpen(false)
      toast(
        `${result.added} catalogue entries added · ${result.existing} existing · ${result.conflict} conflicts`,
        result.conflict ? "error" : undefined,
      )
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not add catalogue", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button
        title="Add packing-list catalogue"
        variant="secondary"
        onPress={() => {
          setSelection(null)
          setExcluded(false)
          setOpen(true)
        }}
      />
      <Sheet
        visible={open}
        onClose={() => {
          if (!busy) setOpen(false)
        }}
        header={
          <Row>
            <H3>Packing-list catalogue</H3>
            <Button title="Close" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
          </Row>
        }
      >
        {q.isLoading ? (
          <Loading />
        ) : q.isError ? (
          <ErrorState message={q.error.message} onRetry={q.refetch} />
        ) : (
          <View style={{ gap: 12 }}>
            <Body>{q.data?.note}</Body>
            <Body>
              Definitions only: no warehouse quantities, individual equipment assets, serial numbers
              or rig allocations will be created. Existing matching entries are kept.
            </Body>
            <Label>
              {selected.length} selected · {items.filter((row) => row.kind === "equipment").length}{" "}
              equipment types
            </Label>
            <Row>
              <Button title="Select all" variant="ghost" onPress={() => setSelection(null)} />
              <Button title="Clear selection" variant="ghost" onPress={() => setSelection([])} />
            </Row>
            {items.map((row) => (
              <Pressable
                key={row.key}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected.includes(row.key) }}
                disabled={busy}
                onPress={() =>
                  setSelection(
                    selected.includes(row.key)
                      ? selected.filter((key) => key !== row.key)
                      : [...selected, row.key],
                  )
                }
                style={{ paddingVertical: 8 }}
              >
                <Body>
                  {selected.includes(row.key) ? "☑" : "☐"} {row.name}
                </Body>
                <Label>
                  {row.kind === "equipment" ? "Equipment type" : "Tool"} · {row.category} ·{" "}
                  {row.unit}
                  {row.suggested_quantity
                    ? ` · suggested packing quantity ${row.suggested_quantity}`
                    : ""}
                </Label>
                {!!row.note && <Body>{row.note}</Body>}
              </Pressable>
            ))}
            <Button
              title={`${excluded ? "Hide" : "Review"} excluded consumable (${q.data?.excluded?.length || 0})`}
              variant="ghost"
              onPress={() => setExcluded(!excluded)}
            />
            {excluded &&
              q.data?.excluded?.map((row) => (
                <Body key={`${row.category}-${row.name}`}>
                  {row.name} · {row.category}
                </Body>
              ))}
            <Button
              title="Confirm catalogue only"
              loading={busy}
              disabled={!selected.length}
              onPress={save}
            />
          </View>
        )}
      </Sheet>
    </>
  )
})
