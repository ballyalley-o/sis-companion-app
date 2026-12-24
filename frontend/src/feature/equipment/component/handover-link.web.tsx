import { PATH } from "route/path"
import { useId, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "expo-router"
import { useTheme } from "design/theme"
import { recordDate } from "lib/type/equipment-handover"
import type { HandoverSummary } from "./handover-link"

export function HandoverLink({ record }: { record: HandoverSummary }) {
  const { colors } = useTheme()
  const router = useRouter()
  const anchor = useRef<HTMLAnchorElement>(null)
  const id = useId()
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)
  const show = () => {
    const box = anchor.current?.getBoundingClientRect()
    if (box)
      setPosition({
        left: Math.max(8, Math.min(window.innerWidth - 328, box.left)),
        top: Math.max(8, Math.min(window.innerHeight - 210, box.bottom + 6)),
      })
  }
  const target = record.record_number || record.id
  return (
    <>
      <a
        ref={anchor}
        href={PATH.EQUIPMENT_HANDOVER.replace("[id]", encodeURIComponent(target))}
        aria-label={`Open handover RN ${record.record_number || "legacy"}`}
        aria-describedby={position ? id : undefined}
        onMouseEnter={show}
        onMouseLeave={() => setPosition(null)}
        onFocus={show}
        onBlur={() => setPosition(null)}
        onClick={(event) => {
          if (!event.ctrlKey && !event.metaKey && !event.shiftKey && event.button === 0) {
            event.preventDefault()
            setPosition(null)
            router.push(
              PATH.EQUIPMENT_HANDOVER.replace("[id]", encodeURIComponent(target)) as never,
            )
          }
        }}
        style={{
          color: colors.onSurface,
          fontSize: 13,
          fontWeight: 600,
          textDecoration: "underline",
          textUnderlineOffset: 3,
        }}
      >
        RN {record.record_number || "Legacy"}
      </a>
      {position &&
        createPortal(
          <div
            id={id}
            role="tooltip"
            style={{
              position: "fixed",
              ...position,
              zIndex: 99999,
              width: 320,
              maxWidth: "calc(100vw - 16px)",
              maxHeight: 200,
              padding: 12,
              background: colors.surfaceSecondary,
              color: colors.onSurface,
              border: `1px solid ${colors.border}`,
              boxShadow: "0 4px 20px #0003",
              font: "13px/1.5 Arial,sans-serif",
              pointerEvents: "none",
              overflow: "hidden",
            }}
          >
            <strong>{record.action}</strong>
            <div>{recordDate(record.event_time)}</div>
            <div>
              {record.recorded_by || record.handed_over_by || "User not recorded"}
              {record.received_by ? ` → ${record.received_by}` : ""}
            </div>
            {record.condition && <div>Condition: {record.condition}</div>}
            <div
              style={{
                display: "-webkit-box",
                WebkitLineClamp: 4,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {record.notes}
            </div>
            <div>Click the record number for full history.</div>
          </div>,
          document.body,
        )}
    </>
  )
}
