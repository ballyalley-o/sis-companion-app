export const monthName = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]
export function parseDate(value: string): string | null {
  const text = value.trim()
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  const display = /^(\d{1,2})[- /]([A-Za-z]{3}|\d{1,2})[- /](\d{4})$/.exec(text)
  if (!iso && !display) return null
  const year = Number(iso?.[1] || display?.[3]),
    month = iso
      ? Number(iso[2])
      : /^\d+$/.test(display![2])
        ? Number(display![2])
        : monthName.findIndex((name) => name.toLowerCase() === display![2].toLowerCase()) + 1,
    day = Number(iso?.[3] || display?.[1])
  const test = new Date(Date.UTC(year, month - 1, day))
  if (
    year < 1900 ||
    year > 2200 ||
    test.getUTCFullYear() !== year ||
    test.getUTCMonth() !== month - 1 ||
    test.getUTCDate() !== day
  )
    return null
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}
export function displayDate(value?: string | null) {
  const iso = value && parseDate(value.slice(0, 10))
  if (!iso) return value || ""
  const [year, month, day] = iso.split("-")
  return `${day}-${monthName[Number(month) - 1]}-${year}`
}
export function calendarCells(year: number, month: number) {
  const first = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return [
    ...Array.from({ length: first }, () => null),
    ...Array.from(
      { length: days },
      (_, index) =>
        `${year}-${String(month + 1).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`,
    ),
  ]
}
