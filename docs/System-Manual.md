# Tokyo Bytes System Manual

Audience: restaurant operators and presentation team. All client apps are served locally on their own browser at localhost:5500 (trailing slash necessary). They use the same Kong gateway on Member 2's machine. Staff keys are provided privately before the demo. Do not print or screenshot actual credentials.

## 1. Kiosk — Member 3

Open http://localhost:5500/kiosk/. Check connection and menu; browse Main Dishes, Drinks and Desserts. Search for an item using the header's search field; clear the field to restore the menu. Use the light/dark button if present in the installed revision. Select variants, add items, review quantities/cart, and choose checkout. Cash is available in ERP mode; discounts and simulated providers appear in mock mode or in ERP mode when the backend explicitly enables ERP_DEMO_CHECKOUT=true and the required ERP schema is ready. Submit once, keep the order number, proceed to cashier. If submission times out, do not reload or submit a different cart before cashier checks whether the same order exists. A disabled item may be out of available stock.

## 2. Cashier — Member 4

Open http://localhost:5500/cashier/. Sign in with the cashier staff key (not ERPNext email, password or API secret). Select the incoming order by its public number or use assisted sale. Verify item quantities and server-derived total. Enter cash received; change is calculated. Confirm payment only after money is received in the classroom simulation. For enabled online or discount demonstrations, verify the selected provider and eligible discount; confirm exact amount. Receipt and transaction views reflect the recorded payment. Cancel eligible unpaid pending orders; for eligible paid cash orders before preparation, refund once and give a reason. Cash refunds are not allowed once preparation begins, or for simulated online payments. Keep original order and refund records. Use inventory tab to see physical, reserved and available quantities. In ERP mode the warehouse is shared with Member 1. After kitchen marks READY, release the order using Complete; it disappears from the active board. History retains it.

## 3. Kitchen display — Member 5

Open http://localhost:5500/kitchen/. Sign in with the kitchen key. Only paid active orders appear; kitchen cannot record payment. Check ticket ID, product names and quantities. Select Start Preparing. The API reserves portions at order creation, then issues physical stock when preparation starts. A submitted ERP Material Issue should reference the same order. Retry the same action if connection fails; never create a duplicate stock issue manually. If a stock or permission error persists, stop and ask M1/M2 to reconcile the record. When food is prepared, mark Ready.

## 4. Public order status — Member 6

Open http://localhost:5500/display/. This public view requires no staff key. Customers see only order numbers in PAYMENT, PREPARING and READY columns. Paid but not started tickets appear in PREPARING column; operational fulfillment state is still RECEIVED until the kitchen starts. Completed/cancelled orders disappear. Check connection and allow automatic refresh. Do not expose cashier history or customer details.

## 5. ERPNext and HRMS — Member 1

Open ERPNext at localhost:8080 on host or its authorized LAN address. ERPNext holds company Tokyo Bytes, menu Items/Item Prices, stock warehouse and Bin balances, employee records, and custom Tokyo Bytes Order Record and Refund Record. Verify sellable prices and stock. Restock in ERP by submitted Material Receipt or approved Stock Reconciliation with appropriate valuation and account, never by just changing a local quantity. Inspect Stock Ledger / Stock Balance and submitted Material Issue, including custom_tokyo_bytes_order_no. Search Employee and verify approved employee records and designations. If personal ERP users are required, link an existing User ID; this does not change staff-key logins. Refer to the [database setup guide](../database/README.md).

## 6. Order lifecycle to demonstrate

| Stage | Operator action | Expected result |
|---|---|---|
| Browse | Kiosk loads ERP menu through gateway | Prices and stock available |
| Order | Submit 1 original curry + 2 medium matcha | Order number, PHP 679, payment pending, quantity reserved |
| Payment | Cashier receives 700 | Paid, change 21; ERP order record |
| Prepare | Kitchen starts paid ticket | Stock deduction / submitted stock entry |
| Ready | Kitchen marks ready | READY on public display |
| Complete | Cashier releases order | Removed from active display; in history |

The amounts above assume original menu data; recheck if you have changed Item Price. A new test order number should be recorded in your acceptance evidence rather than hardcoded.

## 7. Troubleshooting

- Broken page styling: use the trailing slash and check served CSS paths; hard refresh.
- Cannot reach API: check local app config, real Member 2 IPv4, gateway port 8000, local backend port 3000, network and firewall. Do not change MODE to mock to hide a live ERP failure.
- Staff key incorrect: cashier and kitchen keys are different; ask backend member privately. No credentials in console screenshots.
- Payment or inventory failure: do not collect twice or manually duplicate Material Issue. Confirm ERP record and retry the same operation; reconcile unresolved records with Member 1.
- Missing items: check enabled stock/sellable Item, exact menu code, PHP price list and valid Bin / warehouse.
- ERP API 403: check integration user's approved role permissions; avoid administrator credentials.
- Stop applications with Ctrl+C; never delete backend data or ERP volumes for normal shutdown. Back up both on the actual deployment, not in the submission.
