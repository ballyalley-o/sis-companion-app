import { SkuField } from "feature/product/component/sku-field"
import { Body, Button, Field, H3, Sheet } from "component/ui"
import type { ProductForm } from "feature/product/hook/use-product-form"

export function SkuResolution({ model: m }: { model: ProductForm }) {
  if (m.skuConfirm)
    return (
      <Sheet visible onClose={() => m.setSkuConfirm(false)} testID="sku-change-confirm">
        <H3>Confirm SKU change</H3>
        <Body>
          Change {m.product.data?.sku} to {m.field.sku.trim().toUpperCase()}? This changes the
          catalogue identifier. Stock and history remain attached to the same product.
        </Body>
        <Button
          title="Confirm SKU change"
          disabled={m.busy}
          onPress={() => {
            m.setSkuConfirm(false)
            void m.saveProduct(true)
          }}
        />
        <Button title="Cancel" variant="ghost" onPress={() => m.setSkuConfirm(false)} />
      </Sheet>
    )
  const conflict = m.collision?.conflict
  if (!conflict) return null
  const incompatible =
    !!(conflict.unit && conflict.unit !== m.field.unit.trim()) ||
    !!(
      conflict.variant_group_id &&
      m.product.data?.variant_group_id &&
      conflict.variant_group_id !== m.product.data.variant_group_id
    )
  const keepDisabled = m.withVariant || m.opening.length > 0 || incompatible
  return (
    <Sheet
      visible
      onClose={() => {
        if (!m.busy) m.setCollision(null)
      }}
      testID="sku-collision-sheet"
    >
      <H3>SKU already in use</H3>
      <Body>
        {conflict.sku} belongs to {conflict.name}.
      </Body>
      <Body>
        Archive old &amp; use SKU archives the old identity, preserves its history, frees the SKU
        and retries your save. Quantities are never merged. Only admins can archive, with zero stock
        and no active requests, orders or trips.
      </Body>
      {!!m.collision?.archive_blocker && <Body>{m.collision.archive_blocker}</Body>}
      <Field
        label="Reason for archiving"
        value={m.archiveReason}
        onChangeText={m.setArchiveReason}
        editable={!m.busy}
      />
      <Button
        title="Archive old & use SKU"
        variant="danger"
        loading={m.busy}
        disabled={
          m.user?.role !== "admin" || !m.collision?.can_archive || m.archiveReason.trim().length < 3
        }
        onPress={() => void m.resolveCollision("archive")}
      />
      <H3>Keep both as variants</H3>
      <Body>
        {m.id
          ? "Both products keep their original distinct SKUs and stock. The conflicting rename and other unsaved detail changes will not be applied."
          : "The existing product keeps its SKU and stock. Your draft becomes a variant with a unique new SKU and its entered starting stock."}
      </Body>
      {keepDisabled ? (
        <Body>
          {incompatible
            ? "Keep both requires matching units and products that are not in different variant groups."
            : m.withVariant
              ? "Choose another SKU for the conflicting variant, or archive the old product when eligible."
              : "Keep both is unavailable with saved opening locations. Cancel and use a unique SKU to preserve all locations."}
        </Body>
      ) : (
        <>
          <Field
            label="Group name"
            value={m.groupName}
            onChangeText={m.setGroupName}
            editable={!m.busy && !conflict.variant_group_id && !m.product.data?.variant_group_id}
          />
          <Field
            label="Option name"
            value={m.collisionOption}
            onChangeText={m.setCollisionOption}
            editable={!m.busy && !conflict.variant_group_id && !m.product.data?.variant_group_id}
          />
          <Field
            label="Existing product option value"
            value={m.otherValue}
            onChangeText={m.setOtherValue}
            editable={!m.busy && !conflict.variant_group_id}
          />
          <Field
            label="This product option value"
            value={m.newValue}
            onChangeText={m.setNewValue}
            editable={!m.busy && !m.product.data?.variant_group_id}
          />
          {!m.id && (
            <SkuField
              testID="collision-new-sku"
              label="Unique NEW SKU"
              name={m.groupName || m.field.name}
              variant={m.newValue}
              value={m.newSku}
              onChangeText={m.setNewSku}
              editable={!m.busy}
            />
          )}
        </>
      )}
      <Button
        title="Keep both as variants"
        disabled={m.busy || keepDisabled}
        onPress={() => void m.resolveCollision("link")}
      />
      <Button
        title="Cancel"
        variant="ghost"
        disabled={m.busy}
        onPress={() => m.setCollision(null)}
      />
    </Sheet>
  )
}
