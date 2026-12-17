import { View } from "react-native"
import { Body, Button, H3, Sheet } from "component/ui"
import type { KitDraft } from "feature/equipment/model/setup"
import { issueItems, issueAmount } from "feature/equipment/model/stock-issue"
export function StockIssueReview({
  visible,
  items,
  busy,
  locked,
  onConfirm,
  onClose,
}: {
  visible: boolean
  items: KitDraft[]
  busy: boolean
  locked: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Sheet
      visible={visible}
      onClose={() => {
        if (!busy && !locked) onClose()
      }}
      testID="kit-stock-review"
      maxWidth={560}
    >
      <H3>Confirm stock into kit</H3>
      <Body>
        Saving deducts these present items from their source bins and records the kit in stock
        history. Missing contents are not deducted. Sign-out and return will not deduct them again.
      </Body>
      {issueItems(items).map((item, index) => (
        <View key={index} style={{ gap: 4 }}>
          <Body style={{ fontWeight: "700" }}>
            {item.name} · {item.stock_sku}
          </Body>
          <Body>
            {item.stock_bin_code} → kit · {issueAmount(item)} {item.stock_unit}
          </Body>
        </View>
      ))}
      {locked && (
        <Body>
          The previous save could not be confirmed. Retry this same submission to finish it safely
          without another deduction.
        </Body>
      )}
      <Button
        testID="kit-stock-confirm"
        title={locked ? "Retry kit save" : "Confirm stock deduction & save"}
        loading={busy}
        onPress={onConfirm}
      />
      <Button title="Keep editing" variant="ghost" disabled={busy || locked} onPress={onClose} />
    </Sheet>
  )
}
