import { useState, useDeferredValue } from "react"
import { ScrollView, View, useWindowDimensions } from "react-native"
import { Body, Card, Row, Button, ChipRow, ErrorState, Field, Header, Loading, useToast } from "component/ui"
import { RecordTable } from "feature/equipment/component/record-table"
import { rigLabel } from "feature/rig/model/label"
import { useApi } from "lib/hook"
import { useTheme } from "design/theme"
import { warehouseOptions } from "config/warehouse"
import { allocationTotals, type AllocationReport } from "feature/rig-report/model/report"
import { printAllocations } from "feature/rig-report/service/print"
export default function RigAllocationReport() {
  const { colors } = useTheme(),
    toast = useToast()
  const [kind, setKind] = useState("equipment"),
    [warehouse, setWarehouse] = useState(""),
    [search, setSearch] = useState(""),
    [busy, setBusy] = useState(false)
  const desktop = useWindowDimensions().width >= 900
  const deferred = useDeferredValue(search).trim().toLowerCase()
  const q = useApi<AllocationReport>(
    `/rig-allocation-report?kind=${kind}${warehouse ? `&warehouse_id=${encodeURIComponent(warehouse)}` : ""}`,
  )
  const rows = (q.data?.rows || []).filter((row) =>
    `${row.code} ${row.name} ${row.serial} ${rigLabel(row.rig_number)} ${row.warehouse_id}`
      .toLowerCase()
      .includes(deferred),
  )
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header title="Rig allocation report" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}>
        <ChipRow
          testIDPrefix="allocation-kind"
          value={kind}
          onChange={setKind}
          options={["equipment", "tool", "product"].map((value) => ({ value, label: value }))}
        />
        <ChipRow
          testIDPrefix="allocation-warehouse"
          value={warehouse}
          onChange={setWarehouse}
          options={[{ value: "", label: "All accessible warehouses" }, ...warehouseOptions]}
        />
        <Field label="Find item or rig" value={search} onChangeText={setSearch} />
        <Body style={{ fontSize: 12 }}>
          Current recorded holdings only. Each item and rig has its own line. Quantities are grouped
          across source bins; product issue history and pickup reservations are excluded.
        </Body>
        <Button
          title="Print / save report"
          disabled={!q.data || q.isFetching || busy || search.trim().toLowerCase() !== deferred}
          loading={busy}
          onPress={async () => {
            if (!q.data) return
            setBusy(true)
            try {
              await printAllocations(q.data, rows, search.trim())
            } catch (error) {
              toast(error instanceof Error ? error.message : "Could not print", "error")
            } finally {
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
              {rows.length} item/rig lines · Totals:{" "}
              {Object.entries(allocationTotals(rows))
                .map(([unit, n]) => `${n} ${unit}`)
                .join(" · ") || "None"}
            </Body>
            {desktop ? <RecordTable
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
                  label: "Rig",
                  width: 100,
                  render: (row) => <Body style={{ fontSize: 12 }}>{rigLabel(row.rig_number)}</Body>,
                },
                {
                  label: "Warehouse",
                  width: 110,
                  render: (row) => <Body style={{ fontSize: 12 }}>{row.warehouse_id}</Body>,
                },
                {
                  label: "Quantity",
                  width: 100,
                  render: (row) => (
                    <Body style={{ fontSize: 12 }}>
                      {row.quantity} {row.unit}
                    </Body>
                  ),
                },
                {
                  label: "Basis",
                  width: 130,
                  render: (row) => <Body style={{ fontSize: 12 }}>{row.basis}</Body>,
                },
              ]}
            /> : rows.map(row => <Card key={row.id} style={{padding: 10, gap: 4}}>
              <Body style={{fontSize: 13, fontWeight: "700"}}>{row.name}</Body>
              <Body style={{fontSize: 11}}>{row.code}{row.serial ? ` · ${row.serial}` : ""}</Body>
              <Row><Body style={{fontSize: 13}}>{rigLabel(row.rig_number)}</Body><Body style={{fontSize: 13, fontWeight: "700"}}>{row.quantity} {row.unit}</Body></Row>
              <Body style={{fontSize: 11}}>{row.warehouse_id} · {row.basis}</Body>
            </Card>)}
            {!rows.length && <Body>No matching current allocations.</Body>}
            <Body style={{ fontSize: 11 }}>{q.data?.basis}</Body>
          </>
        )}
      </ScrollView>
    </View>
  )
}
