import { useQueryClient } from "@tanstack/react-query"
import { sortRows, type Sort } from "component/table/sort"
import {
  Body,
  Button,
  Card,
  Chip,
  ErrorState,
  Field,
  H3,
  Loading,
  Row,
  Sheet,
  useToast,
} from "component/ui"
import { RecordTable } from "feature/equipment/component/record-table"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { useState } from "react"
import { View } from "react-native"

type Entry = {
  id: string
  kind: string
  code?: string
  sku?: string
  name: string
  deleted_at?: string
  replacement_sku?: string
  warehouse_id?: string
  converted_at?: string
}
export function CatalogueArchive() {
  const q = useApi<Entry[]>("/admin/archive")
  const [search, setSearch] = useState("")
  const [kind, setKind] = useState("All")
  const [selected, setSelected] = useState<Entry | null>(null)
  const [busy, setBusy] = useState(false)
  const [sort, setSort] = useState<Sort>({ key: "date", direction: "desc" })
  const toast = useToast()
  const client = useQueryClient()
  const restore = async () => {
    if (!selected || busy) return
    setBusy(true)
    try {
      await api("/admin/archive/" + selected.kind + "/" + encodeURIComponent(selected.id), {
        method: "POST",
        body: { confirm: true, deleted_at: selected.deleted_at },
      })
      setSelected(null)
      await client.invalidateQueries()
      toast("Restored to catalogue")
    } catch (error) {
      toast((error as Error).message, "error")
    } finally {
      setBusy(false)
    }
  }
  if (q.isLoading) return <Loading />
  if (q.isError) return <ErrorState message={q.error.message} onRetry={q.refetch} />
  const rows = sortRows(
    (q.data || [])
      .filter(
        (r) =>
          (kind === "All" || r.kind === kind) &&
          [r.name, r.code, r.sku].join(" ").toLowerCase().includes(search.toLowerCase().trim())
      )
      .map((r) => ({ ...r, date: r.deleted_at || r.converted_at })),
    sort,
    (r, key) => r[key as keyof typeof r]
  )
  return (
    <View style={{ gap: 10 }}>
      <H3>Catalogue archive · {rows.length}</H3>
      <Row style={{ flexWrap: "wrap" }}>
        {["All", "product", "tool", "equipment", "bin", "kit"].map((k) => (
          <Chip
            key={k}
            label={k === "product" ? "Stock" : k[0].toUpperCase() + k.slice(1)}
            selected={kind === k}
            onPress={() => setKind(k)}
          />
        ))}
      </Row>
      <Field
        label="Search archive"
        value={search}
        onChangeText={setSearch}
        placeholder="Name, code or SKU"
      />
      {!rows.length ? (
        <Body>No archived records found.</Body>
      ) : (
        <RecordTable
          label="Catalogue archive"
          rows={rows}
          rowKey={(r) => r.kind + r.id}
          maxHeight={480}
          sort={sort}
          onSort={setSort}
          columns={[
            {
              label: "Name",
              sortKey: "name",
              width: 240,
              render: (r) => (
                <Body>{[r.name, r.code || r.sku, r.warehouse_id].filter(Boolean).join(" · ")}</Body>
              ),
            },
            {
              label: "Catalogue",
              sortKey: "kind",
              width: 110,
              render: (r) => <Body>{r.kind}</Body>,
            },
            {
              label: "Archived",
              sortKey: "date",
              width: 180,
              render: (r) => <Body>{r.date ? new Date(r.date).toLocaleString("en-AU") : "—"}</Body>,
            },
            {
              label: "Action",
              width: 108,
              render: (r) =>
                r.deleted_at && !r.converted_at && !r.replacement_sku ? (
                  <Button
                    compact
                    variant="secondary"
                    title="Restore"
                    onPress={() => setSelected(r)}
                  />
                ) : (
                  <Body>{r.converted_at ? "Converted" : "Review only"}</Body>
                ),
            },
          ]}
        />
      )}
      <Sheet visible={!!selected} onClose={() => !busy && setSelected(null)}>
        <Card>
          <H3>Restore {selected?.name}?</H3>
          <Body>
            This returns the record to its catalogue and preserves history. Quantities stay
            unchanged.
          </Body>
          <Button title="Restore" loading={busy} onPress={restore} />
          <Button
            title="Cancel"
            variant="ghost"
            disabled={busy}
            onPress={() => setSelected(null)}
          />
        </Card>
      </Sheet>
    </View>
  )
}
