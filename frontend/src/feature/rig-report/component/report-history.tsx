import { useRouter } from "expo-router"
import { Body, Button, Card, ErrorState, Loading } from "component/ui"
import { useApi, fmtDate } from "lib/hook"
type Entry = {
  id: string
  kind: string
  generated_at: string
  warehouse_id?: string
  created_by: string
  search: string
  events: { action: string; at: string; by: string }[]
}
const label = (action: string) =>
  ({
    generated: "Generated",
    print_dialog_requested: "Print dialog requested",
    pdf_open_requested: "PDF opened / saved",
    share_dialog_requested: "Share dialog requested",
  })[action] || action
export function AllocationHistory() {
  const q = useApi<Entry[]>("/rig-allocation-report/history"),
    router = useRouter()
  if (q.isLoading) return <Loading />
  if (q.isError) return <ErrorState message={q.error.message} onRetry={q.refetch} />
  return (
    <>
      <Body style={{ fontSize: 12 }}>
        Latest 100 accessible saved allocation reports. Earlier unlogged prints cannot be recovered.
        Print requests do not confirm physical printing.
      </Body>
      <Button
        compact
        variant="ghost"
        title="Refresh history"
        onPress={() => {
          void q.refetch()
        }}
      />
      {!q.data?.length && <Body>No saved allocation reports yet.</Body>}
      {q.data?.map((report) => (
        <Card key={report.id} style={{ padding: 10, gap: 4 }}>
          <Body>
            {report.kind} · {report.warehouse_id || "All accessible warehouses"}
          </Body>
          <Body style={{ fontSize: 12 }}>
            {fmtDate(report.generated_at)} · {report.created_by}
          </Body>
          {!!report.search && <Body style={{ fontSize: 12 }}>Filter: {report.search}</Body>}
          {report.events.map((event, index) => (
            <Body key={index} style={{ fontSize: 11 }}>
              {label(event.action)} · {fmtDate(event.at)} · {event.by}
            </Body>
          ))}
          <Button
            compact
            variant="ghost"
            title="Open saved report"
            onPress={() =>
              router.push({
                pathname: "/rig-allocation-report" as any,
                params: { report_id: report.id },
              })
            }
          />
        </Card>
      ))}
    </>
  )
}
