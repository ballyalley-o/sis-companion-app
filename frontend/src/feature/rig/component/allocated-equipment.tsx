import { Sort, sortRows } from "component/table/sort"
import { SortControl } from "component/table/sort-control"
import { Body, Button, Field, H3, IconButton, Label } from "component/ui"
import { spacing } from "design/theme"
import { useRouter } from "expo-router"
import { QuickSignOut } from "feature/equipment/component/quick-signout"
import { RecordTable } from "feature/equipment/component/record-table"
import { useState } from "react"
import { View, useWindowDimensions } from "react-native"
import { PATH } from "route/path"
export type AllocatedAsset = {
  id: string
  code: string
  name: string
  status?: string
  current_loan_id?: string | null
  serial_number?: string | null
  allocation?: {
    kind: string
    label?: string
    rig_id?: string
    tenure?: string
    until?: string | null
  }
}
type Loan = { id: string; equipment_id?: string; status: string; return_at?: string | null }
export function currentLoans(loans: Loan[]) {
  return loans.filter((loan) => loan.status === "out" && !loan.return_at)
}

export function AllocatedEquipment({ assets, loans = [] }: { assets: AllocatedAsset[]; loans?: Loan[] }) {
  const active = currentLoans(loans)
  const held = new Set(active.map((loan) => loan.equipment_id || loan.id))
  const custody = (asset: AllocatedAsset) =>
    held.has(asset.id) ? "Signed out to rig" :
    asset.current_loan_id || asset.status === "checked_out" ? "On loan elsewhere" : "Not signed out"
  const [pendingOnly, setPendingOnly] = useState(false)
  const pending = assets.filter((asset) => custody(asset) === "Not signed out")
  const router = useRouter()
  const desktop = useWindowDimensions().width >= 900
  const [filter, setFilter] = useState("")
  const [sort, setSort] = useState<Sort>({ key: "name", direction: "asc" })
  const value = (asset: AllocatedAsset, key: string) =>
    key === "tenure"
      ? asset.allocation?.tenure || "Permanent"
      : key === "until"
      ? asset.allocation?.until
      : asset[key as "name" | "code" | "serial_number"]
  const items = sortRows(
    (pendingOnly ? pending : assets).filter((asset) =>
      `${asset.name} ${asset.code} ${asset.serial_number || ""}`
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
    ),
    sort,
    value,
  )
  const open = (asset: AllocatedAsset) =>
    router.push({ pathname: PATH.EQUIPMENT_DETAIL, params: { id: asset.id } })
  return (
    <View style={{ gap: spacing.md }} testID="rig-allocated-equipment">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
        <H3>Allocated equipment · {assets.length}</H3>
        <H3>On loan to rig · {held.size}</H3>
        <Button compact variant={pendingOnly ? "primary" : "secondary"}
          title={pendingOnly ? "Show all allocations" : `Not signed out · ${pending.length}`}
          onPress={() => { setFilter(""); setPendingOnly(!pendingOnly) }} />
      </View>
      {pendingOnly && !pending.length && <Body>No outstanding sign-outs.</Body>}
      {!assets.length && <Body>No permanent or temporary equipment allocations recorded.</Body>}
      {!!assets.length && (
        <>
          <Field
            label="Find allocated equipment"
            value={filter}
            onChangeText={setFilter}
            placeholder="Name, Kit ID or serial no."
          />
          <SortControl
            prefix="rig-equipment"
            value={sort}
            onChange={setSort}
            options={[{value:"created_at",label:"Recently added"},
              { value: "name", label: "Equipment" },
              { value: "code", label: "Kit ID" },
              { value: "serial_number", label: "Serial no." },
              { value: "tenure", label: "Allocation" },
              { value: "until", label: "Until" },
            ]}
          />
        </>
      )}
      {desktop && !!items.length ? (
        <RecordTable<AllocatedAsset>
          label="Rig allocated equipment"
          rows={items}
          rowKey={(asset) => asset.id}
          maxHeight={480}
          sort={sort}
          onSort={setSort}
          columns={[
            {
              label: "Equipment",
              sortKey: "name",
              width: 280,
              render: (asset) => (
                <Body style={{ fontSize: 13, fontWeight: "700" }}>{asset.name}</Body>
              ),
            },
            {
              label: "Custody",
              width: 170,
              render: (asset) => <Body style={{ fontSize: 12 }}>{custody(asset)}</Body>,
            },
            {
              label: "Kit ID",
              sortKey: "code",
              width: 120,
              render: (asset) => <Body style={{ fontSize: 12 }}>{asset.code}</Body>,
            },
            {
              label: "Serial no.",
              sortKey: "serial_number",
              width: 190,
              render: (asset) => (
                <Body style={{ fontSize: 12 }}>{asset.serial_number || "Not recorded"}</Body>
              ),
            },
            {
              label: "Allocation",
              sortKey: "tenure",
              width: 130,
              render: (asset) => (
                <Body style={{ fontSize: 12 }}>{asset.allocation?.tenure || "Permanent"}</Body>
              ),
            },
            {
              label: "Until",
              sortKey: "until",
              width: 120,
              render: (asset) => (
                <Body style={{ fontSize: 12 }}>{asset.allocation?.until || "—"}</Body>
              ),
            },
            {
              label: "Action",
              width: 112,
              render: (asset) => (
                <View style={{ flexDirection: "row", gap: spacing.xs }}>
                  <IconButton
                    compact
                    icon="eye-outline"
                    label="View equipment"
                    onPress={() => open(asset)}
                  />
                  <QuickSignOut asset={asset} compact />
                </View>
              ),
            },
          ]}
        />
      ) : (
        !desktop &&
        items.map((asset) => (
          <View key={asset.id} testID={`rig-allocated-${asset.id}`} style={{ gap: spacing.xs }}>
            <Body style={{ fontWeight: "700" }}>{asset.name}</Body>
            <Label>
              {asset.code} · {asset.allocation?.tenure || "Permanent"} · {custody(asset)}
            </Label>
            <Body>Serial: {asset.serial_number || "Not recorded"}</Body>
            {!!asset.allocation?.until && <Label>Until {asset.allocation.until}</Label>}
            <QuickSignOut asset={asset} />
            <Button
              title="View equipment"
              variant="ghost"
              onPress={() =>
                router.push({ pathname: PATH.EQUIPMENT_DETAIL, params: { id: asset.id } })
              }
            />
          </View>
        ))
      )}
      {!items.length && !!assets.length && <Body>No matching allocated equipment.</Body>}
    </View>
  )
}
