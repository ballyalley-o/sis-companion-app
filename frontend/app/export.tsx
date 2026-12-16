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
  const [busy, setBusy] = useState(false)
  return <View style={{ flex: 1, backgroundColor: colors.surface }}><Header title="Export Excel workbook" />
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl, width: "100%", maxWidth: 850, alignSelf: "center" }}>
      {!isStaff(user) ? <Body>Warehouse staff access is required to export records.</Body> : <Card style={{ gap: spacing.lg }}>
        <H3>Microsoft Lists workbook</H3>
        <Body>Equipment Register, Equipment Loan Tracker, Equipment Handover Log, stock by bin, product catalogue and stock movements. Each sheet contains a named Excel table.</Body>
        <ChipRow testIDPrefix="export-warehouse" value={warehouse} onChange={setWarehouse} options={(isRegionalManager(user) ? [user?.warehouse_id || "QLD"] : ["", ...warehouseIds]).map(value => ({ value, label: warehouseLabel(value) || "All warehouses" }))} />
        <Body>Imports create staging lists. They do not automatically update existing Lists, Lookup fields, people fields, photos or signatures. Equipment Register uses your 12 registry CSV columns; Loan Tracker and Handover Log use your 9 and 15 supplied columns, including Kit ID and linked RN.</Body>
        <Body>The registry includes reported attachment counts; photo files are not imported by CSV. Handover photo references are included; private photos and drawn signatures stay in the app. Keep exported staff data private.</Body>
        <Button title="Export .xlsx" icon="file-excel" loading={busy} onPress={async () => {
          setBusy(true)
          try { await exportWorkbook(warehouse || undefined); toast("Workbook download or share dialog opened") }
          catch (error) { toast(error instanceof Error ? error.message : "Could not export workbook", "error") }
          finally { setBusy(false) }
        }} />
      </Card>}
    </ScrollView>
  </View>
}
