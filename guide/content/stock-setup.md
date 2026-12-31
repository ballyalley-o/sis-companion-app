# Add and maintain internal stock

On desktop, select a Stock table row to open product details in a side drawer. Choose a variant to inspect it in the same drawer. Select **Close** to return to your filtered list. On mobile, expand the product and tap **View product**.

Updated 27 December 2026 from the current source.

## Create a product and starting stock

1. Open Stock using an authorised warehouse account and choose the add-product action.
2. Enter the product identity and unit details.
3. Enter the starting quantity when stock is already on hand, and select the correct warehouse and active storage bin.
4. Type part of the bin code, container name or alias in **Bin location**, then select a suggested location. `B1` also matches the padded code `B01`. Empty active bins outside the published map remain selectable and are labelled accordingly.
5. Save and check the product's recorded locations and quantity.
6. Search for the product in the warehouse locator and confirm that its assigned location is highlighted.

Starting stock is an opening balance, not a purchase-order receipt. Do not enter the same physical goods again through receiving. If a location is missing, configure the layout first rather than guessing a different bin.

## Maintain quantities and locations

Use the available stock-edit controls to record corrections and moves with the correct location. Review stock history after a change. Product details and bin quantities are different records; changing a product name does not move its stock.

Only archive a product or equipment record when the app permits it and its related records have been reviewed. Historical stock and loan evidence should remain traceable. Do not reset the database to remove an individual record.

## Internal inventory and exports

Look for the **Internal inventory** pill above the app version in the expanded desktop sidebar or on Home on mobile.

Internal inventory is stored by the backend; Zoho is not required for the internal catalogue workflow. Excel and CSV exports are snapshots, not automatic Microsoft Lists synchronisation. For registry and loan export formats, see [Equipment loans](../equipment/). For dispatch deductions and shortage handling, see [Rig & customer orders](../order/).

## Cannot find a newly added bin

Confirm the warehouse and select **Refresh locations**. Type more of the code to
narrow the suggestions; the form shows up to 12 at a time. Inactive bins are not
selectable. A bin created in another warehouse or another deployment/database will
not appear here. Typing a code does not create a location: select a suggestion to
confirm it. Changing the text clears the previous selection to prevent saving stock
to the wrong bin.

If the deployed map shows bins but no suggestions are returned, the map may only
be an unpublished reference plan. Administrators/managers can use **Apply QLD layout
& set up bins** to publish the supplied QLD plan and SEC4 revision 02. Both the Render
backend and Vercel frontend must include this update. An existing saved plan is kept
except for the requested SEC4 numbering; no stock is moved.

## Products with variants

Choose **Product with variants** when adding a product. Enter the base name, for
example 50mm PVC screen, and an option name such as Length. Each row needs its own
option value, distinct SKU and starting quantity. The suggested 1m, 1.5m and 3m
values can be edited or removed; use Add variant for more options.

Choose the warehouse and starting bin, then select **Create variants & stock**.
That bin is used for all starting quantities in this submission; edit each SKU's
bin stock separately afterwards if the lengths are stored in different places.
No shared parent stock balance is created. Every length is a separate SKU, which
can be searched, requested, ordered and deducted independently. Product details
show buttons for the related variants.

If a submission is interrupted, retry with the same details to finish it without
duplicating starting stock. A conflicting existing SKU is never overwritten.
Do not change a partially saved submission into a different group; review the
created SKUs first. Deploy the Render backend and Vercel frontend together for
this feature.

## One product in several locations

Use one product/SKU for identical stock held on both the Shelf and in Stock storage.
When adding a single product:

1. Choose STOREROOM-SHELF and enter its starting quantity, for example 5.
2. Select **Add another starting location**. The first quantity appears under Saved starting locations.
3. Choose STOREROOM-STOCK and enter its quantity, for example 20.
4. Select **Create product & stock**. This records 5 on the shelf, 20 in stock storage, and a combined total of 25.

Remove a saved row before replacing that location's opening quantity. Do not list
the same bin twice. A retry with unchanged details completes an interrupted opening
balance without adding the same quantity again.

For an existing product, **Edit stock → Stock by location** shows the separate
balances. Select a location to update only that bin. If stock has physically moved,
record both the source and destination accurately; changing one balance does not
automatically deduct another. A different length/size remains a different variant
SKU, not another location for the same SKU. Variant-group creation uses its selected
starting bin; edit each created variant separately for further location splits.

## Remove a product from a bin

Open the product's **Edit product** page and select its existing location. Choose
**Remove product from this bin**, enter a reason and confirm. Administrators and
warehouse managers can use this action within their warehouse access.

This removes the quantity recorded at that location. Other locations and the
warehouse bin itself remain available. Stock history records the location,
quantity removed, reason, person and date. For a physical stock move, record the
destination separately. If the quantity has changed, refresh before confirming.

### Print labels from an iPhone Home Screen app

Prepare the labels, then choose **Share / Save PDF**. In the iPhone share menu,
choose **Print**, or save the PDF to Files and print it there. **Open printable
PDF** provides an alternative when file sharing is unavailable. The printer must
support AirPrint and be on the same Wi-Fi network; otherwise open the PDF in your
printer manufacturer's app. The PDF uses one 100 × 30 mm label per page. Desktop
users can continue using **Choose printer / Print labels**.


## Add variants to an existing product

Open **Edit stock**, then **Add variants to this product**. When converting a
single product, enter its existing option value (for example, 1m). Add only the
new options (for example, 1.5m and 3m), each with a unique SKU and starting quantity.
Each row has a searchable **Bin** field; a row's bin overrides the shared bin.
A positive quantity requires a selected active bin in the chosen warehouse.
The existing product keeps its identity, SKU and stock. Repeat the action to add
more options later. An existing group's name, option and unit stay consistent.

## Change a SKU or resolve a duplicate

Edit **SKU**, save and confirm the old and new identifiers. Stock and historical
movements remain attached to the same product; historical SKU snapshots remain
unchanged. If the new SKU is already used, the review offers:

- **Archive old & use SKU:** administrator only, with a required reason. The old
  product must have no remaining stock or active stock requests, dispatch orders
  or upcoming trip allocations. It is archived with its original SKU retained as
  historical metadata; the SKU becomes available for the current save. No stock
  quantities are merged. If the save fails afterward, retry it; the archived
  product remains recoverable as a historical record.
- **Keep both as variants:** preserve the two existing products' distinct SKUs,
  locations and history. For a new draft, enter a unique new SKU and both option
  values. Variants need matching units and cannot merge two existing groups.
  Multiple saved starting locations must be retained by creating with a unique
  SKU first; that draft cannot use the one-row conflict conversion.
- **Cancel:** leave the catalogue unchanged and revise the draft.

A multi-row variant collision can be resolved by archiving an eligible old entry
or choosing another unique SKU for the conflicting row. Interrupted variant
batches can be retried with the same details without adding starting stock twice.

## Storeroom location view

Shelf and Stock storage remain separate bins, and products can have stock in both.
Open **Warehouse locator > Storeroom** for that plan. Storeroom locations are not
drawn in the Warehouse or Yard & containers views. No bin identities or balances
are moved when switching views.

## Browse and filter stock

Desktop Stock uses a table with product name, SKU, location, available quantity and status; descriptions stay on the product detail page. The default view includes every product and all accessible warehouses, including zero-stock products, with no availability or location filter. Regional accounts remain scoped to their assigned warehouse. Phones keep expandable cards with the product name first. Use **Filters & sort** to choose in-stock, low-stock or out-of-stock products, search a bin/container location, or sort by product name, SKU or quantity. Choose **Ascending ↑** or **Descending ↓** to control the order. The default and Reset filters use product name ascending. Low stock means a positive quantity at or below the reorder level; zero stock is shown separately. Filters use the selected warehouse, or aggregate quantities across sites when All warehouses is selected. Select **Show results** to return to the list. On phones, use the Excel icon to export stock. **Reset filters** clears the search and restores the default view.

### Product and family editing

Edit an existing product's details or use **Root product / family** to rename the
shared name across its variants. This preserves each variant's ID, SKU, location
and history. After saving, Save stays disabled until a field changes again and
the last update timestamp is shown.

### Transfer stock

Open an existing product in **Edit stock**, then choose **Transfer stock**.
Select a source location, destination warehouse and bin, quantity and reason.
The product, bin IDs and existing history remain unchanged. Transfers require
internal inventory mode.

A move between bins within the same warehouse posts immediately. A move between
warehouses uses **Draft → Ready for dispatch → In transit → Received**:

1. Choose a transfer method and create the draft. No stock changes yet.
2. In the **Warehouse transfer** panel beneath Transfer stock, select **Make ready / reserve**.
   Stock stays physically on hand but is reserved against other deductions.
3. The source warehouse confirms **Dispatch** only when the goods leave.
   The source quantity is deducted and the goods are in transit; the destination
   has no available stock from this transfer yet.
4. The destination warehouse selects **Receive stock**, enters the actual quantity
   received and receiving person's name, then confirms. Only that quantity is
   added to its destination bin.

| Method | Required details |
| --- | --- |
| SIS delivery | Driver, vehicle registration, planned dispatch date, expected arrival |
| Freight | Collecting person/contact, freight company, consignment number, planned collection date, expected arrival |
| Pickup by rig | Transporting rig, collecting person, planned collection date, expected arrival |

For freight, type the consignment number or use **Scan consignment barcode / QR**.
The rig transports the goods to the receiving warehouse. If the rig will consume
the goods, use a rig stock request instead.

A partial receipt requires a discrepancy note. Its remaining quantity stays
**In transit** until received in a later receipt; the app never silently writes it
off. It is not available at either warehouse. Over-receipts are blocked.

Cancel a draft or ready transfer with a reason to release its reservation.
Dispatched transfers cannot be cancelled. Regional warehouse staff can create and
dispatch from their own warehouse and receive into their own warehouse.
Administrators and staff with both-warehouse permissions can handle both sides.
Selecting a receiving bin does not grant permission to edit the other warehouse.

Every stage records the transfer number, actor and time in stock history; dispatch
and receipt record the actual quantity changes. Reservations are protected against
order allocation, take requests, stock correction below reserved quantity, bin
moves and removing a product location. Post stock counts after cancelling or
dispatching a reservation in that bin.

If confirmation is interrupted, retry the same action without changing its details.
Pending operations are recovered when the backend restarts. A pending receipt
retains its original details for a safe retry. A short temporary lock protects
simultaneous updates; after a server crash it expires within five minutes.

### Other product names

In Add/Edit stock, use **Other names / search terms** to add optional chips such as
`PVC pipe`, `screen pipe` or `casing`. Add each term with Enter or **Add**. Remove a
chip to stop matching that term. Terms supplement the product name and SKU; they
never replace its identity, stock quantities or variant links. Stock search and
product suggestions match the saved terms.

## Remembered bin locations

When editing stock, the form prefers an existing product bin in the chosen warehouse.
If there is none, it suggests your recent active bin for that warehouse. Changing or
clearing the field replaces the suggestion. Newly created bins and selected bins
are remembered per user and warehouse; inactive or deleted bins are not reused.
The suggested location never copies or transfers an existing stock quantity.

## Add another option to an existing family

Open any member of the family, such as PVC Splits 1m — PQ. In **Product family**,
choose **Create new variant in this family** to add HQ alongside NQ and PQ, with
a unique SKU and its own optional starting stock. The form shows the family name,
existing options and the existing option type (for example Size).

If HQ is already a product, choose **Add existing product to this family**, search
its SKU, enter HQ as its Size value, and confirm. Both SKUs must use the same unit.
This links its existing identity and retains stock, bins and history. A product
already in another family needs separate review. No duplicate SKU is created.

### Review existing variants safely

When adding a new family variant, **Existing variants** lists each current option
and SKU in a compact collapsed row. Expand a row to view its product details,
unit, reorder level and stock locations. These details are read-only.
Choose **Edit** to open that existing SKU's normal editor; use Back to return
to the add-variant screen. Existing rows are not submitted as new variants.
You can still start the add-variant flow from any family member.

## Dedicated stock-management screen

From **Stock**, warehouse staff can select **Manage stock**. This separate screen provides Add product, Receive stock and Bin location actions. Select an existing product to open its stock editor, or use the search and filter tools to find it. Back returns to the previous screen. The normal Stock tab remains available for browsing; field users do not get the management screen.

## Delete a product

Only an administrator can select **Delete product** on the product page. Review the named product and choose **Confirm delete**, or **Keep it** to cancel. The API also requires explicit confirmation. Remaining stock and open requests, orders, warehouse transfers or trip allocations must be resolved first. The product leaves the active catalogue while its historical records remain.

## Empty allocation after a transfer

When a bin-to-bin transfer empties its source, or a warehouse transfer is dispatched and leaves zero stock in its source bin, the app offers **Archive product allocation** or **Keep allocation**. Drafting or reserving a warehouse transfer does not trigger this prompt.

Archiving hides only this product's zero-quantity allocation in that bin. The physical bin remains active, and other products in it are untouched. Review the reason before confirming; it is recorded in movement history. Keeping the allocation leaves it visible for future stock. If stock arrives before you confirm, the app rejects the stale zero-quantity archive and asks you to refresh.

### Sort the desktop stock table

Click Product, SKU, Location, Available or Status to sort ascending; click the
same heading again for descending. The filter panel stays in sync with header
sorting. Sorting uses the complete filtered stock list and leaves quantities
unchanged. Administrator reason fields also offer compact editable note suggestions.

Desktop stock count headers also sort product, location, system/count quantity, variance and status. Sorting retains unsaved count notes and quantities against their original item.

## Generate a SKU

Use **Generate SKU** beside a product SKU, each variant SKU or the **Unique NEW SKU** field in duplicate resolution. The app suggests an unused code such as `SGL-CLR`. You can keep it or edit it before saving. Generation fills only that field: it does not save the product, add stock or change historical records. Existing codes stay unchanged until you choose to generate a replacement or edit them. A catalogue SKU replacement still requires the existing confirmation when saving.

Suggestions are checked against current and archived catalogue SKUs but are not reserved. Saving still checks for duplicates, including concurrent submissions. If generation fails, your entered value stays in place and you can retry or enter a code yourself. Read-only fields cannot generate replacements. Each variant requires its own distinct SKU.


### Generate a readable SKU

Suggestions use up to 10 characters and leave the M prefix for existing supplier codes. Search by the previous SKU if you have an older label.

Enter the product name, then select **Generate SKU**. A product such as 50mm PVC screen produces `SCR50`; a 1.5m variant uses `SCR50-1P5M`. Variant suggestions use the current family/parent name and option value. Existing codes, including archived codes, are skipped using a numeric suffix. You may type your own SKU; existing saved SKUs are never renamed automatically. A suggestion is not reserved: saving confirms uniqueness.


### Convert an item between inventory modules

Administrators can choose **Convert to tool / equipment** from product details or **Convert to equipment / stock** from Edit tool. For direct Stock ↔ Tool conversions, choose a new or existing destination item. The app deducts the selected quantity at the source, credits it at the destination and links both movement histories. Select a source warehouse/bin or rig, a whole quantity (maximum 50), and a destination. When converting to equipment, every selected unit becomes a separate equipment record with its own Kit ID and generated serial number. New equipment starts **Needs inspection**; conversion does not claim that it was inspected or signed out. For established Legion asset categories, enter a confirmed first Kit ID; category numbering cannot overflow.

From equipment details, **Convert to stock / tool** lets you create a new catalogue entry or choose an existing one. Choose a warehouse/bin for on-hand quantity, or a rig for that rig's consumable/tool holding. Rig quantities do not also increase warehouse stock. Return any active equipment loan first. Enter a reason, review the source/destination/identities and confirm. No conversion takes place during preview. Reserved quantities cannot be converted.

**Classification history** links each converted record to its original source and prior conversions. Original records and handover signatures stay intact. Converted source equipment is archived so it cannot also be issued; stock/tool catalogue definitions remain for their remaining inventory. History previews show the source up to the conversion date. A lost save response is checked against saved conversion history, and retrying the same submission does not convert again.

Conversions use MongoDB transactions: production Atlas supports these; a local MongoDB instance must be a replica set. The app refuses conversion on a standalone database rather than risking a partial inventory update. No balances change when a transaction fails.

Conversions stay within the selected warehouse/state. Complete the normal dispatch/receive transfer before converting an item in another warehouse. Save pending equipment/tool edits before converting. The review shows the source currently recorded by the server and the available quantity before and after conversion.

## Inventory

Warehouse staff can open **Inventory** from Home or under **More → Warehouse tools**. Search by item, nickname, code, serial number, status, bin or rig. Choose a category and warehouse to narrow the list. Refresh before sharing a report.

Each item shows its type, location, available quantity, allocated quantity, total and status. Rig holdings are off by default, including in print. **Allocated** still includes warehouse reservations and equipment assigned or loaned outside rigs. Turn on **Include rig holdings** to include rig quantities in Allocated and Total, and see equipment held by rigs. Available warehouse stock stays the same.

Each rig and item has its own last movement date (Brisbane time). Equipment shows its assignment or sign-out date. Unknown means no date was recorded. These dates show activity, not a verified count. The report timestamp shows when the data was retrieved. Switching rig holdings off excludes selected rig equipment from print until switched back on.

**Total** counts each unit once, including units unavailable for inspection or in inactive bins. Equipment on loan shows its recorded destination or holder. A missing balance means the quantity is unknown.

Tap rows to select them, then use **Print selected**. With no selection, **Print results** includes every match. Search again or change category to add more items. **Print selected** includes items hidden by your current search or category. Use **Clear selection** to start again. Changing warehouse also clears your selection. In the browser preview, choose **Print / save PDF** or **Back to Inventory**. The report shows recorded balances at the time shown, not a physical count.


## Separate Excel workbooks

Open **More → Warehouse tools → Export Excel workbook**. Select a warehouse and download **Tool**, **Stock** or **Equipment**. Tool separates bin quantities from rig balances. Catalogues are shared across warehouses. For Microsoft Lists, the combined workbook contains Stock and Equipment. Open the file in Excel and print the sheets you need at one page wide.

## Save a catalogue draft

Open Add equipment, Add tool or Add product and starting stock. Enter the details and select the disk icon on the right to save. Select a numbered draft tab on the left to resume it. Use the arrows to browse more drafts. On narrow screens the tabs appear above the form. Choose **New +** for a blank form. To remove one saved draft, select its tab, choose the trash icon and confirm **Delete draft**. This discards unsaved edits to that draft and leaves inventory unchanged. The disk updates that draft. Use the copy icon to save a separate draft. Drafts are saved for the current account and warehouse on this device.

## Mark used stock in one bin

Open the product and go to **Bin locations**. Choose **Set used quantity** under the relevant bin, enter the number of used units or choose **All used**, then save. Enter zero to clear it. For example, 3 used bags out of 10 means 10 bags are still on hand. Stock consumed or discarded needs a stock movement instead.

The note applies only to that product in that bin. If the balance changes, check the condition again and update the count before relying on it.

In **Rig accounts → Consumable & contents**, select **Show zero balances** to review depleted items or correct an earlier entry. Warehouse search is available when allocating stock.
