import { useRollOption } from "feature/label/roll-option"
import { useState } from "react"
import { Body, Button, ChipRow, H3, Sheet } from "component/ui"
import { printEquipmentLabel, type EquipmentLabel } from "feature/equipment/service/print-label"
import type { AssetLabelSize } from "feature/label/model/asset"

export function EquipmentLabelMenu({
  asset,
  onClose,
}: {
  asset: EquipmentLabel | null
  onClose: () => void
}) {
  const [size, setSize] = useState<AssetLabelSize | "wide">("wide")
  const layout = useRollOption(size, 1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  return (
    <Sheet
      visible={!!asset}
      onClose={() => {
        if (!busy) onClose()
      }}
    >
      <H3>Equipment label</H3>
      <Body>
        {asset?.code} · {asset?.name}
      </Body>
      <ChipRow
        testIDPrefix="equipment-label-size"
        value={size}
        onChange={setSize}
        options={[
          { value: "wide", label: "Wide · 100 × 30 mm" },
          { value: "38x19", label: "Asset · 38 × 19 mm" },
          { value: "50x32", label: "Asset · 50 × 32 mm" },
        ]}
      />
      {layout.controls}
      <Body>
        Asset labels include Kit ID, equipment name, serial number, home base and registration when
        recorded. Use the larger size for long details. Print at actual size; test one label with
        your scanner.
      </Body>
      {!!error && <Body>{error}</Body>}
      <Button
        title="Print selected label"
        disabled={!layout.valid}
        loading={busy}
        onPress={async () => {
          if (!asset || busy || !layout.valid) return
          setBusy(true)
          setError("")
          try {
            await printEquipmentLabel(asset, size, layout.roll)
            layout.remember()
          } catch (error) {
            setError(error instanceof Error ? error.message : "Could not print label")
          } finally {
            setBusy(false)
          }
        }}
      />
      <Button title="Close" variant="ghost" disabled={busy} onPress={onClose} />
    </Sheet>
  )
}
