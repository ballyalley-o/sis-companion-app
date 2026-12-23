import { VarianceSummary } from "feature/count/component/variance-summary"
import { warehouseOptions } from "config/warehouse"
import { BinSelector } from "feature/warehouse/component/bin-selector"
import { FeatureGate } from "component/feature-gate"
import { PATH } from "route/path"
import { useState } from "react"
import { FlatList, RefreshControl, Pressable, View } from "react-native"
import { useRouter } from "expo-router"
import { useQueryClient } from "@tanstack/react-query"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { api } from "lib/api"
import { useAuth } from "state/auth"
import { fmtDate, useApi } from "lib/hook"
import {
  Body,
  Button,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  ErrorState,
  Field,
  H3,
  Header,
  IconButton,
  Label,
  Loading,
  Mono,
  Row,
  Sheet,
  StatusPill,
  useToast,
} from "component/ui"
import { makeStyles, spacing, useTheme } from "design/theme"

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
}))

function Counts() {
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const toast = useToast()
  const qc = useQueryClient()
  const { user } = useAuth()
  const q = useApi<any[]>("/counts")
  const [reportId, setReportId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<"stocktake" | "cycle">("cycle")
  const [wh, setWh] = useState(user?.warehouse_id || "QLD")
  const [name, setName] = useState("")
  const [sel, setSel] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const bins = useApi<any[]>(open ? `/bins?warehouse_id=${wh}` : null)

  const create = async () => {
    setBusy(true)
    try {
      const c = await api("/counts", {
        method: "POST",
        body: {
          warehouse_id: wh,
          type,
          bin_ids: type === "cycle" ? sel : [],
          name,
        },
      })
      qc.invalidateQueries()
      setOpen(false)
      setSel([])
      router.push({ pathname: PATH.COUNT_DETAIL, params: { id: c.id } })
    } catch (e: any) {
      toast(e.message, "error")
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={s.root} testID="counts-screen">
      {reportId && (
        <VarianceSummary countId={reportId} onClose={() => setReportId(null)} />
      )}
      <Header
        title="Counts"
        subtitle="Stocktakes & cycle counts"
        right={
          <IconButton
            testID="counts-new-button"
            icon="plus"
            onPress={() => setOpen(true)}
          />
        }
      />
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={(q.error as Error).message} onRetry={q.refetch} />
      ) : (
        <FlatList
          data={q.data}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{
            padding: spacing.lg,
            gap: spacing.md,
            paddingBottom: insets.bottom + spacing.xl,
          }}
          refreshControl={
            <RefreshControl
              tintColor={colors.brandPrimary}
              refreshing={q.isRefetching}
              onRefresh={() => {
                void q.refetch()
              }}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="clipboard-check-outline"
              title="No counts yet"
              text="Start a cycle count on a few bins or a full stocktake"
            />
          }
          renderItem={({ item: c }) => (
            <Card
              testID={`count-card-${c.number}`}
              onPress={() =>
                router.push({
                  pathname: PATH.COUNT_DETAIL,
                  params: { id: c.id },
                })
              }
              style={{ gap: spacing.sm }}
            >
              <Row style={{ justifyContent: "space-between" }}>
                <Mono>{c.number}</Mono>
                <StatusPill status={c.status} />
              </Row>
              <Body style={{ color: colors.onSurface, fontWeight: "700" }}>
                {c.name} · {c.warehouse_id}
              </Body>
              <Label>
                {c.progress}/{c.total} counted · {c.variances} variance(s) ·{" "}
                {fmtDate(c.created_at)}
              </Label>
              <Pressable
                testID={`count-summary-${c.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Variance summary for ${c.number}`}
                onPress={(event) => {
                  event.stopPropagation()
                  setReportId(c.id)
                }}
                style={{ alignSelf: "flex-start", paddingVertical: 8 }}
              >
                <Body style={{ color: colors.brandPrimary, fontWeight: "700" }}>
                  Variance summary / download
                </Body>
              </Pressable>
            </Card>
          )}
        />
      )}
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        testID="new-count-sheet"
      >
        <H3>New count</H3>
        <Row>
          <Chip
            testID="count-type-cycle"
            label="Cycle count"
            selected={type === "cycle"}
            onPress={() => setType("cycle")}
          />
          <Chip
            testID="count-type-stocktake"
            label="Full stocktake"
            selected={type === "stocktake"}
            onPress={() => setType("stocktake")}
          />
        </Row>
        {user?.role === "admin" && (
          <View style={{ marginHorizontal: -spacing.xl }}>
            <ChipRow
              testIDPrefix="count-wh"
              value={wh}
              onChange={(v) => {
                setWh(v)
                setSel([])
              }}
              options={[...warehouseOptions]}
            />
          </View>
        )}
        <Field
          testID="count-name-input"
          placeholder="Name (optional)"
          value={name}
          onChangeText={setName}
        />
        {type === "cycle" && (
          <View style={{ gap: spacing.sm }}>
            <Label>Select bins ({sel.length})</Label>
            <BinSelector
              testID="count-bins"
              bins={bins.data || []}
              selected={sel}
              onChange={setSel}
              multiple
              loading={bins.isLoading}
              error={bins.error}
              onRetry={bins.refetch}
            />
          </View>
        )}
        <Button
          testID="count-create-button"
          title="Start count"
          icon="play"
          loading={busy}
          disabled={type === "cycle" && sel.length === 0}
          onPress={create}
        />
      </Sheet>
    </View>
  )
}

export default function FeatureScreen() {
  return (
    <FeatureGate feature="stocktake">
      <Counts />
    </FeatureGate>
  )
}
