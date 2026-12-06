import { uid } from "lib/api"
import { Body, Button, Card, Field, H3, Label } from "component/ui"
import { spacing } from "design/theme"
import type { ProductForm } from "feature/product/hook/use-product-form"

export function VariantField({
  model,
}: {
  model: Pick<
    ProductForm,
    "option" | "setOption" | "variants" | "setVariants" | "updateVariant" | "busy"
  >
}) {
  const { option, setOption, variants, setVariants, updateVariant, busy } = model
  return (
    <Card style={{ gap: spacing.md }}>
      <H3>Variant options</H3>
      <Body>
        One SKU and stock balance per option. Example: 50mm PVC screen in 1m, 1.5m and 3m lengths.
        Change the suggested lengths to suit your product.
      </Body>
      <Field
        label="Option name"
        value={option}
        onChangeText={setOption}
        placeholder="Length, size or colour"
        maxLength={40}
      />
      {variants.map((row, index) => (
        <Card key={row.key} style={{ gap: spacing.sm }}>
          <Label>Variant {index + 1}</Label>
          <Field
            testID={`variant-value-${index}`}
            label={option || "Option value"}
            value={row.value}
            onChangeText={(value) => updateVariant(row.key, { value })}
            maxLength={80}
          />
          <Field
            testID={`variant-sku-${index}`}
            label="Variant SKU"
            value={row.sku}
            onChangeText={(sku) => updateVariant(row.key, { sku })}
            autoCapitalize="characters"
            maxLength={80}
          />
          <Field
            testID={`variant-quantity-${index}`}
            label="Starting quantity"
            value={row.quantity}
            onChangeText={(quantity) => updateVariant(row.key, { quantity })}
            keyboardType="number-pad"
          />
          <Button
            title={`Remove variant ${index + 1}`}
            variant="ghost"
            disabled={variants.length === 1 || busy}
            onPress={() =>
              setVariants((current) => current.filter((value) => value.key !== row.key))
            }
          />
        </Card>
      ))}
      <Button
        title="Add variant"
        variant="secondary"
        disabled={variants.length >= 30 || busy}
        onPress={() =>
          setVariants((current) => [...current, { key: uid(), value: "", sku: "", quantity: "0" }])
        }
      />
    </Card>
  )
}
