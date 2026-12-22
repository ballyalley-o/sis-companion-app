export type ConsumableEntry = {
  id: string
  name: string
  sku: string
  unit: string
  quantity: string
  ref: string
  saved?: boolean
  error?: string
}
export async function saveConsumableEntries(
  rows: ConsumableEntry[],
  save: (row: ConsumableEntry) => Promise<unknown>,
  progress: (rows: ConsumableEntry[]) => void,
) {
  const results = [...rows]
  for (let i = 0; i < results.length; i++) {
    if (results[i].saved) continue
    const row = results[i]
    try {
      await save(row)
      results[i] = { ...row, saved: true, error: undefined }
    } catch (error) {
      results[i] = { ...row, error: error instanceof Error ? error.message : "Could not save" }
    }
    progress([...results])
  }
  return results
}
