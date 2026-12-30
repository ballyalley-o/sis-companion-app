import { warehouseLabel } from "config/warehouse"

export type AssetLabelSize = "38x19" | "50x32"
export type AssetLabelData = {
  calibration?: boolean
  code: string
  name: string
  serial?: string
  home?: string
  rego?: string
  data_uri: string
}
export const assetSizes = {
  "38x19": { width: 38, height: 19, qr: 13.5 },
  "50x32": { width: 50, height: 32, qr: 18 },
}
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  )
type Measure = (text: string, size: number, bold: boolean) => number
export type AssetLine = { text: string; size: number; bold: boolean; x: number; y: number }

export function assetLayout(
  asset: AssetLabelData,
  size: AssetLabelSize,
  measure: Measure = (text, font) => (Array.from(text).length * font * 0.65 * 25.4) / 72,
) {
  const spec = assetSizes[size]
  const margin = 2
  const textWidth = spec.width - 2 * margin - spec.qr - 1
  const lines: AssetLine[] = []
  let y = margin
  const split = (text: string, font: number, bold: boolean) => {
    const result: string[] = []
    let current = ""
    for (const char of Array.from(text)) {
      if (current && measure(current + char, font, bold) > textWidth) {
        result.push(current.trim())
        current = ""
      }
      current += char
    }
    if (current) result.push(current.trim())
    return result
  }
  const add = (text: string, font: number, minimum: number, maxLines: number, bold = false) => {
    let parts = split(text, font, bold)
    while (parts.length > maxLines && font > minimum) {
      font = Math.max(minimum, font - 0.25)
      parts = split(text, font, bold)
    }
    if (parts.length > maxLines)
      throw new Error("This asset text needs a larger label. Choose 50 × 32 mm or the wide label.")
    for (const part of parts) {
      y += ((font * 25.4) / 72) * 1.08
      lines.push({ text: part, size: font, bold, x: margin, y })
    }
    y += 0.12
  }
  const small = size === "38x19"
  add(asset.code, small ? 10 : 15, small ? 6 : 8, 2, true)
  const titleSize = lines[0].size
  add(asset.name, Math.min(titleSize, small ? 6 : 8), small ? 5.2 : 6.5, 2, true)
  add(asset.home ? `Legion Drilling ${warehouseLabel(asset.home)}` : "Base: Not recorded", small ? 5.2 : 6.5, small ? 4.4 : 5.8, 1)
  if (asset.rego) add(`Rego: ${asset.rego}`, small ? 5.2 : 6.5, small ? 5.2 : 6, 1)
  const serialStart = lines.length
  add(`S/N: ${asset.serial || "Not recorded"}`, small ? 5.2 : 6.5, small ? 4.5 : 6, 2)
  const bottom = spec.height - margin - 0.45
  const scale = Math.min(1, (bottom - margin) / (lines[lines.length - 1].y - margin))
  if (lines.some(line => line.size * scale < 4))
    throw new Error("The asset details do not fit this label. Choose a larger size.")
  for (const line of lines) {
    line.y = margin + (line.y - margin) * scale
    line.size *= scale
  }
  const offset = bottom - lines[lines.length - 1].y
  for (const line of lines.slice(serialStart)) line.y += offset
  return { ...spec, lines, qrX: spec.width - margin - spec.qr, qrY: (spec.height - spec.qr) / 2 }
}

export type DoubleRoll = { gapMm: number; repeat: boolean }

export function assetLabelsHtml(assets: AssetLabelData[], size: AssetLabelSize, roll?: DoubleRoll) {
  if (roll && (size !== "38x19" || !Number.isFinite(roll.gapMm) || roll.gapMm < 0 || roll.gapMm > 20))
    throw new Error("Invalid double roll dimensions")
  const spec = assetSizes[size]
  let measure: Measure | undefined
  if (typeof document !== "undefined") {
    const context = document.createElement("canvas").getContext("2d")
    if (context)
      measure = (text, font, bold) => {
        context.font = `${bold ? "bold " : ""}${font}pt Arial`
        return (context.measureText(text).width * 25.4) / 96
      }
  }
  const width = roll ? Number((76 + roll.gapMm).toFixed(2)) : spec.width
  const copies = roll?.repeat && assets.length % 2 ? [...assets, assets[assets.length - 1]] : assets
  const labels = copies
    .map((asset) => {
      if (asset.calibration)
        return `<div class="asset" data-asset="${escape(JSON.stringify(asset))}"><div style="position:absolute;inset:2mm;border:0.2mm solid black;display:flex;align-items:center;justify-content:center;font-size:8pt">${escape(asset.code)} · 2 mm</div></div>`
      const layout = assetLayout(asset, size, measure)
      return `<div class="asset" data-asset="${escape(JSON.stringify(asset))}">${layout.lines.map((line) => `<div style="position:absolute;left:${line.x}mm;top:${line.y - ((line.size * 25.4) / 72) * 0.85}mm;font-size:${line.size}pt;font-weight:${line.bold ? 700 : 400};white-space:pre">${escape(line.text)}</div>`).join("")}<img alt="Equipment QR code" src="${escape(asset.data_uri)}" style="position:absolute;left:${layout.qrX}mm;top:${layout.qrY}mm;width:${layout.qr}mm;height:${layout.qr}mm"/></div>`
    })
  const columns = roll ? 2 : 1
  const content = Array.from({ length: Math.ceil(labels.length / columns) }, (_, i) =>
    `<section class="l">${labels.slice(i * columns, (i + 1) * columns).join("")}</section>`
  ).join("")
  return `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><meta name="asset-label" content="${size}" data-columns="${columns}" data-width="${width}" data-height="${spec.height}"/><title>SIS asset label</title><style>@page{size:${width}mm ${spec.height}mm;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;color:#000;background:#fff}.asset{position:relative;flex:none;width:${spec.width}mm;height:${spec.height}mm;overflow:hidden}.l{display:flex;gap:${roll?.gapMm || 0}mm;width:${width}mm;height:${spec.height}mm;background:#fff;break-after:page;page-break-after:always}.l:last-child{break-after:auto;page-break-after:auto}.l img{image-rendering:pixelated}</style></head><body>${content}</body></html>`
}
