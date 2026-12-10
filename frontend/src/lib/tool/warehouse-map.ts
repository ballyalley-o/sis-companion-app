export type MapSection = {
    code: string
    kind?: "rack" | "container" | "yard" | "storeroom"
    aliases?: string[]
    name?: string
    size?: string
    area: string
    aisle?: string
    color: string
    x: number
    y: number
    width: number
    height: number
    orientation?: "horizontal" | "vertical"
    bays_per_level?: number[]
    first_bay_per_level?: number[]
    spanning_bays?: { level: number; bay: number; span: number }[]
    bays: number
    levels: number
}
export type WarehouseLayout = { warehouse_id: string; title: string; revision: number; configured: boolean; container_presets?: string[]; sections: (Omit<MapSection, "bays" | "levels" | "bays_per_level"> & { bays_per_level: number[] })[] }
// Offline/default template only. Published per-warehouse data drives the map.
export const mapSections: MapSection[] = [
    { code: "SEC1", area: "Operations", aisle: "Main cross aisle", bays: 15, levels: 4, bays_per_level: [15, 15, 15, 15], color: "#d6343b", x: 30, y: 25, width: 1000, height: 140 },
    { code: "SEC2", area: "Consumables", aisle: "Rack access", bays: 6, levels: 2, bays_per_level: [6, 6], orientation: "vertical", color: "#c86708", x: 910, y: 185, width: 120, height: 320 },
    { code: "SEC3", area: "Consumables", aisle: "Lower cross aisle", bays: 12, levels: 4, bays_per_level: [12, 12, 12, 12], color: "#2865df", x: 735, y: 535, width: 295, height: 170 },
    { code: "SEC4", area: "Consumables", aisle: "Lower cross aisle", bays: 14, levels: 4, bays_per_level: [10, 6, 14, 14], first_bay_per_level: [5, 5, 1, 1], spanning_bays: [11, 12, 13, 14].map(bay => ({ level: 1, bay, span: 2 })), color: "#128153", x: 30, y: 535, width: 680, height: 170 },
]
export function layoutSections(layout?: WarehouseLayout): MapSection[] {
    return layout ? layout.sections.map(section => ({ ...section, bays: Math.max(...(section.bays_per_level || [1]).map((count, index) => (section.first_bay_per_level?.[index] || 1) + count - 1)), levels: section.bays_per_level?.length || 1 })) : mapSections
}
export function binCode(section: string | MapSection, level: number, bay: number) {
    if (typeof section === "string") return `${section}-L${level}-B${String(bay).padStart(2, "0")}`
    const kind = section.kind || "rack"
    if (kind !== "rack" && section.levels === 1 && section.bays === 1) return section.code
    if (kind === "yard") return `${section.code}-P${String(bay).padStart(2, "0")}`
    return binCode(section.code, level, bay)
}
export const detailWidth = (section: MapSection) => Math.max(section.kind && section.kind !== "rack" ? 260 : 900, section.bays * 64 + 130)
export function baysOnLevel(section: MapSection, level: number) {
    if (level < 1 || level > section.levels) return 0
    return section.bays_per_level?.[level - 1] ?? section.bays
}
export function bayNumbers(section: MapSection, level: number) {
    const first = section.first_bay_per_level?.[level - 1] || 1
    return Array.from({ length: baysOnLevel(section, level) }, (_, index) => first + index)
}
export const baySpan = (section: MapSection, level: number, bay: number) => section.spanning_bays?.find(position => position.level === level && position.bay === bay)?.span || 1
export function bayLeft(section: MapSection, level: number, bay: number) {
    const rowWidth = detailWidth(section) - 131
    const binsWidth = baysOnLevel(section, level) * 64 - 4
    return section.first_bay_per_level?.length ? 73 + (bay - 1) * 64 : 73 + (rowWidth - binsWidth) / 2 + (bay - 1) * 64
}
export function locateBin(code?: string | null, sections: MapSection[] = mapSections) {
    const input = (code || "").trim().toUpperCase()
    for (const section of sections) {
        const kind = section.kind || "rack"
        if (kind !== "rack" && section.levels === 1 && section.bays === 1) {
            if (input === section.code) return { section, level: 1, bay: 1, code: input }
            continue
        }
        const match = kind === "yard" ? /^(.+)-P(0*[1-9]\d*)$/.exec(input) : /^(.+)-L([1-9]\d*)-B(0*[1-9]\d*)$/.exec(input)
        if (!match || match[1] !== section.code) continue
        const level = kind === "yard" ? 1 : Number(match[2])
        const bay = Number(match[kind === "yard" ? 2 : 3])
        if (level > section.levels || !bayNumbers(section, level).includes(bay)) return null
        return { section, level, bay, code: binCode(section, level, bay) }
    }
    return null
}
export function rackOffset(code: string, viewport: number, sections: MapSection[] = mapSections) {
    const target = locateBin(code, sections)
    if (!target) return 0
    return Math.max(0, bayLeft(target.section, target.level, target.bay) + 30 - viewport / 2)
}
export function binEmphasis(bin?: { content_count?: number; sku_count?: number }, selected = false) {
    if (selected) return { opacity: 1, occupied: Boolean(bin && (bin.content_count ?? bin.sku_count ?? 0) > 0) }
    if (!bin) return { opacity: 0.6, occupied: false }
    const occupied = (bin.content_count ?? bin.sku_count ?? 0) > 0
    return { opacity: occupied ? 1 : 0.32, occupied }
}

export function findLayoutSpace(sections: { x: number; y: number; width: number; height: number }[], width: number, height: number) {
    for (let y = 25; y + height <= 735; y += 20) {
        for (let x = 30; x + width <= 1060; x += 20) {
            if (!sections.some(s => x < s.x + s.width && s.x < x + width && y < s.y + s.height && s.y < y + height)) return { x, y }
        }
    }
    return null
}

export type LocatorView = "warehouse" | "yard" | "storeroom"
export const locatorViews = [
    { value: "warehouse", label: "Warehouse" },
    { value: "yard", label: "Yard & containers" },
    { value: "storeroom", label: "Storeroom" },
]
export const locatorView = (value?: string): LocatorView => value === "yard" || value === "storeroom" ? value : "warehouse"
export const sectionView = (section: { kind?: string }): LocatorView => section.kind === "storeroom" ? "storeroom" : section.kind === "container" || section.kind === "yard" ? "yard" : "warehouse"
export const isIndoor = (section: { kind?: string }) => sectionView(section) === "warehouse"
