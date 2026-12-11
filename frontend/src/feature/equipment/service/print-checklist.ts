import { checklistHtml, type ChecklistEquipment } from "../model/checklist-form"
export async function printEquipmentChecklist(e: ChecklistEquipment) {
  const Print = await import("expo-print")
  await Print.printAsync({ html: checklistHtml(e) })
}
