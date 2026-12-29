import { QuickSignOut } from "feature/equipment/component/quick-signout"
import { warehouseIds, warehouseLabel } from "config/warehouse"
import { DateField } from "component/date-field"
import { useState } from "react"
import { View } from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import {
  Body,
  Button,
  Card,
  ChipRow,
  ErrorState,
  Field,
  H3,
  Label,
  Sheet,
  useToast,
} from "component/ui"
import { RigPicker, type RequestRig } from "feature/request/component/rig-picker"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { isStaff, useAuth } from "state/auth"
import { spacing } from "design/theme"

type Allocation = {
  kind: string
  label: string
  rig_id?: string
  group?: string
  tenure: string
  until?: string | null
}
type Event = {
  at: string
  by: string
  reason: string
  before?: Allocation | null
  after: Allocation
}
type Props = {
  targetRig?: string
  asset: {
    id: string
    status?: string
    asset_status?: string
    current_loan_id?: string
    allocation?: Allocation
    allocation_version?: number
    allocation_history?: Event[]
  }
}
export function EquipmentAllocation({ asset, targetRig }: Props) {
  const { user } = useAuth()
  const query = useQueryClient()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [suggested, setSuggested] = useState(false)
  const [saved, setSaved] = useState<Props["asset"] | null>(null)
  const [kind, setKind] = useState("rig")
  const [rig, setRig] = useState("")
  const [group, setGroup] = useState("QLD")
  const [tenure, setTenure] = useState("permanent")
  const [until, setUntil] = useState("")
  const [reason, setReason] = useState("")
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const rigs = useApi<RequestRig[]>(open ? "/rig-accounts" : null)
  const groups = useApi<{ groups: string[] }>(open ? "/equipment-allocation/options" : null)
  const start = () => {
    setKind(targetRig ? "rig" : asset.allocation?.kind || "rig")
    setRig(targetRig || asset.allocation?.rig_id || "")
    setGroup(asset.allocation?.group || "QLD")
    setTenure(asset.allocation?.tenure || "permanent")
    setUntil(asset.allocation?.until || "")
    setVersion(asset.allocation_version || 0)
    setReason("")
    setOpen(true)
  }
  const save = async () => {
    if (busy) return
    setBusy(true)
    try {
      const result = await api<{ allocation: Allocation; allocation_version: number }>(
        `/equipment/${asset.id}/allocation`,
        {
          method: "PUT",
          body: {
            kind,
            rig_id: kind === "rig" ? rig : null,
            group: kind === "group" || kind === "state" ? group : "",
            tenure,
            until: tenure === "temporary" && until ? until : null,
            reason,
            expected_version: version,
          },
        },
      )
      await query.invalidateQueries()
      setOpen(false)
      setSaved({ ...asset, ...result })
      setSuggested(kind === "rig" && tenure === "permanent")
      toast("Equipment allocation updated")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not allocate equipment", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card style={{ gap: spacing.md }} testID="equipment-allocation">
      <H3>Ownership & transfer</H3>
      {!!asset.allocation?.until && <Label>Until {asset.allocation.until}</Label>}
      <Body>
        Allocation records the rig, state or group responsible for this asset. Storage and sign-out
        loans are recorded separately. Temporary allocations stay active until transferred or
        cleared.
      </Body>
      {isStaff(user) && <Button title="Allocate / transfer" variant="secondary" onPress={start} />}
      <QuickSignOut
        asset={
          saved && (asset.allocation_version || 0) < (saved.allocation_version || 0)
            ? {
                ...asset,
                allocation: saved.allocation,
                allocation_version: saved.allocation_version,
              }
            : asset
        }
        suggested={suggested}
        onDismiss={() => setSuggested(false)}
      />
      {(asset.allocation_history || [])
        .slice(-5)
        .reverse()
        .map((event, index) => (
          <View key={`${event.at}-${index}`} style={{ gap: 4 }}>
            <Body>
              {event.before?.label || "Unassigned"} → {event.after.label}
            </Body>
            <Label>
              {event.at.slice(0, 10)} · {event.by}
            </Label>
            <Body>{event.reason}</Body>
          </View>
        ))}
      <Sheet
        visible={open}
        onClose={() => {
          if (!busy) setOpen(false)
        }}
      >
        <H3>Allocate / transfer equipment</H3>
        <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
        <ChipRow
          testIDPrefix="allocation-kind"
          value={kind}
          onChange={(value) => {
            setKind(value)
            setGroup("QLD")
          }}
          options={[
            { value: "rig", label: "Rig owned" },
            { value: "state", label: "State owned" },
            { value: "group", label: "Group" },
            { value: "unassigned", label: "Unassigned" },
          ]}
        />
        {kind === "rig" &&
          (rigs.isError ? (
            <ErrorState message={rigs.error.message} onRetry={rigs.refetch} />
          ) : (
            <RigPicker rigs={rigs.data || []} value={rig} onChange={setRig} />
          ))}
        {kind === "state" && (
          <ChipRow
            testIDPrefix="allocation-group"
            value={group}
            onChange={setGroup}
            options={warehouseIds.map((value) => ({ value, label: warehouseLabel(value) }))}
          />
        )}
        {kind === "group" &&
          (groups.isError ? (
            <ErrorState message={groups.error.message} onRetry={groups.refetch} />
          ) : (
            <ChipRow
              testIDPrefix="allocation-group"
              value={group}
              onChange={setGroup}
              options={(groups.data?.groups || []).map((value) => ({
                value,
                label: warehouseLabel(value),
              }))}
            />
          ))}
        <ChipRow
          testIDPrefix="allocation-tenure"
          value={tenure}
          onChange={setTenure}
          options={[
            { value: "permanent", label: "Permanent" },
            { value: "temporary", label: "Temporary" },
          ]}
        />
        {tenure === "temporary" && (
          <DateField
            label="Until (optional, YYYY-MM-DD)"
            value={until}
            onChangeText={setUntil}
            maxLength={10}
          />
        )}
        <Field
          label="Allocation / transfer reason"
          value={reason}
          onChangeText={setReason}
          maxLength={500}
          multiline
        />
        <Button
          title="Save allocation"
          loading={busy}
          disabled={
            reason.trim().length < 3 ||
            (kind === "rig" && !rig) ||
            rigs.isLoading ||
            groups.isLoading
          }
          onPress={save}
        />
      </Sheet>
    </Card>
  )
}
