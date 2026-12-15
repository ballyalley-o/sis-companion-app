import { Body, Card, Label, Mono } from "component/ui"
export function BinNamingGuide({ code }: { code: string }) {
  const raw = code.trim().toUpperCase()
  const match = /^SEC([1-9]\d*)-L([1-9]\d*)-B(0*[1-9]\d*)$/.exec(raw)
  const preview = match
    ? `SEC${Number(match[1])}-L${Number(match[2])}-B${String(Number(match[3])).padStart(2, "0")}`
    : raw
  return (
    <Card testID="bin-naming-guide" style={{ gap: 6 }}>
      <Label>Location naming guide</Label>
      <Body>
        Rack: SEC&#123;section&#125;-L&#123;level&#125;-B&#123;bin&#125;. Start at 1; use two digits
        for bins 01–09. Level 1 is the bottom.
      </Body>
      <Mono>SEC4-L2-B06</Mono>
      <Body>
        Container: use its existing ID, e.g. GPC07; internal bins: GPC07-L1-B01. Yard: YARD-P01.
        Storeroom: STOREROOM-SHELF or STOREROOM-STOCK. Use nicknames for informal names.
      </Body>
      {!!preview && <Label>Saved code preview: {preview}</Label>}
      <Body>
        Check the published layout before adding a position. New bins do not automatically change
        the floor plan.
      </Body>
    </Card>
  )
}
