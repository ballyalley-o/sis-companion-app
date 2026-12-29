import { v71Drafts } from "feature/draft/v71"
import { useCatalogueDraft } from "feature/draft/catalogue"
import { useState } from "react"
import { kitDraft, equipmentProfile, validKit, type KitDraft } from "feature/equipment/model/setup"
import { equipmentCreatePayload } from "feature/equipment/model/create"
import { equipmentService } from "feature/equipment/service/equipment"

type Callbacks = {
  refresh: () => Promise<unknown>
  open: (id: string) => void
  notify: (message: string, kind?: "error") => void
}

export function useEquipmentCreate(
  warehouse: string,
  callbacks: Callbacks,
  service = equipmentService,
) {
  const [creating, setCreating] = useState(false)
  const [referencePhotos, setReferencePhotos] = useState<string[]>([])
  const [nicknames, setNicknames] = useState<string[]>([])
  const [contents, setContents] = useState<KitDraft[]>([])
  const [photoBusy, setPhotoBusy] = useState(false)
  const [draft, setDraft] = useState<Record<string, string>>({
    warehouse_id: warehouse,
  })
  const saved = useCatalogueDraft<{ draft: typeof draft; photos: string[]; nicknames: string[]; contents: KitDraft[] }>("equipment", warehouse)
  const snapshot = { draft, photos: referencePhotos, nicknames, contents }
  const saveDraft = (separate?: boolean) => saved.save(snapshot, draft.name || "", separate)
  const importDrafts = warehouse === "QLD" ? () => saved.addBatch(v71Drafts("equipment", name => ({
    draft: { name, warehouse_id: "QLD" },
    photos: [], nicknames: [], contents: [],
  }))) : undefined
  const resumeDraft = (id: string) => {
    const value = saved.load(id)
    if (!value) return
    setDraft(value.draft)
    setReferencePhotos(value.photos)
    setNicknames(value.nicknames)
    setContents(value.contents)
    setLocationPending(false)
  }
  const profile = equipmentProfile({
    ...draft,
    track_registration:
      draft.track_registration === undefined ? undefined : draft.track_registration === "yes",
    track_service: draft.track_service === undefined ? undefined : draft.track_service === "yes",
  })
  const [serialBusy, setSerialBusy] = useState(false)
  const [locationPending, setLocationPending] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  const [busy, setBusy] = useState(false)
  const canClose = !busy && !photoBusy && !serialBusy && !duplicating
  const canSave =
    canClose && !locationPending && validKit(contents) && !!draft.name?.trim() && !!draft.category
  const duplicate = async (id: string) => {
    if (!canClose) return
    setDuplicating(true)
    try {
      const preview = await service.duplicate(id)
      saved.reset?.()
      setDraft(preview.draft)
      setContents(kitDraft({ kit_items: preview.kit_items }))
      setNicknames(preview.nicknames)
      setReferencePhotos([])
      setCreating(true)
    } catch (error) {
      callbacks.notify(
        error instanceof Error ? error.message : "Could not duplicate equipment",
        "error",
      )
    } finally {
      setDuplicating(false)
    }
  }
  const save = async () => {
    if (!canSave) return
    setBusy(true)
    try {
      const result = await service.create(
        equipmentCreatePayload(draft, referencePhotos, contents, nicknames, profile),
      )
      saved.clear?.()
      await callbacks.refresh()
      setCreating(false)
      setReferencePhotos([])
      setContents([])
      setNicknames([])
      setDraft({ warehouse_id: warehouse })
      callbacks.notify("Kit added to Equipment Register")
      callbacks.open(result.id)
    } catch (error) {
      callbacks.notify(error instanceof Error ? error.message : "Could not add kit", "error")
    } finally {
      setBusy(false)
    }
  }
  return {
    draftDirty: saved.current ? JSON.stringify(snapshot) !== JSON.stringify(saved.current.value) :
      Object.keys(draft).some(key => key !== "warehouse_id" && !!draft[key]) || !!(referencePhotos.length || contents.length || nicknames.length),
    newDraft: () => {
      saved.reset()
      setDraft({ warehouse_id: warehouse })
      setReferencePhotos([])
      setContents([])
      setNicknames([])
      setLocationPending(false)
    },
    deleteDraft: saved.deleteDraft,
    drafts: saved.drafts,
    selectedDraft: saved.current,
    draftBusy: !saved.ready || saved.writing,
    importDrafts,
    saveDraft,
    resumeDraft,
    duplicate,
    duplicating,
    canClose,
    canSave,
    creating,
    setCreating,
    referencePhotos,
    setReferencePhotos,
    nicknames,
    setNicknames,
    contents,
    setContents,
    photoBusy,
    setPhotoBusy,
    serialBusy,
    setSerialBusy,
    locationPending,
    setLocationPending,
    draft,
    setDraft,
    profile,
    busy,
    save,
  }
}
export type EquipmentCreateModel = ReturnType<typeof useEquipmentCreate>
