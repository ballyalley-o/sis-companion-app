import { useRollOption } from "feature/label/roll-option"
import { assetLabelsHtml, type AssetLabelSize } from "feature/label/model/asset"
import { warehouseOptions } from "config/warehouse"
import { useState } from "react"
import { Platform, ScrollView, View } from "react-native"
import { Body, Button, ChipRow, Field, Header, Row, Loading, ErrorState } from "component/ui"
import { useApi } from "lib/hook"
import { api } from "lib/api"
import { labelsHtml, createLabelPrintJob, type LabelData } from "lib/tool/label"
import { useTheme } from "design/theme"
import { useAuth } from "state/auth"
import { GLOBAL } from "config/global.config"

type Selection = {
  key: string
  kind: string
  id: string
  name: string
  code: string
  serial?: string
  home?: string
  rego?: string
  copies: string
}
export default function BulkLabel({ embedded = false }: { embedded?: boolean }) {
  const { colors } = useTheme(),
    { user } = useAuth()
  const [kind, setKind] = useState("bin"),
    [warehouse, setWarehouse] = useState(user?.warehouse_id || "QLD")
  const [search, setSearch] = useState(""),
    [rows, setRows] = useState<Selection[]>([])
  const [format, setFormat] = useState("shipping")
  const [paperHeight, setPaperHeight] = useState("150"),
    [perSheet, setPerSheet] = useState("5")
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("")
  const q = useApi<any>(
    kind === "bin"
      ? `/bins?warehouse_id=${warehouse}`
      : kind === "tool"
        ? `/tools?warehouse_id=${warehouse}`
        : kind === "product"
          ? `/products?warehouse_id=${warehouse}`
          : `/equipment?warehouse_id=${warehouse}`,
  )
  const records: any[] = Array.isArray(q.data) ? q.data : q.data?.items || []
  const total = rows.reduce((sum, row) => sum + Number(row.copies), 0)
  const layout = useRollOption(format, total)
  const valid =
    layout.valid &&
    rows.length > 0 &&
    rows.every((row) => /^\d+$/.test(row.copies) && Number(row.copies) > 0) &&
    total <= 200 &&
    (format === "shipping"
      ? Number(paperHeight) >= 120 &&
        Number(paperHeight) <= 300 &&
        Number(perSheet) * 30 <= Number(paperHeight)
      : rows.every((row) => row.kind === "equipment"))
  const print = async () => {
    if (!valid || busy) return
    setBusy(true)
    setError("")
    let job: ReturnType<typeof createLabelPrintJob> | undefined
    try {
      job = createLabelPrintJob()
      const origin = Platform.OS === "web" ? window.location.origin : GLOBAL.PUBLIC_APP_URL
      if (!origin)
        throw new Error(
          "Configure EXPO_PUBLIC_APP_URL for mobile labels, or print from the website.",
        )
      const labels: LabelData[] = []
      for (const row of rows) {
        // Older servers can still print a working tool link during a rolling update.
        const target = row.kind === "tool"
          ? `/tool?code=${encodeURIComponent(row.code)}&id=${encodeURIComponent(row.id)}`
          : `/${row.kind}/${encodeURIComponent(row.id)}`
        const qr = await api<{ data_uri: string }>(
          `/qr?payload=${encodeURIComponent(origin.replace(/\/$/, "") + target)}${format === "shipping" ? "" : "&compact=true"}`,
        )
        if (!qr.data_uri) throw new Error(`QR unavailable for ${row.name}`)
        for (let i = 0; i < Number(row.copies); i++)
          labels.push({
            title: row.kind === "bin" ? row.code.replace(/^SEC\d+-/, "") : row.code,
            code: row.kind === "bin" ? row.code : row.name,
            serial: row.serial,
            data_uri: qr.data_uri,
            color: "#334155",
          })
      }
      if (format === "shipping")
        await job.print(
          labelsHtml(labels, true, { height: Number(paperHeight), count: Number(perSheet) }),
        )
      else
        await job.print(
          assetLabelsHtml(
            labels.map((label) => {
              const row = rows.find((row) => row.code === label.title)!
              return {
                code: label.title,
                name: label.code,
                serial: label.serial,
                home: row.home,
                rego: row.rego,
                data_uri: label.data_uri,
              }
            }),
            format as AssetLabelSize,
            layout.roll,
          ),
        )
      layout.remember()
    } catch (error) {
      job?.close()
      setError(error instanceof Error ? error.message : "Could not print labels")
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      {!embedded && <Header title="Bulk labels" />}
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          gap: 12,
          maxWidth: 950,
          width: "100%",
          alignSelf: "center",
          paddingBottom: 48,
        }}
      >
        <Body>
          Select items across equipment, tool and product. Set copies for each, then print in a
          single column on shipping-label paper with cutting guides. Maximum 200 labels.
        </Body>
        <ChipRow
          testIDPrefix="bulk-label-warehouse"
          value={warehouse}
          onChange={setWarehouse}
          options={warehouseOptions}
        />
        <ChipRow
          testIDPrefix="bulk-label-kind"
          value={kind}
          onChange={setKind}
          options={["bin", "equipment", "tool", "product"].map((value) => ({
            value,
            label: value,
          }))}
        />
        <ChipRow
          testIDPrefix="bulk-label-format"
          value={format}
          onChange={setFormat}
          options={[
            { value: "shipping", label: "Shipping sheet" },
            { value: "38x19", label: "Asset 38 × 19 mm" },
            { value: "50x32", label: "Asset 50 × 32 mm" },
          ]}
        />
        {layout.controls}
        {format !== "shipping" && (
          <Body>
            Select equipment only, or choose
            Shipping sheet for mixed labels.
          </Body>
        )}
        {format === "shipping" && (
          <>
            <Field
              label="Paper height (mm) · width 100 mm"
              value={paperHeight}
              onChangeText={setPaperHeight}
              keyboardType="number-pad"
              editable={!busy}
            />
            <ChipRow
              testIDPrefix="bulk-per-sheet"
              value={perSheet}
              onChange={setPerSheet}
              options={[
                { value: "4", label: "4 per sheet" },
                { value: "5", label: "5 per sheet" },
              ]}
            />
          </>
        )}
        <Field label="Find item" value={search} onChangeText={setSearch} />
        {q.isLoading ? (
          <Loading />
        ) : q.isError ? (
          <ErrorState message={q.error.message} onRetry={q.refetch} />
        ) : (
          records
            .filter((item) =>
              `${item.name} ${item.code || item.sku}`.toLowerCase().includes(search.toLowerCase()),
            )
            .slice(0, 30)
            .map((item) => {
              const id = item.tool_id || item.id,
                key = `${kind}:${id}`
              return (
                <Button
                  compact
                  key={key}
                  variant="ghost"
                  title={`${item.name || item.code} · ${item.code || item.sku}`}
                  disabled={busy || rows.some((row) => row.key === key)}
                  onPress={() =>
                    setRows((current) => [
                      ...current,
                      {
                        key,
                        kind,
                        id,
                        name: item.name || item.code,
                        code: item.code || item.sku,
                        serial: item.serial_number,
                        home: item.warehouse_id,
                        rego: item.registration_number,
                        copies: "1",
                      },
                    ])
                  }
                />
              )
            })
        )}
        {rows.map((row) => (
          <Row key={row.key}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Body style={{ fontSize: 13 }}>
                {row.code} · {row.name}
              </Body>
            </View>
            <View style={{ width: 80 }}>
              <Field
                accessibilityLabel={`Copies of ${row.code}`}
                value={row.copies}
                editable={!busy}
                keyboardType="number-pad"
                onChangeText={(copies) =>
                  setRows((current) =>
                    current.map((item) => (item.key === row.key ? { ...item, copies } : item)),
                  )
                }
              />
            </View>
            <Button
              compact
              variant="ghost"
              title="Remove"
              disabled={busy}
              onPress={() => setRows((current) => current.filter((item) => item.key !== row.key))}
            />
          </Row>
        ))}
        {format === "shipping" ? <Body>
          {Number.isFinite(total) ? total : 0} labels · 100 × {paperHeight} mm paper · {perSheet}{" "}
          stacked labels · horizontal cutting guides
        </Body> : !layout.roll && <Body>{total} labels · one per page</Body>}
        {!!error && <Body>{error}</Body>}
        <Button
          title="Preview / print sheet"
          disabled={!valid || busy}
          loading={busy}
          onPress={print}
        />
      </ScrollView>
    </View>
  )
}
