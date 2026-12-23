import { Switch } from "react-native"
import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Body, Button, Field, H3, Sheet, useToast } from "component/ui"
import { TermEditor } from "component/term-editor"
import { api } from "lib/api"
export function BinEditor({
  bin,
  close,
}: {
  bin: {
    id: string
    code: string
    name?: string
    zone?: string
    description?: string
    nicknames?: string[]
    allow_multiple_storage?: boolean
    metadata_version?: number
  }
  close: () => void
}) {
  const [shared, setShared] = useState(bin.allow_multiple_storage || false)
  const [name, setName] = useState(bin.name || ""),
    [zone, setZone] = useState(bin.zone || ""),
    [description, setDescription] = useState(bin.description || ""),
    [nicknames, setNicknames] = useState(bin.nicknames || []),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false)
  const query = useQueryClient(),
    toast = useToast()
  const save = async () => {
    if (busy || reason.trim().length < 3) return
    setBusy(true)
    try {
      await api(`/bins/${bin.id}/details`, {
        method: "PUT",
        body: {
          allow_multiple_storage: shared,
          name,
          zone,
          description,
          nicknames,
          expected_version: bin.metadata_version || 0,
          reason,
        },
      })
      await query.invalidateQueries()
      toast("Bin details updated")
      close()
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update bin", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet
      visible
      onClose={() => {
        if (!busy) close()
      }}
    >
      <H3>Edit {bin.code}</H3>
      <Body>
        The structural code and location ID stay fixed so labels, contents and history keep their
        links. Use the warehouse layout editor for structural changes.
      </Body>
      <Field
        testID="bin-edit-name"
        label="Label title"
        value={name}
        onChangeText={setName}
        maxLength={120}
      />
      <H3>Storage capacity</H3>
      <Body>{shared ? "Multiple storage records allowed" : "Single storage record only"}</Body>
      <Body>Allow multiple rig storage records in this bin</Body>
      <Switch
        testID="bin-allow-multiple-storage"
        accessibilityLabel="Allow multiple storage"
        value={shared}
        onValueChange={setShared}
        disabled={busy}
      />
      <Body>
        Other bins remain single-storage. Stock, equipment and incoming transfers still block
        storage moves.
      </Body>
      <TermEditor label="Bin nicknames" values={nicknames} onChange={setNicknames} />
      <Field label="Zone" value={zone} onChangeText={setZone} maxLength={120} />
      <Field
        label="Notes"
        value={description}
        onChangeText={setDescription}
        maxLength={1000}
        multiline
      />
      <Field
        testID="bin-edit-reason"
        label="Reason for change"
        value={reason}
        onChangeText={setReason}
        maxLength={500}
      />
      <Button
        testID="bin-edit-save"
        title="Save bin details"
        disabled={reason.trim().length < 3}
        loading={busy}
        onPress={save}
      />
      <Button title="Cancel" variant="ghost" disabled={busy} onPress={close} />
    </Sheet>
  )
}
