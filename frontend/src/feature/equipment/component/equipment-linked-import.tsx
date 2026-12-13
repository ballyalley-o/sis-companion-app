import { useState } from "react"
import { View } from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { pickRegistryCsv, type RegistryCsvSource } from "feature/equipment/service/equipment-csv"
import { Body, Button, ChipRow, H3, Label, Sheet, useToast } from "component/ui"
import { spacing } from "design/theme"

type Resolution = "returned" | "keep_tracker"
type Source = { handover_csv: string; tracker_csv: string; resolutions: Record<string, Resolution> }
type Preview = {
  preview_hash: string
  handover_count: number
  tracker_count: number
  errors: { kit_id: string; record_number?: string; message: string }[]
  conflicts: { kit_id: string; record_number: string; tracker_status: string; handover_action: string }[]
}

export function EquipmentLinkedImport({ compact = false }: { compact?: boolean }) {
  const toast = useToast()
  const query = useQueryClient()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [handover, setHandover] = useState<RegistryCsvSource | null>(null)
  const [tracker, setTracker] = useState<RegistryCsvSource | null>(null)
  const [resolutions, setResolutions] = useState<Record<string, Resolution>>({})
  const [preview, setPreview] = useState<Preview | null>(null)
  const [source, setSource] = useState<Source | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const choose = async (kind: "handover" | "tracker") => {
    setBusy(true)
    try {
      const file = await pickRegistryCsv()
      if (!file) return
      if (kind === "handover") setHandover(file)
      else setTracker(file)
      setPreview(null)
      setResult(null)
    } catch (error) { toast(error instanceof Error ? error.message : "Could not read CSV", "error") }
    finally { setBusy(false) }
  }
  const review = async () => {
    if (!handover || !tracker || busy) return
    setBusy(true)
    try {
      const input = { handover_csv: handover.csv_text, tracker_csv: tracker.csv_text, resolutions }
      const plan = await api<Preview>("/equipment-linked-csv/preview", { method: "POST", body: input })
      setSource(input)
      setPreview(plan)
      setResult(null)
    } catch (error) { toast(error instanceof Error ? error.message : "Could not validate linked files", "error") }
    finally { setBusy(false) }
  }
  const commit = async () => {
    if (!source || !preview?.preview_hash || preview.errors.length || busy) return
    setBusy(true)
    try {
      const saved = await api<{ handovers_created: string[]; trackers_updated: string[] }>("/equipment-linked-csv/import", { method: "POST", body: { ...source, preview_hash: preview.preview_hash } })
      await query.invalidateQueries()
      setResult(`${saved.handovers_created.length} handover records added · ${saved.trackers_updated.length} tracker rows updated`)
    } catch (error) { toast(error instanceof Error ? error.message : "Import interrupted. Preview the same files again before retrying.", "error") }
    finally { setBusy(false) }
  }
  return <>
    <Button title="Import linked CSVs" style={compact ? { minHeight: 40, paddingVertical: 6, paddingHorizontal: 12 } : undefined} icon="upload" variant="secondary" onPress={() => setOpen(true)} />
    <Sheet visible={open} onClose={() => { if (!busy) setOpen(false) }}>
      <View style={{ gap: spacing.lg }}>
        <H3>Link handover log and loan tracker</H3>
        <Body>Kit ID must match the Equipment Register. Latest Record no. (RN) must belong to a handover for that same kit. Dates use the Microsoft MM/DD/YYYY export format; blank due dates stay unknown.</Body>
        <Button title={handover ? `Log: ${handover.filename}` : "Choose Handover Log CSV"} variant="secondary" disabled={busy} onPress={() => choose("handover")} />
        <Button title={tracker ? `Tracker: ${tracker.filename}` : "Choose Loan Tracker CSV"} variant="secondary" disabled={busy} onPress={() => choose("tracker")} />
        <Button title="Preview links" loading={busy} disabled={!handover || !tracker} onPress={review} />
        {preview && <>
          <Label>{preview.handover_count} log records · {preview.tracker_count} tracker rows · {preview.errors.length} errors</Label>
          {preview.conflicts.map(conflict => <View key={conflict.kit_id} style={{ gap: spacing.sm }}>
            <Body>{conflict.kit_id}: tracker says {conflict.tracker_status}, but RN {conflict.record_number} says {conflict.handover_action}.</Body>
            <ChipRow testIDPrefix={`linked-resolution-${conflict.kit_id}`} value={resolutions[conflict.kit_id] || ""} options={[{ value: "returned", label: "Confirmed returned" }, { value: "keep_tracker", label: "Keep tracker status" }]} onChange={value => {
              setResolutions(current => ({ ...current, [conflict.kit_id]: value as Resolution }))
              setPreview(current => current ? { ...current, preview_hash: "" } : null)
            }} />
            <Body>After choosing a resolution, select Preview links again. Unchecked return conditions remain Needs inspection.</Body>
          </View>)}
          {preview.errors.slice(0, 30).map((row, index) => <Body key={index}>{row.kit_id}{row.record_number ? ` · RN ${row.record_number}` : ""}: {row.message}</Body>)}
          <Body>Existing history is retained. Confirmed tracking is not converted into a signed collection; missing signatures, photos and original collection times are not invented.</Body>
          {!result && <Button title="Import linked records" loading={busy} disabled={preview.errors.length > 0 || !preview.preview_hash} onPress={commit} />}
        </>}
        {result && <Body>{result}</Body>}
        <Button title={result ? "Done" : "Cancel"} disabled={busy} variant="ghost" onPress={() => setOpen(false)} />
      </View>
    </Sheet>
  </>
}
