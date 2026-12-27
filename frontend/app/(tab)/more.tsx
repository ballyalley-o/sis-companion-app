import { HelpLink } from "component/help-link"
import { useFeatures, type Feature } from "lib/feature"
import { GLOBAL } from "config/global.config"
import { useApi } from "lib/hook"
import { VersionInfo } from "component/version-info"
import { PATH } from 'route/path'
import { Linking, useWindowDimensions, Pressable, ScrollView, View } from "react-native"
import { useRouter, Href } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { roleLabel, useAuth } from "state/auth"
import { usesNativeTab } from "config/navigation"
import { Body, Button, H1, H3, Icon, IconName, Label, Row, useToast } from "component/ui"
import { makeStyles, radius, spacing, useTheme } from "design/theme"

type Item = { icon: IconName; label: string; sub: string; href: Href; roles: string[]; id: string; feature?: Feature }
const ITEMS: Item[] = [
  { id: "inventory-enquiry", icon: "clipboard-search-outline", label: "Inventory enquiry", sub: "Availability, locations and printable reports", href: PATH.INVENTORY_ENQUIRY as Href, roles: ["manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id:"pick-list", icon:"printer", label:"Take / Return form", sub:"PRINT · Customize common items and blank rows", href:PATH.PICK_LIST as Href, roles:["driller","senior_driller","fitter","maintenance_manager","manager","senior_drilling_manager","general_manager","administrator_2","admin"] },
  { id: "release", icon: "history", label: "What’s new", sub: "Release notes & current build", href: PATH.RELEASE as Href, roles: ["driller", "senior_driller", "fitter", "maintenance_manager", "manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "settings", icon: "cog-outline", label: "Settings", sub: "Appearance & administrator feature controls", href: PATH.SETTING, roles: ["driller", "senior_driller", "fitter", "maintenance_manager", "manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "order", icon: "clipboard-list-outline", label: "Order", sub: "Rig/customer dispatches & manifests", href: PATH.TAB_ORDER, roles: ["manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "export", icon: "file-excel", label: "Export Excel workbook", sub: "Stock, equipment & Microsoft Lists tables", href: PATH.EXPORT, roles: ["manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "account", icon: "account-circle-outline", label: "My account", sub: "Profile, password & assignments", href: PATH.ACCOUNT, roles: ["driller", "senior_driller", "fitter", "maintenance_manager", "manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "rig-account", icon: "truck-outline", label: "Rig accounts", sub: "Crew, pallets, trips & equipment", href: PATH.RIG_ACCOUNT, roles: ["driller", "senior_driller", "fitter", "maintenance_manager", "manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "warehouse-map", icon: "map-marker", label: "Warehouse map", sub: "Floor plan and product bin locations", href: PATH.WAREHOUSE_MAP, roles: ["driller", "senior_driller", "fitter", "maintenance_manager", "manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "trips", icon: "calendar-month", label: "Trip calendar", sub: "Plan trips & pre-order stock", href: PATH.TRIP, roles: ["driller", "senior_driller", "fitter", "maintenance_manager", "manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "history", icon: "timeline-text-outline", label: "Stock history", sub: "Trace every movement of an item", href: PATH.HISTORY, roles: ["driller", "senior_driller", "fitter", "maintenance_manager", "manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "reorders", icon: "cart-arrow-down", label: "Reorders", sub: "Purchase reorders for trips & low stock", href: PATH.REORDER, roles: ["manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "requests", icon: "gavel", label: "Stock requests", sub: "Approve / reject or track yours", href: PATH.REQUEST, roles: ["driller", "senior_driller", "fitter", "maintenance_manager", "manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "new-request", icon: "clipboard-plus-outline", label: "New stock request", sub: "Take or return stock", href: PATH.REQUEST_NEW, roles: ["driller", "senior_driller", "fitter", "maintenance_manager", "manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "receive", icon: "truck-check", label: "Receive stock", sub: "Goods in from suppliers into bins", href: PATH.RECEIVE, roles: ["manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "purchase-order", feature: "zoho_purchase_orders", icon: "clipboard-list-outline", label: "Zoho purchase orders", sub: "Scan order references and receive arrivals", href: PATH.PURCHASE_ORDER, roles: ["manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "kits", feature: "rig_kits", icon: "package-variant-plus", label: "Rig kits", sub: "Standard item kits per rig", href: PATH.KIT, roles: ["manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "notifications", icon: "bell-outline", label: "Notifications", sub: "Approvals, low stock, damage", href: PATH.NOTIFICATION, roles: ["driller", "senior_driller", "fitter", "maintenance_manager", "manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "counts", feature: "stocktake", icon: "clipboard-check-outline", label: "Stocktake & cycle counts", sub: "Count bins, post variances", href: PATH.COUNT, roles: ["manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "bins", icon: "qrcode", label: "Bins & QR labels", sub: "Manage bins, print labels", href: PATH.BIN, roles: ["manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "reports", icon: "chart-box-outline", label: "Reports", sub: "Low stock, discrepancies, movements, audit", href: PATH.REPORT, roles: ["driller", "senior_driller", "fitter", "maintenance_manager", "manager", "senior_drilling_manager", "general_manager", "administrator_2", "admin"] },
  { id: "zoho", icon: "cloud-sync-outline", label: "Zoho integration", sub: "OAuth connection & settings", href: PATH.ZOHO, roles: ["admin"] },
  { id: "users", icon: "account-group-outline", label: "Users & roles", sub: "Drillers, managers, admins", href: PATH.USER, roles: ["admin"] },
]

const useStyles = makeStyles((c, d) => ({
  root: { flex: 1, backgroundColor: c.surface },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: d.action + 14, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
  featured: { borderLeftWidth: 3, borderLeftColor: c.onSurface, backgroundColor: c.surfaceTertiary },
  iconBox: { width: 32, height: 32, borderRadius: radius.sm, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  profile: { padding: spacing.lg, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderLeftWidth: 4, borderLeftColor: c.brandPrimary, gap: 4 },
}))

export default function More() {
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { user, logout } = useAuth()
  const toast = useToast()
  const { width } = useWindowDimensions()
  const features = useFeatures()
  const mode = useApi<{ provider: string }>("/inventory-mode")
  const documentationUrl = GLOBAL.DOCUMENTATION_URL
  const helpEnabled = Boolean(documentationUrl && (/^https:\/\//i.test(documentationUrl) || /^http:\/\/(localhost|127\.0\.0\.1):8090\//i.test(documentationUrl)))
  const bottomChrome = usesNativeTab ? insets.bottom : 0
  return (
    <View style={s.root} testID="more-screen">
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: bottomChrome + spacing.xl }}>
        <Row style={{ justifyContent: "space-between" }}><H1>More</H1><HelpLink /></Row>
        <View style={s.profile}>
          <H3 testID="more-user-name">{user?.name}</H3>
          <Body>{user?.email}</Body>
          <Label>{roleLabel(user?.role)}{user?.warehouse_id ? ` · ${user.warehouse_id}` : ""}</Label>
        </View>
        {[
          { title: "Account & notifications", ids: ["notifications", "account", "rig-account", "users"] },
          { title: "Order & request", ids: ["order", "new-request", "requests", "trips"] },
          { title: "Warehouse tools", ids: ["inventory-enquiry", "pick-list", "warehouse-map", "bins", "receive", "counts", "kits", "history", "reports", "reorders", "export"] },
          { title: "Settings & support", ids: ["settings", "release", "zoho"] },
        ].map(group => {
          const items = group.ids.map(id => ITEMS.find(item => item.id === id)!).filter(item => item.roles.includes(user?.role || "") && (!item.feature || features.enabled(item.feature)) && (item.id !== "zoho" || mode.data?.provider === "zoho"))
          if (!items.length) return null
          return <View key={group.title} style={{ gap: spacing.sm }}>
            <H3>{group.title}</H3>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
              {items.map(i => <Pressable key={i.id} testID={`more-${i.id}`} accessibilityRole="button" onPress={() => router.push(i.href)} style={({ pressed }) => [s.item, { flexBasis: width >= 1340 ? "24%" : width >= 740 ? "49%" : "100%", flexGrow: 1 }, i.id === "pick-list" && s.featured, pressed && { opacity: 0.7 }]}>
                <View style={s.iconBox}><Icon name={i.icon} size={19} color={colors.onSurfaceSecondary} /></View>
                <View style={{ flex: 1, minWidth: 0 }}><Body style={{ color: colors.onSurface, fontWeight: "800", fontSize: 14 }}>{i.label}</Body><Body style={{ color: colors.muted, fontSize: 12 }}>{i.sub}</Body></View>
                <Icon name="chevron-right" size={18} color={colors.muted} />
              </Pressable>)}
            </View>
          </View>
        })}
        {helpEnabled && <Pressable testID="more-help-centre" accessibilityRole="link" accessibilityLabel="Open staff help centre in browser" onPress={() => {
          if (documentationUrl) Linking.openURL(documentationUrl).catch(() => toast("Could not open the help centre", "error"))
        }} style={s.item}>
          <View style={s.iconBox}><Icon name="book-open-page-variant-outline" size={19} color={colors.onSurfaceSecondary} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Body style={{ color: colors.onSurface, fontWeight: "800", fontSize: 14 }}>Help centre</Body>
            <Body style={{ color: colors.muted, fontSize: 12 }}>How-to guides & workflows · staff sign-in may be required</Body>
          </View>
          <Icon name="open-in-new" size={18} color={colors.muted} />
        </Pressable>}
        <Button testID="logout-button" title="Sign out" icon="logout" variant="secondary" onPress={async () => { await logout(); router.replace(PATH.LOGIN) }} style={{ marginTop: spacing.md }} />
        <VersionInfo />
      </ScrollView>
    </View>
  )
}
