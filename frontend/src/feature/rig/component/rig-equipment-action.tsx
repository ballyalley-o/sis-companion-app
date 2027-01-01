import {PageNumber} from "component/table/page-number"
import { Body, Button, Card, ErrorState, Field, H3, Loading, Row } from "component/ui"
import { useRouter } from "expo-router"
import { EquipmentAllocation } from "feature/equipment/component/equipment-allocation"
import { rigLabel } from "feature/rig/model/label"
import { useApi } from "lib/hook"
import { useState } from "react"
import { PATH } from "route/path"

type Asset = {
  id: string
  code: string
  name: string
  status: string
  attached_to?: { code: string }
  display_status: string
  current_loan_id?: string
  registry_status?: string
  asset_status?: string
  allocation_label?: string
}
type Rig = { number: string; warehouse_id: string }

export function RigEquipmentAction({ id, rig }: { id: string; rig: Rig }) {
  const [open, setOpen] = useState(false)
  if (!open)
    return (
      <Button
        compact
        icon="account-arrow-right"
        title="Allocate / sign out equipment"
        onPress={() => setOpen(true)}
      />
    )
  return <EquipmentPicker key={id} id={id} rig={rig} close={() => setOpen(false)} />
}

function EquipmentPicker({ id, rig, close }: { id: string; rig: Rig; close: () => void }) {
  const router = useRouter()
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState("")
  const results = useApi<{ items: Asset[]; total:number; has_more: boolean }>(
    selected
      ? null
      : `/equipment-record?view=registry&warehouse_id=${encodeURIComponent(
          rig.warehouse_id
        )}&q=${encodeURIComponent(search.trim())}&page=${page}`
  )
  const detail = useApi<Asset>(selected ? `/equipment/${selected}` : null)
  const query = selected ? detail : results
  const asset = detail.data
  return (
    <Card style={{ gap: 10 }}>
      <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <H3>
          {rigLabel(rig)} · {rig.warehouse_id} equipment
        </H3>
        <Button compact title="Close" variant="ghost" onPress={close} />
      </Row>
      {selected ? (
        <Button
          compact
          title="Change equipment"
          variant="secondary"
          onPress={() => setSelected("")}
        />
      ) : (
        <Field
          label="Find warehouse equipment to assign"
          placeholder="Kit ID, name or serial number"
          maxLength={200}
          value={search}
          onChangeText={(text) => {
            setSearch(text)
            setPage(1)
          }}
        />
      )}
      {query.isLoading ? (
        <Loading />
      ) : query.isError ? (
        <ErrorState message={query.error.message} onRetry={() => query.refetch()} />
      ) : selected ? (
        asset &&
        asset.id === selected && (
          <>
            <H3>
              {asset.code} · {asset.name}
            </H3>
            <Body>
              {asset.attached_to ? "Attached to " + asset.attached_to.code : [asset.display_status || asset.status, asset.allocation_label || "Unassigned"].join(" · ")}
            </Body>
            {!asset.attached_to && asset.status === "available" &&
            !asset.current_loan_id &&
            (!asset.asset_status || asset.asset_status === "Active") &&
            (!asset.registry_status || asset.registry_status === "Available") ? (
              <Button
                title={`Sign out to ${rigLabel(rig)}`}
                disabled={!rig.number}
                onPress={() =>
                  router.push({
                    pathname: PATH.EQUIPMENT_ACTION as any,
                    params: { id: asset.id, mode: "checkout", rig_number: rig.number },
                  })
                }
              />
            ) : (
              <Body>This equipment is unavailable for sign-out.</Body>
            )}
            <EquipmentAllocation key={asset.id} asset={asset} targetRig={id} />
          </>
        )
      ) : (
        <>
          {!results.data?.items.length && <Body>No matching equipment.</Body>}
          {results.data?.items.map((item) => (
            <Button
              compact
              key={item.id}
              variant="secondary"
              title={`${item.code} · ${item.name} · ${item.display_status}`}
              onPress={() => setSelected(item.id)}
            />
          ))}
          <PageNumber page={page} pages={Math.ceil((results.data?.total||0)/50)} onChange={setPage}/>
        </>
      )}
    </Card>
  )
}
