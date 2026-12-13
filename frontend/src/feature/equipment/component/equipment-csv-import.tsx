import { useState } from "react"
import { View } from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { pickRegistryCsv, type RegistryCsvPreview, type RegistryCsvResult, type RegistryCsvSource } from "feature/equipment/service/equipment-csv"
import { Body, Button, H3, Label, Sheet, useToast } from "component/ui"
import { spacing } from "design/theme"

export function EquipmentCsvImport({ compact = false }: { compact?: boolean }) {
  const toast = useToast()
  const query = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [source, setSource] = useState<RegistryCsvSource | null>(null)
  const [preview, setPreview] = useState<RegistryCsvPreview | null>(null)
  const [result, setResult] = useState<RegistryCsvResult | null>(null)
  const choose = async () => {
    if (busy) return
    setBusy(true)
    try {
      const file = await pickRegistryCsv()
      if (!file) return
      const plan = await api<RegistryCsvPreview>("/equipment-csv/preview", { method: "POST", body: file })
      setSource(file)
      setPreview(plan)
      setResult(null)
    } catch (error) { toast(error instanceof Error ? error.message : "Could not read CSV", "error") }
    finally { setBusy(false) }
  }
  const commit = async () => {
    if (busy || !source || !preview || preview.errors.length) return
    setBusy(true)
    try {
      const imported = await api<RegistryCsvResult>("/equipment-csv/import", { method: "POST", body: { ...source, preview_hash: preview.preview_hash } })
      setResult(imported)
      await query.invalidateQueries()
      toast(`${imported.created.length} equipment added, ${imported.skipped.length} existing kits skipped`, imported.complete ? "success" : "error")
    } catch (error) { toast(error instanceof Error ? error.message : "Import failed. Preview the file again before retrying.", "error") }
    finally { setBusy(false) }
  }
  return <>
    <Button title="Import CSV" style={compact ? { minHeight: 40, paddingVertical: 6, paddingHorizontal: 12 } : undefined} icon="upload" variant="secondary" loading={busy} onPress={choose} />
    <Sheet visible={Boolean(preview)} onClose={() => { if (!busy) { setPreview(null); setSource(null); setResult(null) } }}>
      <View style={{ gap: spacing.lg }}>
        <H3>{result ? "CSV import result" : "Preview equipment import"}</H3>
        <Label>{source?.filename}</Label>
        {result ? <>
          <Body>{result.created.length} added · {result.skipped.length} existing kits skipped</Body>
          {!!result.created.length && <Body>Added: {result.created.join(", ")}</Body>}
          {result.failed.map(row => <Body key={row.kit_id}>{row.kit_id}: {row.message}</Body>)}
          {!result.complete && <Body>Some rows were not processed. Choose the same CSV again to add the remaining kits; existing kits will be skipped.</Body>}
        </> : preview && <>
          <Body>{preview.create_count} new kits · {preview.skip_count} existing kits skipped · {preview.errors.length} errors</Body>
          <Body>Existing equipment, loans, history and photos are never overwritten. Active/Inactive is the equipment status, separate from loan availability.</Body>
          <Body>{preview.attachment_note}</Body>
          {preview.errors.slice(0, 30).map((row, index) => <Body key={`${row.row}-${index}`}>Row {row.row}{row.kit_id ? ` · ${row.kit_id}` : ""}: {row.message}</Body>)}
          {preview.errors.length > 30 && <Body>Showing the first 30 errors. Fix the CSV and preview it again.</Body>}
          {preview.items.slice(0, 30).map(row => <View key={`${row.row}-${row.code}`} style={{ gap: spacing.sm }}><Label>{row.action === "create" ? "Add" : "Skip existing"} · {row.code} · {row.warehouse_id} · {row.asset_status}</Label><Body>{row.name}</Body></View>)}
          {preview.items.length > 30 && <Body>Showing the first 30 rows; all {preview.items.length} valid rows are included in this import.</Body>}
          <Button title={`Import ${preview.create_count} new equipment`} disabled={preview.errors.length > 0 || preview.create_count === 0} loading={busy} onPress={commit} />
        </>}
        <Button title={result ? "Done" : "Cancel"} variant="ghost" disabled={busy} onPress={() => { setPreview(null); setSource(null); setResult(null) }} />
      </View>
    </Sheet>
  </>
}
