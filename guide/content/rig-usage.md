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
