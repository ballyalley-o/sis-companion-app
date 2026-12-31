import { AssetCode } from "component/asset-code"
import { useQueryClient } from "@tanstack/react-query"
import { Body, Button, Card, ChipRow, Field, H3, Label, Sheet, useToast } from "component/ui"
import { warehouseOptions } from "config/warehouse"
import { useRouter } from "expo-router"
import {
  targetPath,
  type ConversionKind as Kind,
  type ConversionTarget as Target,
} from "feature/conversion/model/identity"
import { RigPicker, type RequestRig } from "feature/request/component/rig-picker"
import { api, uid } from "lib/api"
import { useApi } from "lib/hook"
import { useState } from "react"
import { View } from "react-native"
import { useAuth } from "state/auth"
export { targetPath } from "feature/conversion/model/identity"

type Item = { id: string; name: string; code?: string; sku?: string; warehouse_id?: string }
type Preview = {
  id: string
  preview_hash: string
  source: Item
  available_before?: number
  available_after?: number
  targets: Target[]
  quantity: number
  from: string
  to: string
}

function BinChoice({
  warehouse,
  value,
  onChange,
  label,
}: {
  warehouse: string
  value: string
  onChange: (id: string) => void
  label: string
}) {
  const [search, setSearch] = useState("")
  const bins = useApi<{ id: string; code: string; aliases?: string[] }[]>(
    `/bins?warehouse_id=${warehouse}`,
  )
  return (
    <View testID={`conversion-${label.toLowerCase().replace(/\s+/g, "-")}`} style={{ gap: 6 }}>
      <Field
        label={label}
        value={search}
        onChangeText={(text) => {
          setSearch(text)
          onChange("")
        }}
        placeholder="Search bin code or nickname"
      />
      {!value &&
        (bins.data || [])
          .filter((bin) =>
            `${bin.code} ${(bin.aliases || []).join(" ")}`
              .toLowerCase()
              .includes(search.toLowerCase()),
          )
          .slice(0, 5)
          .map((bin) => (
            <Button
              key={bin.id}
              compact
              variant="ghost"
              title={bin.code}
              onPress={() => {
                setSearch(bin.code)
                onChange(bin.id)
              }}
            />
          ))}
      {!!value && <Label>Selected: {search}</Label>}
    </View>
  )
}

export function InventoryConversion({
  kind,
  item,
  warehouse = "QLD",
  onComplete,
  disabled = false,
}: {
  kind: Kind
  item: Item
  warehouse?: string
  onComplete?: () => void
  disabled?: boolean
}) {
  const { user } = useAuth()
  const router = useRouter()
  const query = useQueryClient()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [preview, setPreview] = useState<Preview | null>(null)
  const [result, setResult] = useState<Target[] | null>(null)
  const [reference, setReference] = useState("")
  const [targetKind, setTargetKind] = useState<Kind>(kind === "equipment" ? "stock" : "equipment")
  const [sourceWarehouse, setSourceWarehouse] = useState(item.warehouse_id || warehouse)
  const [targetWarehouse, setTargetWarehouse] = useState(item.warehouse_id || warehouse)
  const [sourcePlace, setSourcePlace] = useState("warehouse")
  const [targetPlace, setTargetPlace] = useState("warehouse")
  const [sourceBin, setSourceBin] = useState("")
  const [targetBin, setTargetBin] = useState("")
  const [sourceRig, setSourceRig] = useState("")
  const [targetRig, setTargetRig] = useState("")
  const [name, setName] = useState(item.name.slice(0, 160))
  const [code, setCode] = useState("")
  const [quantity, setQuantity] = useState("1")
  const [reason, setReason] = useState("")
  const [existing, setExisting] = useState("new")
  const [targetId, setTargetId] = useState("")
  const [targetSearch, setTargetSearch] = useState("")
  const [equipmentType, setEquipmentType] = useState("Plant and equipment")
  const [toolFamily, setToolFamily] = useState("general")
  const rigs = useApi<RequestRig[]>(open ? "/rig-accounts" : null)
  const options = useApi<{ type: string[] }>(
    open && targetKind === "equipment" ? "/equipment-option" : null,
  )
  const candidates = useApi<any>(
    open && existing === "existing"
      ? targetKind === "stock"
        ? `/products?warehouse_id=${targetWarehouse}`
        : `/tools?warehouse_id=${targetWarehouse}`
      : null,
  )
  const rows: any[] = Array.isArray(candidates.data)
    ? candidates.data
    : candidates.data?.items || []
  if (user?.role !== "admin") return null
  const body = {
    source_kind: kind,
    source_id: item.id,
    target_kind: targetKind,
    quantity: kind === "equipment" ? 1 : Number(quantity),
    source_warehouse: sourceWarehouse,
    source_bin_id: kind !== "equipment" && sourcePlace === "warehouse" ? sourceBin : "",
    source_rig_id: kind !== "equipment" && sourcePlace === "rig" ? sourceRig : "",
    target_warehouse: targetWarehouse,
    target_bin_id: targetPlace === "warehouse" ? targetBin : "",
    target_rig_id: targetPlace === "rig" ? targetRig : "",
    target_id: existing === "existing" && targetKind !== "equipment" ? targetId : "",
    name,
    code: existing === "new" ? code : "",
    equipment_type: equipmentType,
    tool_family: toolFamily,
    reason,
    client_ref: reference,
  }
  const valid =
    name.trim() &&
    reason.trim().length >= 3 &&
    Number.isInteger(body.quantity) &&
    body.quantity > 0 &&
    body.quantity <= 50 &&
    (kind === "equipment" || body.source_bin_id || body.source_rig_id) &&
    (body.target_bin_id || body.target_rig_id) &&
    (existing !== "existing" || !!targetId)
  const close = () => {
    if (!busy || result) {
      setOpen(false)
      if (result) onComplete?.()
    }
  }
  return (
    <>
      <Button
        title={
          kind === "equipment"
            ? "Convert to stock / tool"
            : kind === "stock"
            ? "Convert to tool / equipment"
            : "Convert to equipment / stock"
        }
        variant="secondary"
        disabled={disabled}
        onPress={() => {
          setReference(uid())
          setReason("")
          setPreview(null)
          setResult(null)
          setError("")
          setOpen(true)
        }}
      />
      <Sheet visible={open} onClose={close}>
        <H3>Convert {kind}</H3>
        <Body>
          {item.code || item.sku} · {item.name}
        </Body>
        {!!error && <Body>{error}</Body>}
        {result ? (
          <>
            <H3>Conversion recorded</H3>
            <Body>
              Original history is retained and linked.
              {targetKind === "equipment" &&
                " Each equipment unit needs an inspection before issue."}
            </Body>
            {result.map((target) => (
              <Button
                key={target.id}
                title={`Open ${target.code} · ${target.name}`}
                variant="secondary"
                onPress={() => {
                  close()
                  router.push(targetPath(target) as never)
                }}
              />
            ))}
            <Button title="Done" onPress={close} />
          </>
        ) : preview ? (
          <>
            <Card style={{ gap: 8 }}>
              <Label>Review conversion</Label>
              {!!preview.source && (
                <Body>
                  Source: {preview.source.code || preview.source.sku} · {preview.source.name}
                </Body>
              )}
              {preview.available_before !== undefined && (
                <Body>
                  Available at source: {preview.available_before} → {preview.available_after}
                </Body>
              )}
              <Body>
                {preview.quantity} unit(s): {kind} → {targetKind}
              </Body>
              <Body>
                From: {sourceWarehouse} · {preview.from}
              </Body>
              <Body>
                To: {targetWarehouse} · {preview.to}
              </Body>
              {preview.targets.map((target) => (
                <Body key={target.id}>
                  {target.code} · {target.name}
                  {target.serial_number && ` · S/N ${target.serial_number}`}
                </Body>
              ))}
              <Body>{reason}</Body>
              <Body>
                Source quantities decrease and destination quantities increase together. The
                original history remains linked.
              </Body>
            </Card>
            <Button
              title="Confirm conversion"
              loading={busy}
              disabled={busy}
              onPress={async () => {
                if (busy) return
                setBusy(true)
                setError("")
                try {
                  const converted = await api<{ targets: Target[] }>("/inventory-conversion", {
                    method: "POST",
                    body: { ...body, preview_hash: preview.preview_hash, confirm: true },
                  })
                  await query.invalidateQueries()
                  setResult(converted.targets)
                  toast("Conversion recorded with linked history")
                  if (kind === "equipment") {
                    setOpen(false)
                    onComplete?.()
                    router.replace(targetPath(converted.targets[0]) as never)
                  }
                } catch (error) {
                  try {
                    const saved = await api<{ targets: Target[] }>(
                      `/inventory-conversion/${preview.id}`,
                    )
                    await query.invalidateQueries()
                    setResult(saved.targets)
                    toast("Conversion confirmed from saved history")
                    if (kind === "equipment") {
                      setOpen(false)
                      onComplete?.()
                      router.replace(targetPath(saved.targets[0]) as never)
                    }
                  } catch {
                    setError(
                      (error instanceof Error ? error.message : "Could not confirm conversion") +
                        ". Retry this submission or check classification history before starting another conversion.",
                    )
                  }
                } finally {
                  setBusy(false)
                }
              }}
            />
            <Button
              title="Edit conversion"
              variant="ghost"
              disabled={busy}
              onPress={() => setPreview(null)}
            />
          </>
        ) : (
          <>
            <Label>Convert to</Label>
            <ChipRow
              testIDPrefix="conversion-target-kind"
              value={targetKind}
              onChange={(value) => {
                setTargetKind(value as Kind)
                setTargetId("")
                setCode("")
                setExisting("new")
              }}
              options={[
                { value: "stock", label: "Stock" },
                { value: "tool", label: "Tool" },
                { value: "equipment", label: "Equipment" },
              ].filter((option) => option.value !== kind)}
            />
            {kind !== "equipment" && (
              <>
                <Field
                  label={
                    targetKind === "equipment"
                      ? "Quantity to convert · one equipment record per unit"
                      : "Quantity to convert"
                  }
                  value={quantity}
                  onChangeText={setQuantity}
                  keyboardType="number-pad"
                />
                <Label>Source warehouse</Label>
                <ChipRow
                  testIDPrefix="conversion-source-warehouse"
                  value={sourceWarehouse}
                  onChange={(value) => {
                    setSourceWarehouse(value)
                    setSourceBin("")
                    setSourceRig("")
                    setTargetWarehouse(value)
                    setTargetBin("")
                    setTargetRig("")
                  }}
                  options={warehouseOptions}
                />
                <ChipRow
                  testIDPrefix="conversion-source-place"
                  value={sourcePlace}
                  onChange={setSourcePlace}
                  options={[
                    { value: "warehouse", label: "Warehouse stock" },
                    { value: "rig", label: "Held by rig" },
                  ]}
                />
                {sourcePlace === "rig" ? (
                  <RigPicker
                    rigs={(rigs.data || []).filter((rig) => rig.warehouse_id === sourceWarehouse)}
                    value={sourceRig}
                    onChange={setSourceRig}
                  />
                ) : (
                  <BinChoice
                    key={`source-${sourceWarehouse}`}
                    label="Source bin"
                    warehouse={sourceWarehouse}
                    value={sourceBin}
                    onChange={setSourceBin}
                  />
                )}
              </>
            )}
            <Label>Destination warehouse</Label>
            <ChipRow
              testIDPrefix="conversion-target-warehouse"
              value={targetWarehouse}
              onChange={(value) => {
                setTargetWarehouse(value)
                setTargetBin("")
                setTargetRig("")
              }}
              options={warehouseOptions.filter((option) => option.value === sourceWarehouse)}
            />
            <ChipRow
              testIDPrefix="conversion-target-place"
              value={targetPlace}
              onChange={setTargetPlace}
              options={[
                { value: "warehouse", label: "Warehouse / bin" },
                { value: "rig", label: "Allocated to rig" },
              ]}
            />
            {targetPlace === "rig" ? (
              <RigPicker
                rigs={(rigs.data || []).filter((rig) => rig.warehouse_id === targetWarehouse)}
                value={targetRig}
                onChange={setTargetRig}
              />
            ) : (
              <BinChoice
                key={`target-${targetWarehouse}`}
                label="Destination bin"
                warehouse={targetWarehouse}
                value={targetBin}
                onChange={setTargetBin}
              />
            )}
            {targetKind !== "equipment" && (
              <ChipRow
                testIDPrefix="conversion-catalogue"
                value={existing}
                onChange={(value) => {
                  setExisting(value)
                  setTargetId("")
                }}
                options={[
                  { value: "new", label: "New catalogue item" },
                  { value: "existing", label: `Existing ${targetKind} item` },
                ]}
              />
            )}
            {existing === "existing" && targetKind !== "equipment" ? (
              <>
                <Field
                  label="Find destination item"
                  value={targetSearch}
                  onChangeText={(value) => {
                    setTargetSearch(value)
                    setTargetId("")
                  }}
                />
                {rows
                  .filter((row) =>
                    `${row.name} ${row.code || row.sku}`
                      .toLowerCase()
                      .includes(targetSearch.toLowerCase()),
                  )
                  .slice(0, 6)
                  .map((row) => (
                    <Button
                      key={row.id || row.tool_id}
                      variant="ghost"
                      title={`${targetId === (row.id || row.tool_id) ? "✓ " : ""}${row.name} · ${
                        row.code || row.sku
                      }`}
                      onPress={() => {
                        setTargetId(row.id || row.tool_id)
                        setName(row.name.slice(0, 160))
                      }}
                    />
                  ))}
              </>
            ) : (
              <>
                <Field
                  label="Destination name"
                  value={name}
                  onChangeText={setName}
                  maxLength={160}
                />
                {targetKind==="stock"?<Field label="New code / SKU · optional" value={code} onChangeText={setCode} maxLength={80} autoCapitalize="characters"/>:
                  <AssetCode key={targetKind+toolFamily} name={name} family={targetKind==="tool"?toolFamily:undefined} category={equipmentType} value={code} onChangeText={setCode}/>}
                <Body>
                  Leave the code blank to suggest an unused code.
                  {targetKind === "equipment" &&
                    " Each unit receives a separate Kit ID and serial number."}
                </Body>
              </>
            )}
            {targetKind === "equipment" && (
              <>
                <Label>Equipment type</Label>
                <ChipRow
                  testIDPrefix="conversion-equipment-type"
                  value={equipmentType}
                  onChange={setEquipmentType}
                  options={(options.data?.type || ["Plant and equipment"]).map((value) => ({
                    value,
                    label: value,
                  }))}
                />
              </>
            )}
            {targetKind === "tool" && existing === "new" && (
              <ChipRow
                testIDPrefix="conversion-tool-family"
                value={toolFamily}
                onChange={v=>{setToolFamily(v);setCode("")}}
                options={[
                  { value: "general", label: "General" },
                  { value: "sonic", label: "Sonic" },
                  { value: "geotech", label: "Geotech" },
                ]}
              />
            )}
            <Field
              testID="conversion-reason"
              label="Conversion reason"
              value={reason}
              onChangeText={setReason}
              multiline
              maxLength={1000}
            />
            <Button
              title="Review conversion"
              disabled={!valid || busy}
              loading={busy}
              onPress={async () => {
                setBusy(true)
                setError("")
                try {
                  setPreview(
                    await api<Preview>("/inventory-conversion/preview", { method: "POST", body }),
                  )
                } catch (error) {
                  setError(error instanceof Error ? error.message : "Could not review conversion")
                } finally {
                  setBusy(false)
                }
              }}
            />
          </>
        )}
        {!result && <Button title="Cancel" variant="ghost" disabled={busy} onPress={close} />}
      </Sheet>
    </>
  )
}
