import { Pressable } from "react-native"
import { useRouter } from "expo-router"
import { Body } from "component/ui"
import { PATH } from "route/path"
import { recordDate } from "lib/type/equipment-handover"

export type HandoverSummary = {
  id: string
  record_number?: string
  action: string
  event_time?: string
  notes?: string
  recorded_by?: string
  handed_over_by?: string
  received_by?: string
  condition?: string
}
export function handoverSummary(record: HandoverSummary) {
  return [
    record.action,
    recordDate(record.event_time),
    record.recorded_by || record.handed_over_by,
    record.received_by,
    record.condition,
    record.notes,
  ]
    .filter(Boolean)
    .join(" · ")
}
export function HandoverLink({ record }: { record: HandoverSummary }) {
  const router = useRouter()
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Open handover RN ${record.record_number || "legacy"}`}
      accessibilityHint={handoverSummary(record)}
      onPress={() =>
        router.push({
          pathname: PATH.EQUIPMENT_HANDOVER,
          params: { id: record.record_number || record.id },
        })
      }
    >
      <Body style={{ fontSize: 13, fontWeight: "600" }}>RN {record.record_number || "Legacy"}</Body>
    </Pressable>
  )
}
