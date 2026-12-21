import { useState } from "react"
import { View, Pressable } from "react-native"
import { Body, Button, H3, Row, Sheet } from "component/ui"
import { HoldingDetails } from "./holding-details"
type Props = {
  id: string
  name: string
  quantity: number
  unit: string
  recorded: boolean
  warehouse: string
}
export function TotalOwned({ id, name, quantity, unit, recorded, warehouse }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <View>
      <Pressable
        testID={`tool-total-${id}`}
        accessibilityRole="button"
        accessibilityLabel={`Total owned for ${name}: ${recorded ? `${quantity} ${unit}. Show rig holdings` : "quantity not recorded"}`}
        accessibilityState={{ expanded: open, disabled: !recorded }}
        disabled={!recorded}
        onPress={() => setOpen(true)}
        style={{ minHeight: 44, justifyContent: "center" }}
      >
        <Body
          style={{
            fontSize: 13,
            fontWeight: "700",
            textDecorationLine: recorded ? "underline" : "none",
          }}
        >
          {recorded ? `${quantity} ${unit}` : "—"}
        </Body>
      </Pressable>
      {open && (
        <Sheet
          visible
          onClose={() => setOpen(false)}
          header={
            <Row>
              <H3>Tool holdings</H3>
              <Button title="Close" variant="ghost" onPress={() => setOpen(false)} />
            </Row>
          }
        >
          <HoldingDetails id={id} warehouse={warehouse} />
        </Sheet>
      )}
    </View>
  )
}
