import { PresetSetting } from "feature/preset/component/preset-setting"
import { DepartmentSetting } from "feature/directory/component/department-setting"
import { useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { ScrollView, Switch, View } from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { EquipmentChoice } from "feature/equipment/component/equipment-choice"
import { AppearanceSetting } from "component/appearance-setting"
import { Body, Button, Card, ErrorState, H3, Header, Loading, useToast } from "component/ui"
import { FEATURE_OPTION, type FeatureSetting, useFeatures } from "lib/feature"
import { api } from "lib/api"
import { useAuth } from "state/auth"
import { spacing, useTheme } from "design/theme"

export default function Setting() {
  const { section } = useLocalSearchParams<{ section?: string }>()
  const equipmentFirst = section === "equipment"
  const { user } = useAuth()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const features = useFeatures()
  const query = useQueryClient()
  const toast = useToast()
  const [draft, setDraft] = useState<FeatureSetting | null>(null)
  const [busy, setBusy] = useState(false)
  const current = draft || features.data
  const save = async () => {
    if (!draft || busy) return
    setBusy(true)
    try {
      await api("/feature-settings", {
        method: "PUT",
        body: { expected_revision: draft.revision, flags: draft.flags },
      })
      await query.invalidateQueries()
      setDraft(null)
      toast("App features updated for everyone")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update features", "error")
      void features.refetch()
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }} testID="setting-screen">
      <Header title="Settings" />
      <ScrollView
        contentContainerStyle={{
          width: "100%",
          maxWidth: 900,
          alignSelf: "center",
          padding: spacing.lg,
          paddingBottom: insets.bottom + spacing.xl,
          gap: spacing.lg,
        }}
      >
        {user?.role === "admin" && equipmentFirst && <EquipmentChoice key="equipment-focused" />}
        <AppearanceSetting />
        {user?.role === "admin" && <PresetSetting />}
        {user?.role === "admin" && <DepartmentSetting />}
        {user?.role === "admin" && !equipmentFirst && <EquipmentChoice />}
        {user?.role === "admin" && (
          <Card style={{ gap: spacing.lg }}>
            <H3>App features</H3>
            <Body>
              These switches apply to all users and warehouses. Disabling a feature hides it and
              blocks its actions. Existing records are retained.
            </Body>
            {features.isLoading ? (
              <Loading />
            ) : features.isError ? (
              <ErrorState message={features.error.message} onRetry={features.refetch} />
            ) : (
              current &&
              FEATURE_OPTION.map((option) => (
                <View
                  key={option.key}
                  style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}
                >
                  <View style={{ flex: 1, gap: spacing.sm }}>
                    <H3>{option.label}</H3>
                    <Body>{option.description}</Body>
                  </View>
                  <Switch
                    testID={`feature-${option.key}`}
                    accessibilityLabel={option.label}
                    value={current.flags[option.key]}
                    disabled={busy}
                    trackColor={{ false: colors.border, true: colors.selection }}
                    thumbColor={current.flags[option.key] ? colors.action : colors.muted}
                    onValueChange={(value) =>
                      setDraft({
                        revision: current.revision,
                        flags: { ...current.flags, [option.key]: value },
                      })
                    }
                  />
                </View>
              ))
            )}
            <Button
              title="Save feature settings"
              onPress={save}
              loading={busy}
              disabled={!draft || features.isError}
            />
            {!!draft && (
              <Button
                title="Reload saved settings"
                variant="ghost"
                disabled={busy}
                onPress={() => {
                  setDraft(null)
                  void features.refetch()
                }}
              />
            )}
          </Card>
        )}
      </ScrollView>
    </View>
  )
}
