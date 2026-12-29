import { useEffect, useState } from "react"
import { View } from "react-native"
import { Body, Button, Row, useToast } from "component/ui"
import { spacing } from "design/theme"
import { useAuth } from "state/auth"
import { storage } from "util/storage"

export function useCatalogueDraft<T>(kind: "equipment" | "tool" | "consumable", warehouse: string) {
  const { user } = useAuth()
  const key = user ? `catalogue-draft:${user.id}:${warehouse}:${kind}` : null
  const [entry, setEntry] = useState<{ key: string; value: T } | null>(null)
  const toast = useToast()

  useEffect(() => {
    let active = true
    if (key) void storage.getItem<string>(key, "").then(raw => {
      if (!active) return
      try { setEntry(raw ? { key, value: JSON.parse(raw) } : null) }
      catch { toast("The saved draft could not be read", "error") }
    })
    return () => { active = false }
  }, [key])

  const value = entry?.key === key ? entry?.value : undefined
  const save = async (next: T) => {
    if (!key) return
    const raw = JSON.stringify(next)
    await storage.setItem(key, raw)
    if (await storage.getItem<string>(key, "") !== raw) {
      toast("Draft could not be saved on this device", "error")
      return
    }
    setEntry({ key, value: next })
    toast("Draft saved on this device")
  }
  const clear = () => {
    if (!key) return
    setEntry(null)
    void storage.setItem(key, "")
  }
  return { value, save, clear }
}

export function DraftControls({ saved, busy, onSave, onResume }: {
  saved: boolean
  busy?: boolean
  onSave: () => void
  onResume: () => void
}) {
  return (
    <View style={{ gap: spacing.sm }}>
      <Body>Keep one draft per catalogue and warehouse on this device. Review details and quantities before creating the record.</Body>
      <Row style={{ flexWrap: "wrap" }}>
        <Button title={saved ? "Replace saved draft" : "Save draft"} variant="secondary" disabled={busy} onPress={onSave} />
        {saved && <Button title="Load saved draft" variant="ghost" disabled={busy} onPress={onResume} />}
      </Row>
    </View>
  )
}
