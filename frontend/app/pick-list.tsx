import { ReorderList } from "feature/pick-list/component/reorder"
import { warehouseIds, warehouseLabel } from "config/warehouse"
import { useState } from "react"
import { ScrollView, View, useWindowDimensions } from "react-native"
import { useLocalSearchParams } from "expo-router"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { isRegionalManager, useAuth } from "state/auth"
import {
  Body,
  Button,
  Card,
  ChipRow,
  ErrorState,
  Field,
  H3,
  Header,
  IconButton,
  Label,
  Loading,
  Row,
  useToast,
} from "component/ui"
import { DateField } from "component/date-field"
import { useTheme } from "design/theme"
import { printPickList } from "feature/pick-list/service/print"
import {
  type PickLine,
  type PickTemplate,
  type RequestForm,
} from "feature/pick-list/model/worksheet"
type Product = { id: string; name: string; sku: string; unit?: string; uses?: number }
const asLine = (product: Product): PickLine => ({
  name: product.name,
  reference: product.sku,
  unit: product.unit || "ea",
  quantity: null,
  note: "",
})
export default function PickList() {
  const { user } = useAuth(),
    params = useLocalSearchParams<{ wh?: string }>(),
    { colors } = useTheme()
  const [warehouse, setWarehouse] = useState(user?.warehouse_id || params.wh || "QLD")
  const saved = useApi<PickTemplate>(`/pick-list-template?warehouse_id=${warehouse}`)
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header title="Take / Return form" subtitle="Warehouse tools" />
      {!isRegionalManager(user) && (
        <ChipRow
          testIDPrefix="pick-list-warehouse"
          value={warehouse}
          onChange={setWarehouse}
          options={warehouseIds.map((value) => ({ value, label: warehouseLabel(value) }))}
        />
      )}
      {saved.isLoading ? (
        <Loading />
      ) : saved.isError ? (
        <ErrorState message={saved.error.message} onRetry={saved.refetch} />
      ) : (
        saved.data && (
          <PickForm
            key={`${warehouse}:${saved.data.revision}`}
            warehouse={warehouse}
            saved={saved.data}
          />
        )
      )}
    </View>
  )
}
function PickForm({ warehouse, saved }: { warehouse: string; saved: PickTemplate }) {
  const toast = useToast(),
    { colors } = useTheme(),
    desktop = useWindowDimensions().width >= 900
  const [lines, setLines] = useState<PickLine[]>(saved.lines),
    [revision, setRevision] = useState(saved.revision),
    [search, setSearch] = useState(""),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false)
  const [blankRows, setBlankRows] = useState(String(saved.blank_rows ?? 6)),
    [form, setForm] = useState<RequestForm>({ kind: "take" }),
    [date, setDate] = useState(""),
    [detailOpen, setDetailOpen] = useState(false)
  const suggestions = useApi<Product[]>(`/pick-list-suggestions?warehouse_id=${warehouse}`)
  const products = useApi<Product[]>(
    search.trim() ? `/products?warehouse_id=${warehouse}&q=${encodeURIComponent(search)}` : null,
  )
  const validTime = !form.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(form.time)
  const validBlanks = /^\d+$/.test(blankRows) && Number(blankRows) <= 20
  const change = (index: number, patch: Partial<PickLine>) =>
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)))
  const add = (product: Product) =>
    setLines((current) =>
      current.some((line) => line.reference === product.sku)
        ? current
        : [...current, asLine(product)].slice(0, 100),
    )
  const save = async () => {
    if (!validBlanks || busy) return
    setBusy(true)
    try {
      const result = await api<PickTemplate>(`/pick-list-template?warehouse_id=${warehouse}`, {
        method: "PUT",
        body: { revision, lines, blank_rows: Number(blankRows) },
      })
      setRevision(result.revision)
      toast("Request form saved")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        padding: 12,
        gap: 10,
        maxWidth: 1050,
        width: "100%",
        alignSelf: "center",
        paddingBottom: 50,
      }}
    >
      <Body>
        Choose common warehouse items, customize your list and leave blank rows for anything else.
        Print a blank form or add requester details.
      </Body>
      <Row style={{ flexWrap: "wrap", gap: 8 }}>
        <Button
          testID="pick-list-save"
          title="Save form"
          loading={busy}
          disabled={!validBlanks}
          onPress={save}
        />
        <Button
          testID="pick-list-print"
          title="Print Take / Return form"
          icon="printer"
          disabled={!validBlanks || !validTime || (!lines.length && !Number(blankRows))}
          onPress={() => {
            void printPickList(warehouse, lines, date, {
              ...form,
              blankRows: Number(blankRows),
            }).catch((error) => toast(error.message, "error"))
          }}
        />
        <Button
          title={detailOpen ? "Hide form details" : "Requester details (optional)"}
          variant="ghost"
          onPress={() => setDetailOpen(!detailOpen)}
        />
      </Row>
      <Card style={{ gap: 8 }}>
        <H3>Take or Return?</H3>
        <Body>Select the form type before printing.</Body>
        <Row style={{ flexWrap: "wrap", gap: 10 }}>
          <View style={{ width: 160 }}>
            <Field
              testID="pick-list-blank-rows"
              label="Blank rows (0–20)"
              value={blankRows}
              onChangeText={setBlankRows}
              keyboardType="number-pad"
            />
          </View>
          <View style={{ flex: 1, minWidth: 180 }}>
            <ChipRow
              testIDPrefix="pick-list-kind"
              value={form.kind || "take"}
              onChange={(kind) =>
                setForm((current) => ({ ...current, kind: kind as "take" | "return" }))
              }
              options={[
                { value: "take", label: "Take" },
                { value: "return", label: "Return" },
              ]}
            />
          </View>
        </Row>
        {detailOpen && (
          <View style={{ gap: 8 }}>
            <Row style={{ flexWrap: "wrap" }}>
              {(
                [
                  ["name", "Name"],
                  ["rigDepartment", "Rig / Department"],
                  ["time", "Time (HH:mm)"],
                ] as const
              ).map(([key, label]) => (
                <View key={key} style={{ width: desktop ? "48%" : "100%" }}>
                  <Field
                    testID={`pick-requester-${key}`}
                    label={label}
                    value={form[key] || ""}
                    onChangeText={(value) => setForm((current) => ({ ...current, [key]: value }))}
                    maxLength={key === "time" ? 5 : 120}
                  />
                </View>
              ))}
            </Row>
            <DateField
              testID="pick-list-date"
              label="Request date"
              value={date}
              onChangeText={setDate}
            />
          </View>
        )}
      </Card>
      <Card style={{ gap: 6 }}>
        <H3>Suggested common items</H3>
        <Body>
          Ranked by approved take requests in {warehouseLabel(warehouse)}. Pending requests and
          returns are excluded.
        </Body>
        {suggestions.isLoading ? (
          <Loading />
        ) : suggestions.isError ? (
          <ErrorState message={suggestions.error.message} onRetry={suggestions.refetch} />
        ) : !suggestions.data?.length ? (
          <Body>No picking history yet. Search the catalogue below to build your form.</Body>
        ) : (
          <>
            <Button
              title="Use suggested items"
              variant="secondary"
              disabled={lines.length >= 100}
              onPress={() =>
                setLines((current) =>
                  [
                    ...current,
                    ...(suggestions.data || [])
                      .slice(0, 8)
                      .filter((product) => !current.some((line) => line.reference === product.sku))
                      .map(asLine),
                  ].slice(0, 100),
                )
              }
            />
            {suggestions.data.slice(0, 8).map((product) => (
              <Row key={product.id} style={{ gap: 8 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Body style={{ fontSize: 14, fontWeight: "700" }}>{product.name}</Body>
                  <Label>
                    {product.sku} · {product.uses} take requests
                  </Label>
                </View>
                <Button
                  testID={`pick-suggest-${product.id}`}
                  title={lines.some((line) => line.reference === product.sku) ? "Added" : "Add"}
                  variant="ghost"
                  disabled={
                    lines.length >= 100 || lines.some((line) => line.reference === product.sku)
                  }
                  onPress={() => add(product)}
                />
              </Row>
            ))}
          </>
        )}
      </Card>
      <Card style={{ gap: 8 }}>
        <Field
          label="Find product"
          value={search}
          onChangeText={setSearch}
          placeholder="SKU or product name"
        />
        {products.isLoading && <Loading />}
        {products.isError && (
          <ErrorState message={products.error.message} onRetry={products.refetch} />
        )}{" "}
        {(products.data || []).slice(0, 8).map((product) => (
          <Row key={product.id}>
            <View style={{ flex: 1 }}>
              <Body>{product.name}</Body>
              <Label>{product.sku}</Label>
            </View>
            <Button
              title="Add"
              variant="ghost"
              disabled={lines.length >= 100 || lines.some((line) => line.reference === product.sku)}
              onPress={() => {
                add(product)
                setSearch("")
              }}
            />
          </Row>
        ))}
        <Row style={{ alignItems: "flex-end", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field
              label="Other item / tool"
              value={name}
              onChangeText={setName}
              placeholder="Optional manual item"
              maxLength={200}
            />
          </View>
          <Button
            title="Add item"
            disabled={!name.trim() || lines.length >= 100}
            variant="secondary"
            onPress={() => {
              setLines((current) => [
                ...current,
                { name: name.trim(), reference: "", unit: "ea", quantity: null, note: "" },
              ])
              setName("")
            }}
          />
        </Row>
      </Card>
      <H3>
        {lines.length} selected items · {validBlanks ? blankRows : "—"} blank rows
      </H3>
      <ReorderList
        items={lines}
        onChange={setLines}
        render={(line, index) => (
          <View
            key={index}
            style={{ paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.border, gap: 6 }}
          >
            <Row style={{ gap: 8 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Body style={{ fontWeight: "700", fontSize: 14 }}>
                  {index + 1}. {line.name}
                </Body>
                <Label>{line.reference || "Manual item"}</Label>
              </View>
              <View style={{ width: 85 }}>
                <PickQuantity
                  key={`${line.name}:${index}`}
                  index={index}
                  value={line.quantity}
                  onChange={(quantity) => change(index, { quantity })}
                />
              </View>
              <IconButton
                icon="close"
                onPress={() => setLines((current) => current.filter((_, i) => i !== index))}
              />
            </Row>
            <Row style={{ gap: 8 }}>
              <View style={{ width: 85 }}>
                <Field
                  label="Unit"
                  value={line.unit}
                  maxLength={30}
                  onChangeText={(unit) => change(index, { unit })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label="Note (optional)"
                  value={line.note}
                  maxLength={300}
                  onChangeText={(note) => change(index, { note })}
                />
              </View>
            </Row>
          </View>
        )}
      />
    </ScrollView>
  )
}
function PickQuantity({
  index,
  value,
  onChange,
}: {
  index: number
  value: number | null
  onChange: (value: number | null) => void
}) {
  const [text, setText] = useState(value === null ? "" : String(value))
  return (
    <Field
      testID={`pick-quantity-${index}`}
      label="Qty"
      value={text}
      keyboardType="decimal-pad"
      onChangeText={(next) => {
        if (next !== "" && !/^\d+(\.\d*)?$/.test(next)) return
        const quantity = next === "" ? null : Number(next)
        if (quantity !== null && (quantity <= 0 || quantity > 1000000)) return
        setText(next)
        onChange(quantity)
      }}
    />
  )
}
