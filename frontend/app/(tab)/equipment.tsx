import { KitHighlight } from "feature/equipment/component/kit-highlight"
import { CurrentOwner } from "feature/equipment/component/current-owner"
import { NicknameChip } from "feature/equipment/component/nickname-chip"
import { HelpLink } from "component/help-link"
import { EquipmentWorkspace } from "feature/equipment/screen/equipment-workspace"
import { isStaff, isRegionalManager, useAuth } from "state/auth"
import { PATH } from "route/path"
import { useState } from "react"
import { FlatList, RefreshControl, Pressable, useWindowDimensions, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { fmtDate, useApi } from "lib/hook"
import { usesNativeTab } from "config/navigation"
import {
  Body,
  Button,
  Icon,
  Card,
  ChipRow,
  EmptyState,
  ErrorState,
  H1,
  IconButton,
  Label,
  Loading,
  Mono,
  Row,
  StatusPill,
} from "component/ui"
import { makeStyles, spacing, useTheme } from "design/theme"

type F = "all" | "available" | "out" | "overdue" | "mine"

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: {
    backgroundColor: c.surface,
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
    gap: spacing.xs,
  },
}))

export default function Equipment() {
  const params = useLocalSearchParams<{ filter?: F }>()
  const { user } = useAuth()
  if (isStaff(user))
    return (
      <EquipmentWorkspace key={params.filter || "all"} initialFilter={params.filter || "all"} />
    )
  return <EquipmentList key={params.filter || "all"} initialFilter={params.filter || "all"} />
}

function EquipmentList({ initialFilter }: { initialFilter: F }) {
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { user } = useAuth()
  const [f, setF] = useState<F>(initialFilter)
  const res = useApi<any[]>(`/equipment${f !== "all" ? `?status=${f}` : ""}`)
  const mobile = useWindowDimensions().width < 1000
  const [expanded, setExpanded] = useState<string | null>(null)
  const bottomChrome = usesNativeTab ? insets.bottom : 0

  return (
    <View style={s.root} testID="equipment-screen">
      <View style={[s.header, { paddingTop: insets.top + spacing.sm }]}>
        <Row style={{ paddingHorizontal: spacing.lg, justifyContent: "space-between" }}>
          <View>
            <H1>Equipment</H1>
            <Label>
              Borrow & return register{isRegionalManager(user) ? ` · ${user.warehouse_id}` : ""}
            </Label>
          </View>
          <Row>
            <HelpLink />
            <IconButton
              testID="equipment-scan-button"
              icon="qrcode-scan"
              onPress={() => router.push(PATH.SCAN)}
            />
          </Row>
        </Row>
        <ChipRow
          testIDPrefix="equipment-filter"
          value={f}
          onChange={setF}
          options={[
            { label: "All", value: "all" },
            { label: "Available", value: "available" },
            { label: "Signed out", value: "out" },
            { label: "Overdue", value: "overdue" },
            { label: "With me", value: "mine" },
          ]}
        />
      </View>
      {res.isLoading ? (
        <Loading />
      ) : res.isError ? (
        <ErrorState message={(res.error as Error).message} onRetry={res.refetch} />
      ) : (
        <FlatList
          data={res.data}
          keyExtractor={(e) => e.id}
          contentContainerStyle={{
            padding: spacing.lg,
            gap: spacing.md,
            paddingBottom: bottomChrome + spacing.xl,
          }}
          refreshControl={
            <RefreshControl
              tintColor={colors.brandPrimary}
              refreshing={res.isRefetching}
              onRefresh={() => {
                void res.refetch()
              }}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="toolbox-outline"
              title="Nothing here"
              text="No equipment matches this filter"
            />
          }
          renderItem={({ item: e }) => {
            if (!mobile)
              return (
                <Card
                  testID={`equipment-card-${e.code}`}
                  onPress={() =>
                    router.push({ pathname: PATH.EQUIPMENT_DETAIL, params: { id: e.id } })
                  }
                  style={e.overdue ? { borderColor: colors.error, borderWidth: 2 } : undefined}
                >
                  <Row style={{ alignItems: "flex-start" }}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Mono>{e.code}</Mono>
                      <Body style={{ color: colors.onSurface, fontWeight: "700" }}>{e.name}</Body>
                      <Label>
                        {e.category} · {e.warehouse_id}
                      </Label>
                      <Body>Serial: {e.serial_number || "Not recorded"}</Body>
                      <CurrentOwner asset={e} compact />
                      <NicknameChip equipment={e} />
                      <KitHighlight row={e} />
                      {e.current_loan && (
                        <Body style={{ fontSize: 13 }}>
                          {e.current_loan.driller_name} · {e.current_loan.rig_number} · due{" "}
                          {fmtDate(e.current_loan.due_at)}
                        </Body>
                      )}
                    </View>
                    <StatusPill
                      status={e.overdue ? "overdue" : e.status}
                      label={
                        e.status === "checked_out"
                          ? e.overdue
                            ? "Overdue"
                            : "Signed out"
                          : e.display_status || e.registry_status
                      }
                    />
                    {e.service_overdue && <StatusPill status="overdue" label="Service overdue" />}
                    {e.registration_expired && <StatusPill status="overdue" label="Rego expired" />}
                  </Row>
                </Card>
              )
            const key = `${f}:${e.id}`
            const isExpanded = expanded === key
            return (
              <Card
                testID={`equipment-card-${e.code}`}
                style={{
                  gap: spacing.md,
                  ...(e.overdue ? { borderColor: colors.error, borderWidth: 2 } : {}),
                }}
              >
                <Pressable
                  testID={`equipment-toggle-${e.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${isExpanded ? "Collapse" : "Expand"} ${e.code}`}
                  accessibilityState={{ expanded: isExpanded }}
                  onPress={() => setExpanded(isExpanded ? null : key)}
                  style={{ minHeight: 48, gap: spacing.sm }}
                >
                  <Row style={{ alignItems: "flex-start" }}>
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <Mono numberOfLines={1}>{e.code}</Mono>
                      <Body
                        numberOfLines={1}
                        style={{ color: colors.onSurface, fontWeight: "700" }}
                      >
                        {e.name}
                      </Body>
                    </View>
                    <Icon
                      name={isExpanded ? "chevron-up" : "chevron-down"}
                      size={22}
                      color={colors.muted}
                    />
                  </Row>
                  <Body style={{ fontSize: 12 }}>Serial: {e.serial_number || "Not recorded"}</Body>
                  <CurrentOwner asset={e} compact />
                  <NicknameChip equipment={e} />
                  <KitHighlight row={e} />
                  <View style={{ alignItems: "flex-start" }}>
                    <StatusPill
                      status={e.overdue ? "overdue" : e.status}
                      label={
                        e.status === "checked_out"
                          ? e.overdue
                            ? "Overdue"
                            : "Signed out"
                          : e.display_status || e.registry_status
                      }
                    />
                    {e.service_overdue && <StatusPill status="overdue" label="Service overdue" />}
                    {e.registration_expired && <StatusPill status="overdue" label="Rego expired" />}
                  </View>
                </Pressable>
                {isExpanded && (
                  <View
                    testID={`equipment-expanded-${e.id}`}
                    style={{
                      borderTopWidth: 1,
                      borderTopColor: colors.border,
                      paddingTop: spacing.md,
                      gap: spacing.md,
                    }}
                  >
                    <Label>
                      {e.category} · {e.warehouse_id}
                    </Label>
                    {e.current_loan && (
                      <Body>
                        {e.current_loan.driller_name} · {e.current_loan.rig_number} · due{" "}
                        {fmtDate(e.current_loan.due_at)}
                      </Body>
                    )}
                    <Button
                      title="View equipment"
                      variant="secondary"
                      onPress={() =>
                        router.push({ pathname: PATH.EQUIPMENT_DETAIL, params: { id: e.id } })
                      }
                    />
                  </View>
                )}
              </Card>
            )
          }}
        />
      )}
    </View>
  )
}
