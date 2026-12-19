# Rig material usage

Open **More > Rig accounts > Material usage**, or use the shortcut in **Reports**.
For one rig, open its account and select **Usage**. These tabs retain the existing
report permissions for authorised staff; the rig tab stays locked to that rig. The dashboard
is available to administrators, Administrator 2, general managers, warehouse
managers and senior drilling managers. Regional managers see activity from their
assigned warehouse; other operational managers can compare both warehouses.

## Choose a period

Choose Week, Month or Year and enter a date within that period, then select
**Apply date**. Weeks start on Monday. Months and years follow the calendar.
All boundaries and chart dates use Brisbane time. The displayed end date is
exclusive: a December report ends just before 1 January begins.

## What usage means

**Net issued = issued minus returned during the reporting period.** This is a
measure of materials supplied to rigs, not proof of physical consumption on site.
A return in December can relate to a November issue, so December net issued may
be negative. Negative quantities remain visible rather than being changed to zero.

The report counts approved take/return request lines once, using the approval
record. Trip issues use those same request records and are not counted again.
Dispatched rig orders are included on their actual dispatch date, once even when
later marked Completed. Allocation movements, pending requests, customer orders,
warehouse transfers, stock corrections and supplier receipts are excluded.
Standalone legacy take/return movements without a linked request are also included.
Linked movements are not added to their request again, avoiding duplicate usage
from retried or compensated approvals. Undated or invalid-date records cannot be
assigned to a period and are omitted. The dashboard does not alter historic records.

## Read the charts

Choose a material by product name or SKU. Charts compare that material's quantities
between rigs. No total adds together different materials or units. If a product has
multiple historic units, use the separate unit rows in the detail table; its charts
are withheld. Older records with no unit use the current product unit.

The rig comparison chart shows the top ten rigs by net issued for the selected
material. Bars to the left of centre represent net returns. The trend chart compares
issues and returns per day for a week/month, or per month for a year. Scroll the
chart horizontally on smaller screens. Values remain available as text.

Use the rig selector for one rig's view. The detail table shows every rig/material
combination, issued quantity, returned quantity, net quantity and unit. Search the
detail and use its page controls; on a phone scroll horizontally to see all columns.
Table headers remain visible while scrolling its rows.

Known previous rig numbers are grouped with the same stable rig ID. Unlinked legacy
names remain separate rather than being guessed into another rig. Lines without
any rig assignment are excluded and reported separately.

## Pricing later

Prices are not configured and this report does not infer monetary totals. A future
cost feature should record unit price, currency and effective time on each issue
and return. Adding a current product price must not silently reprice past periods.
Until pricing is implemented, compare material quantities only.

## Tools inventory

Open **Rig accounts → a rig → Tools**. This tracks reusable tools linked to the stock catalogue, separately from consumable usage, equipment loans and the existing free-text **Contents & pickup** list. Existing lists and past take requests are not converted into holdings automatically; reconcile actual quantities first.

Search by product name or SKU, or choose **Browse warehouse stock**. Authorised operational staff can **Allocate** a quantity from an active bin after physical handover. Choose a source, enter the quantity and a reason/condition note, review the movement and confirm. Warehouse on-hand and available stock decrease; the rig holding increases by the same quantity. Reservations are respected, so stock already held for another request cannot be allocated.

Choose **Return** against a held tool and select its original bin. Enter the returned quantity and condition note, review and confirm. Warehouse stock increases and the rig holding decreases. Partial returns are supported. If storage must change, return first, then use the normal stock transfer flow. Use this workflow rather than a consumable return request for tracked tools to avoid recording the same return twice.

The compact list shows **warehouse on-hand / available**, **this rig / all rigs**, and **total owned**. Totals cover the rig's home warehouse only: total owned equals warehouse on-hand plus all rig holdings linked to that warehouse. Units are kept per product; unlike materials usage, allocation does not mean consumption. Movement history shows the latest 100 tool movements, including date, person, bin, quantity and note. Assigned crew can view their rig's tools; only authorised operational staff can allocate or return. Bins and products with outstanding tool holdings cannot be archived/deleted.

A failed network response can be retried in the same review screen without duplicating the stock movement. Confirmed movements cannot be edited; use a matching return or allocation with an explanatory note to correct a mistake.
