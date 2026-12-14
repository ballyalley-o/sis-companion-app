import { ownerLabel } from "feature/rig/model/label"
import { View } from "react-native"
import { Body, Label } from "component/ui"
import { useTheme } from "design/theme"

type OwnerAsset = {
  allocation_label?: string
  allocation?: { label?: string; kind?: string; tenure?: string }
}
export function CurrentOwner({ asset, compact = false }: { asset: OwnerAsset; compact?: boolean }) {
  const { colors } = useTheme()
  const name = ownerLabel(asset.allocation?.label || asset.allocation_label || "Unassigned", asset.allocation?.kind)
  const assigned = name !== "Unassigned"
  return (
    <View
      testID='equipment-current-owner'
      style={{
        flexDirection    : 'row',
        alignItems       : 'center',
        gap              : compact ? 6           : 10,
        paddingHorizontal: compact ? 8           : 12,
        paddingVertical  : compact ? 5           : 10,
        borderLeftWidth  : 3,
        borderLeftColor  : assigned ? colors.info: colors.border,
        backgroundColor  : colors.surfaceTertiary,
        maxWidth         : '100%',
        alignSelf        : 'flex-start',
      }}
    >
      <View style={{ flexShrink: 1, minWidth: 0, gap: 2 }}>
        {!compact && <Label>Current owner</Label>}
        <Body
          style={{
            fontSize: compact ? 13 : 20,
            lineHeight: compact ? 18 : 26,
            fontWeight: '800',
            color: colors.onSurface,
          }}
        >
          {name}
        </Body>
        {!compact && asset.allocation?.tenure && (
          <Body style={{ fontSize: 12 }}>{asset.allocation.tenure === 'temporary' ? 'Temporary allocation' : 'Permanent allocation'}</Body>
        )}
      </View>
    </View>
  )
}
