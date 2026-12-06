import { View } from "react-native"
import { Body, Button, Label } from "component/ui"
import { spacing } from "design/theme"
import type { ProductForm } from "feature/product/hook/use-product-form"

type Props = Pick<
  ProductForm,
  "opening" | "addOpening" | "removeOpening" | "bin" | "starting" | "busy" | "field"
>

export function OpeningLocation({ model }: { model: Props }) {
  return (
    <View style={{ gap: spacing.sm }}>
      {!!model.opening.length && <Label>Saved starting locations</Label>}
      {model.opening.map((location) => (
        <View key={location.bin_id} style={{ gap: spacing.xs }}>
          <Body>
            {location.warehouse_id} · {location.bin_code}: {location.quantity} {model.field.unit}
          </Body>
          <Button
            testID={`remove-opening-${location.bin_id}`}
            title={`Remove ${location.bin_code}`}
            variant="ghost"
            disabled={model.busy}
            onPress={() => model.removeOpening(location.bin_id)}
          />
        </View>
      ))}
      <Button
        testID="add-opening-location"
        title="Add another starting location"
        variant="secondary"
        disabled={
          model.busy || !model.bin || Number(model.starting) <= 0 || model.opening.length >= 29
        }
        onPress={model.addOpening}
      />
      <Body>
        Use one SKU for the same product in several locations. Enter a quantity for each location;
        quantities are added together, not shared or copied.
      </Body>
    </View>
  )
}
