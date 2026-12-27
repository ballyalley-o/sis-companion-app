import { motion, useTheme } from "design/theme"

export function InteractionStyle() {
  const { colors } = useTheme()
  return (
    <style>{`
      :where(button, [role="button"], [role="tab"], [role="link"], input, textarea):focus-visible {
        outline: 2px solid ${colors.info};
        outline-offset: -2px;
      }
      .sis-grid tbody tr:focus-within { background: ${colors.selection} }
      @media (hover: hover) {
        .sis-grid tbody tr:hover { background: ${colors.surfaceTertiary} }
        .sis-grid th button:hover { color: ${colors.onSurface} !important }
        :where([role="button"], [role="tab"]):not([aria-disabled="true"]):hover {
          box-shadow: inset 0 0 0 999px ${colors.onSurface}0b;
        }
      }
      @media (prefers-reduced-motion: no-preference) {
        [role="button"], [role="tab"], input, textarea, .sis-grid tr, .sis-grid button {
          transition: background-color ${motion.feedback}ms ease-out, color ${motion.feedback}ms ease-out,
            box-shadow ${motion.feedback}ms ease-out, border-color ${motion.feedback}ms ease-out;
        }
      }
    `}</style>
  )
}
