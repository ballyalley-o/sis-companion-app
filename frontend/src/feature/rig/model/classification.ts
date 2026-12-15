export const rigClassificationOptions = [
  { value: "", label: "Not set" },
  { value: "sonic", label: "Sonic" },
  { value: "geotechnical", label: "Geotechnical" },
  { value: "geoprobe", label: "Geoprobe" },
]
export const rigClassificationLabel = (value?: string | null) =>
  rigClassificationOptions.find((option) => option.value === value)?.label || "Not recorded"
