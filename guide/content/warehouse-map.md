# Warehouse, yard and container locator

Updated 6 December 2026. These controls describe the current source; an older deployment may differ.

## Choose a layout

1. Open **Warehouse locator** from the sidebar or **More > Warehouse map**.
2. Confirm QLD or NSW.
3. Choose **Warehouse** for indoor racks or **Yard & containers** for outdoor storage.
4. Open the location dropdown and search for a section name or container ID. You can also select a location directly on the map.

The two views have independent placement. The dropdown replaces a long row of location chips. Yard surrounds the containers in the outdoor overview; selecting Yard still lets you inspect its recorded storage positions.

## Find stock or equipment

1. Search by product name, SKU or equipment code.
2. Select the result. Its recorded bin automatically opens the correct layout.
3. If stock is stored in multiple bins, select the location you need.
4. Select **Show exact bin**, or the radar area, to jump to the detailed location view.
5. Select a registered position to inspect its contents.

On phones, swipe horizontally across the yard plan or detailed rack view. Container IDs use small, bold labels inside their containers. The plan is schematic, not a measured route or live tracking feed.

## Read a location code

| Example | Meaning |
| --- | --- |
| SEC2-L1-B04 | Section 2, Level 1, Bay 4. Single-digit bay numbers have a leading zero. |
| GPC07 | Whole-container storage, when configured as one position. |
| GPC07-L1-B02 | Container GPC07, Level 1, Position 2, when subdivided. |
| YARD | Whole-yard storage, when configured as one position. |
| YARD-P01 | Yard Position 1, when subdivided. |

SEC1 is Operations; SEC2, SEC3 and SEC4 are Consumables in the current QLD plan. SEC4 revision 02 has L1 B05–B14, L2 B05–B10, and L3/L4 B01–B14. L1 B11–B14 are tall bays spanning the two lower levels; there are no separate L2 B11–B14 bins. The lower-left space belongs to SEC3/access, so L1/L2 B01–B04 are not SEC4 positions. Published configuration can change these counts when the warehouse moves.

## QLD containers

The supplied photo identifies C01, C02, C03, S1C04, GTC05, S2C06, GPC07, C08, C09, C10, TEMPC11, TEMPC12 and MC13. The outdoor arrangement follows the photo's order and grouping. Confirm physical labels before moving goods. Existing HVA01 and other unmatched labels have not been guessed into this set.

Current Carpark 2 storage labels were changed to Yard during local setup. Historical handover and import records retain their original wording. This local setup is not proof that a deployed database has received the same changes.

## Edit the plan before moving warehouses

1. Select **Edit warehouse layout** as an administrator.
2. Select the location to edit. The preview shows its indoor or outdoor view.
3. Update its name, container size description, position, dimensions, colour or storage-position counts.
4. Add racks, containers or yard areas as required. Review the preview before saving.
5. Save, then verify the locations and contents in the locator.

Saving preserves existing bin IDs for unchanged location codes. Renaming an ID, removing an area or changing whole-container storage into shelves can leave previous bins outside the plan. Their contents are preserved: relocate them explicitly rather than assuming that editing the drawing moved stock. Overlap is rejected within the same layout view.

## Occupancy and QR labels

Occupied bins have stronger outlines and fill. Empty registered bins are faded; unregistered positions are neutral. Selected radar markers stay visible. An overview bay is occupied when any of its levels has recorded contents.

Occupancy includes positive stock, equipment currently stored at its home bin and stored rig pallets. A signed-out unit's marker identifies home storage, not its current rig. Check the loan tracker and holder before collecting equipment.

Use **Scan bin** to open a QR label, or search within **Bins & QR labels** for a location. Confirm the warehouse, code and contents before changing stock. Existing label aliases may still resolve older codes; use the current displayed code when printing replacements.

## Revision 02 setup on a deployed app

Deploy both the frontend on Vercel and the updated API on Render. Updating only the
frontend does not change stored layouts or create database bins. In the product
form, an administrator can select **Apply QLD layout & set up
bins**. This publishes missing locations and applies only the SEC4 revision 02
numbering to the existing QLD plan. Other sections and container placement are kept.
Then type SEC4-L2 and select one of B05–B10. Existing stock, bin IDs and historical
records are retained. Previous locations outside the new plan need explicit review.

Alternatively, open the QLD layout editor, select SEC4, choose **Use SEC4 revision
02**, review the preview and save. A blank NSW warehouse requires its own plan; the
setup action does not copy QLD racks into NSW.

## Yard and containers missing from location suggestions

As an administrator, use **Set up QLD rack, yard &
container locations** in the product form after deploying both backend and
frontend updates. Setup adds the missing Yard and 13 photo-labelled containers,
preserving configured names, dimensions, shelf counts and placement. Search YARD,
GPC07, C01 or another container ID afterwards. The stored bin kind is shown below
each suggestion. A map preview alone does not create these database records.
The supplied container set belongs to QLD; NSW locations must follow its own plan.

## Storeroom locations

The indoor plan supports two separate locations: **STOREROOM-SHELF** (Storeroom ·
Shelf) and **STOREROOM-STOCK** (Storeroom · Stock storage). Each has its own bin ID,
stock balance and QR label. In **Bins → Locations & QR labels**, select **Set up
Storeroom locations** if they have not been published yet. Setup uses the selected
warehouse only, keeps existing IDs and does not move stock. Placement is schematic
and can be changed in the layout editor.

A free-text equipment location of Storeroom does not identify which sublocation it
belongs to. Choose Shelf or Stock storage explicitly instead of assuming a match.

## Scan a short QR link

New bin, equipment, product and tool labels use a short SIS link. Scan with your phone camera and sign in if prompted. The app opens the record, or searches Tool by its current code. The in-app scanner also accepts these links. A printed link stays with the same record if its code or name changes.

Existing long links still work while their original domain and records remain available. If a label is unavailable, check access and confirm the item is still active before printing a replacement. Test one label at actual size before a batch.

## Choose a printer for QR labels

Print one bin, the matching search results, or all warehouse labels. In a desktop
or iPhone browser, this opens a separate labels-only preview and the system print
dialog. Choose the printer there. Allow pop-ups for the app if the preview is
blocked. If the dialog does not open automatically, select **Choose printer / Print
labels** in the preview.

Desktop printers need to be installed or connected to that computer. An iPhone
normally uses an AirPrint-compatible printer on the same network. The browser does
not silently enumerate or install printers. Use 100 × 30 mm paper, 100% scale, and
no headers/footers. Check a single test label before printing a batch. The app
cannot confirm physical output from the system dialog.


## Separate Storeroom view

The locator has three separate plans: **Warehouse**, **Yard & containers**, and
**Storeroom**. Storeroom areas appear only on the Storeroom plan. Direct links use
`/warehouse-map?wh=QLD&view=storeroom` (also `view=warehouse` or `view=yard`).
A selected product, equipment home bin, or `bin_id` opens its location's matching
plan automatically, including Storeroom. Switching view clears the selected target.
The layout editor accepts the same `view` query and has three plan selectors;
adding a storeroom opens its plan, with placement and overlap checked within that view.
All plans retain the existing 1060 × 735 bounds. Codes remain unique across plans.

Existing saved sections require no migration: an omitted kind remains a warehouse
rack. Storeroom sections keep their saved coordinates and position codes. Whole-area
and shelf positions remain separate real bin identities; this view change does not
move stock, rename bins, or combine shelf and stock storage locations.

### Friendly location names

Warehouse staff can open a bin and choose **Edit bin nicknames** to set a display
name and optional alternate-name chips. In the layout editor, each section has a
nickname/display name and optional **Section nicknames**. Publish the layout to
save section changes. Location search matches canonical codes and these names.
Changing a nickname preserves bin IDs, canonical bin codes, quantities, QR links
and historical records.

## Adjust a warehouse layout

Use Undo and Redo while editing the draft. Choose a movement increment of 1, 5,
10 or 20 map units for the direction buttons; use the centre controls for precise
alignment. Position and size controls stay inside the drawing boundary. The
unsaved-change indicator shows when Save is available. Saving publishes a new
layout revision; moving a drawing area does not physically transfer its stock.
The Add bin location drawer has Close and Cancel controls.

## Protected warehouse locations

Only an **Administrator** can add, edit, nickname, archive or publish warehouse
locations and sections. Other roles can view/scan locations and use them in their
permitted stock and equipment workflows; those actions do not edit the warehouse
plan itself.

To archive a bin, select its archive icon in Bins, check its warehouse/code, type
the **exact bin code**, enter a reason and choose **Confirm archive**. Cancel makes
no change. A bin containing stock, stored equipment or pallets cannot be archived;
equipment home-location links must also be reassigned first. Archiving retains
the original ID and history rather than deleting the record. A layout save does
not reactivate archived bins or create replacement IDs for archived codes.

If publishing a layout would remove any positions from the drawing, the app shows
the affected count/codes. Type the warehouse code and provide a reason before
confirming the save. Without this confirmation the server rejects the change.
The underlying bins and their contents remain intact even when removed from the
drawing. Undo can restore a section in the draft before saving.

If a section disappears, check saved layout history before recreating locations.
Restoring the section with its original codes preserves all existing bin links.

## Move a pallet or record unlisted storage

Warehouse staff can select **Manage pallet / storage** in a section’s detailed view. **Add storage** records a pallet, stillage, tool or equipment grouping without needing a product or a detailed contents list. Add nicknames for easier search; administrators can also edit the selected bin’s nicknames.

Hold a stored pallet for a moment and drag it onto a clear bin, or tap the pallet and choose a destination using the search field. A drop opens a draft, not a saved move. Enter a reason, choose **Save and review**, then confirm the move. Occupied bins cannot be swapped automatically. The server rechecks stock, stored equipment, other pallets and incoming transfers before saving. Conflicting pallet moves or stale versions are rejected so you can refresh and review.

Rig-linked storage belongs in its rig’s home warehouse Operations rack. Add and manage it from **Rig account → Storage**. Other storage can use active bins in the selected warehouse. Use **Show bin contents** to return to the usual locator.

### Storage photos and allocation

In **Add storage**, choose **Take photo** or **Upload photos** to add up to 12 images of the pallet, its contents or labels. Camera access requires permission on your device. Photos use the app’s managed file storage.

Allocation is optional: choose **Unassigned**, **Rig**, or **Department**, then select a matching rig or department. Rig allocations use active rigs in the current warehouse and require an Operations bin. To assign a rig to storage currently elsewhere, first move it into an Operations bin. Custom departments come from the administrator’s department list.

For an existing record, choose **Edit photos / allocation**. Add or remove photos, change the allocation, enter a reason, then **Save and review → Confirm storage change**. This edits the record without moving it or changing stock. The register displays the allocation and photo previews; history records the previous and new allocation and photo references. Removed photos are detached from this record, not deleted from managed file storage.

## Search and edit bin details

In **Bin & QR labels**, search by full or partial code, label title, nickname, zone, description or section. Administrators can select the **pencil** beside a bin to edit its label title, nicknames, zone and notes. A reason is required and changes are recorded in history. A stale edit is rejected so you can reopen the latest record.

The structural code and location ID remain fixed in this editor, preserving existing labels, contents and historical links. Use **Edit warehouse layout** to change the published structure.

### Naming a new location

**Add bin location** includes a naming guide and the code that will be saved. Rack positions use `SEC{section}-L{level}-B{bin}`: for example, `SEC4-L2-B06`. Level 1 is the bottom; bin numbers 1–9 are padded to 01–09. Container positions use the existing container ID, optionally followed by `-L1-B01`. Yard positions use `YARD-P01`. Storeroom locations use `STOREROOM-SHELF` and `STOREROOM-STOCK`. Put informal names in nicknames rather than inventing another structural code.

Check the published warehouse layout before creating a new position; adding a bin alone does not add a rack or container to the floor plan.

## Restore a missing layout position

Administrators can use **Bin & QR labels → Restore a layout position**. Enter the full code, such as `SEC4-L1-B06`, provide a reason and confirm. The app checks the current layout revision and that the position exists in it. An existing inactive bin is reactivated with its original ID; a missing record is created only for that position. Stock, equipment, other bins and historical movement snapshots are not rewritten.

If the position is not configured in the published layout, update the layout first. Duplicate legacy records require administrator review rather than automatic replacement.

## Editing controls beside the layout

Administrators have an always-visible editing toolbar at the bottom of the layout editor. Select an area on the drawing, then use the arrow controls to move it by the configured step. **Settings** scrolls to the selected area's detailed controls; **Map** returns to the drawing. Undo and Redo apply to unsaved changes. The toolbar's **Save** follows the same confirmation and location-removal checks as the detailed editor; moving an area alone never changes stock or bin IDs.

## Townsville warehouse

Townsville has its own inventory quantities, bins and layout. It begins with an empty map; an administrator should select **Townsville → Edit warehouse layout**, add and name its actual areas, then Save. No QLD racks, bins, addresses or stock are copied. Receive stock directly into its bins or dispatch and receive a warehouse transfer to move stock there. Existing QLD and NSW records keep their IDs and history. Warehouse-specific accounts retain their existing access boundaries.

### Allow multiple storage records in a bin

An administrator can open Edit bin details and enable **Allow multiple storage**, enter a reason and save. This applies only to the selected bin; other bins remain single-storage. Multiple rig or department storage records can then use that bin, each with its own reference and history. Manage them individually in Manage storage. Stock, stored equipment and incoming transfers still block storage placement. Move extra stored records elsewhere before disabling this setting.


Label titles and subtitles shrink to fit their text column without ellipses. For long titles the subtitle also scales down, preserving the title’s prominence and the QR code’s clear space.


### Bulk labels on shipping paper

Open More → Bins & QR labels → Bulk print labels. Select bin, equipment, tool or product entries and set copies per item. Choose your paper height (width is 100 mm), then four or five labels per sheet. The default is 100 × 150 mm with five labels stacked vertically. Dashed horizontal borders guide cutting. Bin labels show the level/bay above the full location code. Set the printer to the matching paper size, actual size / 100%, with headers and footers disabled. Confirm your physical paper size and test one sheet first. Use Back to bin locations to return.


When assigning rig storage, admins can use **Storage settings** beside a bin search result—even if the destination itself is disabled because occupied. In Storage capacity, enable Allow multiple storage, enter a reason and save. The picker refreshes after closing. Alternatively use More → Bins & QR labels → pencil button beside the bin → Storage capacity. This requires both the frontend and backend versions supporting shared storage.
