import { useState } from "react"
import { View } from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { fmtDate } from "lib/hook"
import { Body, Button, Card, Field, H3, Label, useToast } from "component/ui"
import { spacing } from "design/theme"
export function ProductFamilyEditor({ id, name }: { id: string; name: string }) {
  const [value, setValue] = useState(name),
    [baseline, setBaseline] = useState(name),
    [saved, setSaved] = useState("")
  const [busy, setBusy] = useState(false)
  const query = useQueryClient(),
    toast = useToast()
  const dirty = value.trim() !== baseline
  async function save() {
    if (!dirty || !value.trim() || busy) return
    setBusy(true)
    try {
      const result = await api<{ updated_at: string }>(`/products/${id}/family`, {
        method: "PATCH",
        body: { name: value.trim() },
      })
      setBaseline(value.trim())
      setSaved(result.updated_at)
      await query.invalidateQueries()
      toast("Product family updated")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save family", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card style={{ gap: spacing.md }}>
      <H3>Root product / family</H3>
      <Body>Applies the name to every variant in this family.</Body>
      <Field
        testID="product-root-name"
        label="Root product name"
        value={value}
        onChangeText={setValue}
        maxLength={110}
      />
      <View style={{ gap: spacing.sm }}>
        <Button
          testID="product-root-save"
          title="Save root product"
          disabled={!dirty || !value.trim()}
          loading={busy}
          onPress={save}
        />
        {saved && !dirty ? <Label>Just updated · {fmtDate(saved)}</Label> : null}
      </View>
    </Card>
  )
}
