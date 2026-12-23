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
  const url = URL.createObjectURL(
    new Blob([varianceCsv(count, rows, options)], {
      type: "text/csv;charset=utf-8",
    }),
  )
  const link = document.createElement("a")
  link.href = url
  link.download = varianceFilename(count, "csv")
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
