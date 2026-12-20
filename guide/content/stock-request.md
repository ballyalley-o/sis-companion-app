# Request or return stock

## Before you begin

Confirm the warehouse, person collecting or returning, rig or department, and item identity. A stock return records stock coming back; it is separate from equipment loan return.

## Submit a request

1. Open More, then New stock request.
2. Choose Take stock or Return stock.
3. Choose the warehouse and person collecting or returning. Choose **Rig** or **Department**, then select the recipient. Department choices are Maintenance, SIS, Legion and Other.
4. Search for each item and choose its bin. For an item without a stock location, choose the requested receiving bin.
5. Set the quantity and add useful notes such as a job or hole reference.
6. Submit, then open the request to track its status.

## When the bin is short

The quantity control lets you request the full amount required. A warning identifies a shortage in the selected bin. Warehouse staff review all bins before deciding whether to purchase.

A submitted request does not reserve stock. Approval still checks the actual stock in the selected bins.

## Follow your request

Open More, then Stock requests. Review the status and audit trail. Awaiting purchase means the warehouse is arranging a shortage purchase; it does not mean the supplier has received an order.

[See the approval process](../approval/) or [learn how shortage purchases work](../purchasing/).

## Who can request for each recipient?

- **Administrator, Administrator 2 and General manager:** choose a rig or department in either warehouse. These accounts have no personal rig or department assignment.
- **Senior drilling manager and Warehouse manager:** choose any rig or department in their assigned state. Senior drilling managers can oversee the entire state without being assigned as crew to one rig.
- **Senior driller:** choose from multiple rigs assigned to their account in their warehouse.
- **Driller:** choose their assigned rig.
- **Maintenance manager:** belongs to Maintenance, without a rig membership. Creates, reviews, approves and rejects Maintenance requests in their assigned state, including requests submitted by fitters. Other departments, other states and system administration remain restricted. Purchase drafts can be requested; warehouse staff handle Zoho PO linking.
- **Fitter:** requests are assigned to the Maintenance department in their warehouse. No rig assignment is required.

An administrator manages account roles and crew rig assignments in Users & roles.
Creating a request on behalf of a rig or department does not change your account
affiliation. The request retains both the recipient and the person who submitted
it. On approval, stock movement history records the recipient too; stock workbook
exports include Rig and Department columns. Existing historical requests keep
their original rig details. Submission still requires normal warehouse approval.

## Submit on behalf of a rig

Administrators and general managers can select QLD or NSW and request stock for any rig based in that warehouse. Senior drilling managers can request for any rig in their assigned state. In **New stock request**, choose Take or Return, select **Rig** under **Submit on behalf of**, search for the rig number and select it. Enter the actual collecting or returning person, add items, review the rig summary and submit. The request records both the selected rig and the signed-in person who submitted it, and still follows the approval workflow.

Drillers and senior drillers continue to see only their assigned rigs. If a rig was just added, select **Refresh assignments**.

## Request date and selected products

Set **Request date** (YYYY-MM-DD); it defaults to today on your device and is saved separately from the submission timestamp. Review the numbered **Selected products** list, which shows product names, SKUs, bins, units and editable quantities.

Switching between QLD and NSW preserves each warehouse’s product selection, quantities, rig/department selection and request date while the form stays open. State chips show the number of selected lines. Submit one request per warehouse; stock bins from another warehouse are never mixed into that submission.

## Customize common items

Choose **Customize** beside Common items. Search products, tick up to 20 shortcuts, remove unwanted choices and save. These preferences belong to your account and the selected warehouse, and follow you across devices. Receiving shortcuts are separate from request shortcuts. Saving no shortcuts hides automatic common suggestions; **Use automatic suggestions** restores the normal frequently-used list. This changes shortcuts only, not stock quantities.

## Add a rig

Administrators can open **More → Rig accounts → Add rig**, enter its number/name, choose QLD or NSW, optionally add a base area and select **Create rig**. Duplicate rig numbers are rejected. The new rig appears in crew-assignment and request choices for its home state. Open the rig account to configure its senior drilling manager and other details.

## Check your request

After choosing a rig, its options collapse. Choose **Change rig** to select another.
Search accepts rig nicknames. Department choices include nicknames configured in Settings.
At the bottom, check item lines and quantities, grouped by unit (for example,
**6 ea · 3 m**). Different units are not added into one quantity.
After submission, **Request recap** lists every product, SKU, bin and quantity.
A pending request does not change stock until it is approved.

The selected rig is highlighted as **Rig no.: 10**, with its nicknames below.
Choose **Change rig** to reopen the list. Legion asset codes remain internal
identifiers and are not used as request selection labels.

Rig options use short labels such as **R01**, **R08**, **R09** and **R21**.
After selecting one, the highlighted panel shows **Rig no.: 21**.

## Choose a different return bin

In a **Return** request, each selected product has **Change return bin (optional)**. Open it, search an active location in the selected warehouse by code or nickname, select the destination and choose **Use return bin**. The quantity you entered stays the same. **Keep current bin** cancels the change. Take requests retain their selected source location.

Submitting a return requests approval; stock and its movement history update when warehouse staff approve it, using the chosen return destination.

## Printable stock request form

Open **More → Warehouse tools → Printable stock request**, or the print-list shortcut in the request form. Suggestions are ranked by the number of approved Take requests in the selected warehouse, counting a product once per request even when it came from multiple bins. Pending requests and returns are excluded. With no picking history, search the catalogue and choose your own products.

Add suggested items individually or use the suggested list, then remove unwanted rows and add other catalogue products or manual items. Quantity may remain blank for handwriting. Choose **0–20 blank rows** (six by default) so crews can write in extra items. **Save form** stores your personal item selection and blank-row count for that warehouse.

Choose Take or Return. Leave requester details blank for a reusable form, or expand **Requester details** to enter name, rig, department, date and time. The printed form has separate Product / item, SKU and Qty / unit columns, blank rows and a signature line. **Print / PDF** opens a preview with a Back option and the browser print / Save as PDF controls; native devices use the system sharing / printing options.

Printing does not submit a request or change stock. Give the signed form to the warehouse team for approval and recording, and complete equipment sign-out separately when required.

### Review consumables already with a rig

In **Rig accounts → Consumable & contents**, current consumable balances use a
compact desktop table with product, SKU, quantity and source location. Search
by product, SKU or recorded location; click a sortable heading or choose **Sort**.
Phones retain compact cards. **Record use** and **Return to warehouse** still
require a quantity, reason, review and confirmation. Existing balance records
continue to leave warehouse stock unchanged. Filtering or sorting does not
change balances or movement history.
