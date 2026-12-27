import { fonts, radius, spacing, useDensity, useTheme } from "design/theme"
import type { CSSProperties } from "react"

// Keep inventory tables aligned regardless of which screen owns the columns.
export function useTableStyle() {
  const { colors } = useTheme()
  const d = useDensity()
  const frame: CSSProperties = {
    width: "100%",
    overflow: "auto",
    borderRadius: radius.md,
    background: colors.surfaceSecondary,
    border: `1px solid ${colors.border}`,
  }
  const table: CSSProperties = {
    width: "100%",
    tableLayout: "fixed",
    borderCollapse: "separate",
    borderSpacing: 0,
    fontFamily: `${fonts.text}, sans-serif`,
    fontSize: d.body,
    color: colors.onSurface,
    fontVariantNumeric: "tabular-nums",
    lineHeight: 1.35,
  }
  const cell: CSSProperties = {
    boxSizing: "border-box",
    height: d.row,
    padding: `${spacing.xs}px ${d.inset}px`,
    textAlign: "left",
    verticalAlign: "middle",
    overflowWrap: "anywhere",
    borderBottom: `1px solid ${colors.divider}`,
  }
  const header: CSSProperties = {
    ...cell,
    position: "sticky",
    top: 0,
    zIndex: 1,
    paddingBlock: 0,
    background: colors.surfaceTertiary,
    borderBottomColor: colors.border,
    fontWeight: 700,
    fontSize: 12,
    color: colors.muted,
  }
  return { frame, table, header, cell }
}
