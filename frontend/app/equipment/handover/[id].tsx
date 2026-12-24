import { KitCheckRecord } from "feature/equipment/component/kit-checklist"
import { ScrollView, useWindowDimensions, View } from "react-native"
import { Image } from "expo-image"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { PATH } from "route/path"
import { useApi } from "lib/hook"
import { fileUrl } from "lib/api"
import { recordDate, type EquipmentHandover } from "lib/type/equipment-handover"
import { EquipmentSignature } from "feature/equipment/component/equipment-signature"
import { Body, Button, Card, ErrorState, H3, Header, Label, Loading } from "component/ui"
import { spacing, useTheme } from "design/theme"

export default function HandoverDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const query = useApi<EquipmentHandover>(`/equipment-handover/${encodeURIComponent(id)}`)
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const desktop = useWindowDimensions().width >= 1000
  const router = useRouter()
  const row = query.data
  const fields = row
    ? [
        ["Action", row.action],
        ["Event time", recordDate(row.event_time)],
        ["Recorded by", row.recorded_by],
        ["Verification", row.verification_status || (row.signature_waived ? "Not checked" : "—")],
        ["Handed over by", row.handed_over_by],
        ["Received by", row.received_by],
        ["Rig no.", row.rig_number],
        ["Destination", row.destination],
        ["Warehouse", row.warehouse_id],
        ["Due back", row.indefinite ? "Indefinite" : recordDate(row.due_back)],
        ["Condition", row.condition],
        ["Accessory check", row.accessory_check],
        ["Missing items or damage", row.missing_items_damage],
        ["Photo reference", row.photo_reference],
        ["Notes", row.notes],
      ]
    : []
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header
        title={row?.record_number ? `Handover RN ${row.record_number}` : "Handover record"}
        subtitle={row ? `${row.equipment_code} · ${row.equipment_name || ""}` : undefined}
      />
      {query.isLoading ? (
        <Loading />
      ) : query.isError ? (
        <ErrorState message={query.error.message} onRetry={query.refetch} />
      ) : (
        row && (
          <ScrollView
            contentContainerStyle={{
              padding: spacing.lg,
              gap: spacing.lg,
              paddingBottom: insets.bottom + spacing.xl,
              maxWidth: 1150,
              width: "100%",
              alignSelf: "center",
            }}
          >
            <Card style={{ gap: spacing.md }}>
              <H3>Linked equipment</H3>
              <Body>
                {row.equipment_code} · {row.equipment_name}
              </Body>
              <Button
                title="Open Equipment Register record"
                variant="secondary"
                onPress={() =>
                  router.push({ pathname: PATH.EQUIPMENT_DETAIL, params: { id: row.equipment_id } })
                }
              />
            </Card>
            {row.source === "microsoft_lists_csv" && (
              <Body>
                Imported historical record.{" "}
                {row.action === "Confirmed track"
                  ? "This confirms tracking, not a signed collection. "
                  : ""}
                {row.date_precision === "date"
                  ? "The source supplies a date only; no event time has been invented. "
                  : ""}
                The original CSV does not provide a drawn signature.
              </Body>
            )}
            {row.signature_waived && (
              <Body>
                Admin custody confirmation: no collector signature was obtained and the equipment
                was not inspected. Condition and missing contents are to be determined.
              </Body>
            )}
            <View style={{ borderWidth: 1, borderColor: colors.border }}>
              {fields.map(([label, value]) => (
                <View
                  key={label}
                  style={{
                    flexDirection: "row",
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                    padding: 10,
                    gap: 12,
                  }}
                >
                  <View style={{ width: desktop ? 180 : 115, flexShrink: 0 }}>
                    <Label>{label}</Label>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Body>{value || "—"}</Body>
                  </View>
                </View>
              ))}
            </View>
            <KitCheckRecord
              items={row.kit_checklist}
              returning={row.action === "Returned" || row.action === "Return"}
            />
            {!!row.stock_takes?.length && (
              <Card style={{ gap: spacing.sm }}>
                <H3>Stock taken at this sign-out</H3>
                {row.stock_takes.map((item) => (
                  <View key={`${item.name}-${item.bin_code}`}>
                    <Body>
                      {item.name} · {item.sku}
                    </Body>
                    <Body>
                      {item.quantity} {item.unit} from {item.bin_code}
                    </Body>
                  </View>
                ))}
              </Card>
            )}
            {!!row.photos?.length && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
                {row.photos.map((photo) => (
                  <Image
                    key={photo}
                    source={{ uri: fileUrl(photo) }}
                    style={{ width: desktop ? 220 : 150, height: 160 }}
                    contentFit="contain"
                  />
                ))}
              </View>
            )}
            {row.collector_signature?.length ? (
              <EquipmentSignature value={row.collector_signature} />
            ) : (
              <Body>No collector signature supplied for this record.</Body>
            )}
          </ScrollView>
        )
      )}
    </View>
  )
}
