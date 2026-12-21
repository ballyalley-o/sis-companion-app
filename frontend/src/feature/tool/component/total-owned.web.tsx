import { useCallback, useEffect, useId, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useTheme, fonts } from "design/theme"
import { HoldingDetails } from "./holding-details"
type Props = {
  id: string
  name: string
  quantity: number
  unit: string
  recorded: boolean
  warehouse: string
}
export function TotalOwned({ id, name, quantity, unit, recorded, warehouse }: Props) {
  const { colors } = useTheme()
  const [open, setOpen] = useState(false)
  const pinned = useRef(false)
  const ignoreFocus = useRef(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const panelId = useId()
  const [position, setPosition] = useState({
    left: 8,
    top: 8,
    bottom: undefined as number | undefined,
    width: 340,
    maxHeight: 400,
  })
  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }, [])
  const close = useCallback(() => {
    cancel()
    pinned.current = false
    setOpen(false)
  }, [cancel])
  const restoreFocus = useCallback(() => {
    close()
    ignoreFocus.current = true
    trigger.current?.focus()
    ignoreFocus.current = false
  }, [close])
  const place = useCallback(() => {
    const rect = trigger.current?.getBoundingClientRect()
    if (!rect) return
    const width = Math.max(180, Math.min(340, window.innerWidth - 16))
    const above = rect.top > window.innerHeight / 2
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
    const value = {
      left,
      width,
      top: above ? undefined : rect.bottom + 6,
      bottom: above ? window.innerHeight - rect.top + 6 : undefined,
      maxHeight: Math.max(140, (above ? rect.top : window.innerHeight - rect.bottom) - 20),
    }
    setPosition((previous) =>
      JSON.stringify(previous) === JSON.stringify(value) ? previous : (value as typeof previous),
    )
  }, [])
  const show = useCallback(() => {
    cancel()
    place()
    document.dispatchEvent(new CustomEvent("sis:tool-holdings-open", { detail: panelId }))
    setOpen(true)
  }, [cancel, place, panelId])
  const leave = () => {
    cancel()
    if (!pinned.current) timer.current = setTimeout(close, 220)
  }
  useEffect(() => () => cancel(), [cancel])
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      const target = event.target as Node
      if (!panel.current?.contains(target) && !trigger.current?.contains(target)) close()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        restoreFocus()
      }
    }
    const another = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== panelId) close()
    }
    document.addEventListener("sis:tool-holdings-open", another)
    document.addEventListener("pointerdown", outside)
    document.addEventListener("keydown", key)
    window.addEventListener("resize", place)
    window.addEventListener("scroll", place, true)
    return () => {
      document.removeEventListener("sis:tool-holdings-open", another)
      document.removeEventListener("pointerdown", outside)
      document.removeEventListener("keydown", key)
      window.removeEventListener("resize", place)
      window.removeEventListener("scroll", place, true)
    }
  }, [open, close, place, restoreFocus, panelId])
  const label = `Total owned for ${name}: ${recorded ? `${quantity} ${unit}. Show rig holdings` : "quantity not recorded"}`
  return (
    <>
      <button
        ref={trigger}
        type="button"
        data-testid={`tool-total-${id}`}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        disabled={!recorded}
        onPointerEnter={(event) => {
          if (recorded && event.pointerType !== "touch") {
            cancel()
            timer.current = setTimeout(show, 150)
          }
        }}
        onPointerLeave={leave}
        onFocus={() => {
          if (recorded && !ignoreFocus.current) show()
        }}
        onBlur={(event) => {
          if (!pinned.current && !panel.current?.contains(event.relatedTarget)) leave()
        }}
        onClick={() => {
          if (pinned.current) close()
          else {
            pinned.current = true
            show()
          }
        }}
        style={{
          background: "none",
          border: 0,
          padding: "6px 2px",
          minHeight: 34,
          color: colors.onSurface,
          font: "inherit",
          fontWeight: 700,
          textDecoration: recorded ? "underline" : "none",
          textUnderlineOffset: 3,
          cursor: recorded ? "pointer" : "default",
          textAlign: "left",
        }}
      >
        {recorded ? `${quantity} ${unit}` : "—"}
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            id={panelId}
            role="dialog"
            aria-label={`Tool holdings for ${name}`}
            data-testid={`tool-holdings-${id}`}
            onPointerEnter={cancel}
            onPointerLeave={leave}
            style={{
              position: "fixed",
              zIndex: 10000,
              ...position,
              overflow: "auto",
              boxSizing: "border-box",
              padding: 14,
              background: colors.surfaceSecondary,
              color: colors.onSurface,
              fontFamily: `${fonts.text}, sans-serif`,
              border: `1px solid ${colors.border}`,
              borderRadius: 3,
              boxShadow: "0 8px 28px rgba(0,0,0,.25)",
            }}
          >
            <button
              type="button"
              aria-label="Close tool holdings"
              onClick={restoreFocus}
              style={{
                float: "right",
                marginLeft: 8,
                minHeight: 32,
                border: 0,
                background: "none",
                color: colors.onSurface,
                cursor: "pointer",
                font: "inherit",
              }}
            >
              Close ×
            </button>
            <HoldingDetails id={id} warehouse={warehouse} />
          </div>,
          document.body,
        )}
    </>
  )
}
