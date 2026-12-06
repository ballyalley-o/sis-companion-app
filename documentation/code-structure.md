# Code structure and refactoring boundaries

The product-entry frontend and product/warehouse backend use the structure below.
Other modules retain their current entry points and can adopt these boundaries when changed.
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
