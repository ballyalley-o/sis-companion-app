import { Platform } from "react-native"
import { File, Paths } from "expo-file-system"
import * as DocumentPicker from "expo-document-picker"
import * as Sharing from "expo-sharing"
import { equipmentCsvResponse } from "lib/api"

export type RegistryCsvSource = { csv_text: string; filename: string }
export type RegistryCsvPreview = {
  preview_hash: string
  create_count: number
  skip_count: number
  attachment_note: string
  items: { row: number; code: string; name: string; warehouse_id: string; asset_status: string; action: "create" | "skip" }[]
  errors: { row: number; kit_id?: string; message: string }[]
}
export type RegistryCsvResult = { created: string[]; skipped: string[]; failed: { kit_id: string; message: string }[]; complete: boolean }

export async function pickRegistryCsv(): Promise<RegistryCsvSource | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ["text/csv", "text/comma-separated-values", "application/csv", "application/vnd.ms-excel", "text/plain"], copyToCacheDirectory: true, multiple: false })
  if (result.canceled) return null
  const asset = result.assets[0]
  if (!asset || !asset.name.toLowerCase().endsWith(".csv")) throw new Error("Choose an equipment .csv export file")
  if (asset.size && asset.size > 2000000) throw new Error("Choose a CSV smaller than 2 MB")
  const text = Platform.OS === "web"
    ? asset.file ? await asset.file.text() : await (await fetch(asset.uri)).text()
    : await new File(asset.uri).text()
  if (text.length > 2000000) throw new Error("Choose a CSV smaller than 2 MB")
  return { csv_text: text, filename: asset.name }
}

export async function exportRegistryCsv(warehouse?: string, view: "registry" | "loan" | "handover" = "registry") {
  const response = await equipmentCsvResponse(warehouse, view)
  const name = `SIS Equipment ${view === "registry" ? "Registry" : view === "loan" ? "Loan Tracker" : "Handover Log"}${warehouse ? ` ${warehouse}` : ""}.csv`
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
  if (!await Sharing.isAvailableAsync()) throw new Error("File sharing is unavailable. Export CSV from the web app instead.")
  const file = new File(Paths.cache, name)
  try {
    file.write(new Uint8Array(await response.arrayBuffer()))
    await Sharing.shareAsync(file.uri, { mimeType: "text/csv", UTI: "public.comma-separated-values-text", dialogTitle: "Save Equipment Registry CSV" })
  } finally {
    if (file.exists) file.delete()
  }
}
