import { Body, Button, Field, H3, Sheet } from "component/ui"
import type { ProductForm } from "feature/product/hook/use-product-form"

type Removal = Pick<
  ProductForm,
  | "removal"
  | "removalReason"
  | "setRemovalReason"
  | "removing"
  | "closeRemoval"
  | "removeLocation"
  | "field"
>

export function RemoveLocation({ model }: { model: Removal }) {
  if (!model.removal) return null
  return (
    <Sheet testID="product-remove-location-sheet" visible onClose={model.closeRemoval}>
      <H3>Remove product from bin</H3>
      <Body>
        {model.field.name} · {model.removal.bin_code} · {model.removal.warehouse_id}
      </Body>
      <Body>
        This removes {model.removal.quantity} {model.field.unit} from the recorded stock at this
        location. The warehouse bin and stock at other locations stay available.
      </Body>
      <Field
        testID="product-removal-reason"
        label="Reason for removal (required)"
        value={model.removalReason}
        onChangeText={model.setRemovalReason}
        editable={!model.removing}
        multiline
        maxLength={500}
        placeholder="For example: incorrect location or stock written off"
      />
      <Body>
        The date, your name, removed quantity and reason will be recorded in stock history. If these
        units moved elsewhere, record their destination separately.
      </Body>
      <Button
        testID="product-remove-location-confirm"
        title="Confirm location removal"
        icon="delete-outline"
        variant="danger"
        onPress={model.removeLocation}
        loading={model.removing}
        disabled={model.removalReason.trim().length < 3}
      />
      <Button
        title="Cancel"
        variant="ghost"
        onPress={model.closeRemoval}
        disabled={model.removing}
      />
    </Sheet>
  )
}
