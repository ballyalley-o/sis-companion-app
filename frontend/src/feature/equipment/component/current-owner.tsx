import { ownerLabel } from "feature/rig/model/label"
import { View } from "react-native"
import { Body, Label } from "component/ui"
import { useTheme } from "design/theme"

type OwnerAsset = {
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
  const assigned = name !== "Unassigned"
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
        borderLeftColor: assigned ? colors.info : colors.border,
        backgroundColor: compact ? "transparent" : colors.surfaceTertiary,
        maxWidth: "100%",
        alignSelf: "flex-start",
      }}
    >
      <View style={{ flexShrink: 1, minWidth: 0, gap: 2 }}>
        {!compact && (
          <Label>
            {asset.allocation?.tenure === "temporary"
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
          {name}
        </Body>
        <Body style={{ fontSize: compact ? 11 : 13 }}>
          {(!compact || asset.current_loan || asset.current_holder) && "Current holder: "}
          {asset.current_loan
            ? [
                asset.current_loan.driller_name,
                asset.current_loan.rig_number
                  ? ownerLabel(asset.current_loan.rig_number, "rig")
                  : "",
              ]
                .filter(Boolean)
                .join(" · ") || "Not recorded"
            : asset.current_holder
              ? [asset.current_holder, asset.current_holder_rig].filter(Boolean).join(" · ")
              : "Not on loan"}
        </Body>
        {!compact && asset.allocation?.tenure && (
          <Body style={{ fontSize: 12 }}>
            {asset.allocation.tenure === "temporary"
              ? "Temporary allocation"
              : "Permanent allocation"}
          </Body>
        )}
      </View>
    </View>
  )
}
