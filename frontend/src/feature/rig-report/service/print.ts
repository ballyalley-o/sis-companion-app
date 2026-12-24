import { recordReportAction } from "./activity"
import * as Print from "expo-print"
import * as Sharing from "expo-sharing"
import {
  allocationHtml,
  groupAllocations,
  type AllocationReport,
  type GroupedAllocation,
} from "../model/report"
export async function printAllocations(
  report: AllocationReport,
  rows: GroupedAllocation[],
  search: string,
  save?: () => Promise<AllocationReport>,
) {
  if (save) {
    report = await save()
    rows = groupAllocations(report.rows)
  }
  const html = allocationHtml(report, rows, search)
  const file = await Print.printToFileAsync({ html, width: 842, height: 595 })
  if (await Sharing.isAvailableAsync()) {
    await recordReportAction(report, "share_dialog_requested")
    await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" })
  } else {
    await recordReportAction(report, "print_dialog_requested")
    await Print.printAsync({ html })
  }
}
