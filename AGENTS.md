# SIS Companion contribution rules

For every user-visible app update, add concise notes to
`frontend/src/config/release-history.json` and update the affected Help centre
guide. Keep the package version aligned with the newest release entry. Run the
release-note check before preparing a PR. Never invent a deployment date or claim
that source changes are live before verifying the deployment.

Preserve existing internal equipment/rig/location IDs and historical handover
snapshots. Use singular names and bare frontend imports; omit semicolons.
