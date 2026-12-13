# Code structure and refactoring boundaries

Product, equipment, printing and rig-usage code use explicit feature boundaries.
Legacy modules retain their existing entry points until their callers can be migrated safely.
This refactor does not migrate records or change API URLs, permissions, stock rules or layout identities.

## Frontend

```text
frontend/
  app/stock-edit.tsx                 Expo route and parameter/reset boundary
  src/
    feature/product/
      screen/stock-edit.tsx          Screen composition
      component/stock-location.tsx  Location presentation and selection controls
      component/variant-field.tsx   Variant-row presentation
      hook/use-product-form.ts      State and workflow coordination
      model/type.ts                 Typed request/view data
      model/form.ts                 Pure validation and payload mapping
      service/product.ts            Product API operations
    component/                      Shared application UI
    config/                         Environment and application configuration
    route/path.ts                   Shared navigation paths
    state/                          Shared session/application state
    lib/                            Shared infrastructure and utilities
```

Keep Expo routes small. A screen composes feature components; it does not build API
requests or implement stock validation. Components receive only the parts of the
form model they consume. Selection actions clear stale bin/quantity drafts in one
place, in the form hook. The hook accepts an API service dependency; the default
adapter delegates to the shared authenticated API client. Pure rules can be tested
without React, navigation or a network connection.

Keep folder/file names singular, use the configured bare imports, and omit statement
semicolons. Keep secrets and request state out of shared configuration. Do not add a
catch-all utility module or a generic base class for unrelated workflows.

## Backend

```text
backend/
  server.py                         App composition and existing modules
  domain/
    product/
      schema.py                     Single-product and opening-stock validation
      variant_schema.py             Variant-group validation
      creation.py                   Exactly-once opening balance workflow
      variant.py                    Resumable SKU-group workflow
      repository.py                 Variant persistence and batch SKU lookup
      route.py                      Product detail and creation endpoints
    warehouse/
      reference.py                  Supplied rack/container reference data
      identity.py                   Canonical codes and configured bay identities
      geometry.py                   Placement calculations
      schema.py                     Geometry/setup validation
      plan.py                       Setup-plan construction, before writes
      repository.py                 Mongo persistence and owner-scoped locks
      service.py                    Stable-ID publication workflow
      route.py                      Warehouse HTTP contracts and permission checks
  product_creation.py               Compatibility imports
  product_variant.py                Compatibility imports
  warehouse_layout.py               Compatibility imports
```

A schema validates one request shape. Plan construction and identity/geometry rules
have no database writes. Services coordinate the workflow; repositories own Mongo
operations. Product variant creation depends on the small ProductCreator protocol,
and accepts a product service/repository. Warehouse publication accepts a repository.
These seams allow focused tests without creating inheritance hierarchies.

The old top-level module names re-export the same class objects for maintenance
scripts and existing integrations. They contain no duplicate implementation.
Application composition imports the feature modules directly. Keep compatibility
imports until their external callers have been deliberately migrated.

Variant preflight loads all requested SKUs with one query. Warehouse publication
indexes previous section names once instead of scanning all sections for every bin.
Retry fingerprints, opening-balance markers, warehouse locks, revision checks and
permission checks retain their previous behaviour.

## Verification

Run the product form flow and pure rule tests, the warehouse map/layout tests,
TypeScript and the relevant ESLint checks. Run backend product/layout/stock tests
against a disposable local Mongo database. Never run destructive test setup against
the deployed database. Compare the generated OpenAPI contract and exercise the local
browser before publishing a structural change.

Build with the existing Dockerfiles; no new runtime dependencies are required.
A local build is not a deployment. Deploy the frontend and backend together after
reviewing structural changes that touch both.

## Equipment, printing and usage boundaries

- `feature/equipment/screen/equipment-workspace.tsx` coordinates register, loan and
  handover list navigation. Static row contracts and columns live in `model/record.ts`.
- `hook/use-equipment-create.ts` owns the equipment draft, upload/serial busy states,
  validation gating and save lifecycle. It accepts an equipment service dependency
  and narrow refresh/navigation/notification callbacks. Failed saves retain the draft.
- `model/create.ts` maps a validated draft to the existing API payload. The
  `component/equipment-create.tsx` form renders inputs; it does not send HTTP requests.
- Equipment CSV import, linked-log import, signatures and CSV file operations live
  under `feature/equipment`, rather than the shared component/tool directories.
- `feature/print/service/preview.web.ts` owns browser return navigation and iOS
  detection. Label, checklist, manifest and count adapters keep their separate
  document formats and stock-neutral print behaviour. Native print adapters remain
  separate; do not import browser-only helpers into native entry points.
- Usage charts and the detail table are independent presentation components.
  The usage screen retains period/filter/navigation state.
- Backend `domain/usage/period.py` defines calendar periods; `query.py` constructs
  the read pipeline; `repository.py` implements the small `UsageReader` protocol;
  `summary.py` calculates rankings, trends, legacy-rig grouping and unit-safe totals.
  `report.py` scopes access and coordinates those pieces. HTTP validation stays in
  `route.py`. Alternate readers can be injected without changing the calculations.

## Removing unused code safely

Use imports, route/config entry points, native/web variants, scripts and tests as
reference evidence. An unreferenced-looking Expo peer dependency is not proof that
it can be removed. Retain router/native prerequisites, app plugins, compatibility
re-exports, optional integrations, backups and production data.

This cleanup removed the unused equipment compliance field list, unused starter
login-ID registry (the actual screen test IDs are unchanged), commented Metro
experiments, the destructive Expo reset-project starter command and empty root
npm lockfile. Frontend installs use the actual frontend lockfile and npm metadata.
The unused direct dependencies removed were `date-fns`, `dayjs`, `react-native-dotenv`,
`expo-blur`, `expo-linear-gradient` and `react-native-webview`. Expo auth-session's
crypto dependency and router/native prerequisites remain installed.

`frontend/test/support/source.cjs` resolves local TypeScript dependencies in isolated
unit tests. Mock I/O and framework boundaries; load actual pure models and controllers
so moving a module does not require duplicating its business rules in a test mock.

Run `npm test` from `frontend` for the isolated regression suites, `npm run lint`
for source/config/test linting, and `npx tsc --noEmit` for type checking. The lint
configuration recognises Node-based tests and scripts and excludes generated bundles
and untouched vendored tooling. Saved kit/trip forms hydrate once, PO defaults are
derived from the current bin query, and Zoho user edits are separate from fetched
settings. These boundaries prevent refreshes from replacing a user's draft.
