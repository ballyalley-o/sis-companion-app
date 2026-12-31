import { useAuth } from "state/auth"
import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { Body, Button, H3, Sheet, useToast } from "component/ui"

export function DeleteCatalogue({
  kind,
  id,
  name,
  onDeleted,
}: {
  kind: "product" | "equipment"
  id: string
  name: string
  onDeleted: () => void
}) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const query = useQueryClient()
  const toast = useToast()
  if (user?.role !== "admin") return null
  return (
    <>
      <Button
        testID={`delete-${kind}-open`}
        title={`Archive ${kind}`}
        icon="archive-outline"
        variant="danger"
        onPress={() => setOpen(true)}
      />
      <Sheet
        testID={`delete-${kind}-confirmation`}
        visible={open}
        onClose={() => {
          if (!busy) setOpen(false)
        }}
      >
        <H3>Archive {name}?</H3>
        <Body>
          This removes the {kind} from the active catalogue. Historical transactions and audit
          records remain.{" "}
          {kind === "product"
            ? "Remaining stock must be zero and open requests/trip allocations must be resolved first."
            : "Any active equipment loan must be returned first."}
        </Body>
        <Button
          testID={`delete-${kind}-confirm`}
          title="Confirm archive"
          variant="danger"
          loading={busy}
          onPress={async () => {
            setBusy(true)
            try {
              await api(`/${kind === "product" ? "products" : "equipment"}/${id}`, {
                method: "DELETE",
                ...(kind === "product" ? { body: { confirm: true } } : {}),
              })
              await query.invalidateQueries()
              setOpen(false)
              onDeleted()
              toast("Archived in Settings")
            } catch (error) {
              toast(error instanceof Error ? error.message : "Could not archive", "error")
            } finally {
              setBusy(false)
            }
          }}
        />
        <Button title="Keep it" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
      </Sheet>
    </>
  )
}
