import { sortRows, type Sort } from "component/table/sort"

export type Tool = {
  created_at?: string
  updated_at?: string
  tool_id: string
  name: string
  code: string
  unit: string
  kind?: "tool" | "equipment"
  category?: string
  previous_codes?: string[]
  aliases?: string[]
  quantity_recorded?: boolean
  home_warehouse_id: string
  minimum_quantity: number
  warehouse_quantity: number
  available_quantity: number
  all_rig_quantity: number
  total_quantity: number
  locations: { bin_id: string; bin_code: string; warehouse_quantity: number }[]
}

export const TOOL_PAGE_SIZE = 30
export const EMPTY_TOOLS: Tool[] = []
export function indexTools(tools: Tool[]) {
  return tools.map((item) => ({
    item,
    text: `${item.name} ${item.code} ${(item.previous_codes || []).join(" ")} ${(item.aliases || []).join(" ")} ${
      item.category || ""
    }`.toLowerCase(),
  }))
}
export function selectTools(
  index: ReturnType<typeof indexTools>,
  search: string,
  kind: string,
  availability: string,
  sort: Sort
) {
  const term = search.trim().toLowerCase()
  return sortRows(
    index
      .filter(
        ({ item, text }) =>
          (kind === "all" || (item.kind || "tool") === kind) &&
          (availability === "all" ||
            (availability === "available" && item.available_quantity > 0) ||
            (availability === "low" &&
              item.quantity_recorded !== false &&
              item.available_quantity <= item.minimum_quantity) ||
            (availability === "unrecorded" && item.quantity_recorded === false)) &&
          text.includes(term)
      )
      .map((row) => row.item),
    sort,
    (item, key) =>
      ["warehouse_quantity", "all_rig_quantity", "total_quantity"].includes(key) &&
      item.quantity_recorded === false
        ? null
        : (item[key as keyof Tool] as string | number)
  )
}
export function toolPage(items: Tool[], page: number) {
  const pages = Math.max(1, Math.ceil(items.length / TOOL_PAGE_SIZE))
  const current = Math.min(pages, Math.max(1, page))
  const start = (current - 1) * TOOL_PAGE_SIZE
  return {
    rows: items.slice(start, start + TOOL_PAGE_SIZE),
    page: current,
    pages,
    from: items.length ? start + 1 : 0,
    to: Math.min(items.length, start + TOOL_PAGE_SIZE),
  }
}

export function possibleDuplicates(tools: Tool[], name: string, code: string, aliases: string[]) {
  const normal = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
  const names = [name, ...aliases].map(normal).filter(Boolean)
  const key = normal(code)
  return tools
    .map((item) => {
      const exact = !!key && normal(item.code) === key
      let rank = exact ? 2 : 0
      for (const candidate of [item.name, ...(item.aliases || [])].map(normal)) {
        for (const term of names) {
          if (candidate.replaceAll(" ", "") === term.replaceAll(" ", "")) rank = Math.max(rank, 1)
          else {
            const tokens = new Set(term.split(" "))
            const words = new Set(candidate.split(" "))
            const matches = [...words].filter((word) => tokens.has(word)).length
            rank = Math.max(rank, (2 * matches) / (words.size + tokens.size))
          }
        }
      }
      return { item, rank, exact }
    })
    .filter((match) => match.rank >= 0.74)
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 5)
}
