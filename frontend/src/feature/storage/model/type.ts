export type StorageEvent = {
  at: string
  action: string
  from_bin?: string | null
  to_bin?: string | null
  by: string
  reason: string
  collected_by?: string
  before?: {
    rig_id?: string | null
    rig_number?: string | null
    department?: string | null
    photos?: string[]
  }
  after?: {
    rig_id?: string | null
    rig_number?: string | null
    department?: string | null
    photos?: string[]
  }
}
export type StorageRecord = {
  id: string
  reference: string
  description?: string
  nicknames?: string[]
  storage_kind?: string
  rig_id?: string | null
  rig_number?: string | null
  department?: string | null
  photos?: string[]
  warehouse_id: string
  bin_id?: string | null
  bin_code?: string | null
  last_bin_code?: string
  status: "stored" | "released"
  version?: number
  updated_at?: string
  collected_by?: string
  history?: StorageEvent[]
}
export type StorageBin = {
  metadata_version?: number
  zone?: string
  description?: string
  allow_multiple_storage?: boolean
  id: string
  code: string
  area?: string
  name?: string
  nicknames?: string[]
  active?: boolean
  content_count?: number
  sku_count?: number
  equipment_count?: number
  pallet_count?: number
}
export type StoragePlan = {
  record?: StorageRecord
  destination?: string
  action?: "move" | "store" | "release" | "edit"
}
