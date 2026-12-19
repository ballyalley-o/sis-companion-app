# Tools inventory

Open the main **Tools** tab. It has a separate tool catalogue and warehouse quantities, independent of product **Stock** and the **Equipment Register**. Existing product records and free-text rig lists are not imported or converted automatically. Past product-linked tool allocations, if any were made locally, are preserved as legacy records; reconcile them before entering opening tool balances to avoid double-counting.

Choose the warehouse, then **Add tool**. Enter a unique tool code, name, unit, minimum available quantity, storage bin and opening quantity. Review and confirm. **Edit tool** changes its name/minimum; its code and unit remain stable. **Manage quantity** records a warehouse receipt or physical count with a reason. This updates only warehouse tools and leaves rig holdings intact. Low availability is flagged against the tool's minimum quantity.

For allocations and returns, open **Tools → Rig allocation & return**, select the rig, then choose a tool. The same view is available under **Rig accounts → Tools**. Authorised operational staff choose a source bin, quantity and condition/reason note, review and confirm physical handover. Warehouse tool quantities decrease and rig tool holdings increase equally. Partial returns reverse this movement into the original bin. Product stock is never changed. To change the return storage location, return first, then reconcile the warehouse tool counts with explanatory notes for both bins.

The list shows warehouse quantities, quantities with rigs and total owned for that warehouse. Each product keeps its own unit; tool allocation is not material consumption. History includes the latest 100 tool movements with person, date, bin and note. Assigned crew can view their rig's holdings; authorised operational staff manage quantities. Tool bins cannot be archived while tool quantities or linked rig holdings remain.

Retry a failed response in the same review screen. Durable movement references prevent the same operation from changing quantities twice; opening the tool view repairs interrupted allocation/return history writes from the committed quantity record.
