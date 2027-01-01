import { useQueryClient } from "@tanstack/react-query"
import { Body, Button, Card, Field, H3, IconButton, Sheet, useToast } from "component/ui"
import { useRouter } from "expo-router"
import { api, uid } from "lib/api"
import { useState } from "react"
import { PATH } from "route/path"
import { useAuth } from "state/auth"

type Asset = {
  attached_to?: unknown
  id: string
  status?: string
  code?: string
  registry_status?: string
  stock_operation_id?: string
  asset_status?: string
  current_loan_id?: string | null
  allocation_version?: number
  allocation?: { kind: string; tenure?: string; until?: string | null; label?: string; rig_id?: string }
}
export function QuickSignOut({
  asset,
  compact = false,
  suggested = false,
  onDismiss,
}: {
  asset: Asset
  compact?: boolean
  suggested?: boolean
  onDismiss?: () => void
}) {
  const { user } = useAuth()
  const query = useQueryClient()
  const router = useRouter()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const [reference, setReference] = useState("")
  const [busy, setBusy] = useState(false)
  const eligible =
    !asset.attached_to && asset.status === "available" &&
    !asset.current_loan_id &&
    !asset.stock_operation_id &&
    (asset.registry_status || "Available") === "Available" &&
    asset.allocation?.kind === "rig" &&
    ["permanent", "temporary"].includes(asset.allocation.tenure || "permanent") &&
    (asset.asset_status || "Active") === "Active"
  if (!eligible) return null
  const start = () => {
    setReference(uid())
    setReason("")
    setOpen(true)
  }
  return (
    <>
      {suggested && (
        <Card testID="allocation-signout-suggestion" style={{ gap: 8 }}>
          <H3>Record who has the equipment</H3>
          <Body>
            Allocation saved for {asset.allocation?.label}. Allocation records ownership; sign-out
            records custody.
          </Body>
          <Button
            title="Sign out with collector"
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: PATH.EQUIPMENT_ACTION,
                params: { id: asset.id, mode: "checkout" },
              })
            }
          />
          {user?.role === "admin" && <Button title="Quick admin sign-out" onPress={start} />}
          <Button title="Not now" variant="ghost" onPress={() => onDismiss?.()} />
        </Card>
      )}
      {!suggested &&
        user?.role === "admin" &&
        (compact ? (
          <IconButton
            compact
            icon="account-arrow-right"
            label="Quick sign-out to allocated rig"
            onPress={start}
          />
        ) : (
          <Button title="Quick sign-out to allocated rig" variant="secondary" onPress={start} />
        ))}
      {open && (
        <Sheet
          visible={open}
          onClose={() => {
            if (!busy) setOpen(false)
          }}
        >
          <H3>Confirm admin sign-out{asset.code ? " · " + asset.code : ""}</H3>
          <Body>Allocated rig: {asset.allocation?.label}. The rig cannot be changed here.</Body>
          <Body>
            {asset.allocation?.tenure === "temporary" && asset.allocation.until
              ? "Return due by the end of " + asset.allocation.until + " (rig local time)."
              : "Indefinite return date."} No collector signature will be obtained. Equipment condition,
            kit contents and missing items will be recorded as not checked / to be determined. This
            does not issue any product stock.
          </Body>
          <Field
            testID="quick-signout-reason"
            label="Reason for unchecked custody confirmation"
            value={reason}
            onChangeText={setReason}
            editable={!busy}
            maxLength={1000}
            multiline
          />
          <Button
            title="Confirm unchecked sign-out"
            disabled={busy || reason.trim().length < 3}
            loading={busy}
            onPress={async () => {
              if (busy || reason.trim().length < 3) return
              setBusy(true)
              try {
                const result = await api<{ status: string }>(
                  `/equipment/${asset.id}/quick-checkout`,
                  {
                    method: "POST",
                    body: {
                      expected_allocation_version: asset.allocation_version || 0,
                      reason: reason.trim(),
                      confirm_unchecked: true,
                      client_ref: reference,
                    },
                  },
                )
                await query.invalidateQueries()
                setOpen(false)
                onDismiss?.()
                toast(
                  result.status === "out"
                    ? "Signed out to allocated rig · condition not checked"
                    : "The original sign-out was already recorded and returned",
                )
              } catch (error) {
                toast(
                  error instanceof Error
                    ? error.message
                    : "Could not confirm sign-out; retry the same submission",
                  "error",
                )
              } finally {
                setBusy(false)
              }
            }}
          />
          <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
        </Sheet>
      )}
    </>
  )
}
