import Constants from "expo-constants"

const release = Constants.expoConfig?.extra?.release

// Build metadata is embedded during export, not derived from the viewer's clock.
export const RELEASE = {
  version:
    process.env.EXPO_PUBLIC_RELEASE_VERSION ||
    release?.version ||
    Constants.expoConfig?.version ||
    "unknown",
  build:
    process.env.EXPO_PUBLIC_RELEASE_BUILD ||
    (typeof release?.build === "string" ? release.build : "development"),
  commit: typeof release?.commit === "string" ? release.commit : null,
  dirty: release?.dirty === true,
  builtAt:
    process.env.EXPO_PUBLIC_RELEASE_TIME ||
    (typeof release?.builtAt === "string" ? release.builtAt : null),
} as const
