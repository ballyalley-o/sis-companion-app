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

SEC1 is Operations; SEC2, SEC3 and SEC4 are Consumables in the current QLD plan. SEC4's first two levels have eight positions each and its upper two have fourteen. Published configuration can change these counts when the warehouse moves.

## QLD containers

The supplied photo identifies C01, C02, C03, S1C04, GTC05, S2C06, GPC07, C08, C09, C10, TEMPC11, TEMPC12 and MC13. The outdoor arrangement follows the photo's order and grouping. Confirm physical labels before moving goods. Existing HVA01 and other unmatched labels have not been guessed into this set.

Current Carpark 2 storage labels were changed to Yard during local setup. Historical handover and import records retain their original wording. This local setup is not proof that a deployed database has received the same changes.

## Edit the plan before moving warehouses

1. Select **Edit warehouse layout** with an authorised staff account.
2. Select the location to edit. The preview shows its indoor or outdoor view.
3. Update its name, container size description, position, dimensions, colour or storage-position counts.
4. Add racks, containers or yard areas as required. Review the preview before saving.
5. Save, then verify the locations and contents in the locator.

Saving preserves existing bin IDs for unchanged location codes. Renaming an ID, removing an area or changing whole-container storage into shelves can leave previous bins outside the plan. Their contents are preserved: relocate them explicitly rather than assuming that editing the drawing moved stock. Overlap is rejected within the same layout view.

## Occupancy and QR labels

Occupied bins have stronger outlines and fill. Empty registered bins are faded; unregistered positions are neutral. Selected radar markers stay visible. An overview bay is occupied when any of its levels has recorded contents.

Occupancy includes positive stock, equipment currently stored at its home bin and stored rig pallets. A signed-out unit's marker identifies home storage, not its current rig. Check the loan tracker and holder before collecting equipment.

Use **Scan bin** to open a QR label, or search within **Bins & QR labels** for a location. Confirm the warehouse, code and contents before changing stock. Existing label aliases may still resolve older codes; use the current displayed code when printing replacements.
