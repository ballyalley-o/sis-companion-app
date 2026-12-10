import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { Body, Button, Field, Sheet, useToast } from "component/ui"
import { TermEditor } from "component/term-editor"
export function BinNickname({
  bin,
}: {
  bin: { id: string; code: string; name?: string; nicknames?: string[] }
}) {
  const [open, setOpen] = useState(false),
    [name, setName] = useState(""),
    [terms, setTerms] = useState<string[]>([]),
    [busy, setBusy] = useState(false)
  const query = useQueryClient(),
    toast = useToast()
  return (
    <>
      <Button
        title="Edit bin nicknames"
        variant="ghost"
        onPress={() => {
          setName(bin.name || "")
          setTerms(bin.nicknames || [])
          setOpen(true)
        }}
      />
      <Sheet
        visible={open}
        onClose={() => {
          if (!busy) setOpen(false)
        }}
      >
        <Body>{bin.code} · canonical code stays unchanged</Body>
        <Field
          testID="bin-nickname-input"
          label="Bin nickname / display name"
          value={name}
          onChangeText={setName}
          maxLength={120}
        />
        <TermEditor
          label="Other bin nicknames"
          values={terms}
          onChange={setTerms}
          disabled={busy}
        />
        <Button
          testID="bin-nickname-save"
          title="Save nicknames"
          loading={busy}
          disabled={
            busy ||
            (name.trim() === (bin.name || "") &&
              JSON.stringify(terms) === JSON.stringify(bin.nicknames || []))
          }
          onPress={async () => {
            setBusy(true)
            try {
              await api(`/bins/${bin.id}/nickname`, {
                method: "PATCH",
                body: { name: name.trim(), nicknames: terms },
              })
              await query.invalidateQueries()
              setOpen(false)
              toast("Bin nicknames updated")
            } catch (error: any) {
              toast(error.message, "error")
            } finally {
              setBusy(false)
            }
          }}
        />
        <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
      </Sheet>
    </>
  )
}
