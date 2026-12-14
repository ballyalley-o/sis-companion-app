import { View } from "react-native"
import { useRouter } from "expo-router"
import { Body, Button, H3, Label } from "component/ui"
import { spacing } from "design/theme"
import { PATH } from "route/path"
export type AllocatedAsset = {
  id: string
  code: string
  name: string
  serial_number?: string | null
  allocation?: { tenure?: string; until?: string | null }
}
export function AllocatedEquipment({ assets }: { assets: AllocatedAsset[] }) {
  const router = useRouter()
  return (
    <View style={{ gap: spacing.md }} testID="rig-allocated-equipment">
      <H3>Allocated equipment · {assets.length}</H3>
      {!assets.length && <Body>No permanent or temporary equipment allocations recorded.</Body>}
      {assets.map((asset) => (
        <View key={asset.id} testID={`rig-allocated-${asset.id}`} style={{ gap: spacing.xs }}>
          <Body style={{ fontWeight: "700" }}>{asset.name}</Body>
          <Label>
            {asset.code} · {asset.allocation?.tenure || "Permanent"}
          </Label>
          <Body>Serial: {asset.serial_number || "Not recorded"}</Body>
          {!!asset.allocation?.until && <Label>Until {asset.allocation.until}</Label>}
          <Button
            title="View equipment"
            variant="ghost"
            onPress={() =>
              router.push({ pathname: PATH.EQUIPMENT_DETAIL, params: { id: asset.id } })
            }
          />
        </View>
      ))}
    </View>
  )
}
