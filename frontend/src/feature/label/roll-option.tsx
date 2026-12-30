import { Body, Button, ChipRow, Field, useToast } from "component/ui"
import { createLabelPrintJob } from "lib/tool/label"
import { useEffect, useState } from "react"
import { storage } from "util/storage"
import { assetLabelsHtml } from "./model/asset"

const gapKey = "sis.asset.gap.recent"
const presets = ["0", "2", "3", "4", "5"]

export function useRollOption(size: string, count: number) {
  const [across, setAcross] = useState("two")
  const [recent, setRecent] = useState<string[]>([])
  const [custom, setGap] = useState<string | null>(null)
  const gap = custom ?? recent[0] ?? "0"
  useEffect(() => {
    if (size !== "38x19") return
    let active = true
    void storage.getItem<string>(gapKey, "").then((value) => {
      if (active && value) setRecent(value.split("|").slice(0, 4))
    })
    return () => {
      active = false
    }
  }, [size])
  const [last, setLast] = useState("repeat")
  const enabled = size === "38x19" && across === "two"
  const gapMm = Number(gap.replace(",", "."))
  const valid = !enabled || (/^\d+([.,]\d{1,2})?$/.test(gap) && gapMm <= 20)
  const odd = Number.isInteger(count) && count % 2 === 1
  const repeat = last === "repeat"
  const remember = () => {
    if (!enabled || !valid) return
    const next = [String(gapMm), ...recent.filter((value) => value !== String(gapMm))].slice(0, 4)
    setRecent(next)
    void storage.setItem(gapKey, next.join("|"))
  }
  const toast = useToast()
  const controls = (size === "38x19" || size === "50x32") && (
    <>
      {size === "38x19" && (
        <>
          <ChipRow
            testIDPrefix="roll-columns"
            value={across}
            onChange={setAcross}
            options={[
              { value: "two", label: "Two across" },
              { value: "one", label: "Single" },
            ]}
          />
          {enabled && (
            <>
              <Field
                label="Horizontal gap between labels (mm)"
                keyboardType="decimal-pad"
                value={gap}
                onChangeText={setGap}
              />
              <Body>Gap presets</Body>
              <ChipRow
                testIDPrefix="gap-preset"
                inset={0}
                value={gap}
                onChange={setGap}
                options={presets.map((value) => ({ value, label: value + " mm" }))}
              />
              {!!recent.length && (
                <>
                  <Body>Recently used</Body>
                  <ChipRow
                    testIDPrefix="gap-recent"
                    inset={0}
                    value={gap}
                    onChange={setGap}
                    options={recent.map((value) => ({ value, label: value + " mm" }))}
                  />
                </>
              )}
              {odd && (
                <ChipRow
                  testIDPrefix="roll-last"
                  value={last}
                  onChange={setLast}
                  options={[
                    { value: "repeat", label: "Repeat last label" },
                    { value: "blank", label: "Leave blank" },
                  ]}
                />
              )}
              <Body>
                {valid
                  ? `Set paper to ${Number(
                      (76 + gapMm).toFixed(2)
                    )} × 19 mm at 100%. Measure the gap before printing.`
                  : "Enter a gap from 0 to 20 mm with up to two decimal places."}
              </Body>
              {Number.isInteger(count) && count > 0 && (
                <Body>
                  {count + (odd && repeat ? 1 : 0)} printed · {Math.ceil(count / 2)} rows
                  {odd ? (repeat ? " · 1 extra copy" : " · last slot blank") : ""}
                </Body>
              )}
            </>
          )}
        </>
      )}
      <Body>Print at 100% with no printer margins. Check for a 2 mm border on all sides.</Body>
      <Button
        title="Print alignment test"
        variant="secondary"
        disabled={!valid}
        onPress={async () => {
          try {
            const labels = (enabled ? ["LEFT", "RIGHT"] : ["TEST"]).map((code) => ({
              code,
              name: "",
              data_uri: "",
              calibration: true,
            }))
            const html = assetLabelsHtml(
              labels,
              size,
              enabled ? { gapMm, repeat: false } : undefined
            )
            await createLabelPrintJob().print(html)
          } catch (error) {
            toast(error instanceof Error ? error.message : "Cannot print alignment test", "error")
          }
        }}
      />
    </>
  )
  return { controls, valid, remember, roll: enabled ? { gapMm, repeat } : undefined }
}
