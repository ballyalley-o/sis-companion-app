import { TermEditor } from "component/term-editor"
import {
  Body,
  Button,
  Card,
  ChipRow,
  ErrorState,
  Field,
  H3,
  Header,
  Label,
  Loading,
} from "component/ui"
import { spacing, useTheme } from "design/theme"
import { DraftControls } from "feature/draft/catalogue"
import { ExistingVariant } from "feature/product/component/existing-variant"
import { ProductFamilyEditor } from "feature/product/component/family-editor"
import { OpeningLocation } from "feature/product/component/opening-location"
import { RemoveLocation } from "feature/product/component/remove-location"
import { SkuField } from "feature/product/component/sku-field"
import { SkuResolution } from "feature/product/component/sku-resolution"
import { StockLocation } from "feature/product/component/stock-location"
import { TransferStock } from "feature/product/component/transfer-stock"
import { VariantField } from "feature/product/component/variant-field"
import { useProductForm } from "feature/product/hook/use-product-form"
import type { ProductFormProps } from "feature/product/model/type"
import { fmtDate } from "lib/hook"
import { useState } from "react"
import { Platform, ScrollView, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { PATH } from "route/path"
import { isStaff } from "state/auth"

export function StockEditScreen(props: ProductFormProps) {
  const model = useProductForm(props)
  const [tabInset, setTabInset] = useState(0)
  const {
    user,
    router,
    mode,
    product,
    warehouse,
    change,
    bin,
    withVariant,
    setWithVariant,
    starting,
    setStarting,
    reason,
    setReason,
    busy,
    expected,
    stockDraft,
    setStockDraft,
    quantity,
    saveProduct,
    saveStock,
    field,
  } = model
  const { id } = props
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header
        title={
          id && withVariant ? "Add variant" : id ? "Edit stock" : "Add product & starting stock"
        }
        subtitle={id && withVariant ? product.data?.variant_group_name : undefined}
      />
      {!isStaff(user) ? (
        <Body>Warehouse staff access is required.</Body>
      ) : mode.isLoading || (id && product.isLoading) ? (
        <Loading />
      ) : mode.isError ? (
        <ErrorState message={mode.error.message} onRetry={mode.refetch} />
      ) : product.isError ? (
        <ErrorState message={product.error.message} onRetry={product.refetch} />
      ) : mode.data?.provider !== "internal" ? (
        <Body>Internal stock editing is disabled while Zoho is enabled.</Body>
      ) : (
        <ScrollView
          automaticallyAdjustKeyboardInsets={Platform.OS !== "web"}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: spacing.lg,
            gap: spacing.lg,
            paddingBottom: insets.bottom + spacing.xl,
            width: "100%",
            maxWidth: 900,
            alignSelf: "center",
          }}
        >
          <DraftControls
            panel
            onInset={setTabInset}
            dirty={model.draftDirty}
            onDelete={model.deleteDraft}
            onNew={model.newDraft}
            heading="Product details"
            hidden={!!id}
            drafts={model.drafts}
            current={model.selectedDraft}
            busy={busy || model.draftBusy}
            onImport={model.importDrafts}
            onSave={model.saveDraft}
            onResume={model.resumeDraft}
          >
            {!id && (
              <ChipRow
                testIDPrefix="product-mode"
                inset={0}
                value={withVariant ? "variant" : "single"}
                options={[
                  { value: "single", label: "Single product" },
                  { value: "variant", label: "Product with variants" },
                ]}
                onChange={(value) => setWithVariant(value === "variant")}
              />
            )}
            {(!withVariant || !!id) && (
              <SkuField
                inline
                testID="product-sku"
                label="SKU"
                name={field.name}
                value={withVariant && id ? product.data?.sku || field.sku : field.sku}
                onChangeText={(value) => change("sku", value)}
                editable={!busy && !withVariant}
                maxLength={80}
                autoCapitalize="characters"
              />
            )}
            <Field
              label={withVariant && product.data?.variant_group_id ? "Product family" : "Name"}
              value={
                withVariant && product.data?.variant_group_id
                  ? product.data.variant_group_name || ""
                  : field.name
              }
              editable={!busy && !(withVariant && !!product.data?.variant_group_id)}
              onChangeText={(value) => change("name", value)}
              maxLength={withVariant ? 110 : 200}
            />
            <TermEditor
              label="Other names / search terms"
              values={field.terms || []}
              onChange={(values) => change("terms", values)}
              disabled={busy}
            />
            <Field
              label="Description"
              value={field.description}
              onChangeText={(value) => change("description", value)}
              multiline
              maxLength={2000}
            />
            <Field
              label="Unit"
              value={field.unit}
              editable={!busy && !(withVariant && !!id)}
              onChangeText={(value) => change("unit", value)}
              maxLength={30}
            />
            <Field
              label="Reorder level"
              value={field.reorder}
              onChangeText={(value) => change("reorder", value)}
              keyboardType="number-pad"
            />
            {id && !withVariant && (
              <View style={{ gap: spacing.sm }}>
                <Button
                  testID="product-save-button"
                  title="Save product"
                  onPress={() => saveProduct()}
                  loading={busy}
                  disabled={!model.productDirty}
                />
                {!model.productDirty && (model.savedAt || product.data?.updated_at) && (
                  <Label>Just updated · {fmtDate(model.savedAt || product.data?.updated_at)}</Label>
                )}
              </View>
            )}
          </DraftControls>
          {!!id && !!product.data?.variant_group_id && (
            <ProductFamilyEditor
              key={id}
              id={id}
              name={product.data.variant_group_name || product.data.name}
            />
          )}
          {!!id && (
            <Button
              title={
                withVariant
                  ? "Back to product details"
                  : product.data?.variant_group_name
                  ? "Add variant to this family"
                  : "Add variants to this product"
              }
              variant="secondary"
              disabled={busy}
              onPress={() => setWithVariant(!withVariant)}
            />
          )}
          {withVariant && (
            <>
              {!!id && (
                <Card>
                  <H3>{product.data?.variant_group_name || "Add variants"}</H3>
                  <Body>
                    The existing SKU and stock stay with this product. Name, description and reorder
                    level apply to new variants only. The parent’s unit stays fixed. Only new rows
                    receive starting stock.
                  </Body>
                  {!product.data?.variant_group_id && (
                    <Field
                      label="Existing product option value (required)"
                      value={model.baseValue}
                      onChangeText={model.setBaseValue}
                    />
                  )}
                </Card>
              )}
              {!!id && !!product.data?.variant_group_id && (
                <ExistingVariant
                  variants={product.data.variants || []}
                  warehouse={warehouse}
                  disabled={busy}
                />
              )}
              <VariantField model={model} />
              {!!id && (
                <Button
                  title="Add variants & starting stock"
                  loading={busy}
                  onPress={() => saveProduct()}
                />
              )}
            </>
          )}
          <Card style={{ gap: spacing.md, marginLeft: id ? 0 : tabInset }}>
            <H3>
              {withVariant
                ? "Default bin for new variants"
                : id
                ? "Quantity & bin location"
                : "Starting stock"}
            </H3>
            <Body>
              {withVariant
                ? "Choose a shared bin, or select a different bin in each variant row. Existing stock is not changed."
                : id
                ? "Enter the quantity physically in the selected bin. Changes record a movement and reason. For new deliveries, use Receive stock."
                : "Enter your current stock and its location now. Leave the quantity at zero if you do not have any yet."}
            </Body>
            {id && !withVariant && !!product.data?.locations?.length && (
              <View style={{ gap: spacing.sm }}>
                <H3>Stock by location</H3>
                {product.data.locations.map((location) => (
                  <Button
                    key={location.bin_id}
                    title={`${location.bin_code || location.bin_id} · ${location.qty} ${
                      field.unit
                    }`}
                    variant={bin === location.bin_id ? "secondary" : "ghost"}
                    onPress={() => model.chooseExistingLocation(location)}
                  />
                ))}
                <Body>
                  Select a location to update its quantity. Other locations stay unchanged.
                </Body>
              </View>
            )}
            <StockLocation model={model} />
            {id ? (
              !withVariant && (
                <>
                  <Body>
                    Current recorded quantity: {expected} {field.unit}
                  </Body>
                  <Field
                    label="Total quantity in this bin"
                    value={quantity}
                    onChangeText={(value) =>
                      setStockDraft({
                        bin,
                        expected: stockDraft?.bin === bin ? stockDraft.expected : expected,
                        quantity: value,
                      })
                    }
                    keyboardType="number-pad"
                  />
                  <Field
                    label="Reason for change"
                    value={reason}
                    onChangeText={setReason}
                    maxLength={500}
                  />
                  <Button
                    title="Update bin stock"
                    onPress={saveStock}
                    disabled={busy || !bin || !reason.trim() || Number(quantity) === expected}
                  />
                  {(user?.role === "admin" || user?.role === "manager") &&
                    product.data?.locations.some((location) => location.bin_id === bin) && (
                      <Button
                        testID="product-remove-location"
                        title="Remove product from this bin"
                        icon="delete-outline"
                        variant="danger"
                        disabled={busy || model.removing}
                        onPress={model.openRemoval}
                      />
                    )}
                  {bin && (
                    <Button
                      title="View bin on map"
                      variant="ghost"
                      onPress={() =>
                        router.push({
                          pathname: PATH.WAREHOUSE_MAP,
                          params: { product_id: id, bin_id: bin, wh: warehouse },
                        })
                      }
                    />
                  )}
                </>
              )
            ) : (
              <>
                {!withVariant && (
                  <Field
                    testID="starting-stock-input"
                    label="Starting stock level"
                    value={starting}
                    onChangeText={setStarting}
                    keyboardType="number-pad"
                  />
                )}
                {!withVariant && <OpeningLocation model={model} />}
                {withVariant && (
                  <Body>
                    Each row uses its own bin or falls back to the shared bin. Quantities remain
                    separate for each SKU. If a save is interrupted, retry with the same details to
                    complete remaining variants.
                  </Body>
                )}
                <Button
                  title={withVariant ? "Create variants & stock" : "Create product & stock"}
                  onPress={() => saveProduct()}
                  loading={busy}
                  disabled={(!withVariant && !field.sku.trim()) || !field.name.trim()}
                />
              </>
            )}
          </Card>
          {id && product.data && !withVariant && (
            <TransferStock product={product.data} warehouse={warehouse} selectedBin={bin} />
          )}
        </ScrollView>
      )}
      <RemoveLocation model={model} />
      <SkuResolution model={model} />
    </View>
  )
}
