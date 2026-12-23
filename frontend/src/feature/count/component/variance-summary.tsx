import { useState } from "react"
import { View, useWindowDimensions } from "react-native"
import {
  Body,
  Button,
  ChipRow,
  ErrorState,
  Field,
  H3,
  Label,
  Loading,
  Row,
  Sheet,
  useToast,
} from "component/ui"
import { useApi, fmtDate } from "lib/hook"
import { RecordTable } from "feature/equipment/component/record-table"
import { sortRows, type Sort } from "component/table/sort"
import type { CountRecord } from "feature/count/model/report"
import {
  varianceRows,
  varianceSummary,
  varianceValue,
  varianceBasis,
  type VarianceScope,
} from "feature/count/model/variance"
import { exportVariance } from "feature/count/service/export-variance"
import { printVariance } from "feature/count/service/print-variance"
export function VarianceSummary({
  countId,
  count,
  disabled = false,
  onClose,
}: {
  countId: string
  count?: CountRecord
  disabled?: boolean
  onClose: () => void
}) {
  const query = useApi<CountRecord>(
    count ? null : `/counts/${encodeURIComponent(countId)}`,
  )
  const record = count || query.data
  return (
    <Sheet
      visible
      onClose={onClose}
      maxWidth={1320}
      testID="variance-summary-sheet"
    >
      <H3>Stocktake variance summary</H3>
      {record ? (
        <SummaryTable
          count={record}
          disabled={disabled}
          refreshing={!count && query.isFetching}
        />
      ) : query.isError ? (
        <ErrorState message={query.error.message} onRetry={query.refetch} />
      ) : (
        <Loading />
      )}
      <Button title="Close summary" variant="ghost" onPress={onClose} />
    </Sheet>
  )
}
function SummaryTable({
  count,
  disabled,
  refreshing,
}: {
  count: CountRecord
  disabled: boolean
  refreshing: boolean
}) {
  const [scope, setScope] = useState<VarianceScope>("all"),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState<Sort>({ key: "name", direction: "asc" }),
    [busy, setBusy] = useState(false)
  const { height } = useWindowDimensions(),
    toast = useToast()
  const options = { scope, search },
    summary = varianceSummary(count)
  const rows = sortRows(varianceRows(count, options), sort, (row, key) => {
    const value = row[key as keyof typeof row]
    return typeof value === "boolean" ? Number(value) : value
  })
  const run = async (action: () => Promise<void>) => {
    if (busy || disabled || refreshing) return
    setBusy(true)
    try {
      await action()
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "Could not export report",
        "error",
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={{ gap: 12 }}>
      <Label>
        {count.number} · {count.name} · {count.warehouse_id}
      </Label>
      <Body>
        {count.status === "completed"
          ? "Completed count"
          : "IN PROGRESS — not a final posted report"}
      </Body>
      <Label>
        Created {fmtDate(count.created_at)} ·{" "}
        {count.completed_at
          ? `Completed ${fmtDate(count.completed_at)}`
          : "Not completed"}
      </Label>
      <Body>
        {summary.counted}/{summary.total} rows counted · {summary.shortages}{" "}
        shortage · {summary.overages} overage · {summary.matched} matched ·{" "}
        {summary.pending} uncounted
      </Body>
      <Body style={{ fontSize: 12 }}>{varianceBasis}</Body>
      {disabled && (
        <Body>
          Save your changed count items before downloading or printing. This
          table shows saved quantities.
        </Body>
      )}
      <ChipRow
        value={scope}
        onChange={(value) => setScope(value as VarianceScope)}
        options={[
          { value: "all", label: "All rows" },
          { value: "variance", label: "Variances only" },
        ]}
        testIDPrefix="variance-scope"
      />
      <Field
        testID="variance-search"
        placeholder="Search product, SKU, bin or notes"
        value={search}
        onChangeText={setSearch}
      />
      <Row style={{ flexWrap: "wrap" }}>
        <Button
          testID="variance-download-csv"
          title="Download CSV"
          icon="download"
          compact
          variant="secondary"
          disabled={disabled || refreshing || busy}
          onPress={() => void run(() => exportVariance(count, rows, options))}
        />
        <Button
          testID="variance-print-pdf"
          title="Print / download PDF"
          icon="printer-outline"
          compact
          variant="secondary"
          disabled={disabled || refreshing || busy}
          onPress={() => void run(() => printVariance(count, rows, options))}
        />
      </Row>
      <Label>
        {rows.length} rows shown · downloads follow this filter and sort
      </Label>
      <RecordTable
        label="Stocktake variance summary"
        maxHeight={Math.max(200, height * 0.42)}
        rows={rows}
        rowKey={(row) => row.id}
        sort={sort}
        onSort={setSort}
        columns={[
          {
            label: "Product / SKU",
            sortKey: "name",
            width: 220,
            render: (row) => (
              <View>
                <Body style={{ fontWeight: "700", fontSize: 13 }}>
                  {row.name}
                </Body>
                <Label>{row.sku}</Label>
              </View>
            ),
          },
          {
            label: "Bin",
            sortKey: "bin",
            width: 140,
            render: (row) => <Body style={{ fontSize: 13 }}>{row.bin}</Body>,
          },
          {
            label: "Expected",
            sortKey: "expected",
            width: 90,
            render: (row) => <Body>{row.expected}</Body>,
          },
          {
            label: "Counted",
            sortKey: "counted",
            width: 100,
            render: (row) => (
              <Body>{row.counted === null ? "Uncounted" : row.counted}</Body>
            ),
          },
          {
            label: "Variance",
            sortKey: "variance",
            width: 100,
            render: (row) => <Body>{varianceValue(row.variance)}</Body>,
          },
          {
            label: "Result",
            sortKey: "status",
            width: 130,
            render: (row) => (
              <Body style={{ fontSize: 13 }}>
                {row.status}
                {row.found ? " · Found item" : ""}
              </Body>
            ),
          },
          {
            label: "Notes / counted by",
            width: 260,
            render: (row) => (
              <View>
                <Body style={{ fontSize: 13 }}>{row.note || "—"}</Body>
                {!!row.countedBy && (
                  <Label>
                    {row.countedBy} · {fmtDate(row.countedAt)}
                  </Label>
                )}
              </View>
            ),
          },
        ]}
      />
      {!rows.length && <Body>No saved rows match this view.</Body>}
    </View>
  )
}
