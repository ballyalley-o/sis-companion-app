# Receive a purchase order

For warehouse managers and administrators.

## Find the order

1. Open More or Home, then Purchase order (supplier/Zoho orders). The Order tab is for rig/customer dispatches.
2. Enter or scan the purchase-order number or supplier reference.
3. Confirm the supplier, reference, and ordered items before counting.

## Count and put away

1. Focus the item-scanning field when using a USB or Bluetooth scanner that behaves like a keyboard.
2. Scan the item barcode or SKU. Each recognised scan adds one to its count.
3. Review or correct each item's count.
4. Select the put-away bin separately for every item.
5. Post the counted receipt to local stock and review the result.

The order screen identifies items needing a local SKU link or quantity review. Resolve those warnings before receiving them.

## Integration boundary

Purchase-order receiving records local SIS stock and history. It does not update Zoho inventory or the Zoho purchase order in the current implementation.

## Complete the related request

If the order replenishes a stock request, receive into its requested bins and return to that original request for approval. Receipt entry alone does not fulfil the driller's request.

## Internal stock receiving

In internal inventory mode, supplier/Zoho PO lookup is disabled. Use **More > Receive stock**, record the supplier/docket reference, and choose a put-away bin for every item. To fulfill a [rig or customer order](../order/), return to it after receiving and select **Allocate received stock**; waiting orders are not fulfilled automatically.

### Reference and location search

The reference field keeps a fixed **PO-** prefix. Enter the remaining number once;
already-prefixed references are normalized without duplicating the prefix.
Search each item's putaway selector by bin code, yard, container or storeroom name,
then select the matching location in the receiving warehouse.

## Stocktake and cycle count

Choose a full warehouse stocktake or select bins for a cycle count. Search the bin
selector, select individual locations, or select matching bins together.

Record the physical quantity and an optional note on each item, then **Save item**.
Unchanged items keep Save disabled and display their last update time.
Use **Add found item** to record an existing SKU discovered in a selected bin,
including misplaced items. Register a new product first if its SKU does not exist.
Recording a found item does not immediately change stock.

Save all changed items before **Complete & post**, which applies the final count
and records variance notes in stock history. Completed counts are read-only.
Use **Print / save PDF** for a printable report, printer selection or PDF download.
Printing never posts stock adjustments; unfinished reports are marked in progress.

### Review count items

Count items start collapsed. Desktop shows a compact inventory table; phones show
summary rows. Search by product, SKU or bin, then select a row to open its detail
drawer. Enter quantity and notes there and save the item. Unsaved edits remain
when you close the drawer or review another item; printing and posting remain
unavailable until those edits are saved.

## Recent putaway location

Adding a received product prefers its current bin. If it has none, the form can use
your recent active bin in that warehouse. Selecting a putaway bin remembers it for
next time. Check the destination and quantity before submitting.

## Received date and supplier suggestions

Before posting a normal or purchase-order receipt, enter the **Received date (YYYY-MM-DD)**. It starts with today’s date and can be changed to the actual receiving date. The receipt stores this separately from the system posting timestamp; it does not backdate stock movement timestamps. Older receipts without a received date continue to display their original posting time.

Supplier fields suggest administrator-maintained presets and previously recorded supplier names. You can select a suggestion or type another supplier. Administrators maintain the official list in Settings.

## Calendar date entry

Select a date field to open the calendar, move between months and choose a day. Dates display as **16-Dec-2026**. You can also type that format inside the calendar and select **Use date**. Cancel leaves the previous date unchanged. The app retains standard ISO dates internally for existing records and exports.
