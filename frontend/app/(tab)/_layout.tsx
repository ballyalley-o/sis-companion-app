import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useEffect, useRef, useState, type ComponentProps }           from "react"
import { Platform, Pressable, ScrollView, useWindowDimensions, View } from "react-native"
import { Image }                                                      from "expo-image"
import { Redirect, Tabs, useRouter, type Href }                                  from "expo-router"
import { NativeTabs }                                                 from "expo-router/unstable-native-tabs"
import { SIDEBAR_PREFERENCE_KEY, SIDEBAR_WIDTH, usesNativeTab }       from "config/navigation"
import { isStaff, useAuth, type User }                                         from "state/auth"
import { PATH }                                                       from 'route/path'
import { VersionInfo }                                                from "component/version-info"
import { Body, Icon, Label, Loading }                                 from "component/ui"
import { fonts, makeStyles, spacing, useTheme }                       from "design/theme"
import { storage }                                                    from "util/storage"

const sidebarStyles = makeStyles((c, d) => ({
  root : { position: "relative", overflow: "visible", zIndex: 2, height: "100%", flexGrow: 0, flexShrink: 0, backgroundColor: c.surfaceSecondary, borderRightWidth: 1, borderRightColor: c.border, padding: spacing.lg, gap: spacing.lg },
  brand: { paddingVertical: spacing.xs, paddingHorizontal: spacing.sm, flexDirection: "row", alignItems: "center", gap: spacing.xs },
  nav  : { gap: 2 },
  item : { minHeight: d.action + 4, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.md, borderRadius: 3 },
}))

type SidebarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0] & { user: User; collapsed: boolean; onToggle: () => void }

function DesktopSidebar({ state, descriptors, emitter, navigateToTab, user, collapsed, onToggle }: SidebarProps) {
  const router     = useRouter()
  const s          = sidebarStyles()
  const { colors } = useTheme()
  const destination = {
    index: PATH.TAB,
    stock: PATH.TAB_STOCK,
    tool: PATH.TAB_TOOL,
    equipment: PATH.TAB_EQUIPMENT,
    orders: PATH.TAB_ORDER,
    more: PATH.TAB_MORE,
  } as const
  const items      = state.routes.filter((route) => route.name in destination
    && !(!isStaff(user) && descriptors[route.key]?.options?.title === "Order"))
  return (
    <View testID="desktop-sidebar" style={[s.root, { width: collapsed ? SIDEBAR_WIDTH.collapsed : SIDEBAR_WIDTH.expanded, paddingHorizontal: collapsed ? spacing.sm : spacing.lg }]} >
      <View style={[s.brand, { paddingHorizontal: 0, flexDirection: collapsed ? "column" : "row", gap: spacing.sm }]}>
        <Image source={require("../../asset/image/adaptive-icon.png")} accessibilityLabel="SIS logo" style={{ width: 30, height: 30 }} contentFit="contain" />
        {!collapsed && <View style={{ flex: 1, minWidth: 0 }}>
          <Body numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: 19, color: colors.onSurface }}>SIS Companion</Body>
        </View>}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.nav} showsVerticalScrollIndicator={false}>
        {items.map((route: any) => {
          const { options } = descriptors[route.key]
          const focused = state.routes[state.index]?.key === route.key
          const color = focused ? colors.brandPrimary : colors.onSurfaceSecondary
          const icon = options.tabBarIcon?.({ focused, color, size: 20 })
          return (
            <div key={route.key} title={collapsed ? String(options.title || route.name) : undefined}>
            <Pressable testID={`sidebar-${route.name}`} accessibilityRole="tab" accessibilityLabel={String(options.title || route.name)} accessibilityState={{ selected: focused }} onPress={() => {
              const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true })
              if (!focused && !event.defaultPrevented) navigateToTab(route.key)
            }} style={[s.item, collapsed && { justifyContent: "center", paddingHorizontal: 0 }, focused && { backgroundColor: colors.selection }]}>
              <View style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center" }}>{icon}</View>
              {!collapsed && <Body style={{ color: focused ? colors.onSelection : color, fontWeight: focused ? "800" : "600", fontSize: 13 }}>{String(options.title || route.name)}</Body>}
            </Pressable>
            </div>
          )
        })}
        {isStaff(user) && (
          <div title={collapsed ? "Inventory enquiry" : undefined}>
            <Pressable accessibilityRole="button" accessibilityLabel="Inventory enquiry" onPress={() => router.push(PATH.INVENTORY_ENQUIRY as Href)} style={[s.item, collapsed && { justifyContent: "center", paddingHorizontal: 0 }]}>
              <View style={{ width: 28, alignItems: "center" }}><Icon name="clipboard-search-outline" size={20} color={colors.onSurfaceSecondary} /></View>
              {!collapsed && <Body style={{ fontWeight: "600", fontSize: 13 }}>Inventory enquiry</Body>}
            </Pressable>
          </div>
        )}
      </ScrollView>
      <View testID="sidebar-footer" style={{ flexShrink: 0, gap: spacing.md }}>
        <View style={{ position: "relative", paddingBottom: 40 }}>
          <div title={collapsed ? "Warehouse map" : undefined} style={{ width: "100%", display: "flex" }}>
            <Pressable testID="sidebar-warehouse-map" accessibilityRole="button" accessibilityLabel="Warehouse map" onPress={() => router.push(PATH.WAREHOUSE_MAP)} style={[s.item, { width: "100%" }, collapsed && { justifyContent: "center", paddingHorizontal: 0, gap: 0 }]}>
              <View style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center" }}><Icon name="map-marker" size={20} color={colors.onSurfaceSecondary} /></View>
              {!collapsed && <Body style={{ color: colors.onSurfaceSecondary, fontWeight: "600", fontSize: 13 }}>Warehouse map</Body>}
            </Pressable>
          </div>
          <Pressable testID="sidebar-toggle" accessibilityRole="button" accessibilityLabel={collapsed ? "Expand sidebar" : "Collapse sidebar"} accessibilityState={{ expanded: !collapsed }} onPress={onToggle} style={{ position: "absolute", right: -(collapsed ? spacing.sm : spacing.lg) - 16, bottom: 0, width: 32, height: 32, zIndex: 10, backgroundColor: "transparent", alignItems: "center", justifyContent: "center" }}>
            <Icon name={collapsed ? "chevron-right" : "chevron-left"} size={23} color={colors.onSurfaceSecondary} />
          </Pressable>
        </View>
        {!collapsed && <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md, paddingHorizontal: spacing.sm, gap: spacing.sm }}>
          <Label>STOCK OPERATIONS</Label>
          <VersionInfo compact />
        </View>}
      </View>
    </View>
  )
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets()
  const { user, ready }           = useAuth()
  const { colors }                = useTheme()
  const { width }                 = useWindowDimensions()
  const desktop                   = Platform.OS === "web" && width >= 1000
  const [collapsed, setCollapsed] = useState(false)
  const preferenceChanged         = useRef(false)
  useEffect(() => {
    if (Platform.OS !== "web") return
    let active = true
    storage.getItem<boolean>(SIDEBAR_PREFERENCE_KEY, false).then(value => {
      if (active && !preferenceChanged.current) setCollapsed(value === true)
    })
    return () => { active = false }
  }, [])
  const toggleSidebar = () => {
    preferenceChanged.current = true
    const next = !collapsed
    setCollapsed(next)
    void storage.setItem(SIDEBAR_PREFERENCE_KEY, next)
  }
  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.surface }}><Loading /></View>
  if (!user) return <Redirect href={PATH.LOGIN} />

  if (usesNativeTab) {
    return (
      <NativeTabs tintColor={colors.brandPrimary} backgroundColor={colors.surfaceSecondary}>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Icon sf="square.grid.2x2.fill" />
          <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="stock">
          <NativeTabs.Trigger.Icon sf="shippingbox.fill" />
          <NativeTabs.Trigger.Label>Stock</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="tool">
          <NativeTabs.Trigger.Icon sf="hammer.fill" />
          <NativeTabs.Trigger.Label>Tool</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="equipment">
          <NativeTabs.Trigger.Icon sf="wrench.and.screwdriver.fill" />
          <NativeTabs.Trigger.Label>Equipment</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        {isStaff(user) && <NativeTabs.Trigger name="orders">
          <NativeTabs.Trigger.Icon sf="list.clipboard.fill" />
          <NativeTabs.Trigger.Label>Order</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>}
        <NativeTabs.Trigger name="more">
          <NativeTabs.Trigger.Icon sf="line.3.horizontal" />
          <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    )
  }

  return (
    <Tabs
      tabBar={desktop ? (props) => <DesktopSidebar {...props} user={user} collapsed={collapsed} onToggle={toggleSidebar} /> : undefined}
      screenOptions={{
        headerShown: false,
        tabBarPosition: desktop ? "left" : "bottom",
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: desktop
          ? { width: collapsed ? SIDEBAR_WIDTH.collapsed : SIDEBAR_WIDTH.expanded, backgroundColor: colors.surfaceSecondary, borderRightColor: colors.border, borderRightWidth: 1, borderTopWidth: 0 }
          : { backgroundColor: colors.surfaceSecondary, borderTopColor: colors.border, borderTopWidth: 1, ...(Platform.OS === "web" ? { height: 56 + insets.bottom, paddingBottom: insets.bottom } : {}) },
        tabBarItemStyle: { alignSelf: "stretch", ...(Platform.OS === "web" && !desktop ? { transform: [{ translateY: Math.min(insets.bottom / 2, 10) }] } : {}) },
        tabBarLabelPosition: "below-icon",
        tabBarLabelStyle: { fontFamily: fonts.text, fontSize: !desktop && width < 430 ? 10 : 11, fontWeight: "800", letterSpacing: desktop ? 0.5 : 0 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home", tabBarButtonTestID: "tab-home", tabBarIcon: ({ color }) => <Icon name="view-dashboard" size={desktop ? 20 : 22} color={color} /> }} />
      <Tabs.Screen name="stock" options={{ title: "Stock", tabBarButtonTestID: "tab-stock", tabBarIcon: ({ color }) => <Icon name="package-variant-closed" size={desktop ? 20 : 22} color={color} /> }} />
      <Tabs.Screen name="tool" options={{ title: "Tool", tabBarButtonTestID: "tab-tool", tabBarIcon: ({ color }) => <Icon name="hammer-wrench" size={desktop ? 20 : 22} color={color} /> }} />
      <Tabs.Screen name="equipment" options={{ title: "Equipment", tabBarButtonTestID: "tab-equipment", tabBarIcon: ({ color }) => <Icon name="tools" size={desktop ? 20 : 22} color={color} /> }} />
      <Tabs.Screen name="orders" options={{ title: "Order", href: isStaff(user) ? PATH.TAB_ORDER : null, tabBarButtonTestID: "tab-orders", tabBarIcon: ({ color }) => <Icon name="clipboard-list-outline" size={desktop ? 20 : 22} color={color} /> }} />
      <Tabs.Screen name="more" options={{ title: "More", tabBarButtonTestID: "tab-more", tabBarIcon: ({ color }) => <Icon name="menu" size={desktop ? 20 : 22} color={color} /> }} />
    </Tabs>
  )
}
