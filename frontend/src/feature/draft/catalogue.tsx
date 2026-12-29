import { useEffect, useState } from "react"
import { View } from "react-native"
import { Body, Button, Label, Row, useToast } from "component/ui"
import { spacing } from "design/theme"
import { uid } from "lib/api"
import { useAuth } from "state/auth"
import { storage } from "util/storage"

type Entry<T> = { id: string; title: string; value: T; note?: string }
type DraftOption = { id: string; title: string; note?: string }

export function useCatalogueDraft<T>(kind: "equipment" | "tool" | "consumable", warehouse: string) {
  const { user } = useAuth()
  const key = user ? `catalogue-draft:${user.id}:${warehouse}:${kind}` : null
  const [state, setState] = useState<{ key: string; entries: Entry<T>[]; imported: string[] } | null>(null)
  const [selection, setSelection] = useState<{ key: string; id: string } | null>(null)
  const [writing, setWriting] = useState(false)
  const toast = useToast()

  useEffect(() => {
    let active = true
    if (key) void storage.getItem<string>(key, "").then(raw => {
      if (!active) return
      try {
        const parsed = raw ? JSON.parse(raw) : null
        const entries = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.entries) ? parsed.entries :
          parsed ? [{ id: uid(), title: "Previous draft", value: parsed }] : []
        setState({ key, entries, imported: parsed?.imported ?? [] })
      } catch {
        toast("The saved drafts could not be read", "error")
      }
    })
    return () => { active = false }
  }, [key])

  const entries = state?.key === key ? state?.entries ?? [] : []
  const imported = state?.key === key ? state?.imported ?? [] : []
  const selected = selection?.key === key ? selection?.id : undefined
  const current = entries.find(entry => entry.id === selected)
  const ready = !!key && state?.key === key
  const persist = async (next: Entry<T>[], nextImported = imported) => {
    if (!key || !ready || writing) return false
    setWriting(true)
    try {
      const raw = JSON.stringify({ entries: next, imported: nextImported })
      await storage.setItem(key, raw)
      if (await storage.getItem<string>(key, "") !== raw) {
        toast("Drafts could not be saved on this device", "error")
        return false
      }
      setState({ key, entries: next, imported: nextImported })
      return true
    } finally {
      setWriting(false)
    }
  }
  const save = async (value: T, title: string, separate = false) => {
    if (!key) return
    const id = !separate && current ? current.id : uid()
    const entry = { id, title: title.trim() || "Untitled draft", value, note: !separate ? current?.note : undefined }
    if (await persist([entry, ...entries.filter(row => row.id !== id)])) {
      setSelection({ key, id })
      toast("Draft saved")
    }
  }
  const load = (id: string) => {
    const entry = entries.find(row => row.id === id)
    if (!key || !entry) return
    setSelection({ key, id })
    return entry.value
  }
  const clear = () => {
    if (current) void persist(entries.filter(row => row.id !== current.id))
  }
  const addBatch = async (batch: Entry<T>[]) => {
    const existing = new Set([...imported, ...entries.map(row => row.id)])
    const additions = batch.filter(row => !existing.has(row.id))
    if (!additions.length) {
      toast("This stocktake batch was already added")
      return
    }
    if (await persist([...entries, ...additions], [...imported, ...additions.map(row => row.id)]))
      toast("Stocktake drafts added for review")
  }
  return { drafts: entries, current, ready, writing, save, load, clear, addBatch, reset: () => setSelection(null) }
}

export function DraftControls({ drafts = [], current, busy, onSave, onResume, onImport }: {
  drafts?: DraftOption[]
  current?: DraftOption
  busy?: boolean
  onSave: (separate?: boolean) => void
  onResume: (id: string) => void
  onImport?: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  return (
    <View style={{ gap: spacing.sm }}>
      <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
        <Button compact title={current ? "Update draft" : "Save draft"} variant="secondary" disabled={busy} onPress={() => onSave()} />
        {current && <Button compact title="Save as new" variant="ghost" disabled={busy} onPress={() => onSave(true)} />}
        {!!(drafts.length || onImport) && <Button compact title={`Drafts (${drafts.length})`} variant="ghost" onPress={() => setExpanded(!expanded)} />}
      </Row>
      {!!current && <Label>{current.title}{current.note ? ` · ${current.note}` : ""}</Label>}
      {expanded && <>
        {onImport && <Button compact title="Add V71 / R23 drafts" variant="ghost" disabled={busy} onPress={onImport} />}
        {drafts.map(entry => (
          <Row key={entry.id} style={{ justifyContent: "space-between", gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Body>{entry.title}</Body>
              {!!entry.note && <Label>{entry.note}</Label>}
            </View>
            <Button compact title="Open" variant="ghost" disabled={busy} onPress={() => { onResume(entry.id); setExpanded(false) }} />
          </Row>
        ))}
      </>}
    </View>
  )
}
