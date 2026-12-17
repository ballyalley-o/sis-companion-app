import type { KitDraft } from "feature/equipment/model/setup"
export const issueItems = (items: KitDraft[]) => items.filter((item) => item.issue_from_stock)
export const stockIssueFields = (items: KitDraft[], client_ref: string) => ({
  client_ref,
  confirm_stock_issue: true,
  stock_issues: issueItems(items).map((item) => ({
    name: item.name.trim(),
    product_id: item.stock_product_id,
    bin_id: item.stock_bin_id,
  })),
})
export const issueAmount = (item: KitDraft) =>
  Number(item.quantity) - Number(item.missing_quantity || 0)
export const cancelledStockIssue = (error: unknown) =>
  Boolean(
    (error as { detail?: { stock_issue_cancelled?: boolean } })?.detail?.stock_issue_cancelled,
  )
