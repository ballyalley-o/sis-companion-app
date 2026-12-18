import * as Print from "expo-print"
import * as Sharing from "expo-sharing"
import { pickHtml, type PickLine, type RequestForm } from "feature/pick-list/model/worksheet"
export async function printPickList(
  warehouse: string,
  lines: PickLine[],
  date: string,
  form: RequestForm = {},
) {
  const html = pickHtml(warehouse, lines, date, form)
  const file = await Print.printToFileAsync({ html, width: 595.28, height: 841.89 })
  if (await Sharing.isAvailableAsync())
    await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" })
  else await Print.printAsync({ html, orientation: Print.Orientation.portrait })
}
