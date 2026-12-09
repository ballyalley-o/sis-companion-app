import * as Print from "expo-print"
import * as Sharing from "expo-sharing"
import { CountRecord, countHtml } from "feature/count/model/report"
export async function printCount(count: CountRecord) {
  const file = await Print.printToFileAsync({ html: countHtml(count) })
  if (await Sharing.isAvailableAsync())
    await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" })
  else await Print.printAsync({ html: countHtml(count) })
}
