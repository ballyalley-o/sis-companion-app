import { assetLabelsHtml, type DoubleRoll, type AssetLabelSize } from "feature/label/model/asset"
import { api } from "lib/api"
import { createLabelPrintJob, printLabels } from "lib/tool/label"

export type EquipmentLabel = {
  id?: string
  code: string
  name: string
  warehouse_id?: string
  registration_number?: string
  serial_number?: string
  qr_payload?: string
}

export async function printEquipmentLabel(
  equipment: EquipmentLabel,
  size: AssetLabelSize | "wide" = "wide",
  roll?: DoubleRoll,
) {
  // Reserve the preview during the tap, before fetching the QR image (iPhone/PWA).
  const job = createLabelPrintJob()
  try {
    const current =
      equipment.id && !equipment.qr_payload
        ? await api<EquipmentLabel>(`/equipment/${encodeURIComponent(equipment.id)}`)
        : equipment
    const qr = await api<{ data_uri: string }>(
      `/qr?payload=${encodeURIComponent(current.qr_payload || current.code)}${size !== "wide" ? "&compact=true" : ""}`,
    )
    if (!qr.data_uri) throw new Error("QR label unavailable. Refresh the equipment and try again.")
    if (size !== "wide") {
      await job.print(
        assetLabelsHtml(
          [
            {
              code: current.code,
              name: current.name,
              serial: current.serial_number,
              home: current.warehouse_id,
              rego: current.registration_number,
              data_uri: qr.data_uri,
            },
          ],
          size,
          roll,
        ),
      )
      return
    }
    await printLabels(
      [
        {
          title: current.code,
          code: current.name,
          serial: current.serial_number || "Not recorded",
          data_uri: qr.data_uri,
          color: "#334155",
          qr_alt: "Equipment QR code",
        },
      ],
      job,
    )
  } catch (error) {
    job.close()
    throw error
  }
}
