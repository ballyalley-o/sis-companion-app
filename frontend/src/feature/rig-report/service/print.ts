import * as Print from "expo-print"
import * as Sharing from "expo-sharing"
import { allocationHtml, type AllocationReport, type GroupedAllocation } from "../model/report"
export async function printAllocations(
  report: AllocationReport,
  rows: GroupedAllocation[],
  search: string,
) {
  const html = allocationHtml(report, rows, search)
  const file = await Print.printToFileAsync({ html, width: 842, height: 595 })
  if (await Sharing.isAvailableAsync())
    await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" })
  else await Print.printAsync({ html })
}
