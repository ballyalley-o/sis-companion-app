import { mapSections } from "lib/tool/warehouse-map"
import { createLabelPrintJob, type LabelPrintJob } from "feature/label/service/print-job"
export { createLabelPrintJob, selectLabelPrinter } from "feature/label/service/print-job"
export type { LabelPrintJob, LabelPrinter } from "feature/label/service/print-job"
// Wide bin sticker: 100mm x 30mm, one label per page. Printed labels are always
// dark-on-light for scanner contrast, so colors are fixed literals here.

export const LABEL = { bg: "#F1F5F9", ink: "#0F172A", accent: "#D32F2F", qrBg: "#FFFFFF" }
export const LABEL_PT = { width: 283, height: 85 }
export const LABEL_RATIO = 100 / 30
export const labelAccent = (code: string) => mapSections.find(section => section.code === splitCode(code)[0])?.color || LABEL.accent
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!))

export type LabelData = { code: string; title: string; data_uri: string; color?: string; qr_alt?: string; serial?: string }

export function splitCode(code: string) {
    const i = code.indexOf("-")
    return i > 0 ? [code.slice(0, i), code.slice(i)] : [code, ""]
}

export function labelsHtml(labels: LabelData[], sheet = false, shipping?: { height: number; count: number }) {
    const labelsMarkup = labels.map((l) => {
        const [head, rest] = splitCode(l.code)
        const titleSize = Math.min(45, 180 / Math.max(Array.from(l.title).length, 1))
        const codeSize = Math.min(titleSize, 19, 180 / Math.max(Array.from(l.code).length, 1))
        return `<div class="l"><div class="t"><div class="n" style="font-size:${titleSize}pt">${escapeHtml(l.title)}</div><div class="c" style="font-size:${codeSize}pt"><span class="a" style="color:${escapeHtml(l.color && /^#[a-fA-F0-9]{6}$/.test(l.color) ? l.color : labelAccent(l.code))}">${escapeHtml(head)}</span>${escapeHtml(rest)}</div>${l.serial ? `<div class="serial" style="font-size:${Math.min(codeSize, 9, 180 / Math.max(Array.from(l.serial).length + 5, 1))}pt">S/N: ${escapeHtml(l.serial)}</div>` : ""}</div><div class="q"><img alt="${escapeHtml(l.qr_alt || "Bin QR code")}" src="${escapeHtml(l.data_uri)}"/></div></div>`
    }).join("")
    const perPage = shipping?.count || 16
    const parts = labelsMarkup.split(/(?=<div class="l">)/).filter(Boolean)
    const pages = sheet ? Array.from({length: Math.ceil(parts.length / perPage)}, (_, i) => `<section class="sheet">${parts.slice(i * perPage, i * perPage + perPage).join("")}</section>`).join("") : labelsMarkup
    return `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><title>SIS Companion · QR labels</title>${sheet ? `<meta name="label-layout" content="${shipping ? "shipping" : "a4"}" data-height="${shipping?.height || 297}" data-count="${perPage}"/>` : ""}<style>
    @page { size: 100mm 30mm; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body { margin: 0; padding: 0; }
    body { font-family: -apple-system, "Helvetica Neue", Arial, sans-serif; }
    .l { width: 100mm; height: 30mm; background: ${LABEL.bg}; display: flex; align-items: center; justify-content: space-between;
         padding: 0 3mm 0 5.5mm; gap: 3mm; page-break-after: always; break-after: page; overflow: hidden; }
    .l:last-child { page-break-after: auto; break-after: auto; }
    .t { flex: 1; min-width: 0; max-width: 64.5mm; overflow: hidden; display: flex; flex-direction: column; justify-content: center; gap: 0; }
    .n { font-size: 26pt; font-weight: 800; color: ${LABEL.ink}; letter-spacing: 0; line-height: 1; white-space: nowrap; overflow: hidden; text-overflow: clip; }
    .c { font-size: 15pt; font-weight: 800; color: ${LABEL.ink}; line-height: 1; white-space: nowrap; overflow: hidden; text-overflow: clip; }
    .serial { color: #0F172A; line-height: 1.2; margin-top: 2mm; white-space: nowrap; overflow: hidden; text-overflow: clip; }
    .a { color: ${LABEL.accent}; }
    .q { width: 24mm; height: 24mm; background: ${LABEL.qrBg}; flex-shrink: 0; }
    .q img { width: 100%; height: 100%; display: block; image-rendering: pixelated; }
    ${sheet ? `@page { size: A4 portrait; margin: 0; }
    .sheet { width:210mm;height:297mm;padding:10mm 3mm;display:grid;grid-template-columns:100mm 100mm;grid-auto-rows:30mm;gap:4mm;align-content:start;break-after:page; }
    .sheet:last-child { break-after:auto; }
    .sheet .l { border:0.2mm dashed #64748b;break-after:auto;page-break-after:auto; }
    @media screen { .sheet .l { margin:0!important; } }` : ""}
    ${shipping ? `@page { size:100mm ${shipping.height}mm; margin:0; }
    .sheet { width:100mm;height:${shipping.height}mm;padding:0;grid-template-columns:100mm;grid-auto-rows:${shipping.height / shipping.count}mm;gap:0; }
    .sheet .l { height:${shipping.height / shipping.count}mm;border:0;border-bottom:0.2mm dashed #dc2626; }` : ""}
  </style></head><body>${pages}</body></html>`
}

export async function printLabels(labels: LabelData[], job: LabelPrintJob = createLabelPrintJob()) {
    try {
        await job.print(labelsHtml(labels))
    } catch (error) {
        job.close()
        throw error
    }
}
