import { uid } from "lib/api"
import {
  issueItems,
  stockIssueFields,
  cancelledStockIssue,
} from "feature/equipment/model/stock-issue"
import { useState } from "react"
import { equipmentProfile, validKit, type KitDraft } from "feature/equipment/model/setup"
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
  const profile = equipmentProfile({
    ...draft,
    track_registration:
      draft.track_registration === undefined ? undefined : draft.track_registration === "yes",
    track_service: draft.track_service === undefined ? undefined : draft.track_service === "yes",
  })
  const [serialBusy, setSerialBusy] = useState(false)
  const [locationPending, setLocationPending] = useState(false)
  const [busy, setBusy] = useState(false)
  const [stockReview, setStockReview] = useState(false)
  const [stockBody, setStockBody] = useState<
    (ReturnType<typeof equipmentCreatePayload> & Record<string, any>) | null
  >(null)
  const canClose = !busy && !photoBusy && !serialBusy && !stockBody
  const canSave =
    canClose && !locationPending && validKit(contents) && !!draft.name?.trim() && !!draft.category
  const execute = async (body: ReturnType<typeof equipmentCreatePayload> & Record<string, any>) => {
    setBusy(true)
    if (body.stock_issues?.length) setStockBody(body)
    try {
      const result = await service.create(body)
      await callbacks.refresh()
      setStockBody(null)
      setStockReview(false)
      setCreating(false)
      setReferencePhotos([])
      setContents([])
      setNicknames([])
      setDraft({ warehouse_id: warehouse })
      callbacks.notify("Kit added to Equipment Register")
      callbacks.open(result.id)
    } catch (error) {
      if (
        cancelledStockIssue(error) ||
        [400, 422].includes((error as { status?: number }).status || 0)
      ) {
        setStockBody(null)
        setStockReview(false)
      }
      callbacks.notify(error instanceof Error ? error.message : "Could not add kit", "error")
    } finally {
      setBusy(false)
    }
  }
  const save = async () => {
    if (!canSave) return
    if (issueItems(contents).length) {
      setStockReview(true)
      return
    }
    await execute(equipmentCreatePayload(draft, referencePhotos, contents, nicknames, profile))
  }
  const confirmStock = () =>
    execute(
      stockBody || {
        ...equipmentCreatePayload(draft, referencePhotos, contents, nicknames, profile),
        ...stockIssueFields(contents, uid()),
      },
    )
  return {
    stockReview,
    setStockReview,
    stockBody,
    confirmStock,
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
