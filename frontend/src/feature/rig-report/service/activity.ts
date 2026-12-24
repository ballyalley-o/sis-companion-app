import { queryClient } from "state/query-client"
import { api } from "lib/api"
import type { AllocationReport } from "../model/report"
export async function recordReportAction(
  report: AllocationReport,
  action: "print_dialog_requested" | "pdf_open_requested" | "share_dialog_requested",
) {
  if (report.snapshot_id) {
    await api(`/rig-allocation-report/history/${report.snapshot_id}/activity`, {
      method: "POST",
      body: { action },
    })
    void queryClient.invalidateQueries({ queryKey: ["/rig-allocation-report/history"] })
  }
}
