# App version and updates

## Find your version

The app version appears on the login screen, desktop sidebar, and More footer. More also shows the UTC build timestamp.

A label such as v1.0.0 with a short revision identifies the frontend build. Modified means the build included uncommitted source changes. Unidentified build means Git metadata was not available or supplied at build time.

## Before reporting a difference

1. Record the version and build revision.
2. Refresh the app and confirm you are on the expected deployment.
3. Compare the guide with the available screen controls.
4. Ask the administrator whether the deployed frontend and backend include the feature.

## Coverage and change management

The locator, equipment storage notes, stock setup and workspace guides were updated on 6 December 2026. Other task guides retain their earlier review scope. Source review is not proof of live deployment, physical-device acceptance, or a working Zoho account.

Documentation changes belong in version control alongside the app. Update affected task guides whenever a screen, permission, status, or integration boundary changes.

The initial help-centre release covers access, stock requests, approvals, shortage purchases, receiving, warehouse maps, equipment loans, trips, and troubleshooting.

## December documentation update

- Separate Warehouse and Yard & containers views, searchable location selector and inside-container IDs.
- Editable rack/container storage and padded bay codes.
- Accounts, rig views, appearance and optional feature settings.
- Internal starting-stock guidance and current equipment storage labels.

Local build checks do not publish the guide or update the deployed app. Link the help centre only after its staff access gate and production URL have been verified.

## Build versions and release notes

Open **More > What's new**, or select the version in the sidebar/More footer.
The page shows the installed release version, build ID, source revision when
available, build time and a versioned history of changes.

Every web deployment built through `npm run build:web` receives a unique embedded
build identifier. The export writes matching `release.json` metadata. Running web
apps check this metadata when returning to the app and periodically while visible.
When a different build is deployed, a notice offers **Reload app**; it does not
force a reload or discard unsaved forms. Offline sessions keep working with their
installed build.

The human-readable release version is maintained in `frontend/package.json` and
its lockfile; curated release notes live in
`frontend/src/config/release-history.json`. Build identifiers increment
independently on each export, including rebuilds of the same commit. Notes should
be reviewed for the release rather than copied automatically from private commits.
Native development builds use the configured release version and available source
revision. This web update check is not an App Store/Play Store binary updater.

## Release 1.2.0 — 11 December 2026

- Quantity-based equipment contents and counted handover checks.
- Optional registration/service records and generated internal serial references.
- Wider desktop equipment form, explicit bin-drawer exit, and layout undo/redo.
- Rig identifier history and updated role guidance on Start here.

Every app change must include a plain-language entry in **What's new** and update
affected task guides. The release check validates the current package version and
notes; pull-request checks require release-note changes alongside app changes.
These notes describe the source release. Check the installed version before using
them as evidence that production has been updated.

## Release 1.2.1 — 11 December 2026

- Notifications open their specific source record, independently of marking read.
- Equipment location search and direct administrator editing from the register.
- Generated serial previews and known missing kit quantities with explanatory notes.

These changes require both the backend and frontend release. Local verification
does not confirm that the production app has been updated.

Maintenance entries may describe internal module cleanup without changing the user
workflow. The maintenance cleanup preserves existing accounts, stock, equipment,
rig IDs, warehouse locations and history. Print previews retain a return link to
the app; no records are cleared as part of a code cleanup.

## 1.9.0 — Order planning and pick lists

Draft / Preparing orders keep inventory unchanged, Townsville has its own inventory warehouse and is available as an order source or destination, and compact review confirms order details before saving. Personal common pick worksheets can be saved and printed from the stock request form or More. Warehouse editing controls remain visible and date-only inputs use a calendar with DD-Mon-YYYY display.

## 1.9.1 — Product deletion and empty allocations

Administrators confirm product deletion before it leaves the active catalogue. Transfers which empty a source allocation offer to archive that product allocation, with a recorded reason, while retaining the physical bin. Keeping the allocation makes no change.

## 1.10.0 — Rig tools and printable requests

Rig packing lists now support categories, measurements, specifications and custom details, with a visible Back option in Manage rig. Printable stock requests are in More's Warehouse tools and include warehouse-wide approved-take suggestions, customizable blank rows, requester details and signature space. Shared controls use more compact spacing.

## 1.11.0 — Multi-item rig entry

Pickup allocation and new tool / contents entry now build reviewable lists. Add several items, edit or remove rows, then confirm once. Each row retains its quantities and details. Partial saves show per-item outcomes, and retrying the original list does not duplicate successful entries. Pickup reservations keep stock on hand until collection.

## v1.12.0 — Calendar and supplier order items

Desktop web date fields use a compact anchored popover. Equipment kit checklists can copy stock products with their SKU references, without changing stock. Orders have a separate supplier item list with optional quantity and notes; these goods stay off warehouse manifests and stock allocation.

## v1.12.2 — Stock collected at sign-out

Kit creation and registry editing no longer deduct stock. Sign-out offers an optional, initially unchecked stock selection with source bins and actual quantities. Confirmed stock takes appear against the loan, handover and stock history. Separately collected items use the usual Take request. Kit return does not automatically restock contents.

## v1.13.0 — Manual order product lines

Add products outside the stock catalogue directly to an order. Enter a name, optional SKU, quantity, unit and note, and choose whether each line prints on the manifest. Manual lines do not change stock or create catalogue products.

## v1.14.0 — Quick status and portrait request forms

Open order status controls from the list or the top of an order. Printable Take / Return forms use A4 portrait, combined Rig / Department details, boxed fields and clearer request-type headings. Drag or use Up/Down to arrange the saved print sequence.

## v1.15.0 — Duplicate equipment

Duplicate equipment into a reviewable draft with an incremented Kit ID/name and a fresh generated serial. Shared definitions copy across while unit-specific identities, photos, assignments, loans and history remain separate. Saving never deducts stock.

## 1.16.0 — Rig tool inventory

Rig accounts includes a Tools tab with stock-linked allocation, partial returns, warehouse availability, rig holdings, total quantities and movement history. Review each physical handover before confirming. Existing free-text contents are preserved without changing stock.

## 1.17.0 — Independent Tool inventory

The main Tool tab contains a separate catalogue, warehouse tool balances, minimum levels, rig allocation/return and history. Tool movements do not read or modify product Stock.

## 1.18.0 — Tool naming and current rig consumable

Tool is singular in main navigation and rig accounts. Rig consumable allocations now record current possession with immediate warehouse deduction. Previously issued quantities can be recorded as opening rig balances without a second deduction, and use/returns update the remaining balance with history. Existing pickup records are preserved separately.

## 1.19.0 — Packing-list catalogue and existing rig tool quantities

Tool includes reusable Sonic packing-list definitions and equipment types, with category/alias search and catalogue-only import. Record with rig supports quantities already carried without a warehouse deduction; returns restore warehouse tool quantities. Source suggestions are not confirmed stock, and no individual equipment assets or serial numbers are invented.

## 1.20.0 — Direct rig tool quantity entry

Rig accounts → Tool has a direct Add tool action for items already carried or allocated from warehouse inventory. Select a catalogue entry, enter the quantity, review the resulting balance and confirm. Existing quantities are more prominent and can receive an additional quantity directly.

## 1.21.0 — Compact tool inventory and table sorting

Tool inventory and rig Tool have compact desktop tables and inline actions.
Tool availability filters and sort controls are available through **Filter & sort**.
Sortable headers show the current direction. Stock, Order, Equipment Register,
Handover Log and stock count also support column sorting. Server-paged lists
sort before selecting the page. Action and calculated loan-tracker fields do not
sort. Admin reason-note suggestions remember successful entries per device/account.

## 1.22.0 — Compact rig equipment and consumable tables

Allocated equipment, equipment loan history and current consumable balances
in rig accounts now match the compact Tool table on desktop, with fixed headers,
search and sorting. Phones retain stacked entries and sort controls. Equipment
links, quantity review, allocation/return permissions and history are unchanged.

## 1.23.0 — Compact rig account directory

Rig accounts now match the compact Tool table on desktop, with fixed sortable
headers, nickname chips, search and home-state/classification filters. Phones keep
tappable cards and sort controls. Existing rig permissions, administrator creation
and Material usage are retained.

## 1.23.1 — Rig storage across warehouse locations

Rig storage can use any active, clear rack, yard, container or storeroom location
in the selected warehouse. The SEC1/Operations-only restriction is removed from
the picker and server validation. Permissions, warehouse boundaries, occupancy
checks, review/confirmation and movement history remain enforced.

## 1.24.0 — Reviewed multi-tool rig movements

Rig Tool supports selecting multiple catalogue entries (or all matching), entering
quantities in a compact list/table and confirming one review. Per-row sources,
notes, unit totals and saved/failed results remain explicit. Retries reuse the
same movement references. The R17 definitions-only importer includes conservative
duplicate matching and a verified private pre-import backup; it never imports
handwritten quantities or infers rig/vehicle allocations.

## 1.24.1 — More responsive Tool inventory browsing

Tool inventory uses bounded 30-entry pages, cached search preparation and a
separate result component so typing and opening controls do not rebuild every
catalogue row. Search/filter/sort remain catalogue-wide and reset the page before
rendering matching results. Natural-text sorting reuses its comparator. Existing
quantity workflows, IDs and access controls are unchanged.

## 1.25.0 — Tool holdings breakdown and printing

Tool inventory's Total owned opens a lazy holdings breakdown on hover/focus/click
(or tap), with warehouse and rig quantities. Reports respect warehouse/rig access,
retain restricted/unlinked totals and offer print/PDF controls with a Back link.
No quantities or allocations change when viewing or printing.


### Editable tool details (1.25.1)

In Tool inventory, select Edit to change the tool code, unit, category or minimum available quantity, then Save. Code and unit are required; codes must be unique. The minimum cannot be negative. Changing the unit updates its label only: it does not convert quantities. Existing warehouse balances, rig allocations and historical movement snapshots remain unchanged.


### Loading and save feedback (1.25.2)

Tool and product saves and equipment creation finish their saving state after the server confirms the write; lists refresh in the background. Quick screen revisits reuse recent data for up to 15 seconds. Use Refresh for an immediate read. Shared loaders are compact and announce loading to assistive technology. Sheets respect your device reduced-motion preference.


### Compact rig balances and Settings (1.25.5)

Settings has separate sections. In a rig’s consumable view, **Already on the rig → Add multiple items** records existing balances without deducting warehouse stock again. Search and select products, enter quantities and a shared note, review and confirm. If a row fails, retry the same list; saved rows are skipped. Close retains an unfinished list while the rig view remains mounted; it is not persisted after leaving that view. Rig tool and consumable movement history can be expanded when needed.


### Shared storage bins (1.25.6)

An administrator can enable Allow multiple storage in Edit bin details, provide a reason and save. Only selected bins permit multiple storage records. Use Manage storage to view and move each labelled record independently. Stock, equipment and incoming transfers remain protected. Move extra records out before returning a bin to single storage.
