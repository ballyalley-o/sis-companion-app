import { View } from "react-native"
import { Body, Label } from "component/ui"
import { requestTotal } from "feature/request/model/total"
export function RequestTotal({ lines }: { lines: { qty: number; unit?: string }[] }) {
  return (
    <View style={{ gap: 4 }} testID="request-total">
      <Label>{lines.length} {lines.length === 1 ? "item line" : "item lines"}</Label>
      <Body>{lines.length ? `Total: ${requestTotal(lines)}` : "No items selected"}</Body>
    </View>
  )
}
