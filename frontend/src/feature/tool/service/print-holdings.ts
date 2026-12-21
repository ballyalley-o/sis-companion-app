import * as Print from "expo-print"
import { holdingsHtml, type ToolHoldings } from "feature/tool/model/holdings"
export async function printHoldings(data: ToolHoldings) {
  await Print.printAsync({ html: holdingsHtml(data) })
}
