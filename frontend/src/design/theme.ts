// SIS Companion design tokens. Use useTheme() or makeStyles() in components.

import { useSyncExternalStore } from "react"
import { Appearance, Platform, StyleSheet, useColorScheme, type ViewStyle, type TextStyle, type ImageStyle } from "react-native"

import { storage } from "util/storage"

export type ColorScheme = "light" | "dark"

const dark = {
    surface: "#191F26",
    onSurface: "#F2F2F2",
    surfaceSecondary: "#232B34",
    onSurfaceSecondary: "#E0E0E0",
    surfaceTertiary: "#2D3641",
    onSurfaceTertiary: "#CCCCCC",
    surfaceInverse: "#EEEEEE",
    onSurfaceInverse: "#191F26",
    muted: "#A2ACB5",

    brand: "#F5AD00",
    onBrand: "#191F26",
    brandPrimary: "#D2B575",
    onBrandPrimary: "#191F26",
    brandSecondary: "#F0BE69",
    onBrandSecondary: "#191F26",
    brandTertiary: "#343C43",
    onBrandTertiary: "#D2B575",

    action: "#CBD2D8",
    onAction: "#1C252D",
    selection: "#35414D",
    onSelection: "#EDF1F4",

    success: "#74C69D",
    onSuccess: "#000000",
    warning: "#D9B76C",
    onWarning: "#000000",
    error: "#EF947F",
    onError: "#000000",
    info: "#8DB9D3",
    onInfo: "#000000",

    border: "#3C4550",
    borderStrong: "#5C6875",
    divider: "#2D3641",
    scrim: "rgba(0,0,0,0.75)",
    overlay: "rgba(0,0,0,0.6)",
}

export type ThemeColors = typeof dark

export const defaultScheme = "dark" satisfies ColorScheme

const light: ThemeColors = {
    surface: "#F4F5F6",
    onSurface: "#202B34",
    surfaceSecondary: "#FFFFFF",
    onSurfaceSecondary: "#394651",
    surfaceTertiary: "#EBEEF1",
    onSurfaceTertiary: "#4B5963",
    surfaceInverse: "#25313B",
    onSurfaceInverse: "#FAFAF7",
    muted: "#576573",
    brand: "#F5AD00",
    onBrand: "#202B34",
    brandPrimary: "#80601C",
    onBrandPrimary: "#FFFFFF",
    brandSecondary: "#9A7426",
    onBrandSecondary: "#FFFFFF",
    brandTertiary: "#EAE7DF",
    onBrandTertiary: "#70551E",
    action: "#354452",
    onAction: "#FFFFFF",
    selection: "#DFE8F0",
    onSelection: "#263541",
    success: "#276A4B",
    onSuccess: "#FFFFFF",
    warning: "#805B16",
    onWarning: "#FFFFFF",
    error: "#AD4034",
    onError: "#FFFFFF",
    info: "#2D6485",
    onInfo: "#FFFFFF",
    border: "#D4DBE1",
    borderStrong: "#84929C",
    divider: "#E2E7EB",
    scrim: "rgba(16,24,32,0.5)",
    overlay: "rgba(16,24,32,0.4)",
}

export const themes: Record<ColorScheme, ThemeColors> = { light, dark }
export type ThemePreference = ColorScheme | "system"
export const THEME_KEY = "sis_appearance"
let preference: ThemePreference = defaultScheme
const listeners = new Set<() => void>()
let changed = false
let loaded = false
let writing = Promise.resolve()
const validPreference = (value: unknown): value is ThemePreference => value === "light" || value === "dark" || value === "system"
export const resolveScheme = (value: ThemePreference, system: string | null | undefined): ColorScheme => value === "system" ? system === "light" ? "light" : "dark" : value

const syncNativeScheme = (value: ThemePreference) => {
    if (Platform.OS !== "web") Appearance.setColorScheme?.(value === "system" ? "unspecified" : value)
}

export async function loadColorScheme() {
    if (loaded) return
    loaded = true
    const saved = await storage.getItem<string>(THEME_KEY, defaultScheme)
    if (!changed && validPreference(saved)) {
        preference = saved
        syncNativeScheme(saved)
        listeners.forEach(listener => listener())
    }
}

export function setColorScheme(value: ThemePreference | null) {
    changed = true
    preference = value ?? "system"
    const saved = preference
    syncNativeScheme(saved)
    listeners.forEach(listener => listener())
    // Serial writes ensure rapid toggles cannot restore an older preference.
    writing = writing.then(async () => { await storage.setItem(THEME_KEY, saved) })
}

const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
}
export function useTheme(): { scheme: ColorScheme; colors: ThemeColors; preference: ThemePreference } {
    const system = useColorScheme()
    const selected = useSyncExternalStore<ThemePreference>(subscribe, () => preference, () => defaultScheme)
    const scheme = resolveScheme(selected, system)
    return { scheme, colors: themes[scheme], preference: selected }
}

export const colors = dark

export const spacing = { xs: 4, sm: 6, md: 8, lg: 12, xl: 16, xxl: 24, xxxl: 32 }
export const radius = { sm: 2, md: 3, lg: 5, pill: 3 }

export const badgeStyle = {
  flexDirection: "row", alignItems: "center", gap: spacing.xs, flexShrink: 1,
  paddingHorizontal: spacing.sm, paddingVertical: 2, maxWidth: "100%", borderRadius: radius.pill,
} satisfies ViewStyle
export const fonts = {
    display: "BarlowCondensed-Bold",
    displaySemi: "BarlowCondensed-SemiBold",
    text: "Manrope",
}

// The compact scale is for pointer-driven workstations. Large touch screens
// keep touch-sized controls even when there is room for a table or sidebar.
export const density = {
    desktop: {
        title: 23, heading: 20, section: 17, body: 13, label: 11, code: 15,
        field: 34, input: 14, action: 34, primary: 40, compact: 28, icon: 18,
        chip: 30, tab: 34, badge: 20, inset: 10, row: 34,
    },
    touch: {
        title: 26, heading: 22, section: 18, body: 14, label: 11, code: 16,
        field: 44, input: 16, action: 44, primary: 48, compact: 44, icon: 21,
        chip: 44, tab: 44, badge: 22, inset: 12, row: 44,
    },
} as const
export const motion = { feedback: 120, enter: 200, exit: 150, offset: 18 } as const
export const breakpoint = { desktop: 1000, wide: 1280 } as const
const compactQuery = Platform.OS === "web" && typeof window !== "undefined"
    ? window.matchMedia?.(`(min-width: ${breakpoint.desktop}px) and (pointer: fine)`) : undefined
const densityListeners = new Set<() => void>()
const notifyDensity = () => densityListeners.forEach(listener => listener())
const observeDensity = (notify: () => void) => {
    if (!densityListeners.size) compactQuery?.addEventListener("change", notifyDensity)
    densityListeners.add(notify)
    return () => {
        densityListeners.delete(notify)
        if (!densityListeners.size) compactQuery?.removeEventListener("change", notifyDensity)
    }
}
export function useDensity() {
    const compact = useSyncExternalStore(observeDensity, () => !!compactQuery?.matches, () => false)
    return compact ? density.desktop : density.touch
}

type Scale = typeof density[keyof typeof density]
type NamedStyles<T> = { [Key in keyof T]: ViewStyle | TextStyle | ImageStyle }

export function makeStyles<T extends NamedStyles<T> | NamedStyles<any>>(
    factory: (colors: ThemeColors, scale: Scale) => T & NamedStyles<any>,
): () => T {
    // Share immutable sheets between cells, with at most two themes × two densities.
    const cache = new Map<string, T>()
    return function useStyles(): T {
        const { colors, scheme } = useTheme()
        const scale = useDensity()
        const key = scheme + (scale === density.desktop ? "desktop" : "touch")
        let styles = cache.get(key)
        if (!styles) {
            styles = StyleSheet.create(factory(colors, scale))
            cache.set(key, styles)
        }
        return styles
    }
}
