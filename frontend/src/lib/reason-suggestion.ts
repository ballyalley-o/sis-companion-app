import { storage } from "util/storage"

type Entry = { text: string; count: number; at: number }
const preset = ["Stocktake", "Stock correction", "Damaged", "Missing item"]
let account = "",
  generation = 0,
  entries: Entry[] = []
const listener = new Set<() => void>()
const emit = () => listener.forEach((fn) => fn())
export const subscribeReason = (fn: () => void) => {
  listener.add(fn)
  return () => {
    listener.delete(fn)
  }
}
export const reasonSnapshot = () => entries
export async function setReasonAccount(id: string | null) {
  const next = id || ""
  if (next === account) return
  account = next
  const version = ++generation
  entries = []
  emit()
  if (!next) return
  try {
    const saved = await storage.getItem<string>(`sis_reason_${next}`, "[]")
    const parsed = JSON.parse(saved || "[]")
    if (generation !== version) return
    const stored: Entry[] = Array.isArray(parsed)
      ? parsed
          .filter(
            (row) =>
              row &&
              typeof row.text === "string" &&
              row.text.length >= 3 &&
              row.text.length <= 120 &&
              Number.isFinite(row.count) &&
              row.count > 0 &&
              Number.isFinite(row.at),
          )
          .slice(0, 20)
      : []
    entries = [
      ...entries,
      ...stored.filter(
        (row) => !entries.some((current) => current.text.toLowerCase() === row.text.toLowerCase()),
      ),
    ].slice(0, 20)
    emit()
  } catch {
    /* A device cache never prevents a stock operation. */
  }
}
export function reasonOptions(history: Entry[]) {
  const recent = [...history].sort((a, b) => b.at - a.at).slice(0, 2)
  const common = [...history].sort((a, b) => b.count - a.count || b.at - a.at)
  return [...recent, ...common, ...preset.map((text) => ({ text }))]
    .filter(
      (row, i, all) =>
        all.findIndex((other) => other.text.toLowerCase() === row.text.toLowerCase()) === i,
    )
    .slice(0, 5)
    .map((row) => row.text)
}
export function rememberReason(body: unknown, expectedAccount: string) {
  if (!account || account !== expectedAccount || !body || typeof body !== "object") return
  const found = new Set<string>()
  const inspect = (value: unknown, depth: number) => {
    if (!value || typeof value !== "object" || depth > 3) return
    for (const [key, item] of Object.entries(value)) {
      if (/^(reason|note|condition_note)$/.test(key) && typeof item === "string") {
        const text = item.trim().replace(/\s+/g, " ")
        if (text.length >= 3 && text.length <= 120) found.add(text)
      } else if (key === "items" && Array.isArray(item))
        item.forEach((row) => inspect(row, depth + 1))
    }
  }
  inspect(body, 0)
  if (!found.size) return
  const now = Date.now()
  for (const text of found) {
    const existing = entries.find((row) => row.text.toLowerCase() === text.toLowerCase())
    entries = [
      { text, count: (existing?.count || 0) + 1, at: now },
      ...entries.filter((row) => row !== existing),
    ].slice(0, 20)
  }
  emit()
  void storage.setItem(`sis_reason_${account}`, JSON.stringify(entries)).catch(() => {})
}
export const reasonAccount = () => account
