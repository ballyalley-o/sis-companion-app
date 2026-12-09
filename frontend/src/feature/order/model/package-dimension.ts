import { PackageDimension, PackageKind } from "lib/type/order"

export const PACKAGE_LABEL: Record<PackageKind, string> = {
  pallet: "Pallet",
  carton: "Carton",
  stillage: "Stillage",
  other: "Other package",
}
export type PackageDraft = {
  kind: PackageKind
  package_number: number
  length_mm: string
  width_mm: string
  height_mm: string
}
export type PackageCounts = Record<PackageKind, number>
export function packageVolume(row: PackageDimension) {
  return (row.length_mm * row.width_mm * row.height_mm) / 1e9
}
export function packageDimensionLabel(row: PackageDimension) {
  const volume = Number(packageVolume(row).toPrecision(4))
  return `${PACKAGE_LABEL[row.kind]} ${row.package_number}: ${row.length_mm} x ${row.width_mm} x ${row.height_mm} mm (${volume} m3)`
}
export function packageDraft(rows: PackageDimension[] = []): PackageDraft[] {
  return rows.map((row) => ({
    ...row,
    length_mm: String(row.length_mm),
    width_mm: String(row.width_mm),
    height_mm: String(row.height_mm),
  }))
}
export function readPackageDimensions(
  rows: PackageDraft[],
  counts: PackageCounts,
): PackageDimension[] {
  const seen = new Set<string>()
  return rows.map((row) => {
    const key = `${row.kind}:${row.package_number}`
    if (seen.has(key) || row.package_number < 1 || row.package_number > counts[row.kind])
      throw new Error("Remove measurements for packages outside your packing totals")
    seen.add(key)
    const dimension = {
      ...row,
      length_mm: Number(row.length_mm),
      width_mm: Number(row.width_mm),
      height_mm: Number(row.height_mm),
    }
    if (
      [dimension.length_mm, dimension.width_mm, dimension.height_mm].some(
        (value) => !Number.isFinite(value) || value <= 0 || value > 100000,
      )
    )
      throw new Error(
        `Enter length, width and height in mm for ${PACKAGE_LABEL[row.kind]} ${row.package_number} (greater than 0, up to 100000)`,
      )
    return dimension
  })
}
