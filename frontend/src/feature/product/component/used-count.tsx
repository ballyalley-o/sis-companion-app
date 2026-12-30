import { useQueryClient } from "@tanstack/react-query"
import { Body, Button, Field, Row, useToast } from "component/ui"
import { api } from "lib/api"
import { useState } from "react"
import { View } from "react-native"

type Location = {
  bin_id: string
  qty: number
  used_qty: number
  used_review: boolean
  used_revision: number
}

export function UsedCount({
  product,
  location,
  editable,
}: {
  product: string
  location: Location
  editable: boolean
}) {
  const [draft, setDraft] = useState<{ text: string; snapshot: Location } | null>(null)
  const [busy, setBusy] = useState(false)
  const client = useQueryClient()
  const toast = useToast()
  const amount = Number(draft?.text)
  async function save() {
    if (!draft || busy) return
    setBusy(true)
    try {
      await api(`/products/${product}/bin/${location.bin_id}/condition`, {
        method: "PATCH",
        body: {
          expected_qty: draft.snapshot.qty,
          revision: draft.snapshot.used_revision,
          used_qty: amount,
        },
      })
      setDraft(null)
      toast("Bin condition updated")
    } catch (error: any) {
      toast(error.message, "error")
      setDraft(null)
    } finally {
      setBusy(false)
      void client.invalidateQueries()
    }
  }
  if (!location.qty) return null
  return (
    <View style={{ gap: 6 }}>
      {location.used_review ? (
        <Body>Balance changed · recheck used quantity</Body>
      ) : (
        !!location.used_qty && (
          <Body style={{ fontWeight: "700" }}>
            {location.used_qty} of {location.qty} used
          </Body>
        )
      )}
      {editable &&
        (draft ? (
          <>
            <Field
              label={`Used units out of ${draft.snapshot.qty}`}
              value={draft.text}
              keyboardType="decimal-pad"
              onChangeText={(text) => setDraft({ ...draft, text })}
            />
            <Body>Included in the total. Enter 0 to clear the marking.</Body>
            <Row style={{ flexWrap: "wrap" }}>
              <Button
                compact
                variant="secondary"
                title="All used"
                onPress={() => setDraft({ ...draft, text: String(draft.snapshot.qty) })}
              />
              <Button
                compact
                title="Save"
                disabled={busy || !/^\d+(\.\d+)?$/.test(draft.text) || amount > draft.snapshot.qty}
                onPress={save}
              />
              <Button
                compact
                variant="ghost"
                title="Cancel"
                disabled={busy}
                onPress={() => setDraft(null)}
              />
            </Row>
          </>
        ) : (
          <Button
            compact
            variant="secondary"
            title="Set used quantity"
            onPress={() =>
              setDraft({
                text: location.used_qty ? String(location.used_qty) : "",
                snapshot: location,
              })
            }
          />
        ))}
    </View>
  )
}
