import { useState } from "react"
import { View } from "react-native"
import { Body, Button, Card, H3, Label, Sheet } from "component/ui"
import { useAuth } from "state/auth"
import { useApi, fmtDate } from "lib/hook"
import { useRouter } from "expo-router"
import { targetPath } from "feature/conversion/model/identity"
import { PATH } from "route/path"

type Kind = "stock" | "tool" | "equipment"
export function ConversionHistory({ kind, id }: { kind: Kind; id: string }) {
  const { user } = useAuth()
  const router = useRouter()
  const [selected, setSelected] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const q = useApi<any>(
    user?.role === "admin"
      ? `/inventory-conversion?kind=${kind}&source_id=${encodeURIComponent(id)}`
      : null,
  )
  const detail = useApi<any>(selected ? `/inventory-conversion/${selected}?page=${page}` : null)
  if (user?.role !== "admin" || !q.data?.items?.length) return null
  return (
    <Card style={{ gap: 6 }}>
      <H3>Classification history</H3>
      {q.data.items.slice(0, 5).map((event: any) => (
        <View key={event.id} style={{ gap: 4 }}>
          <Label>
            {fmtDate(event.at)} · {event.user_name}
          </Label>
          <Body numberOfLines={2}>
            {event.quantity} unit(s) · {event.source_kind} → {event.targets[0]?.kind} ·{" "}
            {event.source_location} → {event.target_location}
          </Body>
          <Button
            compact
            title="View conversion & original history"
            variant="ghost"
            onPress={() => {
              setSelected(event.id)
              setPage(1)
            }}
          />
        </View>
      ))}
      <Sheet visible={!!selected} onClose={() => setSelected(null)}>
        <H3>Conversion and original history</H3>
        {detail.isLoading ? (
          <Body>Loading…</Body>
        ) : detail.isError ? (
          <Body>Could not load conversion history.</Body>
        ) : (
          detail.data && (
            <>
              <Body>
                {detail.data.source_snapshot.name} ·{" "}
                {detail.data.source_snapshot.code || detail.data.source_snapshot.sku}
              </Body>
              {!!detail.data.source_snapshot.serial_number && (
                <Body>Original serial: {detail.data.source_snapshot.serial_number}</Body>
              )}
              <Body>{detail.data.reason}</Body>
              <Label>
                {fmtDate(detail.data.at)} · {detail.data.user_name}
              </Label>
              <H3>Converted item</H3>
              {detail.data.targets.map((target: any) => (
                <Button
                  key={target.id}
                  compact
                  variant="secondary"
                  title={`${target.code} · ${target.name}`}
                  onPress={() => {
                    setSelected(null)
                    router.push(targetPath(target) as never)
                  }}
                />
              ))}
              {!!detail.data.prior_conversion_ids?.length && (
                <>
                  <H3>Earlier classification</H3>
                  {detail.data.prior_conversion_ids.map((identity: string) => (
                    <Button
                      key={identity}
                      compact
                      title="View earlier conversion"
                      variant="ghost"
                      onPress={() => {
                        setSelected(identity)
                        setPage(1)
                      }}
                    />
                  ))}
                </>
              )}
              <H3>Original source history</H3>
              <Body>
                Original entries remain attached to their original item. The linked history below
                shows the source at conversion time.
              </Body>
              {detail.data.source_history.items.map((event: any) => (
                <View key={event.id} style={{ paddingVertical: 6, gap: 2 }}>
                  <Label>
                    {fmtDate(event.event_time || event.at)} · {event.recorded_by || event.user_name}
                  </Label>
                  <Body>
                    {event.action || event.type}
                    {event.rig_delta
                      ? ` · rig quantity change ${event.rig_delta}`
                      : event.delta !== undefined
                        ? ` · quantity change ${event.delta}`
                        : ""}
                  </Body>
                  {!!(event.notes || event.note) && <Body>{event.notes || event.note}</Body>}
                  {!!event.record_number && (
                    <Button
                      compact
                      title={`Handover RN ${event.record_number}`}
                      variant="ghost"
                      onPress={() => {
                        setSelected(null)
                        router.push(
                          PATH.EQUIPMENT_HANDOVER.replace(
                            "[id]",
                            encodeURIComponent(event.record_number),
                          ) as never,
                        )
                      }}
                    />
                  )}
                </View>
              ))}
              <Button
                compact
                title="Previous history"
                variant="ghost"
                disabled={page === 1}
                onPress={() => setPage((value) => Math.max(1, value - 1))}
              />
              <Button
                compact
                title="More history"
                variant="ghost"
                disabled={!detail.data.source_history.has_more}
                onPress={() => setPage((value) => value + 1)}
              />
            </>
          )
        )}
        <Button title="Close" variant="ghost" onPress={() => setSelected(null)} />
      </Sheet>
    </Card>
  )
}
