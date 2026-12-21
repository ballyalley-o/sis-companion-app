import { useState } from "react"
import { View } from "react-native"
import { Body, Button, ErrorState, H3, Label, Loading, Row } from "component/ui"
import { useApi, fmtDate } from "lib/hook"
import { holdingRows, type ToolHoldings } from "feature/tool/model/holdings"
import { printHoldings } from "feature/tool/service/print-holdings"
export function HoldingDetails({ id, warehouse }: { id: string; warehouse: string }) {
  const q = useApi<ToolHoldings>(
    `/tools/${encodeURIComponent(id)}/holdings?warehouse_id=${encodeURIComponent(warehouse)}`,
  )
  const [printing, setPrinting] = useState(false)
  const [error, setError] = useState("")
  if (q.isLoading) return <Loading />
  if (q.isError) return <ErrorState message={q.error.message} onRetry={q.refetch} />
  const data = q.data
  if (!data) return null
  return (
    <View style={{ gap: 10 }}>
      <H3>{data.name}</H3>
      <Label>
        {data.code} · {warehouse}
      </Label>
      {!data.recorded ? (
        <Body>Quantity not recorded.</Body>
      ) : (
        <>
          {holdingRows(data).map((row) => (
            <Row key={row.key} style={{ justifyContent: "space-between", gap: 12 }}>
              <Body style={{ flex: 1, fontSize: 13 }}>{row.label}</Body>
              <Body style={{ fontSize: 13, fontWeight: "700" }}>
                {row.quantity} {data.unit}
              </Body>
            </Row>
          ))}
          {!data.rig_quantity && (
            <Body style={{ fontSize: 12 }}>No quantities currently held by rigs.</Body>
          )}
          <Row style={{ justifyContent: "space-between" }}>
            <Body style={{ fontWeight: "700" }}>Total owned</Body>
            <Body style={{ fontWeight: "700" }}>
              {data.total_quantity} {data.unit}
            </Body>
          </Row>
        </>
      )}
      <Body style={{ fontSize: 11 }}>
        {q.isFetching ? "Refreshing holdings…" : `Recorded ${fmtDate(data.recorded_at)}`}
      </Body>
      <Button
        testID="tool-holdings-print"
        title="Print breakdown"
        compact
        icon="printer"
        variant="secondary"
        disabled={!data.recorded || q.isFetching || printing}
        loading={printing}
        onPress={async () => {
          setPrinting(true)
          setError("")
          try {
            await printHoldings(data)
          } catch (error) {
            setError(error instanceof Error ? error.message : "Could not open print preview")
          } finally {
            setPrinting(false)
          }
        }}
      />
      {!!error && <Body>{error}</Body>}
    </View>
  )
}
