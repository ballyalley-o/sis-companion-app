import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { Body, Button, H3, Sheet, useToast } from "component/ui"

export function DeleteCatalogue({ kind, id, name, onDeleted }: { kind: "product" | "equipment"; id: string; name: string; onDeleted: () => void }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const query = useQueryClient()
  const toast = useToast()
  return <>
    <Button title={`Delete ${kind}`} icon="delete-outline" variant="danger" onPress={() => setOpen(true)} />
    <Sheet visible={open} onClose={() => { if (!busy) setOpen(false) }}>
      <H3>Delete {name}?</H3>
      <Body>This removes the {kind} from the active catalogue. Historical transactions and audit records remain. {kind === "product" ? "Remaining stock must be zero and open requests/trip allocations must be resolved first." : "Any active equipment loan must be returned first."}</Body>
      <Button title="Confirm delete" variant="danger" loading={busy} onPress={async () => {
        setBusy(true)
        try {
          await api(`/${kind === "product" ? "products" : "equipment"}/${id}`, { method: "DELETE" })
          await query.invalidateQueries()
          setOpen(false)
          onDeleted()
          toast("Removed from catalogue")
        } catch (error) { toast(error instanceof Error ? error.message : "Could not delete", "error") }
        finally { setBusy(false) }
      }} />
      <Button title="Keep it" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
    </Sheet>
  </>
}
