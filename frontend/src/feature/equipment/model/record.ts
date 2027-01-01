import { rigOptionLabel } from "feature/rig/model/label"
import { recordDate } from "lib/type/equipment-handover"

export type ViewKind = "registry" | "loan" | "handover"
export type RecordRow = {
  attached_to?: {removable?: boolean; id: string; code: string; rig_number?: string | null}
  optional_for?: string[]
  id: string
  permanent_allocation_label?: string
  allocation_label?: string
  code?: string
  name?: string
  kit_missing_total?: number
  kit_incomplete?: boolean
  kit_items?: { name: string; stock_sku?: string; tool_id?: string; equipment_id?: string }[]
  kit_highlights?: {
    name: string
    state: "present" | "unchecked" | "missing"
    quantity: number
    unit?: string | null
  }[]
  nicknames?: string[]
  nickname?: string
  serial_number?: string
  equipment_type?: string
  category?: string
  make_model?: string
  identifier?: string
  registration_expiry?: string
  next_service_date?: string
  maintenance_status?: string
  track_service?: boolean
  track_registration?: boolean
  overdue?: boolean
  service_overdue?: boolean
  registration_expired?: boolean
  legion_id?: string
  registration_number?: string
  asset_status?: string
  last_serviced?: string
  csv_attachment_count?: number
  warehouse_id: string
  storage_location?: string
  display_status?: string
  reference_photos?: string[]
  photo_path?: string
  created_by?: string
  status?: string
  current_loan?: { driller_name: string; rig_number: string; checkout_at: string; due_at: string }
  last_holder?: string
  equipment_id?: string
  equipment_code?: string
  equipment_name?: string
  loan_id?: string
  action?: string
  at?: string
  condition?: string
  tracker_status?: string
  current_holder_rig?: string
  current_holder?: string
  last_confirmed_location?: string
  indefinite?: boolean
  due_back?: string
  missing_items?: string
  latest_record_number?: string
  last_transaction_at?: string
  latest_handover_id?: string
  last_confirmed_at?: string
  record_number?: string
  event_time?: string
  handed_over_by?: string
  received_by?: string
  destination?: string
  accessory_check?: string
  missing_items_damage?: string
  photo_reference?: string
  driller_name?: string
  rig_number?: string
  due_at?: string
  notes?: string
  photos?: string[]
  collector_signed?: boolean
  recorded_by?: string
}
export type Result = { actions?:string[]; items: RecordRow[]; total: number; page: number; has_more: boolean }
export type Column = {
  id?: string
  sortKey?: string
  label: string
  value: (row: RecordRow) => string | undefined
}
export function nextDue(row: RecordRow) {
  const service = row.track_service !== false && row.next_service_date
  const rego = row.track_registration !== false && row.registration_expiry
  if (service && (!rego || service <= rego))
    return (service === rego ? "Service + rego" : "Service") + " · " + service
  if (rego) return "Rego · " + rego
  return row.registration_expired ? "Rego expired" : "—"
}

export const columns: Record<ViewKind, Column[]> = {
  registry: [
    { sortKey: "code", label: "Kit ID", value: (r) => r.code },
    { sortKey: "name", label: "Equipment Name", value: (r) => r.name },
    {
      sortKey: "allocation_label",
      label: "Permanent allocation",
      value: (r) => r.allocation_label || "Unassigned",
    },
    { sortKey: "serial_number", label: "Serial no.", value: (r) => r.serial_number },
    { sortKey: "identifier", label: "Identifier", value: (r) => r.identifier || r.legion_id },
    { sortKey: "warehouse_id", label: "Home Base", value: (r) => r.warehouse_id },
    {
      sortKey: "maintenance_status",
      label: "Maintenance",
      value: (r) => r.maintenance_status || "Not recorded",
    },
    { id: "next_due", label: "Next due", value: nextDue },
    { id: "loan_status", label: "Loan status", value: (r) => r.display_status },
  ],
  loan: [
    { sortKey: "code", label: "Kit ID", value: (r) => r.code },
    { label: "Status", value: (r) => r.tracker_status },
    { label: "Permanent allocation", value: (r) => r.permanent_allocation_label || "Unassigned" },
    {
      label: "Current holder",
      value: (r) =>
        [r.current_holder, r.current_holder_rig ? rigOptionLabel(r.current_holder_rig) : ""]
          .filter(Boolean)
          .join(" · ") || (r.tracker_status === "Allocated" ? "Not on loan" : "—"),
    },
    { label: "Last confirmed location", value: (r) => r.last_confirmed_location },
    { label: "Due back", value: (r) => r.indefinite ? "Indefinite" : recordDate(r.due_back) },
    { label: "Condition", value: (r) => r.condition },
    { label: "Missing items", value: (r) => r.missing_items },
    { label: "Latest Record no. (RN)", value: (r) => r.latest_record_number },
    { label: "Last registry activity", value: (r) => recordDate(r.last_transaction_at) },
    { label: "Last confirmed at", value: (r) => recordDate(r.last_confirmed_at) },
  ],
  handover: [
    { sortKey: "record_number", label: "Record no. (RN)", value: (r) => r.record_number },
    { sortKey: "equipment_code", label: "Kit ID", value: (r) => r.equipment_code },
    { sortKey: "action", label: "Action", value: (r) => r.action },
    { sortKey: "event_time", label: "Event time", value: (r) => recordDate(r.event_time) },
    { sortKey: "handed_over_by", label: "Handed over by", value: (r) => r.handed_over_by },
    { sortKey: "received_by", label: "Received by", value: (r) => r.received_by },
    { sortKey: "rig_number", label: "Rig no.", value: (r) => r.rig_number },
    { sortKey: "destination", label: "Destination", value: (r) => r.destination },
    { sortKey: "warehouse_id", label: "Warehouse", value: (r) => r.warehouse_id },
    { sortKey: "due_back", label: "Due back", value: (r) => r.indefinite ? "Indefinite" : recordDate(r.due_back) },
    { sortKey: "condition", label: "Condition", value: (r) => r.condition },
    { sortKey: "accessory_check", label: "Accessory check", value: (r) => r.accessory_check },
    {
      sortKey: "missing_items_damage",
      label: "Missing items or damage",
      value: (r) => r.missing_items_damage,
    },
    { sortKey: "photo_reference", label: "Photo reference", value: (r) => r.photo_reference },
    { sortKey: "notes", label: "Notes", value: (r) => r.notes },
  ],
}
export const tone = (value?: string) =>
  ({
    Active: "available",
    Inactive: "cancelled",
    Available: "available",
    Reserved: "on_hold",
    Allocated: "on_hold",
    Attached: "on_hold",
    "Signed out": "checked_out",
    Overdue: "overdue",
    "In transit": "dispatched",
    "Needs inspection": "maintenance",
    Retired: "cancelled",
  })[value || ""] || "on_hold"
