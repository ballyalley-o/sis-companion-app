import { Body, Button } from "component/ui"
import type { RecordTableProps } from "feature/equipment/component/record-table"
import { useState } from "react"
import { View } from "react-native"
import { useAuth } from "state/auth"
import { compareAudit } from "component/table/sort"
import { PageNumber } from "./page-number"

export function auditDate(row: unknown, key: "created_at" | "updated_at") {
  const value = (row as Record<string, unknown>)[key]
  return typeof value === "string" && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString("en-AU", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      })
    : "—"
}

export function useRecordControls<T>({
  rows,
  columns,
  rowKey,
  remote,
  sort,
  onSort,
}: RecordTableProps<T>) {
  const { user } = useAuth()
  const [audit, setAudit] = useState(false)
  const [recent, setRecent] = useState(false)
  const [cursor, setCursor] = useState({ scope: "", page: 1 })
  const created = (row: T) => (row as { created_at?: string }).created_at || ""
  const dates = rows.some((row) => created(row) || (row as { updated_at?: string }).updated_at)
  const show = user?.role === "admin" && dates
  const localRecent = recent && !remote && !onSort
  const ordered = localRecent
    ? [...rows].sort((a, b) => compareAudit(created(a), created(b), "desc"))
    : rows
  const scope = JSON.stringify([sort, ordered.length, ordered.length && rowKey(ordered[0]), recent])
  const page = cursor.scope === scope ? cursor.page : 1
  const pages = remote ? 1 : Math.ceil(rows.length / 30)
  const visible = pages > 1 ? ordered.slice((page - 1) * 30, page * 30) : ordered
  const fields: typeof columns =
    show && audit
      ? [
          ...columns,
          ...(["created_at", "updated_at"] as const).map((key) => ({
            label: key === "created_at" ? "Created date" : "Updated date",
            width: 194,
            render: (row: T) => <Body>{auditDate(row, key)}</Body>,
          })),
        ]
      : columns
  const toolbar = dates ? (
    <View style={{ flexDirection: "row", gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
      {rows.some(created) && (!remote || onSort) && (
        <Button
          compact
          title="Recently added"
          variant={
            (onSort ? sort?.key === "created_at" && sort.direction === "desc" : recent)
              ? "secondary"
              : "ghost"
          }
          onPress={() =>
            onSort ? onSort({ key: "created_at", direction: "desc" }) : setRecent(!recent)
          }
        />
      )}
      {show && (
        <Button
          compact
          title={audit ? "Hide audit dates" : "Audit dates"}
          variant="ghost"
          onPress={() => setAudit(!audit)}
        />
      )}
    </View>
  ) : null
  return {
    visible,
    fields,
    toolbar,
    pager: <PageNumber page={page} pages={pages} onChange={(page) => setCursor({ scope, page })} />,
    changeSort: onSort
      ? (value: Parameters<NonNullable<typeof onSort>>[0]) => {
          setRecent(false)
          onSort(value)
        }
      : undefined,
  }
}
