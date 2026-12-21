# Database schema and setup

Tokyo Bytes uses ERPNext-managed MariaDB for master data, employee records, stock movements and educational order/refund records. The Node API also persists order lifecycle and audit information in its own generated JSON files under backend/data/. Standard ERP tables are created by the Frappe/ERPNext installation. Do not run raw SQL to change them or restore a public database dump.

## Included scripts and data

| File | Purpose |
|---|---|
| schema.json | Custom order/refund DocTypes, inventory reference and optional checkout demonstration fields matching this ZIP's backend |
| setup-schema.mjs | Read-only plan by default; explicit --apply creates wholly missing schema records through ERPNext REST |
| verify-schema.mjs | Read-only check of names, fields, types, options, uniqueness and applicable optionality |
| erp-rest.mjs / schema-tools.mjs | Setup-only REST and validation helpers |
| ../erpnext/seed-menu.mjs | Read-only plan by default; explicit --apply creates missing stock-enabled menu items and prices |
| ../erpnext/menu.csv / menu.json | The 20 sellable codes and their seed prices |
| setup.test.mjs | Tests of schema and menu planning against in-memory ERP substitutes (not live ERP tests) |

## 1. Prepare the ERP site

Use the existing working site. Keep a private backup before schema changes. For a fresh **classroom/demo** site install compatible ERPNext and HRMS, create Tokyo Bytes (PHP), stock UOM Nos, a warehouse, cost center and stock expense account. Use the actual ERP master names in the backend's private environment file. Do not reset the working ERP site, edit existing stock flags automatically, replace historical prices, or change live records for the sake of seeding.

## 2. Connect the setup scripts privately

On an authorized setup computer within the trusted network, open PowerShell at the project root. Use a temporary authorized administrator API credential only for these setup operations. Keep it out of Git, screenshots and saved command history; enter it through prompts. The following code prompts for both parts without echoing them and removes the temporary values when the session section finishes. Use the ERP site's real address if running from a separate machine.

```powershell
$env:ERP_URL = "http://localhost:8080"
function Read-PrivateValue($prompt) {
    $s = Read-Host $prompt -AsSecureString
    $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
}
try {
    $env:ERP_ADMIN_KEY = Read-PrivateValue "Temporary authorized API key"
    $env:ERP_ADMIN_SECRET = Read-PrivateValue "Temporary authorized API secret"

    # Read-only: review the output first.
    node database/setup-schema.mjs
    node erpnext/seed-menu.mjs

    # After reviewing the plans, uncomment ONLY the necessary setup commands:
    # node database/setup-schema.mjs --apply
    # node erpnext/seed-menu.mjs --apply

    node database/verify-schema.mjs
}
finally {
    Remove-Item Env:ERP_ADMIN_KEY,Env:ERP_ADMIN_SECRET,Env:ERP_URL -ErrorAction SilentlyContinue
    Remove-Item Function:Read-PrivateValue -ErrorAction SilentlyContinue
}
```

A schema plan with missing records exits nonzero; it is not a deployment failure by itself. Do not apply if any REVIEW/conflict appears. Use one setup operator, not concurrent script runs; a failed create may leave earlier new records in place. Rerun the read-only checks and resolve the remaining items without deleting any records. Revoke temporary administrator credentials after use. The scripts intentionally do not auto-create users or grant integration access.

### Alternative: manual schema configuration (existing or new sites)

If an existing custom DocType has missing or incompatible fields, the script refuses to overwrite it. In ERPNext, search DocType, open the existing record and add/adjust only the required fields from schema.json with authorized administrator review. Preserve unrelated fields, roles and permissions. For a new custom DocType, select an installed module (the script defaults to Custom; if needed, set ERP_SCHEMA_MODULE to a valid existing Module Def), keep Custom enabled, non-submittable, name using field:order_no and ensure order_no is required and unique. The new DocType script grants System Manager only the necessary setup permissions; assign integration access separately. A mismatch involving a Property Setter or overridden field should be inspected in Customize Form. Do not delete or rename existing records to force a migration. Verify the document name equals order_no using a backend-created test record.

For Stock Entry, the optional unique Data field custom_tokyo_bytes_order_no is required by the application when issuing inventory, but must NOT be globally mandatory. Ordinary restocks must not need an order number. Verify exact fieldname in Customize Form. The script only creates it if missing, never modifies it.

### ERP demonstration checkout extension

The current backend implements an optional ERP mode demonstration setting. In Tokyo Bytes Order Record, confirm the following fields from schema.json in addition to the ordinary cash and inventory fields:

| Fieldname | Type | Allowed value or meaning |
|---|---|---|
| payment_method | Select | Cash, Online Demo (one per line) |
| demo_transaction | Check | marks simulated payment/discount record |
| payment_provider | Data | simulated provider; optional for cash |
| subtotal | Currency | total before discount |
| discount_type | Select | none, senior, pwd (one per line) |
| discount_amount | Currency | demonstration discount amount |
| discount_verified | Check | cashier verification |

These additional fields must not make ordinary cash checkout fail. Leave them optional (Check defaults 0; discount_type default none). Existing fields with compatible choices may be retained. Only after schema verification, permissions and safe test readiness, set ERP_DEMO_CHECKOUT=true in the private backend environment, restart the Node API and check the menu capability flags. If unset/false, ERP mode offers cash-only checkout; mock mode always enables the demo options. These are educational transactions, not real provider settlement or legal discount/tax calculations.

## 3. Seed menu and stock

The seeder creates absent stock/sales items using is_stock_item=1 and stock UOM Nos; it does not convert an existing non-stock item, change an existing price, duplicate a price or post any stock. Resolve conflicts with the authorized operator. If the business site already works, skip seeding and verify prices/menu instead.

Opening stock requires real demo-site quantities and appropriate positive valuation rates/accounts. In ERPNext enter a submitted Material Receipt or approved Stock Reconciliation into the chosen warehouse. Use the menu file for item codes; do not use selling prices as valuation rates automatically. Verify Stock Balance and Stock Ledger. A new Item without a stock entry can legitimately have zero available stock.

## 4. Permissions and validation

Retain a dedicated Tokyo Bytes Integration user and role, separate from temporary administrator setup credentials and personal employee accounts. Give Read on Item, Item Price, Bin and required linked records (Company, Warehouse, UOM, Account, Cost Center, Stock Entry Type where applicable); Read/Create on both custom records; Write on Order Record for inventory updates; Read/Create/Write/Submit on Stock Entry for Material Issue. Add only permissions that are proven necessary. Do not give the runtime integration account System Manager just to bypass errors.

Use HRMS to create/link approved Employee records and individual ERP users as needed. Frontend staff-key authentication remains separate.

Run the read-only schema verifier after setup, and then validate the integration user's actual permissions using a complete ERP-mode order. Confirm the paid record's fields, the stock entry order reference and actual quantity reduction when preparation starts, refund eligibility, and separate-machine API communication. The custom records are educational transaction records, not automatically posted standard Sales Invoices or Payment Entries.

Run offline setup tests from the project root:

```powershell
node --test database/setup.test.mjs
npm --prefix backend test
```

The schema scripts do not prove that the actual deployment has compatible permissions, valid valuation accounts or ERP custom field metadata. A fresh real ERPNext installation and live demo must be verified on your team's machine.

References: [Frappe REST API](https://docs.frappe.io/framework/user/en/guides/integration/rest_api), [ERPNext Stock Entry](https://docs.frappe.io/erpnext/stock-entry).
