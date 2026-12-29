import { ReasonSuggestion } from "component/reason-suggestion"
import { warehouseOptions } from "config/warehouse"
import { HelpLink } from "component/help-link"
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import {
  ActivityIndicator, Animated, Modal, Pressable, ScrollView, StyleProp, Text, TextInput, TextInputProps,
  TextStyle, View, ViewStyle, useWindowDimensions,
} from "react-native"
import { MaterialDesignIcons }                                       from "@react-native-vector-icons/material-design-icons"
import * as Haptics                                                  from "expo-haptics"
import { useRouter }                                                 from "expo-router"
import { useSafeAreaInsets }                                         from "react-native-safe-area-context"
import { transition, usePanelMotion, useReducedMotion } from "design/motion"
import { badgeStyle, breakpoint, fonts, makeStyles, motion, useDensity, radius, spacing, ThemeColors, useTheme } from "design/theme"

export const Icon = MaterialDesignIcons
export type IconName = React.ComponentProps<typeof MaterialDesignIcons>["name"]

const useStyles = makeStyles((c, d) => ({
  h1       : { fontFamily: fonts.display, fontSize: d.title, color: c.onSurface, letterSpacing: 0.3, textTransform: "uppercase" },
  h2       : { fontFamily: fonts.display, fontSize: d.heading, color: c.onSurface, letterSpacing: 0.2, textTransform: "uppercase" },
  h3       : { fontFamily: fonts.displaySemi, fontSize: d.section, color: c.onSurface, letterSpacing: 0.2 },
  body     : { fontFamily: fonts.text, fontSize: d.body, flexShrink: 1, color: c.onSurfaceSecondary },
  label    : { fontFamily: fonts.text, fontSize: d.label, flexShrink: 1, color: c.muted, letterSpacing: 0.6, textTransform: "uppercase", fontWeight: "700" },
  mono     : { fontFamily: fonts.displaySemi, fontSize: d.code, color: c.onSurfaceSecondary, letterSpacing: 0.5, fontVariant: ["tabular-nums"] },
  btn      : { minHeight: d.action, borderRadius: radius.md, paddingHorizontal: d.inset, paddingVertical: 4, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  btnLg    : { minHeight: d.primary },
  btnText  : { fontFamily: fonts.text, fontWeight: "700", fontSize: d.body, flexShrink: 1, textAlign: "center" },
  card     : { backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, padding: d.inset },
  pill     : { ...badgeStyle, minHeight: d.badge },
  pillText : { fontFamily: fonts.text, flexShrink: 1, fontSize: 11, lineHeight: 16, fontVariant: ["tabular-nums"], fontWeight: "700" },
  chip     : { minHeight: d.chip, paddingHorizontal: d.inset, borderRadius: radius.pill, borderWidth: 1, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  chipText : { fontFamily: fonts.text, fontSize: d.body, fontWeight: "600" },
  input    : { minHeight: d.field, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.borderStrong, paddingHorizontal: d.inset, paddingVertical: 5, color: c.onSurface, fontFamily: fonts.text, fontSize: d.input },
  header   : { backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, flexDirection: "row", alignItems: "center", gap: spacing.md },
  iconBtn  : { width: d.action, height: d.action, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.border },
  center   : { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl, gap: spacing.md },
  toast    : { position: "absolute", alignSelf: "center", width: "94%", maxWidth: 480, borderRadius: radius.md, padding: spacing.lg, flexDirection: "row", alignItems: "center", gap: spacing.md },
  toastText: { flex: 1, fontFamily: fonts.text, fontSize: d.body, fontWeight: "700" },
  reveal   : { position: "absolute", right: 0, top: 0, bottom: 0, width: d.field, minHeight: d.field, alignItems: "center", justifyContent: "center" },
  sheet    : { backgroundColor: c.surfaceSecondary, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg, gap: spacing.md, borderTopWidth: 1, borderColor: c.borderStrong },
  stepper  : { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  stepBtn  : { width: d.action, height: d.action, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.borderStrong },
  stepVal  : { minWidth: 56, height: d.action, paddingVertical: 0, textAlign: "center", fontFamily: fonts.text, fontWeight: "700", fontSize: d.input, color: c.onSurface, backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.borderStrong },
}))

type   TP          = { children: React.ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number; testID?: string }
function displayText(value: React.ReactNode): React.ReactNode {
  if (Array.isArray(value)) return value.map(displayText)
  return typeof value === "string" ? value.replace(/\bTOWNSVILLE\b/g, "TSV") : value
}
export const H1    = (p: TP) => <Text {...p} children={displayText(p.children)} style = {[useStyles().h1, p.style]} />
export const H2    = (p: TP) => <Text {...p} children={displayText(p.children)} style = {[useStyles().h2, p.style]} />
export const H3    = (p: TP) => <Text {...p} children={displayText(p.children)} style = {[useStyles().h3, p.style]} />
export const Body  = (p: TP) => <Text {...p} children={displayText(p.children)} style = {[useStyles().body, p.style]} />
export const Label = (p: TP) => <Text {...p} children={displayText(p.children)} style = {[useStyles().label, p.style]} />
export const Mono  = (p: TP) => <Text {...p} children={displayText(p.children)} style = {[useStyles().mono, p.style]} />

type Variant = "primary" | "secondary" | "success" | "danger" | "ghost"
function variantColors(c: ThemeColors, v: Variant) {
  switch (v) {
    case "success": return { bg: c.success, fg: c.onSuccess, bd: c.success }
    case "danger": return { bg: c.error, fg: c.onError, bd: c.error }
    case "secondary": return { bg: c.surfaceTertiary, fg: c.onSurface, bd: c.borderStrong }
    case "ghost": return { bg: "transparent", fg: c.onSurfaceSecondary, bd: "transparent" }
    default: return { bg: c.action, fg: c.onAction, bd: c.action }
  }
}

export function Button({ title, onPress, variant = "primary", icon, loading, disabled, large, compact, style, testID }: {
  title: string; onPress: () => void; variant?: Variant; icon?: IconName; loading?: boolean; disabled?: boolean
  compact?: boolean; large?: boolean; style?: StyleProp<ViewStyle>; testID?: string
}) {
  const s = useStyles()
  const { colors } = useTheme()
  const d = useDensity()
  const v = variantColors(colors, variant)
  const off = disabled || loading
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(off), busy: Boolean(loading) }}
      disabled={off}
      onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); onPress() }}
      style={({ pressed }) => [s.btn, large && s.btnLg, { backgroundColor: v.bg, borderWidth: 1, borderColor: v.bd, opacity: off ? 0.45 : pressed ? 0.76 : 1 }, compact && { minHeight: d.compact, paddingVertical: 2, paddingHorizontal: 7, gap: 4 }, style]}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : icon ? <Icon name={icon} size={compact ? 16 : d.icon} color={v.fg} /> : null}
      <Text style={[s.btnText, { color: v.fg }, large && { fontSize: d.body + 1 }, compact && { fontSize: 12 }]}>{displayText(title)}</Text>
    </Pressable>
  )
}

export function IconButton({ icon, label, onPress, testID, badge, disabled, compact }: { disabled?: boolean; compact?: boolean; icon: IconName; label?: string; onPress: () => void; testID?: string; badge?: number }) {
  const s = useStyles()
  const d = useDensity()
  const { colors } = useTheme()
  return (
    <Pressable
      ref={node => {
        if (node && label && "setAttribute" in node && typeof node.setAttribute === "function")
          node.setAttribute("title", label)
      }}
      disabled={disabled}
      accessibilityRole="button" accessibilityLabel={label || icon.replaceAll("-", " ")} testID={testID} onPress={event => { event.stopPropagation(); onPress() }} hitSlop={compact ? 0 : 6} style={(state) => [
        s.iconBtn,
        compact && { width: 32, height: 32, borderWidth: 0, backgroundColor: "transparent" },
        "hovered" in state && !!state.hovered && !disabled && { backgroundColor: colors.surfaceTertiary },
        (state.pressed || disabled) && { opacity: disabled ? 0.4 : 0.6 },
      ]}>
      <Icon name={icon} size={compact ? 18 : d.icon} color={colors.onSurface} />
      {!!badge && (
        <View style={{ position: "absolute", top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.error, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
          <Text style={{ color: colors.onError, fontSize: 11, fontWeight: "800" }}>{badge > 99 ? "99+" : badge}</Text>
        </View>
      )}
    </Pressable>
  )
}

export function Card({ children, style, onPress, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; testID?: string }) {
  const s = useStyles()
  if (!onPress) return <View testID={testID} style={[s.card, style]}>{children}</View>
  return (
    <Pressable accessibilityRole="button" testID={testID} onPress={onPress} style={({ pressed }) => [s.card, style, pressed && { opacity: 0.75 }]}>
      {children}
    </Pressable>
  )
}

const STATUS: Record<string, { key: keyof ThemeColors; on: keyof ThemeColors; icon: IconName; label?: string }> = {
  pending    : { key: "warning", on: "onWarning", icon: "clock-outline" },
  awaiting_purchase: { key: "warning", on: "onWarning", icon: "cart-outline", label: "Awaiting purchase" },
  waiting_for_stock: { key: "warning", on: "onWarning", icon: "clock-outline", label: "Waiting for stock" },
  ready: { key: "success", on: "onSuccess", icon: "check", label: "Ready" },
  on_hold: { key: "warning", on: "onWarning", icon: "pause", label: "On hold" },
  dispatched: { key: "info", on: "onInfo", icon: "truck-check", label: "Dispatched" },
  aborted: { key: "error", on: "onError", icon: "close", label: "Creation cancelled" },
  processing : { key: "info", on: "onInfo", icon: "sync" },
  approved   : { key: "success", on: "onSuccess", icon: "check-bold" },
  rejected   : { key: "error", on: "onError", icon: "close-thick" },
  cancelled  : { key: "surfaceTertiary", on: "onSurfaceTertiary", icon: "cancel" },
  available  : { key: "success", on: "onSuccess", icon: "check-circle" },
  checked_out: { key: "warning", on: "onWarning", icon: "account-arrow-right", label: "Signed out" },
  out        : { key: "warning", on: "onWarning", icon: "account-arrow-right", label: "Out" },
  returned   : { key: "success", on: "onSuccess", icon: "keyboard-return" },
  overdue    : { key: "error", on: "onError", icon: "alert-octagon" },
  maintenance: { key: "error", on: "onError", icon: "wrench" },
  open       : { key: "info", on: "onInfo", icon: "clipboard-edit-outline" },
  completed  : { key: "success", on: "onSuccess", icon: "check-all" },
  prepared   : { key: "info", on: "onInfo", icon: "package-variant-closed-check", label: "Packed" },
  issued     : { key: "surfaceTertiary", on: "onSurfaceTertiary", icon: "truck-check" },
  take       : { key: "brandPrimary", on: "onBrandPrimary", icon: "arrow-up-bold" },
  return     : { key: "info", on: "onInfo", icon: "arrow-down-bold" },
  good       : { key: "success", on: "onSuccess", icon: "thumb-up" },
  fair       : { key: "warning", on: "onWarning", icon: "alert" },
  damaged    : { key: "error", on: "onError", icon: "hammer-wrench" },
  low        : { key: "error", on: "onError", icon: "arrow-down-bold-box" },
  internal   : { key: "success", on: "onSuccess", icon: "database", label: "Internal inventory" },
  mock       : { key: "brandTertiary", on: "onBrandTertiary", icon: "test-tube", label: "Mock mode" },
  live       : { key: "success", on: "onSuccess", icon: "cloud-check", label: "Live" },
}

export function StatusPill({ status, label, testID, numeric }: { numeric?: boolean; status: string; label?: string; testID?: string }) {
  const s = useStyles()
  const { colors } = useTheme()
  const m = STATUS[status] || STATUS.cancelled
  const toned = m.on !== "onSurfaceTertiary" && m.on !== "onBrandTertiary"
  const ink = colors[toned ? m.key : m.on]
  return (
    <View style={{ flexDirection: "row", maxWidth: "100%", flexShrink: 1 }}>
      <View testID={testID} style={[s.pill, numeric && { minWidth: 92 }, { backgroundColor: toned ? `${ink}1a` : colors[m.key] }]}>
        <Icon name={m.icon} size={13} color={ink} />
        <Text style={[s.pillText, numeric && { flexGrow: 1, textAlign: "right" }, { color: ink }]}>{label || m.label || status.replace("_", " ")}</Text>
      </View>
    </View>
  )
}

export function Chip({ label, selected, onPress, testID }: { label: string; selected?: boolean; onPress: () => void; testID?: string }) {
  const s = useStyles()
  const { colors } = useTheme()
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!selected }}
      style={[s.chip, { backgroundColor: selected ? colors.selection : colors.surfaceSecondary, borderColor: selected ? colors.borderStrong : colors.border }]}>
      <Text style={[s.chipText, { color: selected ? colors.onSelection : colors.onSurfaceSecondary }]}>{displayText(label)}</Text>
    </Pressable>
  )
}

export function ChipRow<T extends string>({ options, value, onChange, testIDPrefix, inset = spacing.lg }: {
  options: { label: string; value: T }[]; value: T; onChange: (v: T) => void; testIDPrefix: string; inset?: number
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: inset, paddingVertical: 2, alignItems: "center" }}>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} testID={`${testIDPrefix}-${o.value}`} />
      ))}
    </ScrollView>
  )
}

export function Field({ label, style, passwordToggleTestID, ...props }: TextInputProps & { label?: string; passwordToggleTestID?: string }) {
  const s = useStyles()
  const { colors } = useTheme()
  const [focus, setFocus] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const isPassword = props.secureTextEntry === true
  const empty = props.value === ""
  const [wasEmpty, setWasEmpty] = useState(empty)
  if (isPassword && empty !== wasEmpty) {
    setWasEmpty(empty)
    if (empty) setRevealed(false)
  }
  const input = <TextInput
    placeholderTextColor={colors.muted}
    {...props}
    secureTextEntry={isPassword ? !revealed : props.secureTextEntry}
    autoCapitalize={isPassword ? "none" : props.autoCapitalize}
    autoCorrect={isPassword ? false : props.autoCorrect}
    spellCheck={isPassword ? false : props.spellCheck}
    onFocus={(e) => { setFocus(true); props.onFocus?.(e) }}
    onBlur={(e) => { setFocus(false); props.onBlur?.(e) }}
    style={[s.input, focus && { borderColor: colors.brandPrimary }, props.multiline && { minHeight: 68, paddingTop: 8, textAlignVertical: "top" }, style, isPassword && { paddingRight: 48 }]}
  />
  return <View style={{ gap: spacing.xs }}>
    {label ? <Label>{label}</Label> : null}
    {isPassword ? <View style={{ position: "relative" }}>
      {input}
      <Pressable testID={passwordToggleTestID || `${props.testID || label?.toLowerCase().replace(/\s+/g, "-") || "password"}-toggle-password`} accessibilityRole="button" accessibilityLabel={`${revealed ? "Hide" : "Show"} ${label?.toLowerCase() || "password"}`} accessibilityState={{ selected: revealed, disabled: props.editable === false }} disabled={props.editable === false} onPress={event => { event.stopPropagation(); setRevealed(value => !value) }} style={s.reveal}>
        <Icon name={revealed ? "eye-off" : "eye"} size={22} color={colors.muted} />
      </Pressable>
    </View> : input}
    {!isPassword && label && /reason|condition note/i.test(label) && props.editable !== false && props.onChangeText && <ReasonSuggestion value={props.value} onChange={props.onChangeText} />}
  </View>
}

export function Stepper({ value, onChange, min = 1, max = 9999, testID, fullWidth = false }: { fullWidth?: boolean; value: number; onChange: (n: number) => void; min?: number; max?: number; testID?: string }) {
  const s = useStyles()
  const { colors } = useTheme()
  return (
    <View style={[s.stepper, { maxWidth: "100%", flexShrink: 1 }, fullWidth && { width: "100%" }]}>
      <Pressable testID={`${testID}-minus`} style={s.stepBtn} onPress={() => onChange(Math.max(min, value - 1))}>
        <Icon name="minus" size={20} color={colors.onSurface} />
      </Pressable>
      <TextInput testID={`${testID}-input`} style={[s.stepVal, { width: 64, flexShrink: 1 }, fullWidth && { flex: 1, minWidth: 0 }]} keyboardType="number-pad" value={String(value)}
        onChangeText={(t) => { const n = parseInt(t.replace(/\D/g, ""), 10); onChange(isNaN(n) ? min : Math.min(max, Math.max(min, n))) }} />
      <Pressable testID={`${testID}-plus`} style={s.stepBtn} onPress={() => onChange(Math.min(max, value + 1))}>
        <Icon name="plus" size={20} color={colors.onSurface} />
      </Pressable>
    </View>
  )
}

export function Header({ title, subtitle, back = true, right }: { title: string; subtitle?: string; back?: boolean; right?: React.ReactNode }) {
  const s = useStyles()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  return (
    <View style={[s.header, { paddingTop: insets.top + spacing.sm }]}>
      {back && <IconButton testID="header-back-button" icon="arrow-left" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <H2 numberOfLines={2}>{title}</H2>
        {subtitle ? <Label numberOfLines={2}>{subtitle}</Label> : null}
      </View>
      {right}
      <HelpLink />
    </View>
  )
}

export function Loading({ text = "Loading…" }: { text?: string }) {
  const s = useStyles()
  const { colors } = useTheme()
  return (
    <View style={[s.center, { gap: 10, paddingVertical: 24 }]} testID="loading-state" accessibilityRole="progressbar" accessibilityLabel={text} accessibilityState={{ busy: true }} accessibilityLiveRegion="polite">
      <ActivityIndicator size="small" color={colors.muted} />
      <Body style={{ color: colors.muted, fontSize: 13 }}>{text}</Body>
    </View>
  )
}

export function EmptyState({ icon = "check-decagram", title, text, testID = "empty-state" }: { icon?: IconName; title: string; text?: string; testID?: string }) {
  const s = useStyles()
  const { colors } = useTheme()
  return (
    <View style={[s.center, { paddingVertical: spacing.xxxl }]} testID={testID}>
      <Icon name={icon} size={36} color={colors.muted} />
      <H3 style={{ textAlign: "center" }}>{title}</H3>
      {text ? <Body style={{ textAlign: "center", color: colors.muted }}>{text}</Body> : null}
    </View>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const s = useStyles()
  const { colors } = useTheme()
  return (
    <View style={s.center} testID="error-state">
      <Icon name="alert-octagon" size={36} color={colors.error} />
      <Body style={{ textAlign: "center" }}>{message}</Body>
      <Button testID="retry-button" title="Retry" icon="refresh" onPress={onRetry} />
    </View>
  )
}

export function Sheet({ visible, onClose, children, testID, maxWidth, header, footer }: { visible: boolean; onClose: () => void; children: React.ReactNode; testID?: string; maxWidth?: number; header?: React.ReactNode; footer?: React.ReactNode }) {
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { height, width } = useWindowDimensions()
  const { mounted, progress } = usePanelMotion(visible)
  const desktop = width >= breakpoint.desktop

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: desktop ? "center" : "flex-end" }}>
        <Animated.View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.overlay, opacity: progress }}>
          <Pressable accessibilityLabel="Close dialog" onPress={onClose} style={{ flex: 1 }} />
        </Animated.View>
        <Animated.View testID={testID} accessibilityViewIsModal style={[s.sheet, {
          width: "100%", maxWidth: desktop ? maxWidth ?? 620 : undefined, alignSelf: "center",
          ...(desktop && { borderWidth: 1, borderRadius: radius.lg }), opacity: progress,
          maxHeight: height - insets.top - (desktop ? spacing.xxxl : 0),
          paddingBottom: insets.bottom + spacing.xl,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [motion.offset, 0] }) }],
        }]}>
          {header}
          <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled style={{ flexShrink: 1 }} contentContainerStyle={{ gap: spacing.md }}>
            {children}
          </ScrollView>
          {footer}
        </Animated.View>
      </View>
    </Modal>
  )
}

// ---------------------------------------------------------------- toast
type ToastKind = "success" | "error" | "info"
const ToastCtx = createContext<(msg: string, kind?: ToastKind) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const [t, setT] = useState<{ msg: string; kind: ToastKind } | null>(null)
  const [anim] = useState(() => new Animated.Value(0))
  const reduced = useReducedMotion()
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
    anim.stopAnimation()
  }, [anim])
  const show = useCallback((msg: string, kind: ToastKind = "success") => {
    setT({ msg, kind })
    Haptics.notificationAsync(kind === "error" ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success).catch(() => {})
    transition(anim, true, reduced).start()
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => transition(anim, false, reduced).start(({ finished }) => {
      if (finished) setT(null)
    }), 3200)
  }, [anim, reduced])
  const bg = t?.kind === "error" ? colors.error : t?.kind === "info" ? colors.info : colors.success
  const fg = t?.kind === "error" ? colors.onError : t?.kind === "info" ? colors.onInfo : colors.onSuccess
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && (
        <Animated.View testID="toast" pointerEvents="none"
          style={[s.toast, { top: insets.top + spacing.sm, backgroundColor: bg, opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-motion.offset, 0] }) }] }]}>
          <Icon name={t.kind === "error" ? "alert-octagon" : "check-circle"} size={24} color={fg} />
          <Text testID="toast-message" style={[s.toastText, { color: fg }]}>{t.msg}</Text>
        </Animated.View>
      )}
    </ToastCtx.Provider>
  )
}

export function Row({ children, style, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return <View testID={testID} style={[{ flexDirection: "row", alignItems: "center", gap: spacing.md }, style]}>{children}</View>
}

export const WAREHOUSES = warehouseOptions
