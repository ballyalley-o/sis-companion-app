# Equipment Register, Loan Tracker and Handover Log

## Equipment attachments

Use the **Attached** filter in the register or loan tracker to find equipment fitted to another asset. Both removable and permanent fittings show **Attached** and the parent Kit ID. Sign them out with the parent. When the parent is out, the current holder and any overdue warning appear separately. A checklist entry alone does not reserve equipment.

Open the ute or trailer and choose **Edit equipment → Kit contents**. Edit the existing pod row, or choose **Add from equipment** if it is missing. Verify the Kit ID and select a mode.

- **Attached until return** means the pod is fitted now. It travels with the parent. Return the pod alone to leave the ute out, or return both together. Either return removes the pod from the kit and logs the detachment.
- **Permanently attached** keeps the link after a joint return.
- **Checklist only** lets you choose the item at sign-out. Existing optional entries stay in this mode until you confirm a physical attachment.

Save the row and equipment. For LGN137, check the pod ID before saving. If the ute is out, an administrator must confirm the pod is with the current holder. The new loan starts now without copying a signature. **Attached to LGN137** shows the parent and its current rig when recorded. Overdue loans still show a warning. Ownership stays separate.

If there is no active loan, remove the row from the parent, confirm detachment and save. Check the handover log before fitting the pod elsewhere.

## Prepare for Microsoft Lists

1. Export the Equipment Excel workbook at cutover and keep a private backup. Pause new transactions while reconciling. Export each warehouse separately if a table exceeds 5,000 rows.
2. Stage the Register, Handover Log and Loan Tracker tables. Keep Kit ID and record number as text to preserve leading zeros. Include Attached in tracker choices and Attached and Detached in log actions.
3. Join SIS Equipment Links to the register by Kit ID. Retain Asset key as unique text. Resolve Parent asset key to a lookup in the same register after all assets exist. Keep attachment mode, current rig, holder and allocation separate. Empty parent fields mean no physical attachment.
4. Resolve the tracker and log equipment lookups and latest record number. Check totals, duplicate keys, missing parents and active loans. Verify a joint return and an individual return against the log before switching systems.
5. Migrate photos, signatures and permissions separately. The workbook is a snapshot and does not create live automation, transfer files or recreate lookup fields.

## Equipment IDs

Search by description or abbreviation. If the ID type is missing, an administrator can choose **Add ID type**, enter three unused letters and a description, then choose **Add and select type**. Select **Generate Kit ID** before saving. This creates a permanent abbreviation even if you discard the equipment draft. To add attributes, go to **Settings → Identification → Attribute**. The equipment category is managed separately under **Settings → Equipment**.

The Kit ID also supplies the Legion ID. Use the existing LGN code for fleet assets. For a new CSV row, leave Legion ID blank or match the Kit ID. You can search for a previous Kit ID after renumbering.

## Personal columns

On desktop, Accessories appears directly after Equipment Name when visible. Open **Equipment Register → Columns** next to **Filter & sort**. Tick the columns you want and choose **Save layout**. Your preferences follow your account across devices. Identifier, Maintenance and Next due are hidden by default. To undo your changes, choose **Reset to defaults → Save layout**. Mobile cards, other users, exports and the underlying records stay unchanged.

## Three linked views

Warehouse staff can switch between the three views on the Equipment page. Tables scroll sideways on desktop; mobile shows the same records as cards. Filter by warehouse, search for a kit and open its name for full details. QR scanning is optional. Use **Filter & sort** to refine the list. On phones, tap **Files** to see the available import and export actions.

- **Equipment Register:** one row per kit, using the same 12 columns as your Microsoft Lists CSV: Kit ID, Legion ID, Home Base, Serial no., Equipment Type, Make / Model, Equipment Name, Status, Storage Location, Registration no., Attachments and Last Serviced. Active/Inactive is separate from loan status. Use Add equipment to register a unit, then upload or capture its photo. Administrators can edit registry details. Manage shared equipment-type/status choices under Settings > Equipment choices.
- **Equipment Loan Tracker:** one row per tracked kit with your 9 columns, including current holder, confirmed location, condition and Latest Record no. (RN). Select Sign out or Return kit directly from the row. A home bin is not the current physical location of a signed-out kit.
- **Equipment Handover Log:** your 15 columns, including RN, Kit ID, action, sender/receiver, destination, checks and evidence. New sign-outs and returns appear automatically after saving. Each event keeps its date, person, rig, condition, notes, photo references and signature presence. Select View history & evidence to inspect the corresponding loan. Return signatures are not captured by the current flow.

Do not enter the same handover into three separate forms. Register a kit once; sign out and return actions maintain the other views. Overdue is derived from the active due date. Reserved/In transit registry labels do not create a transfer or reservation workflow.

Use Export Excel for the three named tables suitable for Microsoft Lists staging imports. This is a snapshot export, not automatic Microsoft Lists synchronization. Photos and signature drawings remain private in the app; the workbook contains references/presence indicators.


## Sign out a unit

1. Open Equipment and select the correct unit using its equipment code, name, photo, and serial details.
2. Confirm it is available, then select Sign out.
3. Enter the actual receiving person and rig, or choose an existing driller/rig, and set the expected return period.
4. Tick every listed kit item after checking it, and mark it **Present** or **Missing**. Add any extra accessories supplied. If something is missing, explain it in **Missing tools note (required)**.
5. Record condition and notes; attach clear condition photos where needed.
6. Have the collector draw their signature before confirming.
7. Review the current loan and due date after saving.

The collector signature is required at sign-out. Record the actual recipient; do not sign on someone else's behalf.

## Return a unit

1. Open the unit's current loan and select Sign in.
2. Tick each item in the return checklist and mark Present or Missing. This checklist uses the signed-out contents snapshot, with a registry fallback for older loans. Missing items require an explanatory note.
3. Record the return condition, notes, and photos.
4. Confirm the return and check the resulting status.

Returns with damage or missing contents go to Needs inspection. Good or fair returns with complete contents become available under the current flow. Follow your warehouse's inspection process before issuing a unit again.

## Overdue equipment

Review overdue equipment and contact its recorded holder. Confirm the current rig or last known location and arrange return. An overdue indicator does not track a unit's physical position.

## Equipment details and photos

Administrators can edit the equipment name and serial and add or replace a photo. Authorised warehouse staff can add a missing photo within their warehouse. Capture or upload a clear image of the correct unit.

Loan history retains collection and return records. Older loans may show no signature if they were created before signature capture was implemented.

## Import your registry CSV

1. Open **Equipment > Equipment Register > Import CSV** as an administrator.
2. Select the CSV exported from your Microsoft Lists registry.
3. Review the new kits, skipped Kit IDs and any row errors. Fix errors in the file and choose it again before importing.
4. Confirm **Import new equipment**. Existing kits are skipped; the import never overwrites loans, history or photos.
5. Review the result, then upload/capture any equipment photos separately. Attachments in the CSV is only a count; the image files are not included.

The supplied registry has Active and Inactive lifecycle statuses. Only Active equipment with Available loan availability can be signed out. Inactive kits remain in the register without creating fictional loans. Types and equipment-status values in imported rows become available as choices.

Use **Export CSV** for the same 12-column format, scoped to the selected warehouse, or **Export Excel** for all three register/tracker/log tables. Re-importing the same CSV skips existing Kit IDs. If a batch is interrupted, choose the same file again to safely add the remaining kits. CSV is not automatic Microsoft Lists synchronization.

Legion ID, registration no., free-text storage location and Last Serviced can also be maintained in the equipment form. Use YYYY-MM-DD for service dates (CSV import also accepts DD/MM/YYYY). Current storage supports Yard, containers such as GPC07, and rack bins. Select an active location in the correct warehouse to show a map marker. Older imported history can still mention Carpark 2; current Yard labels do not rewrite historical events. Unmatched free-text locations such as Storeroom remain unmapped until assigned. Blank service dates remain unknown, not a claim that the equipment has never been serviced.

## Follow the linked records

- **Kit ID** in the tracker or log opens that Equipment Register record.
- **Latest Record no. (RN)** in the tracker opens the exact linked handover. The link must belong to the same kit.
- **Record no. (RN)** in the log opens the complete historical event and its evidence, with a link back to the registered equipment.

Do not fill out all three lists separately. Register the unit once, then use Sign out and Return kit; those actions create a numbered event and refresh the current tracker. Imported Confirmed track entries remain tracking confirmations, not signed collections. Missing collection times, due dates, photos and signatures are not invented.

## Import the tracker and log together

1. Select **Import linked CSVs** from Equipment Loan Tracker or Equipment Handover Log.
2. Choose the two Microsoft Lists CSV exports.
3. Select **Preview links**. Every Kit ID must already exist in the register; every latest RN must refer to a handover for that same kit.
4. Resolve any tracker/return disagreement, then preview again. Confirmed returns with a TBD or unchecked condition stay Needs inspection until checked.
5. Confirm the import and review the resulting links. Repeat imports retain existing history; older files cannot replace newer app handovers.

Your exports use month/day dates (MM/DD/YYYY). The app preserves date-only events without fabricating a time. Source location JSON is kept but shown as a readable place name. CSV/Excel exports retain the 12 registry, 9 tracker and 15 log columns, including the RN references. Photos/signatures still remain in the app rather than inside CSV files.

## Configure and review kit contents

Administrators can open a kit, choose **Edit equipment** and add each tool or accessory under **Kit contents** with its expected quantity. Save the equipment details before collection. No contents are invented for existing kits. During sign-out and return, each listed item must be individually ticked as reviewed; missing items require a meaningful note. Changing checklist selections or the missing-tools note clears any signature already drawn, so the collector signs the final record.

Equipment details display expected contents as a bullet list. The loan and Handover Log retain separate item-by-item sign-out and return checklists and missing-tool notes. These are a snapshot of collection, even if an administrator later changes expected contents. If there are no separate kit contents, explicitly tick the confirmation stating this. Confirmation stays disabled until the checklist and any required missing-item note are complete.

Existing CSV/Excel handover exports include the checklist summary under Accessory check and the explanatory note under Missing items or damage.

### Change a Kit ID

An administrator can open an equipment record, choose **Edit equipment**, and edit
**Kit ID**. IDs are normalized to uppercase and must be unique. Save the details
to update the displayed ID and QR code. Reprint and replace old QR labels afterward.
The internal equipment record, loan links and historical handover evidence remain
attached to the same equipment; historical ID snapshots are retained.

### Reference photos and expected contents

While adding equipment, enter **Kit contents** with one item per line. Upload
multiple reference photos or capture them with the camera (up to 12). The first
photo becomes the cover. Saved equipment shows a gallery; select a thumbnail to
view it larger. Administrators can add or remove reference photos afterward and
edit the contents through **Edit equipment**.

Before sign-out, the collector sees the reference gallery and contents list, then
completes the existing item-by-item checklist. Reference photos describe the
complete registered kit; separate sign-out and return photos record its actual
condition. A copy of the reference-photo links is retained with the sign-out
record so later changes to the gallery do not replace that reference.

Photos use the app's existing managed file storage. Removing a photo from the
reference gallery does not delete stored files or historical loan evidence.

## Contents-only kits and quantities

For a packer testing unit, list its tools/accessories under **Kit contents** with
the expected quantity for each. Leave **Track registration** and **Track service**
off when those records do not apply. You can enable servicing later if an
inspection/service schedule is required. Disabling a record hides its fields; it
does not erase previously saved records.

If there is no manufacturer serial, choose **Generate internal serial**. SIS
shows the generated internal reference immediately in **Serial no.** and saves that same value; it is not a VIN
or a replacement for a manufacturer identification plate.

At sign-out and return, enter the quantity physically present, mark/check every
line and explain shortages. Expected quantities are saved with the handover so
later changes to the kit definition do not change old loan records.

## Find and edit equipment

Use **Location search** in the register to filter by a saved bin code/name or a
free-text storage location, including Yard, containers and Storeroom. Combine it
with the equipment search and warehouse filter. Administrators can choose the
pencil beside a row to open **Edit equipment** directly.

Choose **Generate internal serial** beside **Serial no.** to preview the reference
before saving. Clear a manufacturer serial before generating an internal one.
The preview is valid for two hours; regenerate it if it expires.

Under **Kit contents**, select **Missing from kit** for a known shortage, enter the
missing quantity and explain it in the required note. The register and equipment
details flag incomplete kits, and collectors see the known shortages before
checking physical contents. Use **Mark complete** after confirming replacements.
Actual sign-out/return counts remain separate historical evidence; registry edits
do not rewrite old handovers.

## Manage equipment choices

Administrators open **Settings > Equipment choices** to add an Equipment type,
Loan availability, Equipment status or Maintenance status. Choose the category,
review its current choices, enter a new choice and select **Add choice**. These
choices are shared across equipment forms. Other roles can select existing
choices where permitted, but cannot add new ones.

On mobile, long expected-contents lists expand their panel. Scroll down past the
last item to reach Handover log and Loan history.

### Quantity or measurement for kit contents

Choose **Quantity** for pieces, such as 4 packers, or **Measurement** for a total
amount, such as 7.5 m of hose. Measurement supports m, cm, mm, inches and feet;
enter a decimal amount and select its unit. Quantity uses whole numbers.

Sign-out and return show **Amount physically present** in the saved unit for
measured contents. For example, 7 m present out of 7.5 m requires a shortage note.
The amount, unit and checks are kept in each handover snapshot. Changing the
registry later does not rewrite that history. Existing piece counts and older
per-piece length snapshots retain their original meaning. The registry editor
uses the new Quantity/Measurement choice for future definitions.

## Equipment identity, contents list and location search

The equipment header shows the serial number and optional equipment nicknames.
Administrators can edit nicknames in **Edit equipment**; warehouse staff can
set them when adding a unit. Search the register by its name, nickname, Kit ID or
serial. Nicknames do not replace the permanent internal ID or Kit ID.

In Add equipment, type a storage location to reveal up to five closest saved
matches in the selected warehouse. Matches include codes and location nicknames.
Select a result to keep the real bin link. If no saved location applies, explicitly
choose **Use … as a location note**; a note is not a mapped bin. Clearing the
field removes the selected location; changing warehouse clears its selection.

Add each kit content, then choose **Add to list** to place it in the compact contents
list. Use **Edit**, then **Update item**, or **Remove** to maintain an entered item. Finish the current
item before adding another. Quantity and Measurement retain their separate meaning.

## Print a kit-contents checklist

Open the equipment record and choose **Print contents checklist**. The form shows
Kit ID, name/nickname, serial, warehouse, expected contents and known
shortages, with blank sign-out/return checks, amount fields, notes and receiver signature.

In a browser, use **Choose printer / Print checklist** or **Open printable PDF**.
On iPhone/home-screen web use **Share / Save PDF**, then the system Share > Print
action. In the native app, the system print sheet opens. Long lists continue onto
additional pages. Printing does not loan or return the equipment: record the
completed action in SIS Companion afterward. The layout follows the supplied SIS Equipment Loan Form: Record no. at the top
right, paired allocation/handover fields, condition/notes, receipt acknowledgement
and receiver signature/date. The kit-contents checklist and serial field supplement
the original form. Record numbers, people and planned dates are left blank rather
than inventing an allocation or handover.

## Equipment nickname chips

Use **Equipment nicknames** in Add/Edit equipment. Type a name and press **Add**
(or Enter) to create a chip. Click a chip to remove it. Up to 20 nicknames are
allowed, with 80 characters per nickname; duplicates are ignored. Equipment
views show the chips and register search matches any nickname. Previously saved
single nicknames appear as one chip. The printed form includes the saved names.

## Add an equipment type

Administrators can choose **Manage equipment types** beside the equipment type
controls in Add/Edit equipment. This opens **Settings > Equipment choices** at
the top of Settings with **Equipment type** selected. Enter the new choice and
select **Add choice**. Return to equipment to use it. You can also open Settings
directly. Other roles can select existing types but cannot create shared choices.

### Return from the print preview

Choose **Back to equipment** in the print toolbar to return to the original
record. If the browser cannot close the preview window, that window opens the
equipment record instead. **Open printable PDF** keeps the toolbar visible; use
**Back to checklist** to see the form again. **Share / Save PDF** exports the
printable file through the system share controls where supported. Toolbar controls
are hidden on the printed form.

Equipment QR labels include the kit ID, equipment name and serial number (or Not recorded). Use **Back to app** in the label preview to return, including from the embedded PDF. **Back to labels** returns to the sticker view.

Search applies across the equipment register, not just the visible page. Changing a search, warehouse, filter or sort starts at page 1 of its matches. Next and Previous become available when loading finishes.

## Permanent and temporary allocation

Open an asset and choose **Allocate / transfer**. Select **Rig owned**,
**State owned** (QLD/NSW), or a group such as Direct Sensing, Townsville, Albury,
National, NSW Workshop, QLD Workshop or Remediation. Choose permanent or temporary,
optionally enter an end date, and give a reason. Temporary assignments do not clear
automatically: confirm a transfer or clear the allocation when responsibility changes.
The asset and rig account show its allocation and change history. This does not
move its physical home bin/state, sign it out, return it, or overwrite loan history.
Concurrent edits require a refresh. Regional staff remain limited to their state.

The December 2026 vehicle allocation import used the workbook's REVISED column.
Five newly registered vehicles remain Needs inspection / Inactive until their
serial, service and physical home details are verified. A full pre-import database
backup and private import/verification reports are retained by the administrator.

**Current owner** is highlighted beneath the equipment name and shown beside the
name in the desktop register and in mobile summaries. It identifies the allocated
rig, state or group responsible for the asset—not the person holding it on loan.
Unassigned assets are labelled explicitly.

Open **Rig accounts > RIG-10 > Equipment** to see the vehicles and equipment
allocated to that rig. Permanent/temporary allocation and equipment loan history
appear in separate sections; an allocated vehicle is visible without a loan.

## Calendar date entry

Select a date field to open the calendar, move between months and choose a day. Dates display as **16-Dec-2026**. You can also type that format inside the calendar and select **Use date**. Cancel leaves the previous date unchanged. The app retains standard ISO dates internally for existing records and exports.

## Add a tool or another asset to a kit

In Add or Edit equipment, go to **Kit contents**. Choose **Add from tool** or **Add from equipment** and enter at least two characters of the name or code. Select the item, review it, choose **Add to list** and save the kit.

- For a tool, enter the expected quantity or measurement. Record actual movements in Tool.
- For equipment, check the Kit ID and serial number. Each asset counts as one. Select each distinct asset separately. Duplicating a kit skips these individual assets.
- Saving the kit does not move anything. At sign-out, select the equipment leaving with it, or choose **Select all eligible**. One signature and condition cover the selection. Each asset has its own loan and handover record. Assets with their own checklists need individual sign-out.
- At return, select only assets you received. The parent closes and unchecked assets remain signed out. Return them individually later. Handle different conditions separately. Change permanent allocation only when responsibility changes.

## Link kit contents to stock

In Add equipment or Edit registry, use **Add from stock** and search by name or SKU. Select the product, then set the expected checklist quantity or measurement. This only links the stock product to the kit definition. Saving a new kit, changing its contents or editing its details does not reserve or deduct inventory.

## Take stock with a kit sign-out

1. Check the physical kit contents and quantities as usual.
2. Under **Taking anything from stock now?**, leave items already in the kit unchecked. Every stock-linked item starts unchecked.
3. Select only items you are physically collecting from warehouse stock for this handover. Choose an available source bin in the equipment warehouse and enter the actual quantity taken. It cannot exceed the present quantity checked in the kit. Use the stock's measurement unit without automatic unit conversions.
4. Have the collector sign. Confirm sign-out, review the selected bins and amounts, then choose **Confirm sign-out & stock taken**.

Only the selected amounts are deducted, with the collector, rig, source bin and loan recorded in Stock history. The equipment loan and handover show the same stock-take record. Signing out a kit without selected stock takes leaves stock unchanged.

Items collected separately use the usual Take request. Do not select them again during kit sign-out if they have already been issued. Returning a kit records the equipment return and condition; it does not automatically credit its checklist contents into warehouse stock. Use the normal stock Return process for items physically returned into inventory.

If a shortage cancels stock collection, deductions from that attempt are restored and the kit remains available. Adjust the source or quantity and try again. If the result is uncertain, keep the confirmation open and choose **Retry sign-out** to reuse the original selection without another deduction.

Earlier recorded stock movements and any saved source snapshots are retained. They do not cause new deductions when the kit definition is edited or signed out again.

## Duplicate an equipment record

Open the equipment and choose **Duplicate equipment**. The new draft increments the visible Kit ID and name, preserving numeric padding where present. For example, PKRTUK01 / Packer kit 01 becomes PKRTUK02 / Packer kit 02. Names or IDs without a trailing number receive a 2 suffix. Occupied IDs and names, including archived ones, are skipped. Legion category prefixes stay unchanged; the app stops if that category has no remaining two-digit asset numbers.

Review the generated serial in Serial no., then choose **Create duplicate equipment**. Generate creates an internal SIS reference, not a manufacturer VIN. Type, make/model, home warehouse, nicknames and checklist definitions carry over. Review the copied identifier and the next suggested Legion ID. Numbered Legion IDs increment with the draft, preserving leading zeroes and skipping occupied IDs. For an LGN Kit ID without a separate Legion number, the new Legion ID follows the new Kit ID. Upload the new unit’s photos and enter its own location, registration and service details as needed. Loans, signatures, allocations, rig-account relationships, previous missing-content records and historical stock issues are not copied.

A preview does not save anything. Saving creates a separate internal record and QR destination and leaves the source untouched. It does not deduct stock. If another user takes the suggested Kit ID before saving, change the Kit ID or reopen Duplicate equipment to get the next available suggestion.

### Sort record tables

On desktop, click an arrow-marked Equipment Register or Handover Log column to
sort and click it again to reverse direction. The full matching result is sorted
before pagination. Action controls and calculated loan-tracker fields are not
sortable; they do not misleadingly sort just the visible page. Existing filter
and sort controls remain available.

### Equipment tables in rig accounts

The rig's **Equipment** tab shows allocated assets and loan history in compact
desktop tables. Search allocated equipment by name, Kit ID or serial number;
search loans by equipment, Kit ID or holder. Click an arrow-marked heading to
sort ascending/descending, or use **Sort** on any device. Allocation tenure,
serial numbers, loan status and dates remain visible. **View equipment** opens
the same equipment record. Phone views remain stacked; sorting never changes
an allocation, a loan or its historical details.


### Allocation versus current holder

Permanent allocation records the responsible rig, state or group. Otherwise available, permanently assigned equipment shows **Allocated**, rather than Available. The Available filter excludes it; use Allocated to find it. Current holder comes from the active loan, independently of allocation. A temporary sign-out shows **Signed out**, or **Overdue** once its due date/time has passed, without changing permanent allocation. After return, permanently assigned equipment shows Allocated again. Maintenance, inspection and inactive conditions remain visible when there is no active loan. Explicit sign-out of allocated equipment continues to use the existing authorised checkout workflow; it does not transfer ownership.


### Automatic tracking and registry activity

Registering equipment, changing registry details, or allocating/transferring/clearing an allocation now automatically makes the equipment visible in the loan tracker and adds a linked, numbered activity in the handover log. Latest Record no. opens the exact transaction, with its user, time and changed values. Registry actions are labelled Registered, Registry updated, Allocated, Allocation transferred or Allocation cleared; they do not claim that a collector signed or that a physical handover occurred. Native sign-outs and returns retain their existing signed handover records. Registry events and the equipment change are saved together, so failed changes do not appear as completed activity. Existing history is retained; activity for old unlogged changes is not invented.


### Historical transaction recovery

An authorised maintenance backfill can recover earlier registration, registry/photo edits and allocation changes from saved evidence. It requires a verified full database backup before applying. Recovered entries keep their original event date, recorded user and source reference, and are marked as historical recovery in Notes. Their record numbers are assigned during recovery: sort by **Event time** to see chronological history. Current equipment names and home bases may be shown when original values were not retained; the entry states this limitation. No collector signature, condition check, missing value or physical movement is invented. Existing sign-out/return records and allocation ownership stay intact. Repeating the recovery does not add duplicate entries.


### Reading long handover entries

Desktop table cells show up to two lines so lengthy history notes do not stretch the row. Select the note, Record no. or **View record** arrow to open the complete entry. Full notes and evidence are retained. Mobile expanded details continue to show the complete text.


### Generate a Kit ID

Choose a code type and up to two attributes, then **Generate Kit ID**. For example, a 3 × 3 m gazebo uses `EQ-GAZ-3X3-001`. Each combination has its own sequence from 001 to 999. From name suggests a recognised type. For Legion assets use the confirmed Legion ID as the Kit ID, for example `LGN157` for V57. Administrators can add three-letter types and type-specific attributes under **Settings → Identification**. New codes are limited to 24 characters. Existing records retain their previous IDs until explicitly edited.


### Small asset labels

**Print equipment label** opens a size chooser: wide 100 × 30 mm, asset 38 × 19 mm, or asset 50 × 32 mm. Asset labels contain the Kit ID in larger text, equipment name, serial number, home base, registration when present, and a plain QR. Choose the larger label for long details; the app asks for a larger size rather than cutting off required text. Print at 100% / actual size and test one label with your scanner/printer. The same asset layouts are available for equipment-only batches inside **Bins & QR labels**. Existing mixed shipping batches keep their current dimensions and cutting guides.

### Allocation and unchecked admin sign-out

An allocation records ownership, not a signed handover. After a permanent or temporary rig allocation, the app offers to record custody. Use **Sign out with collector** for the normal checked, signed workflow. Only an Administrator can use **Quick admin sign-out** against the allocated rig. It requires a reason and explicit confirmation, fixes the destination rig, uses the temporary end date when supplied and otherwise sets an indefinite return period, and records no collector signature and no inspection. Condition and missing contents are **To be determined**. Stock-linked contents are not issued by this shortcut. The original allocation remains unchanged. An existing active loan, inactive equipment or an unavailable rig must be resolved first. If saving is interrupted, retry the same submission; it reuses the loan and log rather than creating another.

Normal sign-out also offers **Indefinite** alongside day-based return suggestions. Its checklist and signature are still required. An indefinite loan stays **Signed out**, without becoming overdue; confirm a normal inspected return to close it.

The equipment's handover section is a compact table. Hover or keyboard-focus its record number for a desktop preview; click or tap to read the complete handover record. Historical and unchecked entries retain their source and verification information.


### Convert an item between inventory modules

Administrators can choose **Convert to tool / equipment** from product details or **Convert to equipment / stock** from Edit tool. For direct Stock ↔ Tool conversions, choose a new or existing destination item. The app deducts the selected quantity at the source, credits it at the destination and links both movement histories. Select a source warehouse/bin or rig, a whole quantity (maximum 50), and a destination. When converting to equipment, every selected unit becomes a separate equipment record with its own Kit ID and generated serial number. New equipment starts **Needs inspection**; conversion does not claim that it was inspected or signed out. For established Legion asset categories, enter a confirmed first Kit ID; category numbering cannot overflow.

From equipment details, **Convert to stock / tool** lets you create a new catalogue entry or choose an existing one. Choose a warehouse/bin for on-hand quantity, or a rig for that rig's consumable/tool holding. Rig quantities do not also increase warehouse stock. Return any active equipment loan first. Enter a reason, review the source/destination/identities and confirm. No conversion takes place during preview. Reserved quantities cannot be converted.

**Classification history** links each converted record to its original source and prior conversions. Original records and handover signatures stay intact. Converted source equipment is archived so it cannot also be issued; stock/tool catalogue definitions remain for their remaining inventory. History previews show the source up to the conversion date. A lost save response is checked against saved conversion history, and retrying the same submission does not convert again.

Conversions use MongoDB transactions: production Atlas supports these; a local MongoDB instance must be a replica set. The app refuses conversion on a standalone database rather than risking a partial inventory update. No balances change when a transaction fails.

Conversions stay within the selected warehouse/state. Complete the normal dispatch/receive transfer before converting an item in another warehouse. Save pending equipment/tool edits before converting. The review shows the source currently recorded by the server and the available quantity before and after conversion.

## Two labels across

For RT3819-2.5MP rolls choose **38 × 19 mm → Two across** in equipment or bulk printing. Measure the gap between the inner edges of the two stickers. Enter it in millimetres. The default of zero assumes touching labels. Set the printer width to 76 mm plus the gap and height to 19 mm. Use actual size, zero margins and no headers or footers. Calibrate the printer for the gap between rows and test one row first.

For an odd quantity, **Repeat last label** fills the right slot with an extra copy of the same asset. Choose **Leave blank** for the exact quantity. Select **Single** for one-across rolls.


The serial number sits at the bottom of the text column. Choose a horizontal gap preset or enter your own measurement. After previewing, the four most recent gaps are saved on this device for individual and bulk labels.

### Maintain identifiers and types

Choose **Edit equipment** beside the print and duplicate actions. When adding or editing, type part of an identifier to reuse a suggestion. Check that the identifier belongs to the new asset before saving.

In admin settings, open **Equipment choices → Reassign or delete choices**. Choose an equipment type or identifier. Check the active count across all warehouses and up to five examples. Choose an existing replacement type or enter a replacement identifier and confirm reassignment. Once no active records use the old choice, confirm deletion. Archived records retain their original details.

### Check printer alignment

Select 38 × 19 mm or 50 × 32 mm and choose **Print alignment test**. Use the actual paper size at 100% scale with printer margins off. The printed frame should sit 2 mm inside each label. For two across, set paper width to 76 mm plus the measured gap. If only the right frame is off, check the gap. If both frames shift together, adjust the printer offset.

### Convert several units

Enter the first Kit ID and name with a padded number, for example **PGAZ3X3M01** and **Portable 3X3m Gazebo Kit 01**. Check the numbered items and generated internal serials in the preview before confirming. Use a manufacturer serial where required.

### Quick sign-out from a rig account

Open **Rig accounts → Equipment → Allocated equipment**. Administrators can choose **Quick sign-out to allocated rig** on the asset row or mobile card. After saving a permanent or temporary rig allocation, you can also choose **Quick admin sign-out** in the confirmation panel. Check the Kit ID and rig, enter the reason and confirm. The loan requires no collector signature and records the condition as unchecked. Use standard sign-out for a signed handover. A temporary loan falls due at the end of the allocation date in the rig’s time zone. Update expired allocations first. Active loans and unavailable assets are excluded.

### Compare kits before collection

Open **Edit equipment → Kit contents**. Add or edit one accessory and choose how it appears in the register.

- **Checklist only** keeps routine items off the register.
- **Present** shows the accessory icon in green.
- **Unchecked** means the item has not been verified. It does not count as missing.
- **Missing from kit** records a known shortage. Enter the missing quantity and a note.

Save the equipment. The **Accessories** row shows highlighted items as icons, even on collapsed mobile cards. Hover, focus with Tab or tap an icon to see its name, recorded SKU or code when available, status and quantity. A question mark means unchecked and an alert means missing. Search by content name to find matching kits, then check the icon before choosing one. A search for a hammer can also match an unchecked or missing hammer. Duplicated kits start with highlighted items unchecked.

For example, use one equipment record per gazebo. Add “Standard bag” or “Polyester wheeled bag” and highlight the actual bag as present. Mark “Rubber hammer” and “Ground stakes” separately. Keep them unchecked until someone verifies them. Register highlights do not replace checks at sign-out or return.

## Focus the handover log

Open **Equipment → Equipment Handover Log → Filter & sort**. Choose **Hide registry updates** to skip routine edits while keeping allocations, collections and returns. Choose one action to see only that type or **All actions** to clear it. Filters apply across pages. Hiding a record preserves the log.

In **Rig accounts → Equipment**, select **Not signed out** to review allocated assets without an active loan. The loan total includes equipment borrowed by this rig regardless of ownership. Select **Include returned equipment** to see previous loans.

**Next due** shows the earlier tracked service or registration date. Hover or tap an icon in **Accessories** to identify the item.
