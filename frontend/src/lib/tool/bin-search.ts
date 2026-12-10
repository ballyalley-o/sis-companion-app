type Location = { id: string; code: string; name?: string; aliases?: string[]; nicknames?: string[]; section_aliases?: string[]; location_name?: string; active?: boolean }
const normalise = (value: string) => value.toUpperCase().replace(/\d+/g, value => String(Number(value))).replace(/[^A-Z0-9]/g, "")

export function suggestBin<T extends Location>(locations: T[], search: string): T[] {
    const query = normalise(search.trim())
    return locations.filter(location => location.active !== false).map(location => {
        const code = normalise(location.code)
        const values = [code, location.name, location.location_name, ...(location.aliases || []), ...(location.nicknames || []), ...(location.section_aliases || [])].filter(Boolean).map(value => normalise(value!))
        const score = !query ? 3 : code === query ? 0 : code.startsWith(query) ? 1 : values.some(value => value.includes(query)) ? 2 : 10
        return { location, score }
    }).filter(result => result.score < 10).sort((a, b) => a.score - b.score || a.location.code.localeCompare(b.location.code, undefined, { numeric: true })).map(result => result.location)
}
