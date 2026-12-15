import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { Body, Button, Field, H3, Sheet, useToast } from "component/ui"
export function BinRepair({ warehouse, revision }: { warehouse: string; revision: number }) {
  const [open, setOpen] = useState(false),
    [code, setCode] = useState(""),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false)
  const query = useQueryClient(),
    toast = useToast()
  const restore = async () => {
    if (busy || !code.trim() || reason.trim().length < 3) return
    setBusy(true)
    try {
      await api("/bins/restore-position", {
        method: "POST",
        body: { warehouse_id: warehouse, expected_revision: revision, code, reason, confirm: true },
      })
      await query.invalidateQueries()
      setOpen(false)
      toast("Layout position restored; stock is unchanged")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not restore position", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button
        testID="bin-restore-open"
        title="Restore a layout position"
        icon="restore"
        variant="ghost"
        onPress={() => {
          setCode("")
          setReason("")
          setOpen(true)
        }}
      />
      <Sheet
        visible={open}
        onClose={() => {
          if (!busy) setOpen(false)
        }}
      >
        <H3>Restore missing / inactive bin</H3>
        <Body>
          Only a position in the current published layout can be restored. Existing IDs and contents
          are retained. This does not add a rack, move stock or change the floor plan.
        </Body>
        <Field
          testID="bin-restore-code"
          label="Bin code"
          placeholder="SEC4-L1-B06"
          value={code}
          onChangeText={setCode}
          maxLength={80}
        />
        <Field
          testID="bin-restore-reason"
          label="Reason"
          value={reason}
          onChangeText={setReason}
          maxLength={500}
        />
        <Button
          testID="bin-restore-confirm"
          title="Confirm restore"
          disabled={!code.trim() || reason.trim().length < 3}
          loading={busy}
          onPress={restore}
        />
        <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
      </Sheet>
    </>
  )
}
