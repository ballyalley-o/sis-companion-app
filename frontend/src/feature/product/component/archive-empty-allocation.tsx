import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { api, uid } from "lib/api"
import { Body, Button, Field, H3, Sheet, useToast } from "component/ui"
export type EmptyAllocation = {
  product_id: string
  warehouse_id: string
  bin_id: string
  bin_code: string
}
export function ArchiveEmptyAllocation({
  allocation,
  onClose,
}: {
  allocation: EmptyAllocation | null
  onClose: () => void
}) {
  const query = useQueryClient(),
    toast = useToast()
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState("Empty allocation after stock transfer")
  const [reference] = useState(uid)
  const archive = async () => {
    if (!allocation || busy || reason.trim().length < 3) return
    setBusy(true)
    try {
      await api(`/products/${allocation.product_id}/stock`, {
        method: "DELETE",
        body: {
          warehouse_id: allocation.warehouse_id,
          bin_id: allocation.bin_id,
          expected_quantity: 0,
          reason: reason.trim(),
          client_ref: reference,
        },
      })
      await query.invalidateQueries()
      onClose()
      toast("Empty product allocation archived · bin remains available")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not archive allocation", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet
      testID="archive-empty-allocation"
      visible={!!allocation}
      onClose={() => {
        if (!busy) onClose()
      }}
    >
      <H3>Archive this empty product allocation?</H3>
      <Body>
        {allocation?.warehouse_id} · {allocation?.bin_code} now has zero stock for this product.
        Archive its allocation, or keep it for future stock. The physical bin and other products
        remain available.
      </Body>
      <Field
        testID="archive-allocation-reason"
        label="Reason"
        value={reason}
        onChangeText={setReason}
        editable={!busy}
        maxLength={500}
      />
      <Button
        testID="archive-allocation-confirm"
        title="Archive product allocation"
        loading={busy}
        disabled={reason.trim().length < 3}
        onPress={() => {
          void archive()
        }}
      />
      <Button
        testID="archive-allocation-keep"
        title="Keep allocation"
        variant="ghost"
        disabled={busy}
        onPress={onClose}
      />
    </Sheet>
  )
}
