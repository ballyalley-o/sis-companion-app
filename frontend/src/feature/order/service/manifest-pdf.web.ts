import type { Order } from "lib/type/order"
import { manifestNotice, manifestTitle } from "feature/order/model/manifest"

/** Portable A4 landscape manifest, with repeated table headings and page status. */
export async function manifestPdf(order: Order): Promise<Blob> {
  const { jsPDF } = await import("jspdf")
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" })
  const margin = 12,
    width = 273,
    bottom = 194
  let y = 14
  const text = (value: unknown) =>
    String(value ?? "")
      .replace(/[–—]/g, "-")
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
  const lines = (value: unknown, space: number): string[] => pdf.splitTextToSize(text(value), space)
  const font = (size = 9, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal")
    pdf.setFontSize(size)
    pdf.setTextColor("#202830")
  }
  const header = () => {
    font(10, true)
    pdf.text("SITE INVESTIGATION SUPPLY", margin, y)
    font(14, true)
    pdf.text(text(manifestTitle(order)), margin + width, y, { align: "right" })
    y += 7
    font(8)
    pdf.text(
      `Manifest ${text(order.manifest_id || "PENDING")} | ${text(order.warehouse_id)} | ${text(manifestNotice(order))}`,
      margin,
      y,
    )
    pdf.setDrawColor("#7791af")
    pdf.line(margin, y + 3, margin + width, y + 3)
    y += 9
  }
  header()
  const room = (height: number) => {
    if (y + height <= bottom) return false
    pdf.addPage()
    y = 14
    header()
    return true
  }
  const heading = (title: string) => {
    room(12)
    font(10, true)
    pdf.text(title.toUpperCase(), margin, y)
    y += 6
  }
  const fields = (entries: [string, unknown][]) => {
    for (let index = 0; index < entries.length; index += 2) {
      font(9)
      const pair = entries.slice(index, index + 2).map(([label, value]) => ({
        label,
        content: lines(
          value === undefined || value === null || value === "" ? "________________" : value,
          width / 2 - 8,
        ),
      }))
      const height = 7 + Math.max(...pair.map((field) => field.content.length)) * 4
      room(height)
      pair.forEach((field, column) => {
        const x = margin + column * (width / 2)
        font(8, true)
        pdf.text(field.label.toUpperCase(), x, y)
        font(9)
        pdf.text(field.content, x, y + 5)
      })
      y += height
    }
  }
  fields([
    ["Order no.", order.order_number],
    ["Printed date", new Date().toLocaleDateString("en-AU")],
    [
      order.dispatch_type === "collection" ? "Collection date" : "Dispatch / delivery date",
      order.dispatch_date,
    ],
    ["Pickup from", order.pickup_address || `${order.warehouse_id} warehouse`],
  ])
  heading(order.dispatch_type === "freight" ? "Pickup & delivery details" : "Customer details")
  const detail: [string, unknown][] = [
    ["Customer / company", order.customer_name],
    ["Representative", order.representative_name],
    ["Contact number", order.contact_number],
    ["Vehicle registration", order.vehicle_registration],
  ]
  if (order.rig_number) detail.push(["Rig no.", order.rig_number])
  if (order.dispatch_type !== "collection")
    detail.push(["Delivery address", order.delivery_address])
  if (order.dispatch_type === "freight")
    detail.push(["Carrier", order.freight_handler], ["Connote no.", order.connote_number])
  fields(detail)
  heading("Goods / consignment details")
  const freight = order.dispatch_type === "freight"
  const columns = freight
    ? [
        { label: "Consignment ID", weight: 22 },
        { label: "Service", weight: 18 },
        { label: "Item / product description", weight: 72 },
        { label: "SKU", weight: 27 },
        { label: "Ordered qty", weight: 21 },
        { label: "Allocated qty", weight: 21 },
        { label: "Weight (kg)", weight: 22 },
        { label: "Volume (m3)", weight: 22 },
        { label: "DG", weight: 12 },
      ]
    : [
        { label: "Item / product description", weight: 100 },
        { label: "SKU", weight: 45 },
        { label: "Ordered qty", weight: 27 },
        { label: "Allocated qty", weight: 27 },
        { label: "Weight (kg)", weight: 32 },
        { label: "DG", weight: 12 },
      ]
  const totalWeight = columns.reduce((sum, col) => sum + col.weight, 0)
  const widths = columns.map((col) => (col.weight * width) / totalWeight)
  const row = (values: unknown[], isHeader = false) => {
    font(8, isHeader)
    const wrapped = values.map((value, index) => lines(value, widths[index] - 4))
    const height = Math.max(10, 5 + Math.max(...wrapped.map((value) => value.length)) * 3.7)
    if (room(height) && !isHeader)
      row(
        columns.map((col) => col.label),
        true,
      )
    let x = margin
    values.forEach((_, index) => {
      pdf.setDrawColor("#9da9b5")
      if (isHeader) {
        pdf.setFillColor("#e5edf7")
        pdf.rect(x, y, widths[index], height, "FD")
      } else pdf.rect(x, y, widths[index], height)
      font(8, isHeader)
      pdf.text(wrapped[index], x + 2, y + 5)
      x += widths[index]
    })
    y += height
  }
  // Keep the heading with at least one row.
  room(30)
  row(
    columns.map((col) => col.label),
    true,
  )
  const cancelled = ["cancelled", "aborted"].includes(order.status)
  order.items.forEach((item) =>
    row([
      ...(freight ? ["", ""] : []),
      `${item.name}${item.needs_po && !cancelled ? `\nNEEDS PO: ${item.short_qty ?? item.remaining_qty ?? item.qty}` : ""}`,
      item.sku,
      item.qty,
      item.allocated_qty || 0,
      "",
      ...(freight ? [""] : []),
      "",
    ]),
  )
  row([
    ...(freight ? ["", ""] : []),
    "TOTAL",
    "",
    order.items.reduce((n, item) => n + item.qty, 0),
    order.items.reduce((n, item) => n + (item.allocated_qty || 0), 0),
    "",
    ...(freight ? [""] : []),
    "",
  ])
  y += 7
  heading("Packing summary")
  fields([
    ["Pallets / stillages", `${order.pallet_count} / ${order.stillage_count}`],
    ["Boxes / cartons", order.box_count || 0],
    ["Other", `${order.other_package_description || "None"} (${order.other_package_count || 0})`],
    [
      "Total packages",
      order.pallet_count +
        order.stillage_count +
        (order.box_count || 0) +
        (order.other_package_count || 0),
    ],
  ])
  if (order.notes) {
    heading("Remarks / discrepancies")
    font(9)
    const note = lines(order.notes, width)
    room(note.length * 4 + 5)
    pdf.text(note, margin, y)
    y += note.length * 4 + 5
  }
  room(44)
  heading(
    order.dispatch_type === "collection"
      ? "Collection confirmation"
      : freight
        ? "Carrier collection confirmation"
        : "Delivery confirmation",
  )
  const released = order.dispatch_type === "delivery" ? "DELIVERED BY - SIS" : "RELEASED BY - SIS"
  const received =
    order.dispatch_type === "collection"
      ? "COLLECTED BY - CUSTOMER / REPRESENTATIVE"
      : freight
        ? "COLLECTED BY - CARRIER / DRIVER"
        : "RECEIVED BY - CUSTOMER / REPRESENTATIVE"
  const signatures = [released, received]
  signatures.forEach((label, index) => {
    const x = margin + index * (width / 2)
    font(8, true)
    pdf.text(label, x, y)
    font(9)
    pdf.text("Name: _____________________________", x, y + 9)
    pdf.text("Signature: __________________________", x, y + 18)
    pdf.text("Date: ______________________________", x, y + 27)
  })
  const pages = pdf.getNumberOfPages()
  for (let index = 1; index <= pages; index++) {
    pdf.setPage(index)
    font(7)
    pdf.text(
      `Manifest ${text(order.manifest_id || "PENDING")} | ${text(manifestNotice(order))} | Printing does not change stock`,
      margin,
      203,
    )
    pdf.text(`Page ${index} / ${pages}`, margin + width, 203, { align: "right" })
  }
  return pdf.output("blob")
}
