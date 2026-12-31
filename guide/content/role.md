# Roles and permissions

Open **More → My account** to check your role, home warehouse and assignments. Find your role below to see whose requests you can review and which records you can manage.

## Field and maintenance roles

| Role | Who you work with | What you can do |
| --- | --- | --- |
| Driller | One assigned rig | View your rig account, request or return stock for that rig, and track your own requests. |
| Senior driller | One or more assigned rigs | Open each assigned rig account and choose the rig for each request. You can track your own submissions but cannot approve crew requests. |
| Fitter | Maintenance department | Submit take and return requests for Maintenance and track your own submissions. You do not need a rig assignment. |
| Maintenance manager | Maintenance in your assigned warehouse | Submit, review, approve or reject Maintenance requests at that warehouse. Other departments and rig accounts are outside this role. |

Use **Search stock** to find a product and **Scan bin** to check a location. These roles do not have the combined Inventory dashboard or system administration.

- [Submit a take or return request](../stock-request/)
- [Check kit contents and sign equipment out or back in](../equipment/)
- [Review a request](../approval/)

## Warehouse and management roles

These five roles can open **Home → Inventory** or **More → Warehouse tools → Inventory**. Search stock, tools and equipment together, check availability and print selected results. Rig holdings are optional.

Within your access area, you can submit stock requests for rigs or departments, review requests, receive stock, manage orders and check rig accounts.

| Role | Access area | Typical tasks |
| --- | --- | --- |
| Warehouse manager | Assigned warehouse | Review take and return requests, receive deliveries, check stock and prepare dispatches. |
| Senior drilling manager | All rigs at the assigned warehouse | Review rig holdings and usage, submit requests for crews and approve requests. No personal rig assignment is needed. |
| General manager | All warehouses | Compare stock and rig activity across QLD, NSW and Townsville and manage operations across sites. |
| Administrator 2 | All warehouses | Manage daily operations across sites. User management, integrations and system settings require Administrator access. |
| Administrator | All warehouses and system settings | Perform operational tasks, approve join requests, manage accounts and roles, configure integrations and maintain warehouse layouts. |

General manager and Administrator 2 both have cross-warehouse operational access. Only **Administrator** can change another user's role, edit warehouse locations or delete a product or tool.

- [Search and print inventory](../stock-setup/#inventory)
- [Review rig usage](../rig-usage/)
- [Manage tool allocations](../tool/)
- [Prepare an order](../order/)
- [Manage warehouse locations](../warehouse-map/)

## If a button or rig is missing

1. Check your role and assignments under **More → My account**.
2. Check the selected warehouse. Townsville has its own inventory.
3. Ask an administrator to check your role, warehouse, rig membership and whether the feature is enabled. Include the screen name and the action you were trying to take.

## Custom permissions

In **Users**, edit a non-administrator account and open **Custom permissions**. The role and warehouse set the maximum access. Search for an action and switch on its restriction to deny it. Viewing a list, opening details, exporting and making changes are separate actions. Review all related actions when restricting access.

Name the policy and choose **Save permissions**. The server checks it on the next authenticated request. An action may still appear on screen. Copy a named policy to another user to start from the same restrictions. Each copy is independent. To remove restrictions, select **Use role defaults** and save permissions. Save any changes to role or warehouse separately.
