import { rigOptionLabel } from "feature/rig/model/label"
import { useQueryClient } from "@tanstack/react-query"
import { useLocalSearchParams, useRouter } from "expo-router"
import { randomUUID } from "expo-crypto"
import { api } from "lib/api"
import { AllocationHistory } from "feature/rig-report/component/report-history"
import { useState, useDeferredValue, useEffect } from "react"
import { ScrollView, View, useWindowDimensions } from "react-native"
import {
  Body,
  Card,
  Button,
  ChipRow,
  ErrorState,
  Field,
  Header,
  Loading,
  useToast,
} from "component/ui"
import { RecordTable } from "feature/equipment/component/record-table"
import { useApi } from "lib/hook"
import { useTheme } from "design/theme"
import { warehouseOptions } from "config/warehouse"
import {
  allocationTotals,
  groupAllocations,
  heldByRigs,
  type AllocationReport,
} from "feature/rig-report/model/report"
import { printAllocations } from "feature/rig-report/service/print"
export default function RigAllocationReport() {
  const { colors } = useTheme(),
    toast = useToast()
  const { rig_id } = useLocalSearchParams<{ rig_id?: string }>()
  const rigs = useApi<{ id: string; number: string }[]>("/rig-accounts")
  const [kind, setKind] = useState(rig_id ? "all" : "equipment"),
    [warehouse, setWarehouse] = useState(""),
    [search, setSearch] = useState(""),
    [busy, setBusy] = useState(false)
  const { report_id } = useLocalSearchParams<{ report_id?: string }>(),
    router = useRouter()
  const [history, setHistory] = useState(false)
  useEffect(() => {
    setSearch("")
    if (report_id) setHistory(false)
  }, [report_id])
  const query = useQueryClient()
  const desktop = useWindowDimensions().width >= 900
  const deferred = useDeferredValue(search).trim().toLowerCase()
  const q = useApi<AllocationReport>(
    report_id
      ? `/rig-allocation-report/history/${encodeURIComponent(report_id)}`
      : `/rig-allocation-report?kind=${kind}${rig_id ? `&rig_id=${encodeURIComponent(rig_id)}` : ""}${warehouse ? `&warehouse_id=${encodeURIComponent(warehouse)}` : ""}`,
  )
  const rows = groupAllocations(q.data?.rows || []).filter((row) =>
    `${row.code} ${row.name} ${row.serial} ${heldByRigs(row)}`.toLowerCase().includes(deferred),
  )
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header title={rig_id ? "Rig inventory report" : "Rig allocation report"} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}>
        <Button
          compact
          variant="ghost"
          title={history ? "New report" : "Report history"}
          onPress={() => {
            if (history) router.setParams({ report_id: undefined })
            setHistory(!history)
          }}
        />
        {history ? (
          <AllocationHistory />
        ) : (
          <>
            {!!report_id && (
              <Body>
                Saved report · {q.data?.generated_at} · {q.data?.kind} ·{" "}
                {q.data?.search || "No search filter"}. Quantities are from this saved snapshot.
              </Body>
            )}
            <Body>{rig_id ? `Selected rig: ${rigOptionLabel(rigs.data?.find((rig) => rig.id === rig_id)?.number || q.data?.rig_number || "")}` : "Select a rig to print its complete inventory, or leave all rigs selected."}</Body>
            <ChipRow testIDPrefix="allocation-rig" value={rig_id || ""} onChange={(value) => {
              router.setParams({ rig_id: value || undefined, report_id: undefined })
              setWarehouse("")
              setKind(value ? "all" : "equipment")
            }} options={[{ value: "", label: "All accessible rigs" }, ...(rigs.data || []).map((rig) => ({ value: rig.id, label: rigOptionLabel(rig.number) }))]} />
            <ChipRow
              testIDPrefix="allocation-kind"
              value={report_id ? q.data?.kind || kind : kind}
              onChange={(value) => {
                router.setParams({ report_id: undefined })
                setKind(value)
              }}
              options={[...(rig_id || q.data?.rig_id ? ["all"] : []), "equipment", "tool", "product"].map((value) => ({ value, label: value === "all" ? "Complete rig inventory" : value === "product" ? "Consumable" : value }))}
            />
            {!rig_id && <ChipRow
              testIDPrefix="allocation-warehouse"
              value={report_id ? q.data?.warehouse_id || "" : warehouse}
              onChange={(value) => {
                router.setParams({ report_id: undefined })
                setWarehouse(value)
              }}
              options={[{ value: "", label: "All accessible warehouses" }, ...warehouseOptions]}
            />}
            <Field
              label="Find item or rig"
              editable={!report_id}
              value={search}
              onChangeText={setSearch}
            />
            <Body style={{ fontSize: 12 }}>
              Current rig and warehouse holdings. Each item has one row with all recorded holders.
              Quantities are grouped across source bins; product issue history and pickup
              reservations are excluded.
            </Body>
            <Button
              title="Print / save report"
              disabled={!q.data || q.isFetching || busy || search.trim().toLowerCase() !== deferred}
              loading={busy}
              onPress={async () => {
                if (!q.data) return
                setBusy(true)
                try {
                  await printAllocations(
                    q.data,
                    rows,
                    search.trim() || q.data.search || "",
                    report_id
                      ? undefined
                      : () =>
                          api<AllocationReport>("/rig-allocation-report/history", {
                            method: "POST",
                            body: {
                              kind,
                              rig_id: rig_id || null,
                              warehouse_id: warehouse || null,
                              search: search.trim(),
                              item_ids: rows.map((row) => kind === "all" ? `${row.item_kind}:${row.item_id}` : row.item_id),
                              client_ref: randomUUID(),
                            },
                          }),
                  )
                } catch (error) {
                  toast(error instanceof Error ? error.message : "Could not print", "error")
                } finally {
                  void query.invalidateQueries({ queryKey: ["/rig-allocation-report/history"] })
                  setBusy(false)
                }
              }}
            />
            <Button
              compact
              title="Refresh report"
              variant="ghost"
              disabled={q.isFetching}
              onPress={() => {
                void q.refetch()
              }}
            />
            {q.isLoading ? (
              <Loading />
            ) : q.isError ? (
              <ErrorState message={q.error.message} onRetry={q.refetch} />
            ) : (
              <>
                <Body style={{ fontSize: 12 }}>
                  {rows.length} items · Totals:{" "}
                  {Object.entries(allocationTotals(rows))
                    .map(([unit, n]) => `${n} ${unit}`)
                    .join(" · ") || "None"}
                </Body>
                {desktop ? (
                  <RecordTable
                    label="Current allocations by rig"
                    rows={rows}
                    rowKey={(row) => row.id}
                    maxHeight={600}
                    columns={[
                      {
                        label: "Code",
                        width: 140,
                        render: (row) => <Body style={{ fontSize: 12 }}>{row.code}</Body>,
                      },
                      {
                        label: "Item / serial",
                        width: 260,
                        render: (row) => (
                          <Body style={{ fontSize: 12 }}>
                            {row.name}
                            {row.serial ? ` · ${row.serial}` : ""}
                          </Body>
                        ),
                      },
                      {
                        label: "Held by rigs / warehouses",
                        width: 420,
                        render: (row) => <Body style={{ fontSize: 12 }}>{heldByRigs(row)}</Body>,
                      },
                      {
                        label: "Total",
                        width: 100,
                        render: (row) => (
                          <Body style={{ fontSize: 12 }}>
                            {row.quantity} {row.unit}
                          </Body>
                        ),
                      },
                    ]}
                  />
                ) : (
                  rows.map((row) => (
                    <Card key={row.id} style={{ padding: 10, gap: 4 }}>
                      <Body style={{ fontSize: 13, fontWeight: "700" }}>{row.name}</Body>
                      <Body style={{ fontSize: 11 }}>
                        {row.code}
                        {row.serial ? ` · ${row.serial}` : ""}
                      </Body>
                      <Body style={{ fontSize: 13 }}>{heldByRigs(row)}</Body>
                      <Body style={{ fontSize: 13, fontWeight: "700" }}>
                        Total: {row.quantity} {row.unit}
                      </Body>
                    </Card>
                  ))
                )}
                {!rows.length && <Body>No matching current allocations.</Body>}
                <Body style={{ fontSize: 11 }}>{q.data?.basis}</Body>
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  )
}
