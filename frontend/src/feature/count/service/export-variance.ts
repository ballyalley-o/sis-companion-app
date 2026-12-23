import { File, Paths } from "expo-file-system"
import * as Sharing from "expo-sharing"
import {
  varianceCsv,
  varianceFilename,
  type VarianceRow,
  type VarianceOptions,
} from "feature/count/model/variance"
import type { CountRecord } from "feature/count/model/report"
export async function exportVariance(
  count: CountRecord,
  rows: VarianceRow[],
  options: VarianceOptions,
) {
  if (!(await Sharing.isAvailableAsync()))
    throw new Error(
      "File sharing is unavailable. Download CSV from the web app instead.",
    )
  const file = new File(Paths.cache, varianceFilename(count, "csv"))
  try {
    file.write(varianceCsv(count, rows, options))
    await Sharing.shareAsync(file.uri, {
      mimeType: "text/csv",
      UTI: "public.comma-separated-values-text",
      dialogTitle: "Save stocktake variance summary",
    })
  } finally {
    if (file.exists) file.delete()
  }
}
