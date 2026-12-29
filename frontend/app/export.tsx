import type { WorkbookKind } from "lib/api"
import { warehouseIds, warehouseLabel } from "config/warehouse"
import { useState } from "react"
import { ScrollView, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { exportWorkbook } from "lib/tool/workbook-export"
import { isRegionalManager, isStaff, useAuth } from "state/auth"
import { Body, Button, Card, ChipRow, H3, Header, useToast } from "component/ui"
import { spacing, useTheme } from "design/theme"

export default function WorkbookExport() {
  const { colors } = useTheme()
  const { user } = useAuth()
  const insets = useSafeAreaInsets()
  const toast = useToast()
  const [warehouse, setWarehouse] = useState(user?.warehouse_id || "")
  const [busy, setBusy] = useState<WorkbookKind | null>(null)
  return <View style={{ flex: 1, backgroundColor: colors.surface }}><Header title="Export Excel workbook" />
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl, width: "100%", maxWidth: 850, alignSelf: "center" }}>
      {!isStaff(user) ? <Body>Warehouse staff access is required to export records.</Body> : <Card style={{ gap: spacing.lg }}>
        <H3>Choose a warehouse</H3>
        <ChipRow testIDPrefix="export-warehouse" value={warehouse} onChange={setWarehouse} options={(isRegionalManager(user) ? [user?.warehouse_id || "QLD"] : ["", ...warehouseIds]).map(value => ({ value, label: warehouseLabel(value) || "All warehouses" }))} />
        <Body>Open a workbook in Excel to print the sheets you need. Keep staff information private.</Body>
        {([
          ["tool", "Tool", "Catalogue, warehouse bins and recorded rig holdings"],
          ["stock", "Stock", "Stock by bin, product catalogue and movements"],
          ["equipment", "Equipment", "Register, loan tracker and handover log"],
          ["combined", "Stock + Equipment", "Combined Microsoft Lists workbook with import guidance"],
        ] as const).map(([kind, title, description]) => (
          <View key={kind} style={{ gap: spacing.sm }}>
            <Button title={title + " .xlsx"} icon="file-excel" loading={busy === kind} disabled={!!busy} onPress={async () => {
              setBusy(kind)
              try { await exportWorkbook(warehouse || undefined, kind); toast("Workbook download or share dialog opened") }
              catch (error) { toast(error instanceof Error ? error.message : "Could not export workbook", "error") }
              finally { setBusy(null) }
            }} />
            <Body>{description}</Body>
          </View>
        ))}
        <Body>Catalogue entries are shared across warehouses. Photos and signatures stay in the app.</Body>
      </Card>}
    </ScrollView>
  </View>
}
