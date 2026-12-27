# SIS Companion

Expo Router and React Native Web frontend with a FastAPI and MongoDB backend. The frontend runs as a PWA-capable web app; the backend can run as a standalone container without Emergent runtime services.

## Run locally

1. Copy `.env.example` to `.env` and replace the JWT and Fernet keys. The example enables demo data and demo logins for local development only.
2. Start Docker Desktop.
3. Run `docker compose up --build` from the repository root.
4. Open `http://localhost:8081`.

The API is available at `http://localhost:8000`. Local demo accounts are created only when `APP_ENV=development` and `SEED_DEMO_DATA=true`.

## Stock requests and purchase shortages

Drillers submit take or return requests. Managers review requests within their assigned warehouse; administrators can review across warehouses.

### Normal request

1. Select the warehouse, driller, rig, products, requested bins, and quantities.
2. Submit the request. Its status starts as **Pending**.
3. A manager or administrator reviews and approves or rejects it.
4. Approval checks the selected bins and issues the complete request. Normal approval retains the existing stock-adjustment behaviour for the configured Zoho mode.

### When stock is insufficient

1. Submit the full quantity needed. The form warns when the selected bin is short rather than blocking submission. Products without a stock location require a requested receiving bin.
2. Open the request detail and review **Stock shortage**. SIS combines demand for each product and checks available stock across the selected warehouse, including other bins.
3. A manager or administrator selects **Request purchase** for the missing quantity.
4. SIS creates an internal purchase draft with reference `PUR-<stock request number>`, changes the request to **Awaiting purchase**, records the action in history, and creates an in-app notification for the requester.
5. An authorised person creates, approves, and sends the actual PO in Zoho outside SIS.
6. Enter its number or reference in **Zoho PO reference** and select **Link Zoho PO**. The existing read-only lookup checks product quantities. Demo and cancelled orders cannot be linked.
7. Receive the delivery through **Purchase order** (or **Receive stock** in internal mode), putting stock into the requested bins.
8. Return to the original request and approve it after replenishment. Requests awaiting purchase require a linked Zoho PO and sufficient stock in their selected bins.

Example: **10 requested − 6 available across the warehouse = 4 to purchase**. If enough stock exists in another bin, arrange that stock in the requested bins instead of purchasing more.

Use the **Awaiting purchase** filter in the request list to monitor outstanding purchases.

### Current implementation limits

- **The purchase draft is an internal SIS record, not a PO created or sent in Zoho.** Direct creation needs additional Zoho write access and supplier/pricing selection.
- Draft quantities capture availability at review time. They do not reserve stock or automatically recalculate an existing draft.
- The original request is fulfilled in full after replenishment; partial issues are not implemented by this flow.
- PO linking checks product quantities, not supplier approval, prices, or quantities allocated to other requests.
- Purchase-order receiving updates local SIS stock and history without changing Zoho stock or the Zoho PO. Normal request approval retains its existing Zoho adjustment behaviour.
- Receiving does not automatically approve the original request. Warehouse staff perform the final review.

### API reference

All routes require authentication. Purchase actions require manager or administrator access and enforce warehouse permissions.

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/requests` | Submit a take or return request, including quantities above available stock. |
| GET | `/api/requests/{id}` | Read a request and its current warehouse shortage. |
| POST | `/api/requests/{id}/purchase` | Prepare the shortage-only purchase draft. |
| POST | `/api/requests/{id}/purchase/link` | Link a Zoho PO with a body such as `{"reference":"PO-10452"}`. |
| POST | `/api/requests/{id}/approve` | Fulfil the full request after stock checks. |
| GET | `/api/requests?status=awaiting_purchase` | List purchases within the caller's request access scope. |

## Verification

The frontend Docker build uses Node.js 22 and the backend uses Python 3.12. With frontend dependencies installed, run from the repository root:

```sh
node frontend/node_modules/typescript/bin/tsc --noEmit -p frontend/tsconfig.json
node frontend/test/test-api-base.cjs
node frontend/test/test-bin-label.cjs
node frontend/test/test-warehouse-map.cjs
PYTHONPATH=backend python3 -m unittest discover -s backend/tests -p test_purchase_shortage.py -v
```

The shortage tests cover calculations across bins, repeated products, zero stock, duplicate purchase actions, invalid states, and competing updates. These isolated tests use database stubs; they do not verify live MongoDB or Zoho behaviour.

To build the browser app:

```sh
cd frontend
npx expo export --platform web
```

Device layouts, camera access, and live integration behaviour need separate acceptance checks.

## Local operation notes

Stop the Compose instance from the same checkout:

```sh
docker compose down
```

This preserves database and upload volumes. Closing the browser does not stop containers.

For a phone on the same network, use the computer's LAN address rather than `localhost`. Set `EXPO_PUBLIC_BACKEND_URL` to that computer's API origin and include the exact frontend origin in `CORS_ORIGINS`, then rebuild. Frontend environment variables are embedded at build time. Browser camera features may require HTTPS.

## Deploy

Use the backend and frontend Dockerfiles with a managed MongoDB database and S3-compatible private object storage. Production must use a separate database, unique secrets, explicit CORS origins and a first-admin bootstrap. Follow [the self-hosting guide](documentation/13-self-hosting.md) for environment variables, Google sign-in setup, deployment, and cutover requirements.

Zoho integration remains in mock mode unless an administrator explicitly configures and connects it. Do not point a new deployment at production Zoho or copy real stock data while preparing infrastructure.

## Documentation

The production engineering documents and roadmap are in [`documentation/`](documentation/README.md).


## Release version and deployment identity

The frontend package version in `frontend/package.json` is the release version. Expo's dynamic configuration reads that same value, so the web and native configuration use one version source.

The app displays its version on **More**, the **login screen**, and the **desktop sidebar**. For example, `v1.0.0 · a1b2c3d` identifies both the release and source revision. `modified` means the exported working tree included uncommitted changes; `unidentified build` means no revision was supplied or available. The More footer also shows the UTC build timestamp embedded during export.

### Build metadata

- Local Expo builds read the current Git revision and working-tree state.
- Vercel builds use `VERCEL_GIT_COMMIT_SHA` when available.
- Docker builds need `BUILD_COMMIT` and `BUILD_DIRTY` passed through Compose because the frontend build context does not contain Git metadata:

  ```sh
  export BUILD_COMMIT="$(git rev-parse HEAD)"
  export BUILD_DIRTY=false
  if [ -n "$(git status --porcelain)" ]; then export BUILD_DIRTY=true; fi
  docker compose up --build
  ```

The label describes the **frontend artifact being viewed**, not the separately deployed backend. Existing hosted exports will show the label only after they are rebuilt and deployed. Building locally does not update a hosted deployment.

### Change the release version

From the frontend directory, use semantic versioning:

```sh
npm version patch --no-git-tag-version
```

Use `patch` for fixes, `minor` for compatible features, or `major` for breaking changes. This updates `package.json` and its npm lockfile. Review and commit the release changes before building a clean deployment. The Git revision distinguishes multiple builds of the same release number.

Validate metadata generation with:

```sh
node frontend/test/test-release.cjs
```


## Staff help centre

User-facing guides live in [`guide/`](guide/README.md), separate from the engineering specifications. Build the static site with `python3 guide/build.py`. It includes task guides, search, workflow diagrams, mobile navigation, and printable pages.

The intended hostname is `doc.siscompanion.com.au`. This is a deployment target, not a claim that DNS or hosting is live. Protect every documentation route and static asset with a staff identity gate before publishing. See the [hosting checklist](guide/HOSTING.md).

After the host is ready, set `EXPO_PUBLIC_DOCUMENTATION_URL=https://doc.siscompanion.com.au` in the frontend build environment and rebuild. **More → Help centre** opens the same guide site from web or native mobile. It does not send an SIS session token through the URL.


## User and rig accounts

Open **More → My account** to view your email, role, active status, home warehouse, assigned rig, base area, and senior drilling manager. Users can update their own name and upload/change/remove their profile photo. Profile photos use the existing configured storage service; removing a profile photo unlinks it and does not purge the stored file.

**My account → Update password** requires the current password and a new password of at least 12 characters (maximum 72 UTF-8 bytes). A successful change revokes previous sessions and keeps the changing session signed in with a replacement token. Password-only changes do not affect the user's role or rig. Google-only accounts without a password must contact an administrator rather than using this form to bypass current-password verification.

### Role and warehouse permissions

| Role | Operational scope | System administration |
| --- | --- | --- |
| Driller | Own profile and explicitly assigned rig account. Existing individual request/trip detail permissions remain enforced. | No. |
| Warehouse manager | Operational actions in the assigned QLD or NSW warehouse. | No. |
| Senior drilling manager | Operational manager permissions in the assigned QLD or NSW warehouse; may supervise rigs there. | No. |
| General manager | Operational manager permissions across both warehouses. | No user/role administration or Zoho configuration access. |
| Administrator | All warehouses, role and crew assignments, integration configuration. | Yes. |

Senior drilling manager is one role with a mandatory regional warehouse assignment, not two duplicated role types. Account roles and rig assignments are administrator-controlled, never editable through self-service profile updates.

### Configure rigs and crew

1. Create the required senior drilling manager account in **Users & roles**, selecting QLD or NSW.
2. Open **More → Rig accounts**, select an existing rig, then **Manage rig details**. Set its warehouse, base area, and active senior drilling manager in the same warehouse.
3. Open **Users & roles → Manage account** to assign each user to a matching warehouse and rig. Access changes invalidate that user's previous sessions; they must sign in again.
4. The rig account shows crew, current/upcoming and recent trips, equipment loans, stock request summaries, stock movements, and rig-account audit activity.

Legacy rigs are not assigned regions by guessing from rig numbers or historical stock. Administrators or the general manager first configure unassigned rigs. Regional managers can manage rigs already in their warehouse. Administrators can use **Transfer home warehouse** in **Manage rig**. The transfer keeps historical warehouse records, clears the rig’s leadership assignments and records the reason in rig history.

### Operations pallet allocations

Warehouse staff can allocate a labelled pallet to an active **SEC1** Operations bin in the rig's own warehouse. Pallet references are unique within each warehouse. Staff can move a pallet between valid Operations bins, release it, or store it again. Released records remain visible for history.

These are physical allocation records with a contents description. They do not automatically deduct, reserve, transfer, or otherwise change stock quantities in SIS or Zoho. A pallet is not automatically a product stock row. The current screen does not transfer an existing pallet reference between rigs.

### Scope and verification

Rig dashboards use the rig number **and warehouse** to match existing requests, trips, loans, and movements. They show up to 100 records per activity category, 200 pallet records, and explicitly assigned crew. Equipment signatures are excluded from the rig summary. Existing detail screens retain their own access checks, so a driller sees links to their own request/trip details only.

Account API tests use an isolated stub database and cover password changes, token versions, profile-photo ownership, privilege escalation, regional rig access, supervisor validation, pallet restrictions, and warehouse-filtered summaries. They do not constitute live database, storage, or device verification.

```sh
PYTHONPATH=backend python3 -m unittest discover -s backend/tests -p test_account_api.py -v
```

Install the backend application dependencies plus `httpx` for these FastAPI TestClient tests. No live database or Zoho credentials are needed.


### Account editor and Administrator 2

The account view separates fields with additional spacing and uses a status chip. Administrators can open **Edit account details** to update their warehouse and rig, while profile name and photo remain editable through **Save profile**. Email and member-since are read-only. Shared rig base-area and supervisor details are edited through **View / edit rig details**. Ordinary users cannot elevate their own role or change privileged assignments.

**Administrator 2** (`administrator_2`) has operational access across both warehouses, but cannot manage users, grant roles, or configure Zoho. It is intentionally different from Administrator. An Administrator can create or assign this role in **Users & roles**.

Administrator access changes return a replacement token for the current session when editing the current account. Another administrator must downgrade or deactivate your own administrator account. Administrators can explicitly set other accounts Active or Inactive through **Manage account**, with access changes invalidating that user's existing sessions.

## Mobile account, rig and warehouse access

The iOS and Android app uses the same account, rig, pallet and warehouse APIs as the web app. Home provides **My account**, **Rig accounts** and **Warehouse map** shortcuts; these destinations also remain in **More**. Staff have an **Order** tab on supported iOS native tabs as well as the existing Android/web tabs. Drillers reach their own stock requests and assigned rig through the same permission checks.

- **My account:** edit your name, choose or take a profile photo, view role/status/warehouse, open your assigned rig and update your password. Select **Save profile** after changing the name or picture. Email and member-since remain read-only; access changes require an administrator.
- **Rig accounts:** view crew, base area, senior drilling manager, Operations pallets, current/upcoming trips, equipment loans, stock requests and history. Warehouse staff can manage permitted rig/pallet records. **View rack location** opens the warehouse map at the pallet bin.
- **Warehouse map:** search stock/equipment, select a location and open the detailed rack view with its location radar. Swipe the rack horizontally to inspect other bays. Safe-area padding keeps the last controls above the phone home indicator.

For Expo Go, start the API first, then run `npx expo start --go` from `frontend/` using Expo Go for SDK 58. Set `EXPO_PUBLIC_BACKEND_URL` in `frontend/.env.local` to an API URL the phone can reach (your Mac's LAN address with port 8000 on the same Wi-Fi, or the deployed HTTPS API). `localhost` on a phone points to the phone. Restart Metro after changing environment values. Existing production/native installations require an updated build or configured compatible update; editing this checkout does not publish an App Store release.

Camera/photo permissions, keyboard behaviour and gestures require acceptance testing on a real phone. Native permission-description changes apply to a new standalone build; Expo Go controls its own permission prompts.

## Internal inventory and Microsoft Lists export

`INVENTORY_PROVIDER=internal` is now the default. MongoDB remains the app's database and is authoritative for product metadata, stock by bin, movements, equipment, signed loans and rig allocations. For a small hosted trial, keep the existing MongoDB Atlas database; local Docker uses its persistent `mongo-data` volume. Do not delete that volume to restart the app. Photo storage continues to use the configured local volume or private S3/R2 bucket.

Internal mode does not contact Zoho: inventory adjustments return an internal movement reference; OAuth, sync/import and integration routes are blocked. Existing live credentials are retained but unused. Actual Zoho purchase orders are unavailable, rather than replaced with demo POs. Shortage drafts can still be recorded internally; arrange purchasing outside SIS, receive the goods into the requested bins, then approve the original request. This is not a supplier-facing purchase order system.

### Maintain stock

1. Open **Stock > Add product**, enter a unique SKU, name, description, unit and reorder level, then create the product.
2. Choose the warehouse and active bin. Enter the total quantity physically in that bin and a reason, then select **Update bin stock**. This records a quantity correction, not an incoming delivery.
3. Open any existing product and select **Edit product / bin stock** to edit its catalogue details or correct a selected bin's quantity. SKU remains stable.
4. For deliveries, use **More > Receive stock**. Each line retains its receiving bin. For stock issues/returns, retain the normal request/approval workflow.
5. **View bin on map**, product location buttons and warehouse search all use the same saved bin IDs and quantities. Use existing transfer operations when stock physically moves between bins rather than changing only a label.

Only operational staff can maintain stock. Regional managers are restricted to their assigned warehouse. Quantity corrections compare the quantity reviewed with the current stored value; a stale submission returns a conflict instead of overwriting a newer change. Corrections record movements and an audit reason. Multi-record workflows retain the existing application's audit/compensation design; this change does not introduce MongoDB transactions.

### Export Excel

Open **More > Export Excel workbook** (also available from Stock), select the warehouse scope, then **Export .xlsx**. Desktop/web downloads a file; iOS/Android opens the native share sheet so you can save it to Files/OneDrive. Native sharing requires the updated dependencies; restart Expo after installing them. Only operational staff can export; regional scope is enforced on the server.

The workbook contains named tables on separate sheets:

- **SIS Equipment Register:** the 12 columns from your Microsoft Lists registry CSV, including Legion ID, equipment lifecycle status, location, registration and service date.
- **SIS Equipment Loan Tracker:** one current row per active equipment unit, current holder/rig, due date, status and last person handed the kit.
- **SIS Equipment Handover Log:** separate sign-out and return events, stable event/loan IDs, condition, notes, photo references and whether the collector signed.
- **Stock**, **Product** and **Stock Movement:** catalogue, saved quantities/locations and change history.

Equipment Register headings match the supplied schema below. Loan Tracker and Handover Log use the supplied 9 and 15 column headings. In Lists, **New list > From Excel** imports the selected named table to a new/staging list; it does not upsert an existing list, recreate Lookup/Person fields, upload attachments or provide ongoing synchronisation. Map stable Kit/Equipment/Loan IDs explicitly when reconciling with existing lists. Match existing Choice labels before copying rows.

Statuses reflect records the app actually captures: Available, Signed out, Overdue and Needs inspection, with Returned events/history. Reserved/In transit can be selected as registry labels; reservation and inter-warehouse transfer workflows still need separate implementation. Home-bin values describe the storage location, not a loaned unit's physical presence. Pictures and drawn signatures stay private in SIS; workbook references are not public file URLs and do not include authentication tokens. A signature-presence flag is not a copy of the signature.

Exports are limited to 5,000 records per source/table for Lists staging; larger exports fail explicitly rather than silently truncate. Warehouse-scoped exports still include the shared product catalogue. Workbooks contain staff data and are not a database backup. Keep database and object-storage backups separately.

To deliberately restore Zoho integration, configure `INVENTORY_PROVIDER=zoho`, a valid persistent `ZOHO_TOKEN_KEY`, and reviewed Zoho settings, then restart the backend. Direct stock correction UI/API is disabled in Zoho mode. This is an operational change: reconcile stock authority before enabling it.

### Equipment Registry columns and choices

The **SIS Equipment Register** table, CSV and Excel export use these columns, in order: **Kit ID**, **Legion ID**, **Home Base**, **Serial no.**, **Equipment Type**, **Make / Model**, **Equipment Name**, **Status**, **Storage Location**, **Registration no.**, **Attachments**, **Last Serviced**. Registry Status is lifecycle status (for example Active/Inactive), separate from signed-out/overdue/inspection availability in the Loan Tracker.

Open an equipment record and select **Edit equipment** as an administrator. You can edit its name/serial, combined make/model, type, home warehouse, active storage bin and registry status. **Add a choice** lets administrators add an Equipment type or Status option without changing code. Choices are persisted, reused and compared without case sensitivity. Existing categories remain available. Kit IDs stay stable and QR links retain their identity.

Only **Active** equipment with **Available** loan availability is loanable. Custom statuses (for example, Awaiting repair), Reserved, In transit, Retired and Needs inspection make equipment unavailable. A status label by itself does not allocate a holder, reserve a job, move physical stock or confirm a transfer. Signed out and Overdue are derived from active loans and cannot be manually assigned. Active loans prevent editing the loan status, home base or home bin; return the kit first. A return resets registry status to Available or Needs inspection under the existing condition rules. The explicit Mark available action releases an inspection/custom hold.

New equipment records capture the creating user's name and ID as app audit metadata; these are not columns in the supplied CSV. **Attachments** preserves the reported CSV count (or at least one when a photo is stored in the app). The CSV does not contain the image files, so upload/capture those separately on the kit detail page. A home bin links to the warehouse locator. Free-text locations such as Carpark 2, Storeroom and Yard are preserved without inventing rack coordinates. **Last Serviced** accepts an ISO date; CSV import also accepts Australian DD/MM/YYYY dates.

### Delete a catalogue entry

Administrators have a **Delete product** button on product details and **Delete equipment** on equipment details, with an explicit confirmation sheet on web and native mobile. Day-to-day deletion removes the entry from the active catalogue while preserving its history and unique SKU/Kit ID. It is separate from a permanent start-over reset. Product stock must be zero everywhere, and open requests/upcoming trip allocations must be resolved first. Equipment must have no active loan. Stored photos are retained; this does not purge the object-storage bucket. Archived products cannot be selected for new requests or receiving and are omitted from active catalogue/search/bin views and catalogue exports.

### One-off permanent deployed catalogue reset

The operator-only tool `backend/maintenance/reset_catalogue.py` is dry-run by default. It refuses local targets, verifies the database host/name against explicit confirmation arguments, matches a database fingerprint reported by the deployed API, requires the new write guard to be deployed, and uses MongoDB transactions with majority acknowledgement. It does not expose a mass-delete API endpoint. Failures leave the maintenance guard active rather than reopening writes after a partial investigation state.

Store the deployed **MONGO_URL** and **DB_NAME** in the ignored `.env.deployed-reset` file; never commit it or paste credentials into chat. Run the preview from the repository root:

```sh
python backend/maintenance/reset_catalogue.py --env-file .env.deployed-reset
```

After checking the target and counts, the authorised operator applies with `--apply --confirm-host <exact-displayed-host> --confirm-db <exact-displayed-database>`. The default API origin is `https://sis-companion-app.onrender.com`; supply `--api-origin` if the backend is hosted elsewhere. Run during a maintenance window with no users or background import jobs writing. The API write guard drains new mutations, but requests already in flight require a quiet maintenance window.

The permanent reset clears products, equipment, stock quantities, equipment loans, movements, stock requests, receipts, reorders, counts, discrepancies, rig kits, pallet allocations and receiving locks. Users, rigs, warehouses, bins, account requests, option choices, file records and object-storage files remain. Trip bookings remain, but their product lines and issued-request links are cleared with a history note. Related catalogue notifications are removed. Existing audits remain and a reset audit is appended.

Affected data is backed up privately under ignored `.maintenance-backup/` before deletion (directory mode 700, files 600). Backups contain staff/loan data; protect and remove them under your retention policy. User password collections and provider settings are not included in this scoped backup. This is not a full database/object-storage backup.

A persistent `system_settings.catalogue_seed` flag prevents cleared products and equipment from being re-created by the legacy demo seeder after restart, even if local `SEED_DEMO_DATA` is still enabled. For production keep `SEED_DEMO_DATA=false`. Do not clear users, rigs or warehouse/bin definitions to reset the catalogue.

## Microsoft sign-in and administrator email

Administrators can change their own SIS email through **My account > Change my email**, with current-password confirmation and session revocation. Member-since and role remain unchanged. This is a separate endpoint from the ordinary profile editor.

Microsoft single-tenant OIDC sign-in uses authorization code + PKCE and explicit account linking. Approved users first log in with their SIS password and connect their Microsoft work account in **My account**. No account or admin role is created by matching a Microsoft email address. Configure `MICROSOFT_TENANT_ID` and `MICROSOFT_CLIENT_ID` in the backend, register the exact web/native redirect URIs, then restart/redeploy the backend. No client secret is used. OAuth is disabled until configuration exists; the phone OAuth flow requires a development/release build rather than Expo Go.

See [Microsoft sign-in setup and testing](documentation/microsoft-sign-in.md) for the Entra registration steps, local/deployed redirects, account-link flow, email editing, native requirements, operating limits and troubleshooting. Real tenant login/consent and physical-device verification remain required; automated tests use generated RSA keys and an isolated database.

## Rig and customer Orders

The **Order** tab is now the dispatch-order workspace for Legion Drilling rigs and customers. The earlier supplier/Zoho receiving screen is preserved separately under **Purchase order** in More and on Home. This is an internal dispatch/manifest module, not supplier PO creation, customer invoicing or an equipment-loan workflow.

### Create an order

1. Add products and stock through the existing internal inventory controls; no new demo stock is seeded by this feature.
2. Open **Orders > New order** and select **Internal** or **Customer**. Rig orders use Legion Drilling as the company and show an optional rig number. Customer orders require a customer name and clear the hidden rig field.
3. Enter the representative, optional order reference, warehouse, dispatch type, optional freight handler and notes. Delivery requires an address; customer collection hides/clears the address. Regional staff are restricted to their assigned warehouse.
4. Add product lines and quantities. The form shows available stock and highlights shortages with **NEEDS PO**. Review on the server rechecks active bins in the selected warehouse.
5. Enter pallet and stillage counts. **Total items** is the sum of ordered units; the number of product/SKU lines is shown separately. Pallet/stillage counts are packing totals, not automatic rack-pallet allocations.
6. Select **Review & create order**. If stock is short, the confirmation explicitly offers creating it as **Waiting for stock**, or cancelling without creating it.

**Full-order deduction policy:** a waiting order deducts and reserves **nothing**, even if some lines are available. Once every item is available, the complete order is allocated and stock deducted. If another operation consumes stock during allocation, any tentative deductions are returned and the order remains waiting (if confirmed) or creation is aborted. Existing waiting orders do not have priority or hold inventory: availability is checked again when fulfilled. NEEDS PO identifies the actual current shortage, not every unallocated unit. It does not create or send a PO.

Use **Allocate received stock** after receiving the missing items. It allocates the **whole** order only when all outstanding lines are available. A retry of the same submission/operation does not deduct twice. A successful new allocation action gets a new operation reference. Stock figures are available quantities; physical counts must not accidentally count already-allocated dispatch stock as free stock.

### Track, print and cancel

- Search/filter the paginated Orders list by manifest, reference, customer, rig, warehouse or status. Orders are visible to operational staff; customer/driller self-service access is not included.
- The shared manifest counter starts at **0014**, then increments across warehouses. IDs are assigned on the server and are unique. Cancelled/failed attempts can leave gaps; identifiers are never reset or reused automatically.
- Fully allocated orders become **Ready**, or **On hold** if chosen during creation. Stock-short orders remain **Waiting for stock**. Ready orders can be marked **Dispatched** (delivery) or **Collected** (customer collection), then **Completed**. Changing status and printing do not deduct stock again.
- **Print manifest / PDF** opens the browser print dialog (Save as PDF where available), or the native device's print sheet. The A4 manifest includes the recipient/representative, optional order number, freight/address, quantities/bin allocations, pallet/stillage totals, notes and receipt-signature space. Waiting/processing and cancelled orders carry a prominent non-dispatch warning.
- Cancel before collection/dispatch to restore allocated quantities to the original bins exactly once. A waiting order with no allocation changes no stock. After dispatch, cancellation is blocked; use a reviewed physical return workflow if goods actually come back.
- An interrupted operation is shown for review. Use **Retry interrupted operation**, not a duplicate new order. Individual product deletion is blocked while active dispatch orders reference the product.

### Stock integrity and recovery limits

MongoDB stock updates use conditional per-bin atomic increments with durable per-order operation journals. The implementation supports the existing standalone local Mongo container and does not claim a multi-document transaction across bins. Partial work can temporarily appear in-process; it is not a ready dispatch until every line is allocated. A failed full-order allocation is journalled through a rollback phase so retry cannot re-allocate while a rollback is incomplete. Stock movements use deterministic IDs; retries/cancellation do not duplicate the same debit or return.

Each order has an exclusive database lock. Normal errors release it and leave a recoverable pending operation. A hard process crash can retain a lock intentionally: there is no unsafe automatic lease takeover that could let two workers fulfill the same order. Stop **all** API workers before operator recovery. For local Docker, a reviewed recovery can use:

```sh
docker compose stop api
# Replace placeholders with the affected order ID and the exact DB_NAME.
docker compose run --rm --no-deps api python maintenance/recover_order.py --order-id <order-id> --confirm-db <DB_NAME> --api-stopped
docker compose up -d --no-deps api
```

Do not use this command while any backend worker is processing orders. For hosted deployments, coordinate a maintenance window and use the equivalent environment-aware operator process. The recovery is limited to one exact order. It does not reset stock/catalogue records. Manifest counters survive catalogue resets to prevent reusing previously issued references.

Verification covers isolated Mongo databases for concurrent creation, overselling, idempotent retries, full-order waiting, replenishment, cancellation, interrupted allocation/rollback and monotonic manifest numbering. These tests create only generated `test_sis_order_*` databases and remove those test databases afterward; they do not add products/orders to the real local catalogue. Real printer/device and live hosted checks remain acceptance work.

### Dispatch manifest formats

Choose Customer collection, SIS delivery or Freight when creating an order. The order detail page’s Print manifest / PDF button uses the matching format on web and mobile. Supply the collection/dispatch date, contact number, vehicle registration and pickup warehouse address when known. Freight also supports the carrier and consignment/connote number. Packing includes pallets, stillages, boxes/cartons and other packages, with a separate total package count.

Manifests print on white A4 landscape pages, with the same order manifest ID on every reprint. Collection has released-by/collected-by signatures, SIS delivery has delivered-by/received-by signatures, and freight has sender/carrier signatures. Weight, volume, dangerous goods and unrecorded transport details remain blank for checking and handwritten completion. Signatures are handwritten on these manifests. Waiting and cancelled orders remain clearly marked; printing never allocates or deducts stock.

### Equipment workspace and recorded bin occupancy

Operational staff open Equipment and switch between **Equipment Register**, **Equipment Loan Tracker** and **Equipment Handover Log**. The three views read the same equipment/loan records. Kit names open details; sign-out and return buttons work without a QR scan. Add equipment captures Kit ID, serial no., type, make/model, home base and storage location; its photo can be added on the details page. Sign-out requires the collector signature; saved sign-outs and returns populate the tracker and event log automatically. Staff may type a recipient/rig that does not yet have an app account. Registry editing and custom choices retain their existing administrator permissions.

`GET /api/equipment-record` is staff-only, region-scoped, searchable and paginated. Handover events are flattened and sorted by event date before paging; return events are not lost behind older checkout pages. Log links can request a specific loan's history/evidence. Excel export retains the existing three Microsoft Lists staging tables; it is not live Lists synchronization.

Warehouse bins expose positive-stock SKU, stored-equipment and stored-rig-pallet counts. Archived products/equipment, checked-out or in-transit kits and released pallets do not make a bin occupied. Floor bays summarize all levels; the elevation highlights exact bins. Empty bins fade, unknown positions remain neutral and the selected radar always stays visible. Tapping a registered elevation bin opens its stock/equipment/pallet contents.

### Equipment Registry CSV import/export

On **Equipment > Equipment Register**, administrators can select **Import CSV** to preview a UTF-8 CSV with the 12 headings above. All rows must validate before confirmation. The preview shows new kits, existing kits that will be skipped, and row-level errors. Import is create-only: matching Kit IDs, active loans, history, photos and existing metadata are never overwritten, including archived Kit IDs. Re-importing a file skips previously added kits. Types and lifecycle statuses found in imported equipment become selectable choices. Active imports start Available; other lifecycle statuses cannot be loaned. The import does not invent sign-out records or photo attachments.

**Export CSV** downloads the same 12-column format for the selected warehouse or all warehouses. CSV and Excel exports use one shared registry column definition. Serial numbers remain text in the CSV; choose Text when importing them into spreadsheet software to retain leading zeroes. Formula-like text is escaped for safe spreadsheet opening and unescaped by this importer. CSV imports accept up to 1,000 rows/2 MB; exports allow up to 5,000 kits. CSV import is administrator-only; operational staff can export within their warehouse scope.

The import API uses `/api/equipment-csv/preview` then `/api/equipment-csv/import` with the returned preview hash. A stale file/register requires another preview. A unique Kit ID index prevents duplicates during simultaneous imports/manual creation. If a database interruption stops a batch after some kits were added, preview the same file again to add the remainder safely; existing kits are skipped. The deployed database is not changed by a local preview import.

### Linked equipment tracking records

The register is the master equipment record. Each tracker row links to that equipment ID and its **Latest Record no. (RN)** links to a handover for the **same kit**. Clicking a Kit ID opens registry details; clicking an RN opens the exact log record, including sender/receiver, rig, destination, condition/accessory checks, damage notes and evidence. Tracker and log tables/CSV/Excel exports use the supplied 9- and 15-column schemas. Untracked registry units do not get fictional tracker rows.

Native sign-outs and returns allocate globally reserved, zero-padded RN values. Imported RN values are retained and advance the next-number counter; importing up to 0028 makes the next native event 0029. Gaps after a cancelled/failed action are acceptable; RNs are not renumbered or reused. Native RN values live on the authoritative loan writes, so tracker/latest-record views derive from the actual checkout/return without requiring a second log copy.

Administrators can select **Import linked CSVs** from the tracker or log, choose both exports and preview their relationships. Unmatched registry Kit IDs, cross-kit RN links, changed historical records, stale confirmations and live app loans block replacement. A Signed out tracker pointing to a Returned event needs an explicit human resolution. Confirmed returns with unchecked/TBD condition remain **Needs inspection**; the old source row is retained. Dates in these Microsoft exports use **MM/DD/YYYY**; timestamps are interpreted in Australia/Brisbane, and date-only events stay date-only. SharePoint location JSON is retained for export and displayed by its DisplayName.

Confirmed track entries remain Confirmed track, never fabricated signed collections. A tracker that explicitly records a kit with a rig creates a marked legacy tracking loan with **unknown** original collection time/signature and no invented due date. Future actual returns get a new RN and supersede that imported snapshot. Blank photo references stay blank; CSV imports do not supply photographs or drawn signatures. Registry Active/Inactive stays separate from tracker availability.


### Starting stock and warehouse layouts

Create a product from **Stock → Add product**. Enter the starting quantity and
select its warehouse/bin in the same form. A zero balance needs no bin. Positive
starting stock records an opening-balance movement; retrying an interrupted save
with unchanged details does not add the quantity twice. Existing products use the
quantity/bin editor for counted balances, or **Receive stock** for deliveries.

Open **Warehouse map → Edit warehouse layout** (also available from Bins and the
stock editor). Each warehouse has an independent saved plan. Set section codes,
area names, colours, horizontal/vertical placement and bay counts per level,
bottom to top. For example `8, 8, 14, 14` describes four rack levels. Add sections
and adjust their position and size in the preview before saving. Overlapping or
out-of-bounds sections are rejected. New locations are created on publication.
Bin codes follow `SEC1-L1-B01`; bays above nine retain their full number.

Changing the drawing preserves bin IDs, stock, QR links and history. Old labels
are retained as scan aliases when normalized. Removing sections/positions does
not physically move stock or delete old locations: transfer their contents and
archive the empty locations separately. Renaming a section creates new bin
positions; it does not silently reassign stock from the old section. Rig pallet
assignment recognises sections whose area is **Operations**.

Layout changes use revision checks and store snapshots in
`warehouse_layout_history`. If a process is killed during publication, stop all
API workers before inspecting/clearing that warehouse's
`warehouse_layout_locks` entry, then retry the save. Bin provisioning is
repeatable, but is not a multi-document transaction. An unpublished warehouse
shows a clearly labelled reference template until staff confirms its plan.


### Vercel web deployment

Import the repository into Vercel with **Root Directory = `frontend`** and
**Framework Preset = Other**. The checked-in `frontend/vercel.json` sets the
install command (`npm ci`), Expo web export command, and output directory
(`dist`). Remove conflicting dashboard build overrides.

The configuration forwards `/api/*` to the existing Render API before applying
the single-page app fallback. Direct links such as `/login`, `/warehouse-map`
and `/bin/<id>` load `index.html` so Expo Router can resolve the page. Static
assets are served normally. Keep the Render destination updated if the API
hostname changes.

For production, set `EXPO_PUBLIC_BACKEND_URL` to
`https://sis-companion-app.onrender.com` (no `/api` suffix) in Vercel's environment
settings. This also enables public access-request links. Add the exact Vercel
frontend origin to the Render backend's `CORS_ORIGINS`. Never put backend secrets
in `EXPO_PUBLIC_*` variables. With no separate backend origin configured, browser
API requests use the same-origin `/api/*` proxy above.

Push the configuration to the connected deployment branch and redeploy. Verify
both `/` and a direct `/login` request, plus a representative JS asset and
`/api/health/ready`. A local export does not publish or update a Vercel deployment.


### Compact mobile lists

At widths below 1000px, equipment and product rows start collapsed. Equipment
shows the kit ID, name and status; products show the SKU, name and stock quantity,
with a low/out-of-stock indicator when applicable. Tap a row's chevron/header to
expand or collapse its details. Only one row is expanded in each list.

The Equipment Register, Loan Tracker and Handover Log retain their full fields,
photos and actions inside the expanded row. Use the existing detail links or
View equipment/View product buttons to navigate; expanding does not navigate or
change stock, loan status or permissions. Desktop tables/cards remain unchanged.


### Mobile home-screen installation and appearance

**More → Settings → Appearance** provides Light, Dark and System options. The selection is
saved on the current device. Light uses warm white/silver surfaces; both themes
use neutral controls and restrained gold accents. Status colours remain distinct.

The Expo `web.output = single` export uses **`frontend/public/index.html`** as its
HTML template. `app/+html.tsx` is only used by static/server rendering, so changing
that file alone does not change the deployed single-page document. Verify the
exported `index.html`, not only the React source. The template includes
`viewport-fit=cover`, Apple home-screen metadata and a credentialed manifest link
for the protected Vercel site. Bottom web tabs include the safe-area inset.

After deployment, remove the old home-screen shortcut and add the site again
from Safari using **Share → Add to Home Screen**; enable **Open as Web App** if
shown. Launch using the new icon. Browser address/navigation bars cannot be
removed from an ordinary Safari tab, external sign-in page, or browser-style
shortcut. Standalone mode still preserves the system status bar and home
indicator; app content remains clear of these areas.

Local web/Expo verification does not update the Vercel deployment or an installed
native binary. Deploy the frontend changes before checking the home-screen app.


A sun/moon shortcut beside Home notifications switches between Light and Dark.
The full controls remain under **More → Settings → Appearance**, including System
mode. Both use the same saved appearance preference on the current device.

**Bins & QR labels → Find bin or label** filters bin codes, custom label titles,
areas/zones, descriptions and legacy aliases in the selected warehouse. Full
codes entered without padding (for example `SEC1-L1-B1`) also match `B01`.
**Print matching labels** prints only the filtered results; **Print all** remains
available separately. Large print jobs fetch labels in batches rather than
creating oversized request URLs.


### More, Home and optional app features

More groups Notifications, My account, Rig accounts and (for administrators)
Users & roles first, followed by Orders & requests, Warehouse tools, and
Settings & support. Home quick access includes New stock request; purchase
orders, counts, rig accounts, stock history and the warehouse map remain in More.

A full **Administrator** can open **More → Settings → App features**, change the
Zoho purchase orders, Stocktake & cycle counts, and Rig kits switches, then select
**Save feature settings**. Administrator 2 and other operational roles cannot
change these settings. Switches apply to all warehouses and users, and default
to enabled. Turning one off hides its menu/actions and blocks its optional API
routes and saved page links, without deleting records. Internal purchase drafts
remain available independently of the Zoho purchase-order switch.

The backend persists the switches in `system_settings` under `_id: app_features`,
with revision checks to prevent concurrent administrators overwriting each other.
Deploy both backend and frontend changes for this feature. A failed settings
request does not silently enable optional modules; Settings displays the error
and allows retrying. Appearance remains a local per-device preference.


Home's notification and appearance controls float at the top right and remain
visible while the dashboard scrolls. Safe-area offsets and reserved heading
space keep the controls clear of the status bar and page heading.

Password and secret fields provide an eye button to show/hide their current
value. Visibility is independent for each field, starts masked, and resets when
a controlled field is cleared. This applies to login, user creation/approval,
password updates, email confirmation, Microsoft linking and Zoho client secrets.
Showing a value does not change it or submit the form.


### Container and yard locations

**Warehouse locator → Edit warehouse layout** supports Rack, Container and Yard
areas. Add an area, set its ID/display name, colour, size description, orientation
and map position, then save. Stock, equipment, QR labels and the radar use the
same saved locations. The drawing is schematic, not a surveyed site plan.

The QLD **Add SIS container set** preset uses the IDs in the supplied yard image:
C01, C02, C03, S1C04, GTC05, S2C06, GPC07, C08, C09, C10, TEMPC11, TEMPC12 and MC13.
Their individual positions and labels remain editable. New racks retain
`SEC1-L1-B01` numbering. A container with one storage spot uses its ID (GPC07);
multiple internal positions use `GPC07-L1-B01`. A whole-yard location uses YARD;
subdivided yard positions use `YARD-P01`. Changing the number of positions can
leave previous locations outside the drawing. Their IDs and contents are kept;
reassign contents explicitly rather than treating a new position as a stock move.

For an existing installation, `python yard_location.py` from `backend/` reviews
setup without writing. `python yard_location.py --apply` publishes the supplied
QLD container set, adds Yard locations, renames current Carpark 2 storage labels
to Yard, and links unassigned equipment with an exact confirmed storage ID.
It keeps existing home-bin assignments, stock quantities, loans, handover logs
and original CSV snapshots. HVA01 is retained because it is not identified in
the supplied image. NSW gets only a schematic Yard location until its other
locations are configured; the QLD rack plan is not copied there as fact.
This administrative setup is repeatable and recorded in layout/audit history.
It runs in the chosen backend environment; changing the local database does not
update the deployed database. Deploy both backend and frontend changes before
using the new location types in a deployed app.

The locator separates **Warehouse** (racks) from **Yard & containers**. Coordinates
are independent between these two views; overlap is rejected within the same view.
The location selector searches the current view. Selecting a stock/equipment result
opens its recorded location's view automatically. QLD outdoor placement follows the
supplied container panorama, with Yard below the container row (schematic, not surveyed).
Both views remain editable through the layout editor; existing bin IDs are unchanged.

### SEC4 revision 02 and missing deployed bin suggestions

SEC4 now has bottom-to-top counts `[10, 6, 14, 14]`, starting bay numbers
`[5, 5, 1, 1]`. L1 B11–B14 span two levels. L2 B11–B14 and lower B01–B04
are not mapped positions. The layout model supports explicit `first_bay_per_level`
and `spanning_bays`, validates tall-bay overlap and retains legacy IDs/history.

Deploy the **Render API as well as the Vercel frontend**. A frontend deployment
alone does not provision MongoDB bin records. An admin/warehouse manager can use
**Set up QLD rack, yard & container locations** in the product form when suggestions are missing
or the old SEC4 plan remains. The authenticated revision-checked
`POST /api/warehouse-layout/QLD/setup` publishes missing bins and applies SEC4
revision 02 while preserving other layout geometry, contents and existing IDs.
Use the current layout revision as `expected_revision` and `sec4_revision: true`.
Other roles cannot provision, regional managers remain warehouse-scoped, and an
unconfigured NSW plan cannot be populated from the QLD template.

The layout editor also offers **Use SEC4 revision 02** followed by Save.
Old removed positions remain active outside the map for review; relocate contents
before archiving them. Do not delete or reseed the database to resolve missing bins.

### Product variants

Add product supports Single product or Product with variants. Each variant is a
real SKU with its own product ID, starting quantity and stock movements. Shared
metadata (`variant_group_id`, `variant_group_name`, `variant_option`, `variant_value`)
links related products without inventing a parent stock balance. Product names
include the option value so existing stock requests, dispatches and exports remain
SKU-specific. Product detail returns related active variants.

`POST /api/product-variant` accepts up to 30 distinct SKU/option rows and a stable
client reference. It is restricted to the existing admin/warehouse-manager creation
permission and internal inventory mode. All SKU/bin checks precede new product
writes; a persistent batch fingerprint plus per-row creation references supports
resuming partial submissions with exactly-once opening balances. This is resumable
creation, not a cross-product transaction. Both Render and Vercel need deployment.

QLD setup also accepts `include_outdoor: true` to create missing Yard/container
records from the supplied photo. The product form sends this with the SEC4 flag.
Existing outdoor definitions and bin IDs are preserved; only missing areas are
added, with free-space fallback if a new area's reference position is occupied.
Duplicate type conflicts or lack of free space stop setup before publication.
The new outdoor setup flag must be deployed on Render; it is not a frontend-only
map change and does not assign the QLD container set to NSW.

## Code organisation

Product entry uses `frontend/src/feature/product/` with separate screen, component,
hook, model and service folders. Product and warehouse backend workflows live under
`backend/domain/product/` and `backend/domain/warehouse/`, with schemas, persistence,
workflow services and HTTP routes separated. Legacy top-level Python modules remain
as compatibility imports. See [code structure and verification](documentation/code-structure.md).

### Storeroom, split opening balances and label printers

`include_storeroom: true` on warehouse setup publishes STOREROOM-SHELF and
STOREROOM-STOCK as indoor `storeroom` locations. Bins & QR labels exposes a setup
action scoped to the selected warehouse. An unconfigured NSW plan can add only the
requested storeroom locations, without inventing QLD racks. Existing free-text
Storeroom labels are not guessed into one of the two sublocations.

Single-product creation accepts `opening_locations` (up to 30 distinct locations)
instead of `opening_stock`. Validation checks every warehouse/bin before writing.
Per-location opening markers make partial retries replayable, and the old single-bin
fingerprint/marker format remains compatible. Product stock still belongs to the
product/bin/warehouse identity; one SKU can have several bin quantities.

Label printing now uses a platform-specific print job. Web reserves a separate
window during the click, fetches labels, waits for QR images to decode and prints
only the generated label HTML. A manual Print button remains available if automatic
printing is blocked. Native uses expo-print, with optional iOS printer selection.
Neither path silently installs or enumerates hardware outside the system dialog.

### Remove a product location

In **Edit product**, select an existing bin, choose **Remove product from this bin**,
enter a reason and confirm. This removes only that product's recorded quantity at
that location, preserving other bins and the warehouse layout. Stock history keeps
the quantity, reason, actor and timestamp. Administrators and warehouse managers
can perform this action within their warehouse permissions. Deploy both the API
and frontend for this feature.

### Rig and department request assignments

Senior drilling managers oversee rigs within their assigned state (QLD or NSW).
Senior drillers can belong to multiple rigs in that state; drillers have one rig.
Fitters belong to Maintenance and have no rig membership. Administrators, General
managers and other operational managers have no personal rig or department.

Take/return requests select a rig or department separately from the submitting
account. Operational managers can request for any rig or department within their
warehouse access; General managers and administrators can select either state.
Departments are Maintenance, SIS, Legion and Other. Fitters request for Maintenance;
drillers and senior drillers choose their assigned rigs. Approval remains a
separate warehouse action. Recipient and submitter are retained in the request,
and approved movements and workbook exports include rig/department attribution.

Deploy both API and frontend together. Existing single-rig account memberships
and historical requests remain compatible; account affiliations are normalized
when an administrator saves an assignment. No automatic reassignment or stock
migration occurs.

Maintenance manager is a separate department role: assigned to Maintenance in QLD
or NSW, without a personal rig. It can submit and review Maintenance take/return
requests in that state, including approval, rejection and purchase-draft requests.
It cannot manage users, general warehouse operations or Zoho configuration;
warehouse staff link external purchase orders. Senior driller remains a distinct
role with multiple assigned rigs, without approval permissions.


### Product variants, SKU review and Storeroom

Edit stock supports adding variants after creation and selecting a separate bin
for each variant. Parent identity and balances remain intact; append submissions
are replayable and preserve existing group metadata. SKU changes require explicit
confirmation. Conflicts offer guarded admin archival/replacement, keeping two
products as variants with distinct SKUs, or cancellation. Replacement archives
history rather than deleting it and refuses remaining stock or open allocations.

The locator and layout editor separate Warehouse, Yard & containers and Storeroom
plans. `/warehouse-map?wh=QLD&view=storeroom` opens Storeroom directly. Existing
location IDs, stock and saved coordinates are preserved. Deploy API and frontend
together; these changes include backend validation and a partial variant-value
uniqueness index for active group members.

Manifest printing opens a preview with Back, Print, Share/Save PDF and Open PDF
controls. The order detail page keeps Back to orders and Print above the scrollable
content. Goods tables no longer repeat delivery addresses; the destination remains
in delivery details. Draft/cancelled status is retained in printable output and
printing never changes inventory. Bins & QR labels now exposes Add bin location,
with entry links from product location search and the locator. A new bin can be
used for stock immediately; map placement is configured separately in the layout
editor.

### Automatic database and photo backup

The prepared [backup workflow and restore guide](ops/backup/README.md) use an
isolated encrypted backup repository, nightly at **02:00 Brisbane**, with
**15 days** of snapshots and last-copy protection. GitHub scheduling stays disabled
until a separate private backup bucket, environment secrets and the repository
variable `BACKUP_ENABLED=true` are configured. Local backup tooling or a committed
workflow alone is not evidence that production backups are running.

### Asset compliance register

Equipment now records an optional identifier, registration expiry, next service
and a maintenance status independently of loan availability. Administrators can
add maintenance choices from **Equipment → open asset → Edit equipment → New
option → Maintenance status**. Service overdue and expired registration have
separate indicators. A missing service date is not interpreted as current servicing.

Kit codes use `LGN0nn` for rigs, `LGN1nn` for vehicles, `LGN2nn` for rod presenters,
`LGN3nn` for compressors, `LGN4nn` for vacuum units and `LGN5nn` for telehandlers.
For ordinary equipment, leaving Kit ID blank generates a name-based code; duplicate
codes are rejected so an administrator can choose a distinct identifier. Rig
internal IDs and original numbers remain stable; Legion ID is shown on rig accounts.

`backend/maintenance/import_asset.py` reviews the compliance workbook without
writing by default. Run from the backend environment with `PYTHONPATH=/app`:

```sh
python maintenance/import_asset.py /private/assets.xlsx --warehouse QLD
```

The main register takes priority over repeated supplementary sheets. Original
row values and source coordinates are retained for traceability. Unknown two-digit
asset mappings retain their original identifier and are flagged for review; use
`--override ND404=LGN504` only after that mapping is confirmed. No warehouse is
inferred from vehicle registration plates. Existing imported rows are skipped on
repeat runs; unrelated matching assets require manual reconciliation.

Only after confirming the target database and warehouse, stop application writers
and repeat with `--apply --confirm-db <DB_NAME> --backup-dir <new-private-directory>`.
Before the first write this creates a full BSON Extended JSON database backup with
index definitions, collection options, checksums and read-back verification. Keep
that directory private: it includes account and loan records. This is a logical
backup, not a point-in-time snapshot while other clients are writing. Back up photo
storage separately; the asset import never modifies or removes photo objects.
Test restoration into an isolated database before relying on a backup for recovery.
No seed runs automatically during deployment.

For QR links set Render's `PUBLIC_APP_URL` to the current HTTPS frontend origin
and include that exact origin in `CORS_ORIGINS`. QR generation from an allowed web
origin also replaces stale app origins for bin/equipment links. Equipment links use
the stable internal ID and survive Kit ID changes. Already printed stickers require
reprinting; existing plain-code scans remain supported. Deploy API and frontend
changes together. The Microsoft Lists CSV schema remains unchanged.

Import verification on 10 December 2026: 102 assets added to the deployed pilot
(119 equipment records in total), with 20 rig assets and QLD as the default for
new records. Original 17 equipment records, 6 loans, 9 handover records and 5 file
records were compared with the pre-import backup and remained unchanged. A repeat
preview found zero new assets. ND404 remains unchanged pending code confirmation.
V20's literal `Expired` registration value is flagged; V21's invalid service date
`20/27/2026` is retained in its source record without inventing a replacement date.
Four shared engine/VIN pairs remain separate assets. Verified encrypted pre-import
snapshot: `c13519fc`, including the database and all 5 photo objects. This manual
backup does not enable the scheduled GitHub backup workflow by itself.

### Equipment QR labels

Open an equipment record and choose **Print equipment label**, or use the printer
shortcut in the desktop equipment register (on mobile, expand the record first).
The 100 × 30 mm label shows the Kit ID, equipment name and QR code. Printing from
the register fetches the current equipment identity before preparing the label.
On desktop, choose the printer in the system dialog. In an iPhone home-screen app,
use **Share / Save PDF → Print**, or open the printable PDF in Files and print there.
Use 100% scale, matching label stock, and disable browser headers/footers.
Save or cancel equipment edits before printing, so the label reflects saved data.

### Warehouse transfer workflow

Internal stock transfers between warehouses use Draft → Ready for dispatch → In transit → Received. Choose SIS delivery, freight or pickup by rig in Edit stock. Ready reserves the source quantity; dispatch deducts it; receipt adds only the actual arrived quantity. Partial receipts retain the outstanding balance in transit. Within-warehouse bin moves remain immediate. See `guide/content/stock-setup.md` for operating steps. New warehouse transfers use `/api/stock-transfer`; the legacy product transfer endpoint rejects new immediate cross-warehouse moves. Deploy the frontend and backend together. No database reset or historical-record migration is required.

### Rig material usage

More → Rig accounts → Material usage provides week/month/year issue and return analysis, selected-material rig rankings, date trends and searchable per-rig/material detail. `/api/reports/rig-usage` is read-only and applies regional access controls. Reporting uses approved request records, dispatched rig orders and standalone legacy movements; it excludes allocation reservations and warehouse transfers. Net issued is a supply measure, not confirmed physical consumption. Quantities are not summed across products/units, and historical costs are not inferred from current prices. Each rig account also has a staff-only Usage tab scoped to that rig. See `guide/content/rig-usage.md`.

### Code maintenance

Feature code owns its screens, components, hooks, pure models and API adapters. Shared code contains cross-feature UI and browser infrastructure only. See `documentation/code-structure.md` for equipment creation, print-preview and rig-usage boundaries, verified removals and regression-check guidance. The Expo starter reset command has been removed; it is not an application or database reset tool.

### Equipment allocation and request recap

Equipment allocation stores responsibility separately from physical warehouse and loan custody.
Feature modules live under `backend/domain/allocation` and the equipment feature on the client.
Department aliases and user/warehouse-specific recent bins live under `backend/domain/directory`.
Only administrators can create departments; existing request and regional permissions apply.

`backend/maintenance/allocate_vehicle.py` reads the REVISED ASSETS column, performs exact vehicle/rig matching,
previews all changes, and requires a verified full database backup before application.
Missing or ambiguous assets block application unless explicitly reviewed. Only named
`--create-missing` vehicles may be created, with unknown serial/service details and held out of service.
The import never creates rigs or overwrites loan/stock records. Keep reports/backups in `.maintenance-backup/`.

### Townsville inventory and planning worksheets

Townsville uses the stable warehouse ID `TOWNSVILLE`, separate from the QLD ledger. Startup adds the warehouse reference idempotently without replacing existing warehouse records or seeding stock. Its layout starts empty: an administrator should add the real locations before receiving stock. Orders can dispatch from any warehouse; inter-warehouse inventory movements use the transfer dispatch / receive flow. Asset ownership groups are separate and are not rewritten.

Orders support stock-neutral Draft and Preparing stages. Common pick lists are personal per warehouse and print as worksheets; they do not post stock requests or equipment loans. See the Help centre Order, Stock request and Warehouse map guides.


## Inventory classification conversion

Administrators can convert selected whole stock/tool quantities into separate equipment assets, or convert equipment into stock/tool quantities held by a warehouse/bin or rig. Entry points are product details, Edit tool and equipment details. Every conversion requires a reason, a current preview and explicit confirmation. Equipment with an active loan must be returned first. Conversion does not issue stock-linked kit contents, perform an inspection, or replace the warehouse transfer dispatch/receive flow. Complete cross-warehouse transfers before converting.

Each converted unit receives an individual equipment identity and serial. New equipment starts Needs inspection. Converted source equipment is archived for history; source product/tool catalogue entries remain for remaining inventory. `inventory_conversions` stores the source snapshot, target references, actor, reason and locations, and module movement/handover records link back to that conversion. Classification history can follow earlier conversions without deleting or rewriting original events.

The conversion commit uses MongoDB transactions and stable client references: retries reuse the same result; a failed transaction leaves all quantities and targets unchanged. Atlas supports this. A local standalone MongoDB cannot execute conversions and returns a clear error without making changes; use a local replica set for conversion testing. `backend/tests/test_inventory_conversion.py` requires `CONVERSION_TEST_MONGO_URL` pointing to an isolated local replica set and only creates `test_sis_conversion_*` databases.
