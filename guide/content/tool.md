# Tool inventory

Open the main **Tool** tab. It has a separate tool catalogue and warehouse quantities, independent of product **Stock** and the **Equipment Register**. Existing product records and free-text rig lists are not imported or converted automatically. Past product-linked tool allocations, if any were made locally, are preserved as legacy records; reconcile them before entering opening tool balances to avoid double-counting.

Choose the warehouse, then **Add tool**. Enter a unique tool code, name, unit, minimum available quantity, storage bin and opening quantity. Review and confirm. **Edit** changes its name/minimum; its code and unit remain stable. **Quantity** records a warehouse receipt or physical count with a reason. This updates only warehouse tools and leaves rig holdings intact. Low availability is flagged against the tool's minimum quantity.

For allocations and returns, open **Tool → Rig allocation & return**, select the rig, then choose a tool. The same view is available under **Rig accounts → Tool**. Authorised operational staff choose a source bin, quantity and condition/reason note, review and confirm physical handover. Warehouse tool quantities decrease and rig tool holdings increase equally. Partial returns reverse this movement into the original bin. Product stock is never changed. To change the return storage location, return first, then reconcile the warehouse tool counts with explanatory notes for both bins.

The list shows warehouse quantities, quantities with rigs and total owned for that warehouse. Each product keeps its own unit; tool allocation is not material consumption. History includes the latest 100 tool movements with person, date, bin and note. Assigned crew can view their rig's holdings; authorised operational staff manage quantities. Tool bins cannot be archived while tool quantities or linked rig holdings remain.

Retry a failed response in the same review screen. Durable movement references prevent the same operation from changing quantities twice; opening the tool view repairs interrupted allocation/return history writes from the committed quantity record.

## Packing-list catalogue

The Sonic packing-list catalogue contains 93 reusable definitions, including 15 equipment types, based on the supplied packing template. Administrators can open **Add packing-list catalogue**, review or deselect entries and confirm. Matching existing entries are retained; conflicting codes are reported rather than overwritten. Re-importing does not duplicate the same definitions. The 47 fuel, PPE, installation-material and other consumable references remain outside Tool.

Catalogue entries have a Tool / Equipment type classification and category. Search matches names, codes, aliases and categories. Definitions without quantity records show **Quantity not recorded**; they are not confirmed zero stock. Parenthesised quantities are suggestions only. The source's unclear hammer-bit size remains flagged for confirmation. Blank casing/rods/bits sections are not invented as assets or materials.

For items already carried, open **Rig accounts → the rig → Tool**, browse or search the catalogue, then choose **Add tool → Already with rig**. Enter the actual quantity and a condition/reason note, review and confirm. Only add quantities not already recorded. No warehouse inventory or product stock is deducted. This adds the verified quantity to the recorded rig holdings and total. Repeat for the next item or another rig. Suggestions such as two shovels or three buckets are editable and must be checked physically.

**Allocate** continues to issue a recorded warehouse quantity to the rig. **Return** lets you choose the original rig balance; items recorded directly with the rig require a destination warehouse bin. Partial returns reduce the rig holding and increase warehouse tool inventory by the same amount. Retries reuse the original movement reference; interrupted writes are repaired from committed balance markers.

An Equipment type here is a pooled quantity definition, not a registered individual asset. For serial numbers, registration, maintenance or individual loan tracking, use the Equipment Register and its allocations. Do not declare the same physical unit twice across tracking methods. No serial numbers or compliance status are inferred from the packing template.

## Add or allocate a quantity directly in a rig account

Open **Rig accounts → the rig → Tool → Add tool**. Choose **Already with rig** for previously unrecorded items physically carried, or **From warehouse** for a new warehouse handover. Search by name, code or category and select the item; search covers the entire catalogue. Enter the quantity and condition/reason note, review the current and expected rig balance, then confirm. One eligible source bin is preselected for review when issuing from the warehouse.

Already with rig adds to the rig balance without deducting warehouse inventory. Enter only additional, unrecorded quantities, not the whole balance again. From warehouse moves available inventory into the rig's holding; unavailable entries are disabled. Existing holdings show **With this rig** prominently, with **Add quantity**, warehouse allocation and return actions. Read-only crew retain viewing access.

## Compact lists, filter and sort

Desktop Tool inventory and rig Tool use a compact table with a fixed header and
inline quantity, allocation, return and edit actions. On phones, entries remain
stacked with readable quantities. **Filter & sort** in Tool inventory filters
available, low/empty or unrecorded quantities, with name, code and quantity sorting.
The count shows matching entries; **Reset** clears search and filters. Click a
sortable column heading to switch ascending/descending order. Blank quantities
remain last; an unrecorded quantity is not confirmed zero.

Administrators see small suggestion chips below reason/condition-note fields.
Choose one to fill the note, then edit it if needed. Stocktake and Stock correction
are included. Recent and frequently used notes are remembered for that admin on
this device after a successful save. They are not shared with other accounts;
failed saves and previews do not add suggestions. Selecting a chip does not save
or confirm a movement.

## Add a list of rig tool quantities

Open **Rig accounts → the rig → Tool → Add multiple tools**. Choose the source
for new rows: **Already with rig** records additional, previously unrecorded
holdings without deducting warehouse tools; **From warehouse** issues quantities
from active source bins. Search the catalogue, add individual items or **Add all
matching**, then enter actual quantities. Counts start blank. You can remove
unneeded rows or use **Remove rows without quantity** after entering just the
items carried. The list accepts up to 200 distinct tools.

Desktop uses a compact editable table; phones show stacked rows. A list-level
reason applies unless a row has its own note. Warehouse rows require a source
bin with enough available quantity. Totals stay separate by unit. Choose
**Review movements**, verify every quantity/source/note, then **Confirm movements**.
No quantity is changed before confirmation.

A list can partially succeed if stock changes or an item becomes unavailable.
Each row shows **Saved** or a failure reason. Saved rows have already changed
balances. Resolve the reported problem and **Retry unsaved movements** in the
same immutable list; saved lines are not added again. After an interrupted
response, retry that same list rather than entering it again. Once submitted,
its rows cannot be edited. Closing retains the draft/result while you remain on
this rig page; leaving or reloading the page does not preserve this local draft.
Check balances/history before starting another list after a reload. Existing
single-item actions remain available.

## R17 stocktake catalogue comparison

The three-page R17 geotechnical stocktake is used for definitions only. Tick
marks, blank cells, dashes, dates and handwritten counts do not become inventory.
The maintenance importer compares names/aliases and units across Tool, Stock and
Equipment, preserves distinct sizes and drilling families, and holds uncertain
matches for review. Consumables without complete product/SKU details, vehicle
references and incomplete descriptions remain review entries. Existing records
are retained. A private verified Tool backup is required before adding missing
definitions; quantity ledgers and rig assignments are not modified.

## Browsing a large Tool inventory

Tool inventory displays up to 30 entries at a time on desktop and phone. Use
**Previous / Next** to browse, or search directly. Search, availability/type filters
and ascending/descending sorts cover the entire catalogue before the page is
selected, including entries on later pages. Changing a search/filter/sort or home
warehouse returns to page one. The matching count covers all results; the page
label shows the visible range.

Search text updates immediately; **Updating results…** may appear briefly while
the list catches up. Review the settled results before choosing an item. Quantity
and edit actions still target that item's saved ID, with the same review and
permission requirements. This pagination does not change quantities or remove
catalogue entries.

## Who holds the total owned quantity?

On desktop, hover over or focus **Total owned** to preview a tool's recorded
holdings. Click it to keep the panel open while you read or print; click again,
choose **Close**, press Escape or click outside to dismiss. On a phone, tap the
underlined total. The panel shows the selected warehouse quantity and the quantity
held by each rig you can view, using friendly labels such as RIG-21. It loads only
when opened, keeping the inventory list lightweight.

**Total owned** is warehouse quantity plus rig-held quantity in that warehouse's
tool ledger, not a cross-warehouse total. A rig's holdings across source bins are
combined. **Other rigs (restricted)** retains the quantity without exposing rig
identities outside your access; **Unlinked rig holding** preserves quantities if
a rig record is no longer available. Unknown/unrecorded quantities remain distinct
from a verified zero balance.

Choose **Print breakdown** for an A4 report with the tool, unit, warehouse,
recorded time, rig quantities and total. The preview includes **Back to Tool
inventory**, **Print / choose printer**, **Open PDF** and **Save / share PDF**.
On iPhone, use PDF sharing and then Share → Print if the browser's printer dialog
is unavailable. Viewing or printing never changes stock or rig allocations.


### Editable tool details (1.25.1)

In Tool inventory, select Edit to change the tool code, unit, category or minimum available quantity, then Save. Code and unit are required; codes must be unique. The minimum cannot be negative. Changing the unit updates its label only: it does not convert quantities. Existing warehouse balances, rig allocations and historical movement snapshots remain unchanged.


### Loading and save feedback (1.25.2)

Tool and product saves and equipment creation finish their saving state after the server confirms the write; lists refresh in the background. Quick screen revisits reuse recent data for up to 15 seconds. Use Refresh for an immediate read. Shared loaders are compact and announce loading to assistive technology. Sheets respect your device reduced-motion preference.


### Tool nicknames

Add or Edit a tool and enter optional Tool nicknames as chips. Search by any nickname to find the same inventory entry without creating duplicates.


### Archive a tool

Only an administrator can use Edit → Archive tool. Type the current tool code and confirm, or cancel. All warehouse and rig quantities must be zero first. Restore it from **Settings → Archive** if needed.


### Correct a saved rig quantity

In Rig accounts → Tool, select Edit quantity on the affected item. Choose its recorded source, enter the correct final quantity (zero is allowed), provide a correction reason, review the before/after quantities and confirm. Correct warehouse allocations restore or consume the difference at their source bin; correcting an already-carried balance changes only the rig quantity. The original movement remains in history with a separate correction event. Retry the same confirmation after a connection failure. If the balance has changed, close and reopen to review current values. Edit tool details opens the catalogue entry to change name, code, unit, category, minimum and nicknames.


### Check for duplicate tools

Select **Review tool quantity** to compare the proposed code, name and nicknames with existing tools. Review up to five possible matches. A matching code requires an edit. If the names are similar but the tools are different, confirm **Create as a separate tool**.

In **Rig accounts → Tool**, searches stay within the rig’s holdings. Choose **Browse whole catalogue** to look for other tools. Use **Show this rig’s tools** to return to the rig list.



### Generate the next tool code

When adding a tool, choose its **Tool code sequence** (General, Sonic or Geotech) and select **Generate tool code**. Sonic continues the existing `PK-SNC-` sequence; Geotech continues `PK-GEO-`. General starts at `PK-GEN-001` and continues above the highest numbered `TL-` or `PK-GEN-` code. Existing codes stay unchanged. Codes remain editable; archived and previously reserved identities are not reused. Generating a suggestion creates no stock or rig allocation, and saving still validates uniqueness.


### Convert an item between inventory modules

Administrators can choose **Convert to tool / equipment** from product details or **Convert to equipment / stock** from Edit tool. For direct Stock ↔ Tool conversions, choose a new or existing destination item. The app deducts the selected quantity at the source, credits it at the destination and links both movement histories. Select a source warehouse/bin or rig, a whole quantity (maximum 50), and a destination. When converting to equipment, every selected unit becomes a separate equipment record with its own Kit ID and generated serial number. New equipment starts **Needs inspection**; conversion does not claim that it was inspected or signed out. For established Legion asset categories, enter a confirmed first Kit ID; category numbering cannot overflow.

From equipment details, **Convert to stock / tool** lets you create a new catalogue entry or choose an existing one. Choose a warehouse/bin for on-hand quantity, or a rig for that rig's consumable/tool holding. Rig quantities do not also increase warehouse stock. Return any active equipment loan first. Enter a reason, review the source/destination/identities and confirm. No conversion takes place during preview. Reserved quantities cannot be converted.

**Classification history** links each converted record to its original source and prior conversions. Original records and handover signatures stay intact. Converted source equipment is archived so it cannot also be issued; stock/tool catalogue definitions remain for their remaining inventory. History previews show the source up to the conversion date. A lost save response is checked against saved conversion history, and retrying the same submission does not convert again.

Conversions use MongoDB transactions: production Atlas supports these; a local MongoDB instance must be a replica set. The app refuses conversion on a standalone database rather than risking a partial inventory update. No balances change when a transaction fails.

Conversions stay within the selected warehouse/state. Complete the normal dispatch/receive transfer before converting an item in another warehouse. Save pending equipment/tool edits before converting. The review shows the source currently recorded by the server and the available quantity before and after conversion.

### Reuse a category

In Add tool or Edit tool, type part of a category and select a suggestion, or enter a new category. Administrators can open **Equipment choices → Reassign or delete choices → Tool category** to review and replace a category across warehouses. Confirm deletion separately once the count reaches zero.

## Finding a new tool

After adding a tool, the list returns to page one with **Recently added** selected. Clear any filters that exclude the new tool. Admins can show **Audit dates** to see creation and update times in local time, including seconds. Editing a tool does not change its creation time.

Tool opens newest first. In **Rig accounts → Tool**, select **Add one item** or **Add multiple items**. Check the current and resulting quantities. Already with rig leaves warehouse stock unchanged. From warehouse transfers quantities from a selected bin.
