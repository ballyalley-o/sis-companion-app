export type MapSection = {
    code: string
    area: string
    aisle?: string
    color: string
    x: number
    y: number
    width: number
    height: number
    orientation?: "horizontal" | "vertical"
    bays_per_level?: number[]
    bays: number
    levels: number
}
export type WarehouseLayout = { warehouse_id: string; title: string; revision: number; configured: boolean; sections: (Omit<MapSection, "bays" | "levels" | "bays_per_level"> & { bays_per_level: number[] })[] }
// Offline/default template only. Published per-warehouse data drives the map.
export const mapSections: MapSection[] = [
    { code: "SEC1", area: "Operations", aisle: "Main cross aisle", bays: 15, levels: 4, bays_per_level: [15, 15, 15, 15], color: "#d6343b", x: 30, y: 25, width: 1000, height: 140 },
    { code: "SEC2", area: "Consumables", aisle: "Rack access", bays: 6, levels: 2, bays_per_level: [6, 6], orientation: "vertical", color: "#c86708", x: 910, y: 185, width: 120, height: 320 },
    { code: "SEC3", area: "Consumables", aisle: "Lower cross aisle", bays: 12, levels: 4, bays_per_level: [12, 12, 12, 12], color: "#2865df", x: 735, y: 535, width: 295, height: 170 },
    { code: "SEC4", area: "Consumables", aisle: "Lower cross aisle", bays: 14, levels: 4, bays_per_level: [8, 8, 14, 14], color: "#128153", x: 30, y: 535, width: 680, height: 170 },
]
export function layoutSections(layout?: WarehouseLayout): MapSection[] {
    return layout ? layout.sections.map(section => ({ ...section, bays: Math.max(...(section.bays_per_level || [1])), levels: section.bays_per_level?.length || 1 })) : mapSections
}
export const binCode = (section: string, level: number, bay: number) => `${section}-L${level}-B${String(bay).padStart(2, "0")}`
export function baysOnLevel(section: MapSection, level: number) {
    if (level < 1 || level > section.levels) return 0
    return section.bays_per_level?.[level - 1] ?? section.bays
}
export function locateBin(code?: string | null, sections: MapSection[] = mapSections) {
    const match = /^\s*(SEC[1-9]\d*)-L([1-9]\d*)-B(0*[1-9]\d*)\s*$/i.exec(code || "")
    if (!match) return null
    const section = sections.find(s => s.code === match[1].toUpperCase())
    if (!section) return null
    const level = Number(match[2]), bay = Number(match[3])
    if (level > section.levels || bay > baysOnLevel(section, level)) return null
    return { section, level, bay, code: binCode(section.code, level, bay) }
}
export function rackOffset(code: string, viewport: number, sections: MapSection[] = mapSections) {
    const target = locateBin(code, sections)
    if (!target) return 0
    const rowWidth = Math.max(900, target.section.bays * 64 + 130) - 131
    const binsWidth = baysOnLevel(target.section, target.level) * 64 - 4
    return Math.max(0, 73 + (rowWidth - binsWidth) / 2 + (target.bay - 0.5) * 64 - viewport / 2)
}
export function binEmphasis(bin?: { content_count?: number; sku_count?: number }, selected = false) {
    if (selected) return { opacity: 1, occupied: Boolean(bin && (bin.content_count ?? bin.sku_count ?? 0) > 0) }
    if (!bin) return { opacity: 0.6, occupied: false }
    const occupied = (bin.content_count ?? bin.sku_count ?? 0) > 0
    return { opacity: occupied ? 1 : 0.32, occupied }
}
