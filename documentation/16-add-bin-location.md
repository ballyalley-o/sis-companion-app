# Add a bin location

Staff can choose **Add bin location** on Bins, in the warehouse locator sidebar, or when the product location search has no matches. Maintenance managers do not see these actions.

`/bins?wh=QLD&create=1` opens the existing form. Add `&code=SEC1-L1-B1` to prefill a code. Regional managers retain their assigned warehouse. Opening the form does not create anything; enter a code and submit to create the location. The existing backend validates warehouse access, roles and duplicate codes, and canonicalizes rack codes such as `SEC1-L1-B1` to `SEC1-L1-B01`.

Creating a bin does not move or add stock, select a location on the product form, or define map geometry. Return to the product form and refresh locations to select it. To make a location visible on the map, use **Open layout editor** to configure the corresponding area; layout placement must be chosen explicitly.

Verification: from `frontend`, run `node test/test-bin-create.cjs`, `node test/test-warehouse-map.cjs` and `./node_modules/.bin/tsc --noEmit`.
