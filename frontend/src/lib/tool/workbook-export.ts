import { Platform } from "react-native"
import { File, Paths } from "expo-file-system"
import * as Sharing from "expo-sharing"
import { workbookResponse, type WorkbookKind } from "lib/api"

export async function exportWorkbook(warehouse?: string, kind: WorkbookKind = "combined") {
  const response = await workbookResponse(warehouse, kind)
  const name = `sis-companion-${kind}-${warehouse || "all"}-${Date.now()}.xlsx`
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(await response.blob())
    const link = document.createElement("a")
    link.href = url
    link.download = name
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return
  }
  if (!await Sharing.isAvailableAsync()) throw new Error("File sharing is unavailable on this device. Export from the web app instead.")
  const file = new File(Paths.cache, name)
  try {
    file.write(new Uint8Array(await response.arrayBuffer()))
    await Sharing.shareAsync(file.uri, { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", UTI: "org.openxmlformats.spreadsheetml.sheet", dialogTitle: "Save SIS workbook" })
  } finally {
    if (file.exists) file.delete()
  }
}
