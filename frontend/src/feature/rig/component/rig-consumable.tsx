import { useQueryClient } from "@tanstack/react-query"
import { CompactHistory } from "component/compact-history"
import { Sort, sortRows } from "component/table/sort"
import { SortControl } from "component/table/sort-control"
import {
  Body,
  Button,
  Card,
  ErrorState,
  Field,
  H3,
  IconButton,
  Label,
  Loading,
  Row,
  Sheet,
  useToast,
} from "component/ui"
import { randomUUID } from "expo-crypto"
import { RecordTable } from "feature/equipment/component/record-table"
import { ConsumableListEntry } from "feature/rig/component/consumable-list-entry"
import { api } from "lib/api"
import { fmtDate, useApi } from "lib/hook"
import { useState } from "react"
import { View, useWindowDimensions } from "react-native"
import { isStaff, useAuth } from "state/auth"

type Location = {
  source: "warehouse" | "existing"
  bin_id: string
  bin_code: string
  quantity: number
}
type Product = {
  product_id: string
  name: string
  sku: string
  unit: string
  quantity: number
  locations: Location[]
}
type Summary = {
  items: Product[]
  history: {
    id: string
    at: string
    type: string
    product_name: string
    before?: number
    after?: number
    rig_delta: number
    unit: string
    note: string
    user_name: string
  }[]
}
export function RigConsumable({ id, warehouse }: { id: string; warehouse: string }) {
  const { user } = useAuth(),
    staff = isStaff(user),
    query = useQueryClient(),
    toast = useToast()
  const desktop = useWindowDimensions().width >= 900
  const [includeEmpty,setIncludeEmpty]=useState(false)
  const [filter, setFilter] = useState("")
  const [sort, setSort] = useState<Sort>({ key: "name", direction: "asc" })
  const q = useApi<Summary>(`/rig-accounts/${id}/consumables`)
  const [action, setAction] = useState<{
    kind: "opening" | "use" | "return" | "edit" | "remove"
    product?: Product
    ref: string
  } | null>(null)
  const [location, setLocation] = useState<Location | null>(null)
  const [product, setProduct] = useState<{
    id: string
    name: string
    sku: string
    unit: string
  } | null>(null)
  const [search, setSearch] = useState(""),
    [binSearch, setBinSearch] = useState("")
  const [bin, setBin] = useState(""),
    [quantity, setQuantity] = useState("1"),
    [note, setNote] = useState("")
  const [review, setReview] = useState(false),
    [busy, setBusy] = useState(false)
  const products = useApi<{ id: string; name: string; sku: string; unit: string }[]>(
    action?.kind === "opening" && search.trim().length >= 2
      ? `/products?warehouse_id=${encodeURIComponent(warehouse)}&q=${encodeURIComponent(
          search.trim()
        )}`
      : null
  )
  const needsBin = action?.kind === "return" && location?.source === "existing"
  const bins = useApi<{ id: string; code: string }[]>(
    needsBin ? `/bins?warehouse_id=${encodeURIComponent(warehouse)}` : null
  )
  const start = (kind: "opening" | "use" | "return" | "edit" | "remove", item?: Product) => {
    setAction({ kind, product: item, ref: randomUUID() })
    setProduct(null)
    setLocation(item?.locations[0] || null)
    setSearch("")
    setBinSearch("")
    setBin(item?.locations[0]?.bin_id || "")
    setQuantity(
      kind === "remove" ? "0" : kind === "edit" ? String(item?.locations[0]?.quantity ?? 0) : "1"
    )
    setNote("")
    setReview(false)
  }
  const correcting = action?.kind === "edit" || action?.kind === "remove"
  const existing = q.data?.items.find((item) => item.product_id === product?.id)
  const valid =
    quantity.trim() !== "" &&
    Number(quantity) <= 1e9 &&
    Number.isFinite(Number(quantity)) &&
    (correcting ? Number(quantity) >= 0 : Number(quantity) > 0) &&
    note.trim().length >= 3 &&
    (action?.kind === "opening"
      ? !!product
      : !!location &&
        (correcting
          ? action?.kind === "remove" || Number(quantity) !== location.quantity
          : Number(quantity) <= location.quantity) &&
        (!needsBin || !!bin))
  const save = async () => {
    if (!action || !valid || busy) return
    setBusy(true)
    try {
      await api(`/rig-accounts/${id}/consumables/${correcting ? "correction" : "movement"}`, {
        method: "POST",
        body: {
          ...(correcting
            ? { expected_quantity: location!.quantity, remove: action.kind === "remove" }
            : { action: action.kind === "opening" ? "allocate" : action.kind }),
          source: action.kind === "opening" ? "existing" : location!.source,
          product_id: action.kind === "opening" ? product!.id : action.product!.product_id,
          bin_id: action.kind === "opening" ? "" : bin,
          quantity: Number(quantity),
          note,
          client_ref: action.ref,
          confirm: true,
        },
      })
      setAction(null)
      await query.invalidateQueries()
      toast("Current rig consumable balance updated")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update rig balance", "error")
    } finally {
      setBusy(false)
    }
  }
  const items = sortRows(
    (q.data?.items || []).filter((item) => (includeEmpty || item.quantity>0)&&
      `${item.name} ${item.sku} ${item.locations.map((row) => row.bin_code).join(" ")}`
        .toLowerCase()
        .includes(filter.trim().toLowerCase())
    ),
    sort,
    (item, key) =>
      key === "location"
        ? item.locations.map((row) => row.bin_code).join(" · ")
        : item[key as "name" | "sku" | "quantity"]
  )
  const actions = (item: Product) =>
    !staff ? null : desktop ? (
      <Row style={{ gap: 2 }}>
        <IconButton
          compact
          icon="minus-circle-outline"
          label="Record use"
          disabled={item.quantity <= 0}
          testID={`rig-consumable-use-${item.product_id}`}
          onPress={() => start("use", item)}
        />
        <IconButton
          compact
          icon="warehouse"
          label="Return to warehouse"
          disabled={item.quantity <= 0}
          testID={`rig-consumable-return-${item.product_id}`}
          onPress={() => start("return", item)}
        />
        <IconButton
          compact
          icon="pencil-outline"
          label="Edit balance"
          testID={`rig-consumable-edit-${item.product_id}`}
          onPress={() => start("edit", item)}
        />
        <IconButton
          compact
          icon="trash-can-outline"
          label="Remove from rig"
          testID={`rig-consumable-remove-${item.product_id}`}
          onPress={() => start("remove", item)}
        />
      </Row>
    ) : (
      <Row style={{ flexWrap: "wrap", gap: 4 }}>
        <Button
          disabled={item.quantity <= 0}
          title="Record use"
          variant="secondary"
          testID={`rig-consumable-use-${item.product_id}`}
          onPress={() => start("use", item)}
        />
        <Button
          disabled={item.quantity <= 0}
          title="Return to warehouse"
          variant="ghost"
          testID={`rig-consumable-return-${item.product_id}`}
          onPress={() => start("return", item)}
        />
        <Button
          compact
          title="Edit balance"
          variant="secondary"
          testID={`rig-consumable-edit-${item.product_id}`}
          onPress={() => start("edit", item)}
        />
        <Button
          compact
          title="Remove from rig"
          variant="ghost"
          testID={`rig-consumable-remove-${item.product_id}`}
          onPress={() => start("remove", item)}
        />
      </Row>
    )
  return (
    <View style={{ gap: 12 }}>
      {staff && (
        <Card
          style={{
            gap: 8,
            flexDirection: desktop ? "row" : "column",
            alignItems: desktop ? "center" : "stretch",
          }}
        >
          <View style={{ flexGrow: 1, flexShrink: 1, gap: 3 }}>
            <H3>Already on the rig</H3>
            <Body>
              Enter only quantities missing from this list. Warehouse stock stays unchanged.
            </Body>
          </View>
          <Row style={{ flexWrap: "wrap", gap: 8 }}>
            <Button
              compact
              disabled={!warehouse}
              testID="rig-existing-consumable"
              title="Add one item"
              variant="secondary"
              onPress={() => start("opening")}
            />
            <ConsumableListEntry
              key={`${id}-${warehouse}`}
              id={id}
              warehouse={warehouse}
              balances={q.data?.items || []}
            />
          </Row>
        </Card>
      )}
      <H3>Current rig balance</H3>
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={q.error.message} onRetry={q.refetch} />
      ) : (
        <>
          {!q.data?.items.length && <Body>No current consumable balance recorded.</Body>}
          {q.data?.items.some(row=>row.quantity===0)&&<Button compact variant="secondary" title={includeEmpty?"Hide zero balances":"Show zero balances"} onPress={()=>setIncludeEmpty(!includeEmpty)}/>}
          <Field
            label="Find consumable"
            testID="rig-consumable-filter"
            value={filter}
            onChangeText={setFilter}
            placeholder="Product, SKU or location"
          />
          <Row style={{ justifyContent: "space-between" }}>
            <Label>
              {items.length} {items.length === 1 ? "entry" : "entries"}
            </Label>
            <SortControl
              prefix="rig-consumable"
              value={sort}
              onChange={setSort}
              options={[{value:"created_at",label:"Recently added"},
                { value: "name", label: "Product" },
                { value: "sku", label: "SKU" },
                { value: "quantity", label: "With rig" },
                { value: "location", label: "Source location" },
              ]}
            />
          </Row>
          {desktop && !!items.length ? (
            <RecordTable<Product>
              label="Rig consumable inventory"
              rows={items}
              rowKey={(item) => item.product_id}
              maxHeight={560}
              sort={sort}
              onSort={setSort}
              columns={[
                {
                  label: "Product",
                  sortKey: "name",
                  width: 222,
                  render: (item) => (
                    <Body style={{ fontSize: 13, fontWeight: "700" }}>{item.name}</Body>
                  ),
                },
                {
                  label: "SKU",
                  sortKey: "sku",
                  width: 98,
                  render: (item) => <Body style={{ fontSize: 12 }}>{item.sku}</Body>,
                },
                {
                  label: "With rig",
                  sortKey: "quantity",
                  width: 98,
                  render: (item) => (
                    <Body style={{ fontSize: 13, fontWeight: "700" }}>
                      {item.quantity} {item.unit}
                    </Body>
                  ),
                },
                {
                  label: "Source location",
                  sortKey: "location",
                  width: 168,
                  render: (item) => (
                    <Body style={{ fontSize: 12 }}>
                      {item.locations
                        .map((row) => `${row.bin_code} (${row.quantity} ${item.unit})`)
                        .join(" · ") || "—"}
                    </Body>
                  ),
                },
                ...(staff ? [{ label: "Action", width: 170, render: actions }] : []),
              ]}
            />
          ) : (
            !desktop &&
            items.map((item) => (
              <Card key={item.product_id} style={{ padding: 12, gap: 6 }}>
                <Body style={{ fontSize: 15, fontWeight: "700" }}>{item.name}</Body>
                <Body style={{ fontSize: 13 }}>
                  {item.sku} · {item.quantity} {item.unit} with rig
                </Body>
                {actions(item)}
              </Card>
            ))
          )}
          {!items.length && !!q.data?.items.length && <Body>No matching consumable.</Body>}
          <CompactHistory title="consumable history" count={q.data?.history.length || 0}>
            {q.data?.history.map((event) => (
              <Card key={event.id} style={{ padding: 8, gap: 2 }}>
                <Body style={{ fontSize: 12 }}>
                  {event.product_name} · {event.rig_delta > 0 ? "+" : ""}
                  {event.rig_delta} {event.unit} ·{" "}
                  {event.type === "request_take"
                    ? "Allocated to rig"
                    : event.type === "request_return"
                    ? "Returned"
                    : event.type === "rig_consumable_opening"
                    ? "Existing balance recorded"
                    : event.type === "rig_consumable_correction"
                    ? `Balance corrected (${event.before} → ${event.after})`
                    : event.type === "rig_consumable_remove"
                    ? "Removed from rig"
                    : "Used"}
                </Body>
                <Body style={{ fontSize: 11 }}>
                  {fmtDate(event.at)} · {event.user_name} · {event.note}
                </Body>
              </Card>
            ))}
          </CompactHistory>
        </>
      )}
      <Sheet
        visible={!!action}
        onClose={() => {
          if (!busy) setAction(null)
        }}
        header={
          <Row>
            <H3>
              {action?.kind === "opening"
                ? "Existing rig balance"
                : action?.kind === "use"
                ? "Record use"
                : action?.kind === "edit"
                ? "Edit remaining balance"
                : action?.kind === "remove"
                ? "Remove recorded balance"
                : "Return consumable"}
            </H3>
            <Button title="Close" variant="ghost" disabled={busy} onPress={() => setAction(null)} />
          </Row>
        }
      >
        {action && (
          <View style={{ gap: 12 }}>
            {review ? (
              <>
                <H3>{product?.name || action.product?.name}</H3>
                <Body>
                  {correcting ? `${location?.quantity} → ${quantity}` : quantity}{" "}
                  {product?.unit || action.product?.unit} · {note}
                </Body>
                <Body>
                  {correcting
                    ? "Corrects only the selected remaining rig balance. Warehouse stock and previous use/issue records stay unchanged. Removal hides this balance; its history is retained."
                    : action.kind === "opening"
                    ? "Only record items already issued to this rig. Warehouse stock will not change; the current rig balance will increase."
                    : action.kind === "use"
                    ? "Rig balance decreases. Warehouse stock does not change."
                    : "Rig balance decreases and warehouse stock increases."}
                </Body>
                {action.kind === "opening" && (
                  <Body>
                    Already recorded: {existing?.quantity || 0} · Adding: {quantity} · After saving:{" "}
                    {(existing?.quantity || 0) + Number(quantity)} {product?.unit}
                  </Body>
                )}
                <Button
                  testID="rig-consumable-confirm"
                  title="Confirm balance update"
                  loading={busy}
                  onPress={save}
                />
                <Button
                  title="Edit"
                  variant="ghost"
                  disabled={busy}
                  onPress={() => setReview(false)}
                />
              </>
            ) : (
              <>
                {action.kind === "opening" ? (
                  <>
                    <Body>
                      For consumables already with the rig whose warehouse issue was recorded
                      previously. Enter only quantities not already shown in this rig’s balance. Do
                      not deduct warehouse stock again.
                    </Body>
                    <Field
                      testID="rig-consumable-search"
                      label="Find product"
                      value={search}
                      onChangeText={setSearch}
                    />
                    {products.isError && (
                      <ErrorState message={products.error.message} onRetry={products.refetch} />
                    )}
                    {products.data?.slice(0, 10).map((item) => (
                      <Button
                        key={item.id}
                        testID={`rig-consumable-product-${item.id}`}
                        title={`${product?.id === item.id ? "✓ " : ""}${item.name} · ${item.sku}`}
                        variant="secondary"
                        onPress={() => setProduct(item)}
                      />
                    ))}
                  </>
                ) : (
                  <>
                    <H3>{action.product?.name}</H3>
                    <Label>Choose recorded balance</Label>
                    {action.product?.locations.map((row, index) => (
                      <Button
                        key={`${row.source}-${row.bin_id}`}
                        testID={`rig-consumable-source-${index}`}
                        title={`${location === row ? "✓ " : ""}${row.bin_code} · ${row.quantity} ${
                          action.product?.unit
                        }`}
                        variant="secondary"
                        onPress={() => {
                          setLocation(row)
                          setBin(row.bin_id)
                          if (correcting)
                            setQuantity(action.kind === "remove" ? "0" : String(row.quantity))
                        }}
                      />
                    ))}
                  </>
                )}
                {action.kind === "opening" && !!product && (
                  <Body testID="rig-consumable-existing-warning">
                    Already with this rig: {existing?.quantity || 0} {product.unit}. This adds
                    another {quantity}; new total: {(existing?.quantity || 0) + Number(quantity)}{" "}
                    {product.unit}.
                  </Body>
                )}
                {needsBin && (
                  <>
                    <Field label="Find return bin" value={binSearch} onChangeText={setBinSearch} />
                    {bins.isError && (
                      <ErrorState message={bins.error.message} onRetry={bins.refetch} />
                    )}
                    {bins.data
                      ?.filter((b) => b.code.toLowerCase().includes(binSearch.toLowerCase()))
                      .slice(0, 8)
                      .map((row) => (
                        <Button
                          key={row.id}
                          title={`${bin === row.id ? "✓ " : ""}${row.code}`}
                          variant="secondary"
                          onPress={() => setBin(row.id)}
                        />
                      ))}
                  </>
                )}
                <Field
                  testID="rig-consumable-quantity"
                  label={correcting ? "Remaining quantity" : "Quantity to add / use / return"}
                  editable={action.kind !== "remove"}
                  value={quantity}
                  onChangeText={setQuantity}
                  keyboardType="decimal-pad"
                />
                <Field
                  testID="rig-consumable-note"
                  label="Reason / condition note"
                  value={note}
                  onChangeText={setNote}
                />
                <Button
                  testID="rig-consumable-review"
                  title="Review balance update"
                  disabled={!valid}
                  onPress={() => setReview(true)}
                />
              </>
            )}
          </View>
        )}
      </Sheet>
    </View>
  )
}
