import * as Print from "expo-print"
import * as Sharing from "expo-sharing"
import type { CountRecord } from "feature/count/model/report"
import {
  varianceHtml,
  type VarianceRow,
  type VarianceOptions,
} from "feature/count/model/variance"
export async function printVariance(
  count: CountRecord,
  rows: VarianceRow[],
  options: VarianceOptions,
) {
  const html = varianceHtml(count, rows, options)
  const file = await Print.printToFileAsync({ html, width: 842, height: 595 })
  if (await Sharing.isAvailableAsync())
    await Sharing.shareAsync(file.uri, {
      mimeType: "application/pdf",
      UTI: "com.adobe.pdf",
      dialogTitle: "Save stocktake variance summary",
    })
  else await Print.printAsync({ html })
}
