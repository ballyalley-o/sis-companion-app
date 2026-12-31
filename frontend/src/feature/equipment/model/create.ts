import { kitPayload, type KitDraft } from "feature/equipment/model/setup"

export function equipmentCreatePayload(
  draft: Record<string, string>,
  referencePhotos: string[],
  contents: KitDraft[],
  nicknames: string[],
  profile: { registration: boolean; service: boolean },
) {
  return {
    ...(draft.duplicate_source_id ? { duplicate_source_id: draft.duplicate_source_id } : {}),
    reference_photos: referencePhotos,
    kit_items: kitPayload(contents),
    track_registration: profile.registration,
    track_service: profile.service,
    generate_serial: draft.generate_serial === "yes",
    serial_reference_token: draft.serial_reference_token || null,
    legion_id: draft.legion_id?.trim().toUpperCase() || "",
    registration_number: draft.registration_number || "",
    storage_location_text: draft.storage_location_text || "",
    last_serviced: draft.last_serviced || "",
    asset_status: draft.asset_status || "Active",
    code: draft.code?.trim() || "",
    identifier: draft.identifier || "",
    registration_expiry: draft.registration_expiry || "",
    next_service_date: draft.next_service_date || "",
    maintenance_status: draft.maintenance_status || "",
    name: draft.name.trim(),
    nicknames,
    serial_number: draft.serial_number || "",
    category: draft.category,
    make_model: draft.make_model || "",
    warehouse_id: draft.warehouse_id,
    home_bin_id: draft.home_bin_id || null,
  }
}
