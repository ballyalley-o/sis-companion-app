import { PATH } from "route/path"
import { RequestTotal } from "feature/request/component/request-total"
import { requestAssignmentLabel, canReviewRequest, isStaff, useAuth } from "state/auth"
import { useFeatures } from "lib/feature"
import { useState } from "react"
import { ScrollView, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQueryClient } from "@tanstack/react-query"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { api } from "lib/api"
import { fmtDate, useApi } from "lib/hook"
import {
  Body,
  Button,
  Card,
  ErrorState,
  Field,
  H3,
  Header,
  Label,
  Loading,
  Mono,
  Row,
  StatusPill,
  useToast,
} from "component/ui"
import { makeStyles, spacing, useTheme } from "design/theme"
import { useDecision } from "component/decision"

const useStyles = makeStyles((c) => ({ root: { flex: 1, backgroundColor: c.surface } }))

export default function RequestDetail() {
  const router = useRouter()
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const toast = useToast()
  const qc = useQueryClient()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { user } = useAuth()
  const q = useApi<any>(`/requests/${id}`)
  const d = useDecision()
  const r = q.data
  const mode = useApi<{ provider: string }>("/inventory-mode")
  const internal = mode.data?.provider === "internal"
  const features = useFeatures()
  const [purchaseBusy, setPurchaseBusy] = useState(false)
  const [reference, setReference] = useState("")
  const purchase = async (link = false) => {
    if (purchaseBusy) return
    setPurchaseBusy(true)
    try {
      await api(`/requests/${id}/purchase${link ? "/link" : ""}`, {
        method: "POST",
        ...(link ? { body: { reference } } : {}),
      })
      await qc.invalidateQueries()
      toast(link ? "Zoho purchase order linked" : "Purchase draft prepared for warehouse review")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update purchase", "error")
    } finally {
      setPurchaseBusy(false)
    }
  }

  const cancel = async () => {
    try {
      await api(`/requests/${id}/cancel`, { method: "POST" })
      toast("Request cancelled", "info")
      qc.invalidateQueries()
    } catch (e: any) {
      toast(e.message, "error")
    }
  }

  return (
    <View style={s.root} testID="request-detail-screen">
      <Header
        title={r?.number || "Request"}
        subtitle={r ? `${r.type} · ${r.warehouse_id}` : undefined}
      />
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={(q.error as Error).message} onRetry={q.refetch} />
      ) : (
        r && (
          <ScrollView
            contentContainerStyle={{
              padding: spacing.lg,
              gap: spacing.lg,
              paddingBottom: insets.bottom + spacing.xl,
            }}
          >
            <Card style={{ gap: spacing.sm }}>
              <Row style={{ justifyContent: "space-between" }}>
                <StatusPill status={r.type} />
                <StatusPill status={r.status} testID="request-detail-status" />
              </Row>
              <H3>{r.driller_name}</H3>
              <Body>
                {requestAssignmentLabel(r)} · submitted by {r.submitted_by}
              </Body>
              {r.request_date && <Body>Request date: {r.request_date}</Body>}
              <Label>Submitted {fmtDate(r.created_at)}</Label>
              {!!r.notes && <Body style={{ color: colors.onSurface }}>“{r.notes}”</Body>}
            </Card>
            {((r.status === "pending" && (r.submitted_by_id === user?.id || canReviewRequest(user, r))) || (r.status === "approved" && internal && canReviewRequest(user, r))) && <Button testID="request-detail-edit" title={r.status === "approved" ? "Adjust request" : "Edit request"} icon="pencil" variant="secondary" onPress={() => router.push({ pathname: PATH.REQUEST_NEW, params: { edit_id: r.id } })} />}
            <Card style={{ gap: spacing.md }}>
              <H3>Request recap</H3>
              <Body>
                Verify the product, bin and quantity below.{" "}
                {r.status === "pending"
                  ? "Stock changes only after approval."
                  : "This is the recorded request."}
              </Body>
              {r.items.map((it: any) => (
                <Row key={it.product_id + it.bin_id} style={{ justifyContent: "space-between" }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Mono>{it.sku}</Mono>
                    <Body>
                      {it.name} · bin {it.bin_code}
                    </Body>
                  </View>
                  <Body style={{ color: colors.onSurface, fontSize: 22, fontWeight: "800" }}>
                    {r.type === "take" ? "−" : "+"}
                    {it.qty} {it.unit || "ea"}
                  </Body>
                </Row>
              ))}
              <RequestTotal lines={r.items} />
            </Card>
            {(r.shortage?.length > 0 || r.purchase) && (
              <Card style={{ gap: spacing.md }} testID="request-purchase-review">
                <H3>{r.purchase ? "Awaiting purchase" : "Stock shortage"}</H3>
                <Body>
                  Warehouse totals are checked across all bins. Stock is not reserved until
                  fulfilment.
                </Body>
                {(r.purchase?.items || r.shortage).map((item: any) => (
                  <View key={item.product_id} style={{ gap: spacing.xs }}>
                    <Mono>{item.sku}</Mono>
                    <Body>{item.name}</Body>
                    <Body>
                      Requested {item.requested_qty} · on hand at review {item.available_qty} ·
                      purchase {item.qty} {item.unit}
                    </Body>
                  </View>
                ))}
                {r.purchase && (
                  <>
                    <Mono>{r.purchase.number}</Mono>
                    <Body>
                      {internal
                        ? "This internal purchase draft has not been sent to a supplier. Arrange the purchase, receive stock into the requested bin, then return here to approve the request."
                        : "This SIS purchase draft has not been sent to a supplier. Create and approve the PO in Zoho, then link its reference below."}
                    </Body>
                    {r.purchase.zoho_number && <Body>Zoho PO: {r.purchase.zoho_number}</Body>}
                    <Body>
                      Receive the delivery into the requested bins, then approve the original
                      request. No partial issue is recorded.
                    </Body>
                  </>
                )}
                {canReviewRequest(user, r) && r.status === "pending" && !r.purchase && (
                  <Button
                    title="Request purchase"
                    icon="cart-plus"
                    loading={purchaseBusy}
                    onPress={() => purchase()}
                  />
                )}
                {!internal &&
                  features.enabled("zoho_purchase_orders") &&
                  isStaff(user) &&
                  r.status === "awaiting_purchase" &&
                  !r.purchase?.zoho_id && (
                    <>
                      <Field
                        label="Zoho PO reference"
                        value={reference}
                        onChangeText={setReference}
                        placeholder="PO number or reference"
                      />
                      <Button
                        title="Link Zoho PO"
                        loading={purchaseBusy}
                        disabled={reference.trim().length < 2}
                        onPress={() => purchase(true)}
                      />
                    </>
                  )}
              </Card>
            )}
            {r.zoho_txn_id && (
              <Card testID="request-zoho-txn">
                <Label>
                  {r.zoho_mode === "internal"
                    ? (r.original_approval ? "Original internal approval movement" : "Internal inventory movement")
                    : "Zoho inventory adjustment"}
                </Label>
                <Mono>{r.zoho_txn_id}</Mono>
                <Label>
                  {r.zoho_mode === "internal"
                    ? "Recorded in SIS only"
                    : r.zoho_mode === "mock"
                      ? "Simulated (mock mode)"
                      : "Posted to Zoho"}
                </Label>
              </Card>
            )}
            <Card style={{ gap: spacing.sm }}>
              <Label>Audit trail</Label>
              {r.history.map((h: any, i: number) => (
                <Row key={i} style={{ alignItems: "flex-start" }}>
                  <StatusPill status={h.status} />
                  <View style={{ flex: 1 }}>
                    <Body style={{ color: colors.onSurface }}>{h.by}</Body>
                    <Label>{fmtDate(h.at)}</Label>
                    {["edited", "adjusted"].includes(h.action) && <Body>Request {h.action === "adjusted" ? "adjusted" : "edited"} · revision {h.revision}</Body>}
                    {!!h.note && <Body>{h.note}</Body>}
                    {["edited", "adjusted"].includes(h.action) && <View style={{ gap: 4 }}>
                      {h.stock_changes?.map((change: any) => <Body key={`${change.product_id}:${change.bin_id}`} style={{ fontSize: 12 }}>{change.name} · {change.bin_code} · stock {change.before} → {change.after} ({change.delta > 0 ? "+" : ""}{change.delta})</Body>)}
                      <Label>Previous request</Label>
                      {h.before?.items?.map((line: any) => <Body key={`${line.product_id}:${line.bin_id}`} style={{ fontSize: 12 }}>{line.name} · {line.qty} {line.unit} · {line.bin_code}</Body>)}
                      <Body style={{ fontSize: 12 }}>{h.before?.driller_name} · {h.before?.rig_number || h.before?.department} · {h.before?.request_date || "No date"}</Body>
                      {!!h.before?.notes && <Body style={{ fontSize: 12 }}>Previous notes: {h.before.notes}</Body>}
                    </View>}
                  </View>
                </Row>
              ))}
            </Card>
            {canReviewRequest(user, r) && ["pending", "awaiting_purchase"].includes(r.status) && (
              <Row>
                <Button
                  testID="request-detail-approve"
                  title="Approve"
                  variant="success"
                  icon="check-bold"
                  large
                  style={{ flex: 1 }}
                  loading={d.busy === r.id + "a"}
                  onPress={() => d.approve(r)}
                />
                {r.status === "pending" && (
                  <Button
                    testID="request-detail-reject"
                    title="Reject"
                    variant="danger"
                    icon="close-thick"
                    large
                    style={{ flex: 1 }}
                    onPress={() => d.startReject(r)}
                  />
                )}
              </Row>
            )}
            {r.status === "pending" && r.submitted_by_id === user?.id && (
              <Button
                testID="request-detail-cancel"
                title="Cancel request"
                variant="secondary"
                icon="cancel"
                onPress={cancel}
              />
            )}
          </ScrollView>
        )
      )}
      {d.sheet}
    </View>
  )
}
