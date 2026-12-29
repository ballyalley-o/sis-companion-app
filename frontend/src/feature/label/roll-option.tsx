import { useState } from "react"
import { Body, ChipRow, Field } from "component/ui"

export function useRollOption(size: string, count: number) {
  const [across, setAcross] = useState("two")
  const [gap, setGap] = useState("0")
  const [last, setLast] = useState("repeat")
  const enabled = size === "38x19" && across === "two"
  const gapMm = Number(gap.replace(",", "."))
  const valid = !enabled || (/^\d+([.,]\d{1,2})?$/.test(gap) && gapMm <= 20)
  const odd = Number.isInteger(count) && count % 2 === 1
  const repeat = last === "repeat"
  const controls = size === "38x19" && (
    <>
      <ChipRow testIDPrefix="roll-columns" value={across} onChange={setAcross} options={[
        { value: "two", label: "Two across" }, { value: "one", label: "Single" },
      ]} />
      {enabled && <>
        <Field label="Horizontal gap between labels (mm)" keyboardType="decimal-pad" value={gap} onChangeText={setGap} />
        {odd && <ChipRow testIDPrefix="roll-last" value={last} onChange={setLast} options={[
          { value: "repeat", label: "Repeat last label" }, { value: "blank", label: "Leave blank" },
        ]} />}
        <Body>{valid
          ? `Set paper to ${Number((76 + gapMm).toFixed(2))} × 19 mm at 100%. Measure the gap before printing.`
          : "Enter a gap from 0 to 20 mm with up to two decimal places."}</Body>
        {Number.isInteger(count) && count > 0 && <Body>
          {count + (odd && repeat ? 1 : 0)} printed · {Math.ceil(count / 2)} rows{odd ? repeat ? " · 1 extra copy" : " · last slot blank" : ""}
        </Body>}
      </>}
    </>
  )
  return { controls, valid, roll: enabled ? { gapMm, repeat } : undefined }
}
