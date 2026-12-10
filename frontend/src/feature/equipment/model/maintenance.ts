export function maintenanceDisplay(status = "", overdue = false) {
  const value = status.trim()
  if (overdue || /overdue/i.test(value)) return { label: "Service overdue", tone: "error" as const }
  if (/due.*service|service.*due/i.test(value))
    return { label: "Service due", tone: "warning" as const }
  if (/^fit for use$/i.test(value)) return { label: "Fit for use", tone: "success" as const }
  return { label: value || "Not recorded", tone: "muted" as const }
}
