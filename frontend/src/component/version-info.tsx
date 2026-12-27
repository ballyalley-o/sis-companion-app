import { PATH } from "route/path"
import { useRouter, type Href } from "expo-router"
import { Pressable, Text } from "react-native"
import { RELEASE } from "config/release.config"
import { fonts, spacing, useTheme } from "design/theme"

export function VersionInfo({ compact = false }: { compact?: boolean }) {
  const router = useRouter()
  const { colors } = useTheme()
  const build = RELEASE.build === "development" ? "Development" : `Build ${RELEASE.build.slice(-6)}`
  const revision = RELEASE.commit ? ` · ${RELEASE.commit.slice(0, 7)}` : ""
  return (
    <Pressable
      testID="app-version"
      accessibilityRole="button"
      accessibilityLabel="View version and release history"
      onPress={() => router.push(PATH.RELEASE as Href)}
      style={{ gap: spacing.xs }}
    >
      <Text selectable style={{ color: colors.muted, fontSize: 10, fontFamily: fonts.text }}>
        {compact
          ? `v${RELEASE.version} · ${build}${RELEASE.dirty ? " · local" : ""}`
          : `SIS Companion · v${RELEASE.version} · Build ${RELEASE.build}${revision}${RELEASE.dirty ? " · modified" : ""}`}
      </Text>
      {!compact && RELEASE.builtAt && (
        <Text selectable style={{ color: colors.muted, fontSize: 10, fontFamily: fonts.text }}>
          Built {RELEASE.builtAt} (UTC)
        </Text>
      )}
    </Pressable>
  )
}
