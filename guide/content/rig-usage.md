# Rig material usage

Open **More > Rig accounts > Material usage**, or use the shortcut in **Reports**.
For one rig, open its account and select **Usage**. These tabs retain the existing
report permissions for authorised staff; the rig tab stays locked to that rig. The dashboard
is available to administrators, Administrator 2, general managers, warehouse
managers and senior drilling managers. Regional managers see activity from their
assigned warehouse; other operational managers can compare both warehouses.

## Choose a period

Choose Week, Month or Year and enter a date within that period, then select
**Apply date**. Weeks start on Monday. Months and years follow the calendar.
All boundaries and chart dates use Brisbane time. The displayed end date is
exclusive: a December report ends just before 1 January begins.

## What usage means

**Net issued = issued minus returned during the reporting period.** This is a
measure of materials supplied to rigs, not proof of physical consumption on site.
A return in December can relate to a November issue, so December net issued may
be negative. Negative quantities remain visible rather than being changed to zero.

The report counts approved take/return request lines once, using the approval
record. Trip issues use those same request records and are not counted again.
Dispatched rig orders are included on their actual dispatch date, once even when
later marked Completed. Allocation movements, pending requests, customer orders,
warehouse transfers, stock corrections and supplier receipts are excluded.
Standalone legacy take/return movements without a linked request are also included.
Linked movements are not added to their request again, avoiding duplicate usage
from retried or compensated approvals. Undated or invalid-date records cannot be
assigned to a period and are omitted. The dashboard does not alter historic records.

## Read the charts

Choose a material by product name or SKU. Charts compare that material's quantities
between rigs. No total adds together different materials or units. If a product has
multiple historic units, use the separate unit rows in the detail table; its charts
are withheld. Older records with no unit use the current product unit.

The rig comparison chart shows the top ten rigs by net issued for the selected
material. Bars to the left of centre represent net returns. The trend chart compares
issues and returns per day for a week/month, or per month for a year. Scroll the
chart horizontally on smaller screens. Values remain available as text.

Use the rig selector for one rig's view. The detail table shows every rig/material
combination, issued quantity, returned quantity, net quantity and unit. Search the
detail and use its page controls; on a phone scroll horizontally to see all columns.
Table headers remain visible while scrolling its rows.

Known previous rig numbers are grouped with the same stable rig ID. Unlinked legacy
names remain separate rather than being guessed into another rig. Lines without
any rig assignment are excluded and reported separately.

## Pricing later

Prices are not configured and this report does not infer monetary totals. A future
cost feature should record unit price, currency and effective time on each issue
and return. Adding a current product price must not silently reprice past periods.
Until pricing is implemented, compare material quantities only.

## Tool inventory

Open the main **Tool** tab. It has a separate tool catalogue and warehouse quantities, independent of product **Stock** and the **Equipment Register**. Existing product records and free-text rig lists are not imported or converted automatically. Past product-linked tool allocations, if any were made locally, are preserved as legacy records; reconcile them before entering opening tool balances to avoid double-counting.

Choose the warehouse, then **Add tool**. Enter a unique tool code, name, unit, minimum available quantity, storage bin and opening quantity. Review and confirm. **Edit tool** changes its name/minimum; its code and unit remain stable. **Manage quantity** records a warehouse receipt or physical count with a reason. This updates only warehouse tools and leaves rig holdings intact. Low availability is flagged against the tool's minimum quantity.

For allocations and returns, open **Tool → Rig allocation & return**, select the rig, then choose a tool. The same view is available under **Rig accounts → Tool**. Authorised operational staff choose a source bin, quantity and condition/reason note, review and confirm physical handover. Warehouse tool quantities decrease and rig tool holdings increase equally. Partial returns reverse this movement into the original bin. Product stock is never changed. To change the return storage location, return first, then reconcile the warehouse tool counts with explanatory notes for both bins.

The list shows warehouse quantities, quantities with rigs and total owned for that warehouse. Each product keeps its own unit; tool allocation is not material consumption. History includes the latest 100 tool movements with person, date, bin and note. Assigned crew can view their rig's holdings; authorised operational staff manage quantities. Tool bins cannot be archived while tool quantities or linked rig holdings remain.

Retry a failed response in the same review screen. Durable movement references prevent the same operation from changing quantities twice; opening the tool view repairs interrupted allocation/return history writes from the committed quantity record.

## Current consumable in rig possession

In **Rig accounts → Consumable & contents**, **Issue stock from warehouse** records a physical handover that has happened now. Select the product, source bin and quantity, add each item to the list, then review and confirm. Warehouse stock is deducted immediately and the rig's current consumable balance increases. No pickup reservation is created. If a line fails, saved lines remain; retry the same list to avoid duplication.

For consumables already issued previously, choose **Already on the rig → Add one item** or **Add multiple items**. Select the product, previously unrecorded quantity and reason. Exclude quantities already shown in the current balance. Confirm only when the warehouse issue has already been recorded: this increases the rig's balance without deducting warehouse stock a second time. Do not also allocate the same quantity from the warehouse.

Use **Record use** as the rig consumes material; it reduces the current rig balance without changing warehouse stock. **Return to warehouse** reduces the rig balance and increases warehouse stock. Choose the original balance and quantity, provide a condition/reason note, and review before saving. Opening balances require a destination bin when returning. Quantities cannot exceed the recorded rig balance.

Historical issued-minus-returned figures are not current physical stock and are no longer shown as such. The Usage report remains historical issue reporting. Previous pickup reservations and their history are retained separately for completion or cancellation; none are automatically converted into possessions. The Tool module remains independent from product consumables.


### Current allocations by rig

In More → Reports, choose Allocation reports & history. Select Equipment, Tool or Product to produce separate reports; filter by warehouse or search for item, code, serial or rig. Each item appears once. Held by rigs lists each rig and its current quantity (for example R11: 4 · R17: 2), combining source bins. Total shows the quantity across those rigs. Searching for a rig keeps the item’s complete accessible holder list. Print / save report opens a landscape preview with Back, printer selection and a PDF download; native uses PDF sharing. Totals are separate for each unit. Equipment currently signed out is reported against its loan rig instead of counting its permanent allocation again. Product holdings include recorded existing balances, but not historical issues, consumption or pickup reservations. Only accessible rigs are included. This is a current allocation summary, not a counted stocktake or a variance report.


### Warehouse holdings and report history

Held by rigs / warehouses lists remaining warehouse on-hand quantities beside the rigs. Warehouse on-hand includes reserved stock not yet collected. Equipment counts as warehouse-held only when a storage bin is recorded and it is neither loaned out nor allocated to a rig.

Opening Print / save report generates a saved snapshot before preparing the output. Use Report history to reopen that exact saved data and reprint it later. History records the user, timestamp, module, filters, generation and requested print/PDF/share actions. It cannot establish whether a physical printer completed a job, and earlier unlogged output is not recoverable. Saved reports obey current access rules; a report containing inaccessible rigs or warehouses is unavailable rather than exposing a partial snapshot. History shows the latest 100 accessible snapshots. Native PDF sharing is recorded as a share-dialog request. A failed activity log is shown in the web preview. Other app printouts are not included in this allocation-report history.

## Correct a remaining consumable balance

Recording use reduces what the rig still carries; it does not erase the original issue. Zero balances remain visible so you can correct an incorrect count. Staff can choose **Edit balance**, select the recorded source, enter the remaining quantity and a reason, then review before confirming. The current quantity must still match when saved. This corrects the rig count only: warehouse stock and past usage stay unchanged. To reverse an incorrect use, correct the remaining count and explain the reason; do not record a second warehouse issue.

**Remove from rig** sets the selected recorded balance to zero and hides it from current holdings. If an item has multiple source balances, remove each applicable balance separately. This is a correction, not a physical return; use **Return to warehouse** for an actual return. All original events and correction/removal history remain available in the rig account. Adding a new existing balance makes the item visible again.

When adding existing consumables or tools, check **Already with rig** and the resulting total. Enter only the additional, previously unrecorded quantity. Rig-only opening balances, use and corrections are excluded from product/full warehouse stock history, including old entries; physical issues and returns remain there.

## Print one rig’s complete inventory

Open the rig account and select **Print rig inventory**. The report opens with that rig selected and **Complete rig inventory** enabled. Choose Tool, Consumable or Equipment for a separate report. You can also select a rig from the allocation report page. Review the current quantities, identifiers and equipment serial numbers, optionally search to narrow the report, then **Print / save report**.

Reports count remaining recorded holdings rather than historical issues or uncollected pickup reservations. A current equipment loan takes priority over permanent allocation. A report snapshot is saved before the preview opens, so later balance changes do not rewrite it. Use **Report history** to reopen saved snapshots. Print-dialog activity records a request, not proof of physical printing.

Use the printer icon in the rig header to print its inventory. In the desktop balance table, hover over an action to see its name. From left to right the actions record use, return stock, edit the balance and remove the item.

### Allocate or sign out equipment

In the rig account, open Overview or Equipment and choose **Allocate / sign out equipment**. Search the rig’s warehouse by Kit ID, name or serial number. Select the asset and check its current status. Use **Allocate / transfer** to change responsibility, or **Sign out** to record a loan. Check the preselected rig before confirming.

In desktop Tool tables, hover over icons to see each action. In the rig table, use **Add quantity** for tools already carried, **Allocate** to issue warehouse stock and **Return** to send tools back.
