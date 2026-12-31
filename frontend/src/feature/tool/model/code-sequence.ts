export const toolSequence = [
  { value: "general", label: "General", prefix: "PK-GEN-" },
  { value: "sonic", label: "Sonic", prefix: "PK-SNC-" },
  { value: "geotech", label: "Geotech", prefix: "PK-GEO-" },
]

export function mismatchedCode(code: string, family: string) {
  const value = code.trim().toUpperCase()
  return toolSequence.some((entry) => value.startsWith(entry.prefix) && entry.value !== family)
}
