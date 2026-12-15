import { rigClassificationOptions, rigClassificationLabel } from "feature/rig/model/classification"
import { rigLabel } from "feature/rig/model/label"
import { TabStrip } from "component/tab-strip"
import { RigUsageScreen } from "feature/usage/screen/rig-usage"
import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { hasMaintenanceDepartment, isStaff, useAuth } from "state/auth"
import { View, FlatList } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useApi } from "lib/hook"
import { PATH } from "route/path"
import {
  Body,
  Button,
  Card,
  ChipRow,
  Field,
  EmptyState,
  ErrorState,
  H3,
  Header,
  Label,
  Loading,
  Row,
  Sheet,
  useToast,
} from "component/ui"
import { spacing, useTheme } from "design/theme"

type Rig = {
  id: string
  nicknames?: string[]
  number: string
  legion_id?: string
  warehouse_id?: string
  classification?: string | null
  base_area?: string
}

export default function RigAccountList() {
  const { colors } = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user } = useAuth()
  const q = useApi<Rig[]>("/rig-accounts")
  const query = useQueryClient()
  const toast = useToast()
  const params = useLocalSearchParams<{ tab?: string }>()
  const tab = params.tab === "usage" && isStaff(user) ? "usage" : "account"
  const setTab = (value: string) => router.setParams({ tab: value })
  const [open, setOpen] = useState(false)
  const [number, setNumber] = useState("")
  const [warehouse, setWarehouse] = useState("QLD")
  const [base, setBase] = useState("")
  const [classification, setClassification] = useState("")
  const [busy, setBusy] = useState(false)
  const canCreate = user?.role === "admin"
  async function create() {
    if (!number.trim() || busy) return
    setBusy(true)
    try {
      const rig = await api<Rig>("/rigs", {
        method: "POST",
        body: {
          number: number.trim(),
          warehouse_id: warehouse,
          base_area: base.trim(),
          classification: classification || null,
        },
      })
      await query.invalidateQueries({
        predicate: (entry) =>
          entry.queryKey[0] === "/rig-accounts" ||
          entry.queryKey[0] === "/rigs" ||
          (typeof entry.queryKey[0] === "string" &&
            entry.queryKey[0].startsWith("/request-options")),
      })
      setOpen(false)
      setNumber("")
      setBase("")
      toast(`${rigLabel(rig)} added to ${rig.warehouse_id}`)
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not add rig", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header title="Rig accounts" subtitle="Crew, Operations pallets & activity" />
      <TabStrip
        testIDPrefix="rig-list-tab"
        value={tab}
        onChange={setTab}
        options={[
          { value: "account", label: "Rig accounts" },
          ...(isStaff(user) ? [{ value: "usage", label: "Material usage" }] : []),
        ]}
      />
      {tab === "usage" ? (
        <RigUsageScreen embedded />
      ) : (
        <>
          {canCreate && (
            <Row style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.md }}>
              <Button
                testID="rig-add-button"
                title="Add rig"
                icon="plus"
                onPress={() => setOpen(true)}
              />
            </Row>
          )}
          {q.isLoading ? (
            <Loading />
          ) : q.isError ? (
            <ErrorState message={q.error.message} onRetry={q.refetch} />
          ) : (
            <FlatList
              data={q.data}
              keyExtractor={(r) => r.id}
              contentContainerStyle={{
                padding: spacing.lg,
                gap: spacing.md,
                paddingBottom: insets.bottom + spacing.xl,
              }}
              ListEmptyComponent={
                <EmptyState
                  title={
                    hasMaintenanceDepartment(user?.role)
                      ? "Maintenance department"
                      : "No rigs available"
                  }
                  text={
                    hasMaintenanceDepartment(user?.role)
                      ? "Your requests are assigned to Maintenance."
                      : "An administrator can configure rig access for your role."
                  }
                />
              }
              renderItem={({ item }) => (
                <Card
                  onPress={() =>
                    router.push({ pathname: PATH.RIG_DETAIL, params: { id: item.id } })
                  }
                  style={{ gap: spacing.sm }}
                >
                  <H3>{rigLabel(item)}</H3>
                  <Label>{rigClassificationLabel(item.classification)}</Label>
                  {!!item.nicknames?.length && <Body>{item.nicknames.join(" · ")}</Body>}
                  <Label>{item.warehouse_id || "Warehouse not configured"}</Label>
                  <Body>{item.base_area || "Base area not recorded"}</Body>
                </Card>
              )}
            />
          )}
        </>
      )}
      <Sheet
        visible={open && canCreate}
        onClose={() => {
          if (!busy) setOpen(false)
        }}
        testID="rig-create-sheet"
      >
        <Row style={{ justifyContent: "space-between" }}>
          <H3>Add rig</H3>
          <Button
            title="Back"
            variant="ghost"
            icon="arrow-left"
            disabled={busy}
            onPress={() => setOpen(false)}
          />
        </Row>
        <Field
          testID="rig-number-input"
          label="Rig number / name"
          placeholder="e.g. RIG 21"
          value={number}
          editable={!busy}
          onChangeText={setNumber}
          maxLength={80}
          autoCapitalize="characters"
        />
        <Label>Home state</Label>
        <ChipRow
          testIDPrefix="rig-create-warehouse"
          value={warehouse}
          onChange={(value) => {
            if (!busy) setWarehouse(value)
          }}
          options={[
            { value: "QLD", label: "Queensland" },
            { value: "NSW", label: "New South Wales" },
          ]}
        />
        <Label>Rig classification (optional)</Label>
        <ChipRow
          testIDPrefix="rig-create-classification"
          value={classification}
          onChange={setClassification}
          options={rigClassificationOptions}
        />
        <Field
          testID="rig-base-input"
          label="Base area (optional)"
          value={base}
          editable={!busy}
          onChangeText={setBase}
          maxLength={200}
        />
        <Body>
          The rig will be available for crew assignments and stock requests in its home state.
        </Body>
        <Button
          testID="rig-create-button"
          title="Create rig"
          icon="plus"
          loading={busy}
          disabled={!number.trim()}
          onPress={create}
        />
      </Sheet>
    </View>
  )
}
