import { ownerLabel } from "feature/rig/model/label"
import { View } from "react-native"
import { Body, Label } from "component/ui"
import { useTheme } from "design/theme"

type OwnerAsset = {
  attached_to?: { code: string; rig_number?: string | null }
  optional_for?: string[]
  current_loan?: { driller_name?: string; rig_number?: string } | null
  current_holder?: string
  current_holder_rig?: string
  allocation_label?: string
  allocation?: { label?: string; kind?: string; tenure?: string }
}
export function CurrentOwner({ asset, compact = false }: { asset: OwnerAsset; compact?: boolean }) {
  const { colors } = useTheme()
  const name = ownerLabel(
    asset.allocation?.label || asset.allocation_label || "Unassigned",
    asset.allocation?.kind,
  )
  const parent = asset.attached_to
  const optional = asset.optional_for || []
  const assigned = name !== "Unassigned"
  const relationship = parent ? "Attached to " + parent.code : ""
  const rig = parent?.rig_number || asset.current_loan?.rig_number || asset.current_holder_rig
  const holder = asset.current_loan?.driller_name || asset.current_holder
  const rigName = rig ? ownerLabel(rig, "rig") : ""
  const custody = [holder && ownerLabel(holder) !== rigName ? holder : "", rigName].filter(Boolean).join(" · ")
  return (
    <View
      testID="equipment-current-owner"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: compact ? 6 : 10,
        paddingHorizontal: compact ? 5 : 12,
        paddingVertical: compact ? 2 : 10,
        borderLeftWidth: 3,
        borderLeftColor: assigned || relationship ? colors.info : colors.border,
        backgroundColor: compact ? "transparent" : colors.surfaceTertiary,
        maxWidth: "100%",
        alignSelf: "flex-start",
      }}
    >
      <View style={{ flexShrink: 1, minWidth: 0, gap: 2 }}>
        {!compact && (
          <Label>
            {relationship ? "Equipment link" : asset.allocation?.tenure === "temporary"
              ? "Temporary allocation"
              : "Permanent allocation"}
          </Label>
        )}
        <Body
          style={{
            fontSize: compact ? 13 : 20,
            lineHeight: compact ? 16 : 26,
            fontWeight: "800",
            color: colors.onSurface,
          }}
        >
          {relationship || name}
        </Body>
        <Body style={{ fontSize: compact ? 11 : 13 }}>
          {custody ? "Current holder: " + custody : asset.current_loan ? "Holder not recorded" : parent ? "Unavailable for separate sign-out" : "Not on loan"}
        </Body>
        {!parent && optional.length > 0 && !compact && (
          <Body style={{ fontSize: 13 }}>{`Listed in ${optional.join(", ")} · Not fitted`}</Body>
        )}
        {!!relationship && assigned && (
          <Body style={{ fontSize: compact ? 11 : 13 }}>
            {asset.allocation?.tenure === "temporary" ? "Temporary allocation" : "Permanent allocation"}: {name}
          </Body>
        )}
      </View>
    </View>
  )
}
