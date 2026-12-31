import { useState } from "react"
import { View, useWindowDimensions } from "react-native"
import { useRouter } from "expo-router"
import { RecordTable } from "feature/equipment/component/record-table"
import { sortRows, Sort } from "component/table/sort"
import { SortControl } from "component/table/sort-control"
import { Body, IconButton, Button, Card, Field, Label, StatusPill } from "component/ui"
import { fmtDate } from "lib/hook"
import { PATH } from "route/path"

type Loan = {
  id: string
  equipment_id: string
  equipment_code: string
  equipment_name: string
  driller_name: string
  status: string
  checkout_at: string
  due_at?: string
  return_at?: string
}
export function EquipmentLoanTable({ loans }: { loans: Loan[] }) {
  const desktop = useWindowDimensions().width >= 900
  const router = useRouter()
  const [filter, setFilter] = useState("")
  const [sort, setSort] = useState<Sort>({ key: "checkout_at", direction: "desc" })
  const status = (loan: Loan) =>
    loan.status === "out" && loan.due_at && loan.due_at < new Date().toISOString()
      ? "overdue"
      : loan.status
  const items = sortRows(
    loans.filter((loan) =>
      `${loan.equipment_code} ${loan.equipment_name} ${loan.driller_name}`
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
    ),
    sort,
    (loan, key) => (key === "created_at"?loan.checkout_at:key === "status" ? status(loan) : loan[key as keyof Loan]),
  )
  const open = (loan: Loan) =>
    router.push({ pathname: PATH.EQUIPMENT_DETAIL, params: { id: loan.equipment_id } })
  if (!loans.length) return <Body>No recorded equipment loans for this rig.</Body>
  return (
    <View style={{ gap: 12 }}>
      <Field
        label="Find equipment loan"
        value={filter}
        onChangeText={setFilter}
        placeholder="Equipment, Kit ID or holder"
      />
      <SortControl
        prefix="rig-loan"
        value={sort}
        onChange={setSort}
        options={[
          { value: "equipment_name", label: "Equipment" },
          { value: "equipment_code", label: "Kit ID" },
          { value: "driller_name", label: "Holder" },
          { value: "status", label: "Status" },
          { value: "checkout_at", label: "Collected" },
          { value: "due_at", label: "Due" },
          { value: "return_at", label: "Returned" },
        ]}
      />
      {desktop ? (
        <RecordTable<Loan>
          label="Rig equipment loan history"
          rows={items.map(loan=>({...loan,created_at:loan.checkout_at,updated_at:loan.return_at}))}
          rowKey={(loan) => loan.id}
          maxHeight={560}
          sort={sort}
          onSort={setSort}
          columns={[
            {
              label: "Equipment",
              sortKey: "equipment_name",
              width: 220,
              render: (loan) => (
                <Body style={{ fontSize: 13, fontWeight: "700" }}>{loan.equipment_name}</Body>
              ),
            },
            {
              label: "Kit ID",
              sortKey: "equipment_code",
              width: 100,
              render: (loan) => <Body style={{ fontSize: 12 }}>{loan.equipment_code}</Body>,
            },
            {
              label: "Holder",
              sortKey: "driller_name",
              width: 130,
              render: (loan) => <Body style={{ fontSize: 12 }}>{loan.driller_name || "—"}</Body>,
            },
            {
              label: "Status",
              sortKey: "status",
              width: 120,
              render: (loan) => <StatusPill status={status(loan)} />,
            },
            {
              label: "Collected",
              sortKey: "checkout_at",
              width: 125,
              render: (loan) => <Body style={{ fontSize: 12 }}>{fmtDate(loan.checkout_at)}</Body>,
            },
            {
              label: "Due",
              sortKey: "due_at",
              width: 125,
              render: (loan) => (
                <Body style={{ fontSize: 12 }}>{loan.due_at ? fmtDate(loan.due_at) : "—"}</Body>
              ),
            },
            {
              label: "Returned",
              sortKey: "return_at",
              width: 125,
              render: (loan) => (
                <Body style={{ fontSize: 12 }}>
                  {loan.return_at ? fmtDate(loan.return_at) : "—"}
                </Body>
              ),
            },
            {
              label: "Action",
              width: 76,
              render: (loan) => (
                <IconButton compact icon="eye-outline" label="View equipment" onPress={() => open(loan)} />
              ),
            },
          ]}
        />
      ) : (
        items.map((loan) => (
          <Card key={loan.id} style={{ padding: 12, gap: 6 }}>
            <Body style={{ fontWeight: "700" }}>{loan.equipment_name}</Body>
            <Label>
              {loan.equipment_code} · {loan.driller_name}
            </Label>
            <StatusPill status={status(loan)} />
            <Body>
              Collected {fmtDate(loan.checkout_at)} · Due {loan.due_at ? fmtDate(loan.due_at) : "—"}
            </Body>
            {loan.return_at && <Body>Returned {fmtDate(loan.return_at)}</Body>}
            <Button title="View equipment" variant="ghost" onPress={() => open(loan)} />
          </Card>
        ))
      )}
      {!items.length && <Body>No matching equipment loan.</Body>}
    </View>
  )
}
