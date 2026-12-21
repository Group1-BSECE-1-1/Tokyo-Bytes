# Tokyo Bytes

**Restaurant Ordering and Fulfillment System**  
Group 1 · BSECE 1-1

Tokyo Bytes is a Japanese-inspired restaurant system that connects customer ordering, cashier payments, kitchen preparation, inventory, and pickup information. It was developed for the Geek Restaurant Business User Requirements v2.0 six-week group project.

The system uses browser-based applications, a Node.js order API, Kong CE, and ERPNext with HRMS. The applications can run on separate computers over a private local network while sharing one order lifecycle and one ERP environment.

> **Classroom project:** Use fictional data and demonstration payments only. This is not a production payment gateway, certified POS, or BIR-compliant receipt system.

## Table of contents

- [Features](#features)
- [Team and responsibilities](#team-and-responsibilities)
- [System architecture](#system-architecture)
- [Repository structure](#repository-structure)
- [Prerequisites](#prerequisites)
- [Local development and testing](#local-development-and-testing)
- [ERPNext and LAN deployment](#erpnext-and-lan-deployment)
- [System manual](#system-manual)
- [API reference](#api-reference)
- [End-to-end acceptance test](#end-to-end-acceptance-test)
- [Troubleshooting](#troubleshooting)
- [Security and data protection](#security-and-data-protection)
- [Known limitations and future improvements](#known-limitations-and-future-improvements)

## Features

| Component | Responsibilities and features |
|---|---|
| ERPNext + HRMS | Company, employee records, users and roles, menu items and prices, warehouse stock, custom order and refund records, stock entries. |
| Kong CE + Node.js API | API routing, CORS, rate limiting, staff authorization, order validation, payment and fulfillment rules, persistence, inventory reservation and deduction, duplicate-request protection. |
| Customer Kiosk | Japanese-inspired menu, categories, product photos, item variants, search, light/dark mode, cart quantities, stock availability, checkout and order number confirmation. |
| Cashier POS | Staff-key login, incoming order search, assisted sales, cash and change calculation, receipt printing, transaction history, reporting, eligible cancellation/refund, stock view, order release and dark mode. |
| Kitchen Display System | Authorized paid-order queue, item quantities, oldest-first sorting, preparing/ready controls, automatic updates, stock information, sound and full-screen controls. |
| Public Order Status Display | Read-only PAYMENT, PREPARING and READY columns, automatic refresh, public order numbers only, light/dark display theme. |

Cash is the standard supported payment flow. Demonstration online providers and discounts are available according to the backend's capability settings. There is no actual GCash, bank, card, or QR payment settlement.

This README describes the uploaded Tokyo-Bytes-main source, including the optional ERP demonstration checkout flag. Live ERP schema, settings and final deployment are verified separately; record the actual deployed Git revision.

## Team and responsibilities

| Member | Name | Assigned component |
|---|---|---|
| 1 | Alwin Ramirez | ERPNext and HRMS: master data, stock, users, permissions and ERP records |
| 2 | Alwin Ramirez | Kong CE and Node.js backend: API gateway, business rules, integration and tests |
| 3 | Jamaillah Dela Cruz| Customer kiosk: menu, search, cart, checkout and order confirmation |
| 4 | Khenjay Militante | Cashier POS: payment, assisted orders, receipts, refunds, inventory and reports |
| 5 | Lourdes Cabatian | Kitchen Display System: paid queue, preparation, inventory issue and readiness |
| 6 | Johnna Bernal | Public display: order status, readability, privacy and automatic updates |

All members share responsibility for Git collaboration, debugging, LAN integration, evidence collection and documentation. Alwin handles two assigned roles; the physical host arrangement may be combined if necessary.

## System architecture

```mermaid
flowchart LR
    K[Customer Kiosk - Member 3]
    C[Cashier POS - Member 4]
    D[Kitchen Display - Member 5]
    T[Public Display - Member 6]
    G[Kong CE - Member 2 :8000]
    A[Node.js Order API - Member 2 :3000]
    J[(Local order JSON)]
    E[ERPNext + HRMS - Member 1 :8080]
    DB[(ERPNext MariaDB)]
    K -->|HTTP REST| G
    C -->|HTTP REST| G
    D -->|HTTP REST| G
    T -->|HTTP REST| G
    G -->|host.docker.internal| A
    A <--> J
    A <-->|ERP REST API| E
    E <--> DB
```

- **Frontend:** HTML, CSS, JavaScript and a local Node.js static server.
- **Gateway:** Kong Community Edition in DB-less mode, running through Docker Compose.
- **Order API:** Node.js 22+ with the built-in HTTP module, server-side validation and JSON persistence.
- **ERP:** Frappe/ERPNext and HRMS, using ERPNext-managed business data and its database.
- **Network:** All integrated client apps send requests to the same Kong proxy. Browsers do not access ERPNext using integration credentials.

### Hosts and ports

| Service | Host | Port |
|---|---|---|
| ERPNext / HRMS web interface | Member 1 host | 8080 |
| Kong HTTP proxy | Member 2 host | 8000 |
| Node.js order API | Member 2 host | 3000 |
| Static frontend server | Each client laptop, loopback only | 5500 |

The browser pages can all use port 5500 because they run locally on different computers. During the final demo, use one shared backend and ERP environment rather than separate mock backends.

### Order lifecycle

```text
Kiosk creates order:  PENDING / RECEIVED
Cashier records cash: PAID / RECEIVED
Kitchen starts:       PAID / PREPARING
Kitchen finishes:     PAID / READY
Cashier releases:     PAID / COMPLETED
```

Payment status and fulfillment status are stored separately. The public board displays PAYMENT for pending orders, PREPARING for active paid orders that are not ready, and READY for ready orders. Completed and cancelled orders are removed from the active board.

Unpaid cancellation releases reserved stock. An eligible full cash refund before preparation records a separate refund and cancels fulfillment. Refunds after preparation or refunds of simulated online payments are not supported by this baseline.

### Inventory flow

When inventory is enabled, the API reserves sellable quantities on order creation. Available quantity is physical quantity minus active reservations. Starting preparation deducts physical stock; ERP mode uses a submitted Material Issue Stock Entry with a unique order reference. Successful deduction is linked to the order. Cancellation or eligible refund before preparation releases the reservation.

This is item/serving-level inventory, not a complete ingredient or recipe/BOM system.

## Repository structure

```text
Tokyo-Bytes/
├── README.md
├── .gitignore
├── apps/
│   ├── config.js                # Local gateway URL
│   ├── serve.js                 # Local frontend server
│   ├── local-practice-proxy.cjs # Mock-practice proxy only
│   ├── shared/                 # API client, cart, inventory and styling
│   ├── kiosk/                  # Customer ordering, checkout, theme, images
│   ├── cashier/                # Staff POS, payments, history, receipt, theme
│   ├── kitchen/                # Preparation queue and status controls
│   └── display/                # Public order status screen
├── backend/
│   ├── .env.example            # Configuration template, not real secrets
│   ├── package.json
│   ├── server.js                # Order API and ERP integration
│   ├── inventory.js             # Stock and material issue logic
│   └── data/                    # Generated runtime data; never commit
├── gateway/
│   ├── compose.yaml             # Kong container
│   └── kong.yml                 # Services, routes, CORS, rate limiting
├── erpnext/
│   ├── apps.json                # ERPNext and HRMS build manifest
│   ├── menu.csv                 # Menu data and prices
│   ├── menu.json                # Mock menu and ERP item codes
│   └── seed-menu.mjs            # Stock-enabled, additive menu setup
├── database/                    # Custom schema, setup scripts and read-only verifier
├── tests/
│   └── api.test.js              # Automated tests
└── docs/                       # Existing API notes and test/evidence records
```

The source includes the API Dictionary, architecture diagrams, System Manual and [database setup scripts](database/README.md). Add actual deployment evidence and completed [network/test records](docs/network-and-tests.md) to the final submission.

## Prerequisites

- Windows 10/11 with PowerShell (commands below assume Windows).
- Node.js 22 or newer and Git on the participating computers.
- VS Code or another text editor.
- Docker Desktop with WSL 2 and Docker Compose on the ERP and gateway host computers.
- Frappe, ERPNext and HRMS from a compatible version family (the project guide uses v16).
- A private LAN or approved VPN with working connectivity between the hosts.

The four frontend-only laptops do not require their own ERPNext or Docker installation.

Check installed tools:

```powershell
node --version
npm.cmd --version
git --version
```

On the Docker hosts:

```powershell
docker --version
docker compose version
```

## Local development and testing

If the project is not already on your computer, clone it and select the team's agreed integration branch:

```powershell
cd C:\
git clone https://github.com/Group1-BSECE-1-1/Tokyo-Bytes.git
cd Tokyo-Bytes
git branch -a
```

If already cloned, do not clone again. Check `git status` and preserve local edits before updating. Use `git switch inventory-integration` only if that branch is still the team's integration target; use `main` if the leader has merged the final version there.

### 1. Configure the local mock backend

From the project root:

```powershell
cd backend
# Copy only when no .env exists.
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Keep `MODE=mock` for individual practice. Use `HOST=127.0.0.1` with the local practice proxy, and use `HOST=0.0.0.0` when Kong on Docker needs to reach the Node host. Generate two different staff keys privately; the backend requires each to have at least 12 characters.

```powershell
node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"
```

Run the command separately for each role. Enter the generated values in the private `backend/.env` file; never paste them into GitHub or browser source. Example field names:

```dotenv
PORT=3000
HOST=127.0.0.1
MODE=mock
ERP_URL=http://localhost:8080
ERP_KEY=
ERP_SECRET=
ERP_PRICE_LIST=Tokyo Bytes Selling
CASHIER_KEY=
KITCHEN_KEY=
INVENTORY_ENABLED=true
LOW_STOCK_THRESHOLD=5
```

The credential fields are intentionally blank. Fill the required values privately in your local .env. Preserve any ERP configuration already in your working .env.

```powershell
npm.cmd test
npm.cmd start
```

Keep this terminal open.

### 2. Start the local practice proxy or Kong

For local mock practice without Docker, open another terminal at the repository root:

```powershell
node apps/local-practice-proxy.cjs
```

For real Kong testing instead, ensure Docker Desktop is running and the backend binds to the required host interface. Open another terminal:

```powershell
cd C:\Tokyo-Bytes\gateway
docker compose up -d
docker compose ps
curl.exe http://localhost:8000/api/v1/health
```

Use only one proxy on port 8000. The local practice proxy is not Kong and must not be used as a replacement during integrated deployment.

### 3. Open the frontend

In `apps/config.js`, set the local practice gateway URL:

```javascript
window.API_BASE = "http://localhost:8000/api/v1";
```

From the repository root, in another terminal:

```powershell
node apps/serve.js
```

Open the pages in your browser:

| Component | Local URL |
|---|---|
| Kiosk | [http://localhost:5500/kiosk/](http://localhost:5500/kiosk/) |
| Cashier | [http://localhost:5500/cashier/](http://localhost:5500/cashier/) |
| Kitchen | [http://localhost:5500/kitchen/](http://localhost:5500/kitchen/) |
| Public display | [http://localhost:5500/display/](http://localhost:5500/display/) |

Retain the trailing slash so relative stylesheets and scripts resolve correctly. Cashier and kitchen use their respective local staff keys. Kiosk and public display require no staff login.

## ERPNext and LAN deployment

### 1. Prepare ERPNext and HRMS (Member 1)

Use the team's existing working site. For an installation created using the original project guide, the following startup commands are an example; adjust the Compose project, filename and site name to the actual installation:

```powershell
cd C:\frappe_docker
docker compose -p tokyoerp -f tokyo.yml up -d
docker compose -p tokyoerp -f tokyo.yml ps
docker compose -p tokyoerp -f tokyo.yml exec backend bench --site frontend list-apps
```

Verify that ERPNext and HRMS are installed. Open the ERPNext site at `http://localhost:8080` on the host.

For a new installation, use the compatible Frappe Docker deployment procedure and the project's [apps.json](erpnext/apps.json) build manifest. The upstream ERPNext framework and live Docker volumes are not bundled in this repository. Use a custom image containing both ERPNext and HRMS; install the apps on the site and keep app versions compatible. See [Frappe Docker](https://github.com/frappe/frappe_docker) for the upstream setup.

Prepare or verify these records in ERPNext:

1. Company Tokyo Bytes, currency PHP; an active warehouse, stock UOM (Nos), cost center and stock expense account.
2. Item Groups: Main Dishes, Drinks and Desserts. Import or verify the 20 sellable item codes in [menu.csv](erpnext/menu.csv), including sizes and variants.
3. Selling price list Tokyo Bytes Selling, currency PHP; exactly one valid price per sellable code in that list.
4. Active sales items with **Maintain Stock** enabled when using inventory. Establish opening quantities with authorized Stock Reconciliation or Material Receipt and valid valuation/accounting settings.
5. The custom order and refund DocTypes and Stock Entry reference field specified below.
6. An authorized dedicated integration user with the necessary limited REST permissions.
7. HRMS employees, departments and designations; create and link individual approved ERPNext users if required. These are separate from the web POS and kitchen staff-key logins.

**Database setup:** See [database/README.md](database/README.md) for the stock-enabled menu seeder, schema plan and read-only verifier. Scripts are read-only by default and create missing records only with explicit --apply. They refuse conflicting existing data; no stock quantities are automatically posted. Skip seeding if the existing site is already configured.

#### Custom ERP records

Both custom DocTypes are non-submittable and must use the unique required `order_no` field as the document name (`field:order_no`). Use exact fieldnames, even if visible labels differ. Do not create duplicate fields or reset an existing valid site.

**Tokyo Bytes Order Record**

| Fieldname | Field type / options |
|---|---|
| order_no | Data, required, unique |
| total, amount_received, change_amount | Currency |
| payment_status | Select: PAID |
| payment_method | Select: Cash, Online Demo (one option per line) |
| cashier | Data |
| items_json | Long Text |
| paid_at | Datetime |
| inventory_status | Select: NOT_TRACKED, RESERVED, DEDUCTION_PENDING, DEDUCTED, RELEASED (one option per line) |
| stock_entry_reference | Link: Stock Entry |
| inventory_deducted_at | Datetime |
| demo_transaction, discount_verified | Check, default 0 |
| payment_provider | Data, optional |
| subtotal, discount_amount | Currency, optional |
| discount_type | Select: none, senior, pwd; default none |

**Tokyo Bytes Refund Record**

| Fieldname | Field type / options |
|---|---|
| order_no | Data, required, unique |
| refund_amount | Currency |
| refund_reason | Small Text |
| refund_status | Select: REFUNDED |
| refunded_at | Datetime |
| cashier | Data |
| original_erp_record | Link: Tokyo Bytes Order Record |

In Customize Form for **Stock Entry**, add the unique Data field `custom_tokyo_bytes_order_no` if absent. Do not make it globally required, since ordinary stock receipts have no restaurant order number.

Grant the integration user only the necessary permissions: read Items, Item Prices, Bins and required reference records; read/create custom order and refund records; write the order inventory reference; read/create/write/submit Stock Entry for Material Issue. Verify that the integration user cannot access unrelated confidential records. Do not use System Manager permissions just to bypass an error.

### 2. Configure the shared backend (Member 2)

Connect participating devices to the same trusted network. Run `ipconfig` on both hosts and note their current IPv4 addresses. Use the actual Member 1 address for ERPNext and actual Member 2 address for Kong; hotspot addresses can change.

Stop any private mock backend or practice proxy that is no longer needed. On Member 2, edit `backend/.env` privately. This example uses placeholders and must be adapted to the actual ERP records:

```dotenv
PORT=3000
HOST=0.0.0.0
MODE=erp
ERP_DEMO_CHECKOUT=false
ERP_URL=http://<M1-IP>:8080
ERP_KEY=
ERP_SECRET=
ERP_PRICE_LIST=Tokyo Bytes Selling
CASHIER_KEY=
KITCHEN_KEY=
INVENTORY_ENABLED=true
ERP_COMPANY=Tokyo Bytes
ERP_WAREHOUSE=Tokyo Bytes Food Warehouse - TB
ERP_STOCK_UOM=Nos
ERP_TIME_ZONE=Asia/Manila
LOW_STOCK_THRESHOLD=5
ERP_STOCK_EXPENSE_ACCOUNT=<actual-expense-account>
ERP_COST_CENTER=<actual-cost-center>
```

Use actual ERPNext names for warehouse, company, account and cost center. Do not put the real contents of .env in Git.

Start the backend:

```powershell
cd C:\Tokyo-Bytes\backend
npm.cmd start
```

In another terminal:

```powershell
cd C:\Tokyo-Bytes\gateway
docker compose up -d
docker compose ps
curl.exe http://localhost:8000/api/v1/health
$m = Invoke-RestMethod http://localhost:8000/api/v1/menu
$m.data.Count
$m | Select-Object inventory_enabled,online_demo,discount_demo
```

Expected integration health: `ok: true`, `mode: erp`. Verify the 20 configured menu entries and stock fields. A healthy gateway alone is not proof that ERPNext menu or payment integration works.

#### Payment and discount demonstration settings

The included backend returns `online_demo` and `discount_demo` as true in mock mode. In ERP mode both default to false; both become true only when `ERP_DEMO_CHECKOUT=true` is explicitly set.

Before enabling the ERP demo option, prepare and verify the fields in [database/schema.json](database/schema.json) using the [database setup guide](database/README.md). In your private backend environment set `ERP_DEMO_CHECKOUT=true`, restart the Node API, then verify both menu flags and a matching test payment record in ERPNext. Leave the flag false for ordinary cash-only ERP checkout.

All e-wallet/bank choices and discount amounts are educational simulations, even when enabled in ERP mode. Do not use real money or represent the demo as a real payment service.

### 3. Connect Members 3–6 to Member 2

On each frontend computer, replace the example address below with Member 2's actual IPv4 address:

```powershell
Test-NetConnection <M2-IP> -Port 8000
curl.exe http://<M2-IP>:8000/api/v1/health
curl.exe http://<M2-IP>:8000/api/v1/menu
```

Substitute the IP before running the commands. Configure `apps/config.js`:

```javascript
window.API_BASE = "http://<M2-IP>:8000/api/v1";
```

Start the local frontend from the project root:

```powershell
node apps/serve.js
```

Open the appropriate page listed above. Member 2 provides the distinct staff keys to the cashier and kitchen members privately. Do not share the ERP integration token with frontend users.

If needed, allow the ERP web port (8080) and Kong proxy port (8000) only on the trusted network/profile. Kong needs access to the upstream Node API through Docker Desktop's `host.docker.internal:3000`. Do not expose the ERP database, gateway administration or staff services publicly.

### 4. Daily startup and shutdown

Start ERPNext/HRMS first, then Node.js backend, Kong and frontend servers. Stop in reverse order using Ctrl+C for Node processes and `docker compose stop` for Docker services. Preserve runtime data and database volumes. Never use `down -v` or delete `backend/data/` as a normal shutdown step.

## System manual

### Kiosk — Member 3

Browse or search the menu, select a food variant, add it to the cart and adjust quantities. Review the order and confirm. Keep the order number and proceed to the cashier. The displayed total is verified by the backend. If submission times out, retry the same pending request and ask staff to verify before reloading; a reload can lose in-memory retry information.

### Cashier — Member 4

Sign in with the cashier key. Find the incoming order number or create an assisted order for a walk-in customer. Enter cash received and verify change before confirming payment. View/print the receipt and use history, reports and inventory as needed. Cancel eligible unpaid orders or issue a supported full cash refund before preparation. Complete a ready order when the customer collects it. Do not take payment twice after an uncertain response.

### Kitchen — Member 5

Sign in with the kitchen key. Only paid active orders are available. Review the order number, items and quantities. Select Start Preparing, which triggers physical deduction when inventory is enabled. When finished, select Mark Ready. Refresh/retry the same action after an uncertain response; do not issue duplicate stock entries manually.

### Public display — Member 6

Open the read-only TV display. It automatically refreshes public order numbers under PAYMENT, PREPARING and READY. Use full-screen browser mode when presenting. Completed and cancelled orders disappear; customer and payment details are not displayed.

## API reference

Base URL: `http://<M2-IP>:8000/api/v1`

All JSON requests use `Content-Type: application/json`. Protected operations require the appropriate `X-Staff-Key` header. Never put a real key in a README example.

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | /health | Public | Backend health and mode |
| GET | /menu | Public | Menu, prices, stock and capability flags |
| POST | /orders | Public kiosk; cashier key for assisted source | Create order using request ID and cart |
| GET | /orders | Cashier | Active orders |
| GET | /orders/history | Cashier | Transaction history |
| GET | /orders/{order_no} | Cashier | Single order |
| PATCH | /orders/{order_no}/payment | Cashier | Record payment |
| PATCH | /orders/{order_no}/cancel | Cashier | Cancel eligible unpaid order |
| PATCH | /orders/{order_no}/refund | Cashier | Full eligible cash refund |
| GET | /inventory | Cashier | Physical, reserved and available stock |
| GET | /kitchen/orders | Kitchen | Paid active tickets |
| PATCH | /orders/{order_no}/preparing | Kitchen | Start preparation and issue stock if enabled |
| PATCH | /orders/{order_no}/ready | Kitchen | Mark order ready |
| PATCH | /orders/{order_no}/complete | Cashier | Release ready order |
| GET | /display/orders | Public | Public order numbers and display columns |

Example cash order body for POST /orders:

```json
{
  "request_id": "demo-order-0001",
  "source": "kiosk",
  "items": [
    {"item_code": "M001-ORG", "qty": 1},
    {"item_code": "D001-M", "qty": 2}
  ]
}
```

Use a new unique request ID for each new order; reuse it only for the identical retry. The API recalculates the price from approved menu data. For the provided menu price example, the total is PHP 679 and a PHP 700 cash payment yields PHP 21 change. Always use the actual returned price and order number.

Typical errors: 400 invalid request, 401 missing/incorrect staff key, 403 wrong role, 404 unknown order, 409 invalid state/stock conflict, 429 rate limit, and 502/503 upstream or ERP error. Investigate the error before retrying an uncertain payment or stock issue.

## End-to-end acceptance test

Use the same public order number throughout the test.

| Step | Member | Expected evidence |
|---|---|---|
| 1 | 1 | ERPNext/HRMS, official menu and opening stock |
| 2 | 2 | Running API, Kong container, health in ERP mode, menu request |
| 3 | 3 | Submit a menu order and receive an order number |
| 4 | 6 | Same number under PAYMENT |
| 5 | 5 | Unpaid order absent from kitchen queue |
| 6 | 4 | Record successful demo cash payment and change |
| 7 | 1 | Same order number in Tokyo Bytes Order Record |
| 8 | 5 | Start Preparing; paid ticket changes status |
| 9 | 1 and 6 | Stock Entry and updated stock if enabled; PREPARING on display |
| 10 | 5 and 6 | Mark Ready; same order number moves to READY |
| 11 | 4 | Complete/release order; receipt and history available |
| 12 | 5 and 6 | Completed order removed from both active views |
| 13 | 2 | Kong logs showing actual client API communication |

### Automated and negative tests

From the repository root:

```powershell
cd backend
npm.cmd test
```

The uploaded source was tested offline: two passing automated tests covering mock lifecycle, validation, authorization, duplicate protection and persistence, plus simulated ERP inventory adapter recovery and conflicting Stock Entry rejection. This is not proof of successful real ERP or remote-machine deployment. Re-run tests on the revision actually deployed.

Run the setup script tests from the repository root with `node --test database/setup.test.mjs`. Also test empty cart, insufficient tender, unavailable stock, wrong role/key, invalid order transitions, duplicate submission and an interrupted API response. Record actual results instead of assuming they pass.

### Separate-machine deployment evidence

Show the backend host and a physically separate client computer. Record their hostnames and actual addresses, running service/container status, API response from the client, and gateway access logs. A VPN is acceptable only if it is authorized and the separate-machine requirement is proven. Capture real screenshots and logs for the group submission, with sensitive values hidden.

Optional evidence commands:

```powershell
hostname
ipconfig
# On Member 2's gateway host:
docker compose ps
docker compose logs --tail 50 kong
# On a client (replace M2-IP):
curl.exe http://<M2-IP>:8000/api/v1/health
```

Complete the test and record the actual deployed Git revision with `git rev-parse HEAD`.

## Troubleshooting

| Issue | Check or fix |
|---|---|
| Cannot reach API | Confirm actual M2 IP, same trusted LAN, backend and Kong running, firewall/client isolation and apps/config.js. |
| Gateway 502/503 | Check Node API on localhost:3000, Kong logs, upstream address and ERP connectivity. |
| Wrong staff key | Use the correct role-specific key privately; do not use an ERP password. |
| Kiosk/page has no styling | Open the page with its trailing slash; check relative CSS/script paths and refresh. |
| Missing menu items | Check exact item codes, enabled sales flags, matching price list, currency and duplicate/missing prices. |
| Out-of-stock product | Verify warehouse Bin balances and existing reservations; replenish with approved ERP stock operation. |
| ERP payment/stock failure | Inspect ERP schema, permissions, warehouse/accounts and backend logs. Reconcile the same order; do not take cash or deduct stock twice. |
| Online demo or discount disabled | Check GET /menu capability flags and backend revision; never force true only in the frontend. |
| Git pull blocked by local edits | Preserve or commit relevant work safely; resolve conflicts with the team rather than force-checkout. |
| Orders not removed from board | Ensure READY order was completed/released, allow the next refresh and verify backend status. |

## Security and data protection

- Keep actual `backend/.env` files, staff keys, ERP API keys/secrets, passwords, database backups, live order data, private logs and employee personal data outside GitHub.
- Keep `.env.example` sanitized with placeholders only. Review its contents before committing.
- Provide the ERP integration account only the minimum required permissions. Staff keys are separate from ERPNext employee accounts and are entered privately in the application.
- Do not paste secrets in `apps/config.js`, Kong YAML, screenshots, Git commit messages or test exports.
- Inspect `git status` and staged changes before pushing. If a secret was previously committed, rotate/revoke it promptly; deleting the file from the latest commit does not remove it from Git history.
- Use a trusted classroom network. The current HTTP deployment does not provide production-grade transport encryption or individual web-app sessions.

To contribute after syncing the branch agreed by the group, stage only the files you actually changed, review the staged diff, commit and push through the team's review process.

```powershell
git status
git add README.md
git diff --cached
git commit -m "Update Tokyo Bytes project README"
```

## Known limitations and future improvements

- The custom ERP order/refund DocTypes are educational transaction records, not automatically submitted Sales Invoices, Payment Entries, or official tax receipts. Stock-enabled Material Issues are separate ERP stock transactions.
- Online payments and discounts are simulations, not real provider settlement or legal/tax compliance.
- Refunds are restricted to eligible full cash refunds before food preparation in this implementation.
- Inventory is tracked per sellable item; ingredient recipes, complete accounting automation, multi-branch stock and replenishment planning are outside the current scope.
- Web staff authentication uses shared role-specific classroom keys, not individual ERPNext user sessions.
- Node order state uses local JSON in one backend process; production scalability would require durable transactional storage and stronger recovery/security.
- Actual ERP configuration, remote network paths, deployed features and final acceptance results must be verified on the group's own deployment.

Future improvements include individual staff sessions, TLS, a transactional database, ingredient-level inventory, approved automatic accounting integration, and a properly authorized production payment provider.

---

Developed by **Tokyo Bytes — Group 1, BSECE 1-1** for the six-week restaurant system project.
