// SIS Companion design tokens. Use useTheme() or makeStyles() in components.

import { useMemo, useSyncExternalStore } from "react"
import { Appearance, Platform, StyleSheet, useColorScheme, type ViewStyle, type TextStyle, type ImageStyle } from "react-native"

import { storage } from "util/storage"

export type ColorScheme = "light" | "dark"

const dark = {
    surface: "#1C2228",
    onSurface: "#F2F2F2",
    surfaceSecondary: "#262D35",
    onSurfaceSecondary: "#E0E0E0",
    surfaceTertiary: "#323841",
    onSurfaceTertiary: "#CCCCCC",
    surfaceInverse: "#EEEEEE",
    onSurfaceInverse: "#1C2228",
    muted: "#A2ACB5",

    brand: "#F5AD00",
    onBrand: "#1C2228",
    brandPrimary: "#D2B575",
    onBrandPrimary: "#1C2228",
    brandSecondary: "#F0BE69",
    onBrandSecondary: "#1C2228",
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
    divider: "#323841",
    scrim: "rgba(0,0,0,0.75)",
    overlay: "rgba(0,0,0,0.6)",
}

export type ThemeColors = typeof dark

export const defaultScheme = "dark" satisfies ColorScheme

const light: ThemeColors = {
    surface: "#F5F4F0",
    onSurface: "#202B34",
    surfaceSecondary: "#FDFCFA",
    onSurfaceSecondary: "#394651",
    surfaceTertiary: "#ECEEED",
    onSurfaceTertiary: "#4B5963",
    surfaceInverse: "#25313B",
    onSurfaceInverse: "#FAFAF7",
    muted: "#606D77",
    brand: "#F5AD00",
    onBrand: "#202B34",
    brandPrimary: "#80601C",
    onBrandPrimary: "#FFFFFF",
    brandSecondary: "#9A7426",
    onBrandSecondary: "#FFFFFF",
    brandTertiary: "#EAE7DF",
    onBrandTertiary: "#70551E",
    action: "#354452",
    onAction: "#FDFCFA",
    selection: "#DDE4E8",
    onSelection: "#263541",
    success: "#276A4B",
    onSuccess: "#FFFFFF",
    warning: "#805B16",
    onWarning: "#FFFFFF",
    error: "#AD4034",
    onError: "#FFFFFF",
    info: "#2D6485",
    onInfo: "#FFFFFF",
    border: "#D6DBDD",
    borderStrong: "#84929C",
    divider: "#E0E3E2",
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

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 }
export const radius = { sm: 2, md: 3, lg: 5, pill: 3 }
export const fonts = {
    display: "BarlowCondensed-Bold",
    displaySemi: "BarlowCondensed-SemiBold",
    text: "Manrope",
}

type NamedStyles<T> = { [Key in keyof T]: ViewStyle | TextStyle | ImageStyle }

export function makeStyles<T extends NamedStyles<T> | NamedStyles<any>>(
    factory: (colors: ThemeColors) => T & NamedStyles<any>,
): () => T {
    return function useStyles(): T {
        const { colors } = useTheme()
        return useMemo(() => StyleSheet.create(factory(colors)), [colors])
    }
}
