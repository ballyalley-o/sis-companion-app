import { useTheme } from "design/theme"
import { useEffect, useId, useRef, useState } from "react"
import { createPortal } from "react-dom"
import type { TipProps } from "./accessory-tip"

export function AccessoryTip({ name, detail, children }: TipProps) {
  const { colors } = useTheme()
  const id = useId()
  const anchor = useRef<HTMLButtonElement>(null)
  const [box, setBox] = useState<DOMRect | null>(null)
  const show = () => setBox(anchor.current?.getBoundingClientRect() ?? null)
  const close = () => setBox(null)
  const visible = !!box
  useEffect(() => {
    if (!visible) return
    const outside = (event: PointerEvent) => {
      if (!anchor.current?.contains(event.target as Node)) close()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close()
    }
    window.addEventListener("keydown", escape)
    window.addEventListener("pointerdown", outside, true)
    window.addEventListener("scroll", close, true)
    window.addEventListener("resize", close)
    return () => {
      window.removeEventListener("keydown", escape)
      window.removeEventListener("pointerdown", outside, true)
      window.removeEventListener("scroll", close, true)
      window.removeEventListener("resize", close)
    }
  }, [visible])
  return (
    <>
      <button
        ref={anchor}
        type="button"
        aria-label={name}
        aria-describedby={box ? id : undefined}
        style={{
          display: "flex",
          padding: 0,
          border: 0,
          background: "transparent",
          cursor: "pointer"
        }}
        onFocus={show}
        onBlur={close}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") show()
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") close()
        }}
        onClick={(event) => {
          event.stopPropagation()
          show()
        }}
      >
        {children}
      </button>
      {box &&
        createPortal(
          <div
            id={id}
            role="tooltip"
            style={{
              position: "fixed",
              zIndex: 99999,
              pointerEvents: "none",
              boxSizing: "border-box",
              left: Math.max(8, Math.min(window.innerWidth - 268, box.left)),
              ...(box.bottom > window.innerHeight / 2
                ? { bottom: window.innerHeight - box.top + 6 }
                : { top: box.bottom + 6 }),
              width: "max-content",
              maxWidth: "min(260px, calc(100vw - 16px))",
              overflowWrap: "anywhere",
              padding: "8px 12px",
              background: colors.surfaceSecondary,
              color: colors.onSurface,
              border: "1px solid " + colors.border,
              borderRadius: 4,
              boxShadow: "0 4px 16px #0002",
              font: "13px/1.5 Arial,sans-serif"
            }}
          >
            <strong>{name}</strong>
            <div>{detail}</div>
          </div>,
          document.body
        )}
    </>
  )
}
