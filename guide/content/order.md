# Rig, customer and warehouse orders

For warehouse staff managing dispatches from QLD, NSW or Townsville. Orders are separate from supplier purchase orders and equipment loans.

## Create an order

1. Open **Order**, then **New order**.
2. Choose **Internal rig**, **Customer** or **Warehouse / site**. The form changes: rig orders have an optional rig number; customer orders require the customer name.
3. Enter the representative, optional order number and dispatch warehouse.
4. Choose **Customer collection**, **SIS delivery** or **Freight**. Delivery requires an address. Record the freight handler if applicable.
5. Add products and quantities. Review available stock; a shortage is highlighted **NEEDS PO**.
6. Enter pallet/stillage counts and notes. Total items is calculated from quantities, with product-line count shown separately.
7. Select the order stage, then review the compact product / quantity summary and **Confirm & save**. Expand **Dispatch detail** for date, contact, vehicle, consignment and pickup address. Expand **Packing & dimensions** for package counts and dimensions.

Manifest IDs are assigned when stock allocation is first processed, starting at **0014** and increasing across warehouses. Printing or revisiting an order does not issue another ID. Failed or cancelled attempts may leave gaps.

## Draft and Preparing

Choose **Draft** to save an incomplete order, including one with no products yet. **Preparing** requires a representative, products and the applicable destination / delivery details. Both stages deduct and reserve **no stock**. Other requests and orders can use that stock while planning continues.

Open the saved order and choose **Edit order** to finish it. Select **Ready** or **On hold**, review again and save to allocate the full order. Shortages require explicit Waiting for stock confirmation. Moving an allocated, undispatched order back to Draft or Preparing returns its stock to the original bins and records the change. Its existing manifest ID is retained.

## Warehouse destinations

Choose QLD, NSW or Townsville under **Warehouse / site** and enter the receiving representative and delivery address when required. Townsville is a separate warehouse with its own inventory ledger. Select Townsville as the dispatch warehouse to use its stock; selecting it as the destination does not deduct from its ledger. An order does not credit a receiving warehouse. Use the stock-transfer dispatch / receive workflow when moving inventory between warehouse ledgers.

## If stock is short

The app asks whether to create the order as **Waiting for stock**. Confirm to keep the order, or cancel to return to the form without creating it.

**Waiting orders deduct and reserve no stock.** The whole order must be available before any quantities are committed. Available stock can be used by other orders while this order waits.

Arrange the purchase outside this module and [receive the missing stock](../receiving/). Then open the order and select **Allocate received stock**. The app checks every line again and deducts the complete order only when it can be fulfilled. NEEDS PO does not send a supplier purchase order.

## Track and dispatch

Use the Orders list to search for a manifest, order number, customer, representative or rig. Filter by warehouse and status; use Next/Previous for more orders.

- **Draft / Preparing:** planning only; no inventory allocation.
- **Waiting for stock:** no stock is allocated; receive shortages, then allocate the full order.
- **Ready:** all stock is allocated and deducted from available inventory.
- **On hold:** stock is fully allocated, but dispatch is paused.
- **Dispatched / Collected:** goods have left or been collected. Stock is not deducted again.
- **Completed:** the dispatch process is closed.
- **Cancelled:** the order is closed and any pre-dispatch allocations are restored.

## Print the manifest

Open an order and select **Print manifest / PDF**. Use the browser's Save as PDF option or the device's print sheet.

The manifest includes the automatic ID, representative, customer/rig, dispatch details, items and allocated bins, pallet/stillage totals, notes and receipt-signature space. Draft/Preparing, waiting/processing and cancelled manifests display a prominent **not for dispatch** warning. Print only the allocated quantities for physical dispatch.

## Cancel or recover

Before collection/dispatch, **Cancel order & return allocations** restores deducted stock to its original bins once. Cancelling a waiting order with no allocation does not change stock. After collection/dispatch, cancellation is blocked; arrange a reviewed goods-return process instead.

If processing was interrupted, retry the pending operation from that order. Do not create a duplicate. If the app reports a retained operation lock after a server crash, contact an administrator: recovery requires the API to be stopped first.

## Print and return from a manifest

Open an order and use the **Print manifest / PDF** button above its details. The
preview has **Back to order**, **Choose printer / Print manifest**, **Share / Save
PDF**, and **Open PDF** controls. On an iPhone Home Screen app, use the PDF share
option, then Print, or open the file in Files. On desktop, use the print button.
Back to order closes the preview, and **Back to orders** returns to the order list.

The delivery address is shown once in the delivery details, not repeated as a
goods-table column. Draft and unnumbered manifests remain marked NOT READY;
cancelled manifests show NOT FOR DISPATCH. Printing never dispatches an order or
changes stock. Printouts use a compact A4 landscape layout and scale to one page. All item
rows, totals, notes and signature fields are retained. Longer orders use a smaller
scale; printer headers and footers should be disabled for the intended fit.

## Edit an order

Open an order and choose **Edit order**, then **Review & save changes**. Update its recipient, dispatch details, warehouse, items, quantities, packaging and notes. The manifest ID stays the same. Ready, On hold and Waiting for stock orders can be edited; dispatched, completed and cancelled orders are locked.

Changing items or the warehouse returns the previous allocation to its original bins and checks the complete revised order. Confirm **Waiting for stock** if anything is short; no stock is deducted until the whole order is available. Detail-only changes preserve allocations. If another person changes the order first, reopen it before saving. Edits record the previous and revised values in order history. Reprint the manifest after saving.

## Browse orders

Desktop displays orders in a table with the order number as the main link and the manifest ID underneath. Customer/rig, warehouse, dispatch type, status, totals and creation date appear in separate columns. Phones retain cards with the same order-number-first hierarchy. If an optional order number has not been entered, the list says **Order number not provided**; the manifest reference remains visible. Search, status/warehouse filters and pagination continue to apply.

## Scan a consignment number

In a new or editable order, choose **Scan barcode / QR** beside **Consignment / connote number**. Select **Start camera**, allow camera access, point at the carrier label, review or correct the captured text and choose **Use this consignment number**. Cancel leaves the existing number unchanged. Leading zeros are preserved. Scan results fill this field only; they do not open carrier links or submit the order.

Camera scanning uses the phone app or a browser with camera access (HTTPS, or localhost for local preview). Manual entry and USB/Bluetooth scanners remain available. If a QR code contains a tracking URL or multiple fields, enter just the actual consignment number before confirming.

## Individual package dimensions

In **Manifest totals**, enter the pallet, carton/box, stillage and other-package counts. Under **Package dimensions (mm)**, choose the relevant **Measure** action for each individual package. Enter length, width and height in millimetres; different packages may have different sizes. Recorded dimensions include calculated volume in cubic metres. Measurements are optional, but any measurement row needs all three positive values.

Removing measurements does not change packing counts. If counts are reduced, remove measurements for package numbers that no longer exist. Measurements remain visible in order details, can be edited on open orders and appear in the printed/PDF manifest. Older orders remain usable without dimensions. The complete manifest continues to fit a single A4 landscape sheet.

## Goods coming from a supplier

In a new or editable order, use **From supplier > Add supplier item** for goods supplied separately, including products not in the stock catalogue. Enter the item name, optionally choose a supplier, and leave quantity blank if unknown. Add a note such as “1 pallet, to be shipped from the supplier”. Review the supplier list before saving; it remains visible in order details and can be edited with the order.

Supplier lines do not reserve or deduct warehouse stock, cause a NEEDS PO shortage, or count toward warehouse item totals. They are excluded from freight, collection and own-delivery manifest goods. Keep supplier packaging information in the supplier note; the order packing summary is for the warehouse dispatch. Supplier-only orders are supported; their warehouse item count is zero. This does not create a purchase order or track supplier delivery confirmation.

## Add a product outside the stock catalogue

In the order item list, choose **Add manual product line**. Enter the name, quantity and unit; SKU and note are optional. Add more rows or remove unwanted ones, then review and save. Existing orders retain these rows when edited.

Manual lines do not create catalogue products, change stock, reserve quantities, or trigger an automatic NEEDS PO shortage. Use product search for stock that is already in the catalogue. Manual-only orders are supported; warehouse stock totals remain zero for those orders.

**Include on manifest** starts selected for each manual line. Clear it to keep a line on the order only. Included rows print on freight, customer collection and SIS delivery manifests, with no warehouse-allocated quantity claimed. From supplier remains a separate list and stays off every manifest.

## Quickly change status

Choose **Change status** at the top of an order, or click its status in the order list. Ready orders can be marked collected/dispatched or put on hold; held orders can be made Ready; dispatched orders can be completed. Draft and Preparing orders link to Edit & review status so stock cannot be allocated without reviewing the order. Waiting for stock offers Check stock & allocate and only becomes Ready when the whole stock order is available. Interrupted operations must finish first. Cancellation still asks for confirmation and restores allocations through the existing workflow.

### Sort the order list

On desktop, click a column heading to sort, then click again to reverse the order.
Sorting applies before pagination and returns to page one. The sort direction
control is also available on mobile. Viewing or sorting an order does not change
its stock allocation or status.

### Generate a manual-line SKU

Each optional manual-product SKU field has **Generate SKU**. It fills an unused SIS code for that row; you can edit it before saving the order. It does not create a catalogue product, allocate stock or link the line to an existing product. Use product search when the item already exists in stock.
