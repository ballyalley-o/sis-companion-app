import { Body, Button, Card, H3, Row } from "component/ui"
import { View } from "react-native"

type Choice = { removable?: boolean; permanent?: boolean; id: string; name: string; serial?: string; reason?: string }
export function KitHandover({
  choices,
  selected,
  checkout,
  onChange,
}: {
  choices: Choice[]
  selected: string[]
  checkout: boolean
  onChange: (ids: string[]) => void
}) {
  if (!choices?.length) return null
  const eligible = choices.filter((item) => !item.reason && !item.permanent && !item.removable)
  const all = eligible.length > 0 && eligible.every((item) => selected.includes(item.id))
  return (
    <Card style={{ gap: 10 }}>
      <H3>{checkout ? "Equipment going with this kit" : "Equipment coming back"}</H3>
      {!checkout && choices.some(item => item.removable) && <Body>Returning this kit detaches the items marked “Until return”.</Body>}
      {choices.some(item => item.permanent || item.removable) && <Body>Attached equipment is included automatically. Verify it is present before confirming.</Body>}
      <Body>
        {checkout
          ? "Select only the assets leaving with this kit. One signature covers the selected assets."
          : "Select only the assets received. Unselected assets stay signed out and can be returned separately."}
      </Body>
      <Body>
        The condition below applies to the kit and every selected asset. Process different
        conditions separately.
      </Body>
      <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <Body>
          {selected.length} of {choices.length} selected
        </Body>
        <Button
          compact
          variant="secondary"
          disabled={!eligible.length}
          title={all ? "Clear selection" : "Select all eligible"}
          onPress={() => onChange(all ? [] : eligible.map((item) => item.id))}
        />
      </Row>
      {choices.map((item) => {
        const checked = selected.includes(item.id)
        return (
          <Row key={item.id}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Body style={{ fontWeight: "700" }}>{item.name}</Body>
              {!!item.serial && <Body>{item.serial}</Body>}
              {!!item.reason && <Body>{item.reason}</Body>}
            </View>
            <Button
              compact
              disabled={!!item.reason || item.permanent || item.removable}
              variant={checked ? "primary" : "secondary"}
              icon={checked ? "checkbox-marked" : "checkbox-blank-outline"}
              title={item.removable ? "Until return" : item.permanent ? "Attached" : checked ? "Selected" : checkout ? "Take" : "Return"}
              onPress={() =>
                onChange(checked ? selected.filter((id) => id !== item.id) : [...selected, item.id])
              }
            />
          </Row>
        )
      })}
    </Card>
  )
}
