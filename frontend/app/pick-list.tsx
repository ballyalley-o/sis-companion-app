import { warehouseIds, warehouseLabel } from "config/warehouse"
import { useState } from "react"
import { ScrollView, View } from "react-native"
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
import { useTheme } from "design/theme"
import { printPickList } from "feature/pick-list/service/print"
import { type PickLine, type PickTemplate } from "feature/pick-list/model/worksheet"
type Product = { id: string; name: string; sku: string; unit?: string }
export default function PickList() {
  const { user } = useAuth(),
    params = useLocalSearchParams<{ wh?: string }>(),
    { colors } = useTheme()
  const [warehouse, setWarehouse] = useState(user?.warehouse_id || params.wh || "QLD")
  const saved = useApi<PickTemplate>(`/pick-list-template?warehouse_id=${warehouse}`)
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header title="Common pick list" />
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
    { colors } = useTheme()
  const [lines, setLines] = useState<PickLine[]>(saved.lines),
    [revision, setRevision] = useState(saved.revision),
    [search, setSearch] = useState(""),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false)
  const products = useApi<Product[]>(
    search.trim() ? `/products?warehouse_id=${warehouse}&q=${encodeURIComponent(search)}` : null,
  )
  const common = useApi<Product[]>(`/products/common?warehouse_id=${warehouse}&kind=request`)
  const change = (index: number, patch: Partial<PickLine>) =>
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)))
  const add = (product: Product) =>
    setLines((current) => [
      ...current,
      {
        name: product.name,
        reference: product.sku,
        unit: product.unit || "ea",
        quantity: null,
        note: "",
      },
    ])
  const save = async () => {
    setBusy(true)
    try {
      const result = await api<PickTemplate>(`/pick-list-template?warehouse_id=${warehouse}`, {
        method: "PUT",
        body: { revision, lines },
      })
      setRevision(result.revision)
      toast("Pick list saved")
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
        padding: 16,
        gap: 12,
        maxWidth: 1000,
        width: "100%",
        alignSelf: "center",
        paddingBottom: 60,
      }}
    >
      <Body>
        Customize your {warehouse} worksheet. Add common products or tools, quantities and bin
        notes. Printing does not change stock.
      </Body>
      <Row style={{ flexWrap: "wrap" }}>
        <Button
          title="Use common products"
          variant="secondary"
          disabled={!common.data?.length || lines.length >= 100}
          onPress={() =>
            setLines((current) =>
              [
                ...current,
                ...(common.data || [])
                  .filter((product) => !current.some((line) => line.reference === product.sku))
                  .map((product) => ({
                    name: product.name,
                    reference: product.sku,
                    unit: product.unit || "ea",
                    quantity: null,
                    note: "",
                  })),
              ].slice(0, 100),
            )
          }
        />
        <Button testID="pick-list-save" title="Save my list" loading={busy} onPress={save} />
        <Button
          testID="pick-list-print"
          title="Print / PDF"
          icon="printer"
          disabled={!lines.length}
          onPress={() => {
            void printPickList(
              warehouse,
              lines,
              `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`,
            ).catch((error) => toast(error.message, "error"))
          }}
        />
      </Row>
      <Card style={{ gap: 8 }}>
        <Field label="Find product" value={search} onChangeText={setSearch} />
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
              disabled={lines.length >= 100}
              onPress={() => {
                add(product)
                setSearch("")
              }}
            />
          </Row>
        ))}
        <Field
          label="Tool / equipment name"
          value={name}
          onChangeText={setName}
          placeholder="Manual tool or kit"
        />
        <Button
          title="Add tool"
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
      </Card>
      <H3>{lines.length} worksheet lines</H3>
      {lines.map((line, index) => (
        <View
          key={index}
          style={{ padding: 10, borderWidth: 1, borderColor: colors.border, gap: 8 }}
        >
          <Row>
            <View style={{ flex: 1 }}>
              <Body style={{ fontWeight: "700" }}>
                {index + 1}. {line.name}
              </Body>
              <Label>{line.reference || "Tool / equipment"}</Label>
            </View>
            <IconButton
              icon="close"
              onPress={() => setLines((current) => current.filter((_, i) => i !== index))}
            />
          </Row>
          <Row style={{ flexWrap: "wrap" }}>
            <View style={{ width: 110 }}>
              <PickQuantity
                key={`${line.name}:${line.reference}:${index}`}
                index={index}
                value={line.quantity}
                onChange={(quantity) => change(index, { quantity })}
              />
            </View>
            <View style={{ width: 90 }}>
              <Field
                label="Unit"
                value={line.unit}
                maxLength={30}
                onChangeText={(unit) => change(index, { unit })}
              />
            </View>
            <View style={{ flex: 1, minWidth: 150 }}>
              <Field
                label="Note / bin"
                value={line.note}
                maxLength={300}
                onChangeText={(note) => change(index, { note })}
              />
            </View>
          </Row>
        </View>
      ))}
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
      label="Quantity"
      value={text}
      keyboardType="decimal-pad"
      onChangeText={(next) => {
        if (next !== "" && !/^\d+(\.\d*)?$/.test(next)) return
        const quantity = next === "" ? null : Number(next)
        if (quantity !== null && quantity <= 0) return
        setText(next)
        onChange(quantity)
      }}
    />
  )
}
