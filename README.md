# TOKYO BYTES | Complete six-laptop beginner tutorial

**Based on Geek Restaurant Business User Requirements v2.0 (September 2026).** Windows 10/11, PowerShell, Node 22+, Docker Desktop, Frappe/ERPNext/HRMS v16, Kong CE. Read this document from beginning to end. **Sections 0–10 are for individual setup and practice. Do not connect the six laptops until Section 11, the final integration chapter.** All code referred to is already included; do not type it again unless practicing. This is an educational system, not a production POS. Test on a private LAN with fake cash and demo data only.

## 0. What you will build and what is not yet verified

The requirement document names six roles: ERPNext + HRMS, Kong CE, kiosk, cashier, kitchen, public display. We also need an order API (Kong only forwards requests). Member 2 owns the API; if there is a seventh member, give them the API or QA role. The four web apps are plain HTML, CSS and JS. The backend uses Node's built-in HTTP module, not Express or a separate SQL server. It writes a local JSON file; ERPNext is the authoritative live menu/price source and holds a payment record. **The supplied implementation uses a custom ERPNext DocType as the automatic educational sales/payment mapping; ask your teacher to approve this before the final demo. It is NOT a submitted Sales Invoice, Payment Entry, inventory decrement, accounting ledger posting or BIR-compliant receipt.** If standard ERPNext accounting is required, follow the manual Sales Invoice + Payment Entry extension below and confirm whether manual mapping is accepted; an automatic standard accounting integration requires additional configuration and code. HRMS is installed and demonstrated with an employee; it is not a payroll application or the web-app authentication provider.

The mock-mode API test was actually run in Node and passed (see docs/mock-test-results.txt). The real Docker/ERPNext/Kong six-laptop integration and UI browser actions have not been executed here. The guide includes the commands and acceptance test you must perform yourselves. Frappe menus/build instructions can vary with versions; use the exact version family shown, do not mix v15 with v16. Do not present sample evidence as real results.

## 1. Project architecture and individual assignments (overview only)

```
Laptop 3 Kiosk   ─┐
Laptop 4 Cashier ─┤  HTTP over Wi-Fi
Laptop 5 Kitchen ─┼──> Laptop 2 Kong :8000 ──> Node order API :3000
Laptop 6 TV      ─┘                                  │
                                              HTTP REST API
                                                    ▼
                                      Laptop 1 ERPNext + HRMS :8080
```

This is the intended final architecture, not a setup step. Each laptop runs its own assigned application. During individual practice, M2 and M3–M6 use their own separate mock data; do not share orders or change network settings yet. Only ONE backend must run during integration. Only ONE ERPNext must hold the shared demo business data. Each frontend is served locally at http://localhost:5500; different laptops can reuse the same port. Do not open port 5500 to other laptops. The apps use the Kong LAN address. Kong uses `host.docker.internal` to reach the Node API on the same Windows host. Node connects to Member 1's actual LAN address. Never put ERPNext credentials in a browser file.

| Role | Main files | Port | Work |
|---|---|---|---|
| M1 ERP + HRMS | erpnext/ | 8080 | company, employee, items, prices, integration role, transaction mapping |
| M2 gateway + backend | gateway/, backend/, tests/ | 8000,3000 | routes, CORS, state machine, API, persistence, authorization |
| M3 kiosk | apps/kiosk/, apps/shared/cart.js | 5500 | categories, cart, validation and receipt |
| M4 cashier | apps/cashier/ | 5500 | staff key, search, assisted order, payment, release |
| M5 kitchen | apps/kitchen/ | 5500 | paid queue, oldest first, preparing/ready |
| M6 TV | apps/display/ | 5500 | payment/preparing/ready, live polling, public safety |

**Order lifecycle:** `PENDING / RECEIVED` → `PAID / RECEIVED` → `PAID / PREPARING` → `PAID / READY` → `PAID / COMPLETED`. An unpaid cancellation becomes `CANCELLED / CANCELLED`. Two fields, not a single status. TV shows PAYMENT, PREPARING (including paid received), READY, then removes completed/cancelled. Cashier records cash; kitchen cannot edit prices or payments. Paid orders cannot be cancelled in this minimum implementation; refunds require a new approved design.

## 2. Before coding: installation on each laptop

### 2.1 All six members

1. Download VS Code: https://code.visualstudio.com/download . Run the Windows installer; add to PATH when offered.
2. Download Git: https://git-scm.com/downloads . Use default installer options. Create a GitHub account at https://github.com/ .
3. Download Node.js LTS (22 or newer): https://nodejs.org/en/download . Run installer, keep npm selected.
4. Close/reopen PowerShell or VS Code after installation. In VS Code select Terminal > New Terminal. All commands in this guide are PowerShell unless marked otherwise. Enter one command at a time; do not paste the prompt `PS C:\>`.

```powershell
node --version
npm.cmd --version
git --version
git config --global user.name "Your Full Name"
git config --global user.email "your-github-email@example.com"
```

`npm.cmd` works even when PowerShell's script execution policy blocks `npm.ps1`. No execution policy change is required. Open the starter folder: VS Code > File > Open Folder > select Tokyo-Bytes. Make sure extensions are visible in Explorer (View > Show > File name extensions), especially `.env` and `.yml`. Save code with Ctrl+S. HTML is structure, CSS is appearance, JS is behavior, JSON is data, YAML is configuration. A server keeps running in the terminal until Ctrl+C.

### 2.2 M1 and M2 only: WSL and Docker

Open PowerShell as Administrator:

```powershell
wsl --install
```

Restart Windows if requested. Reopen PowerShell:

```powershell
wsl --update
wsl --status
```

Install Docker Desktop for Windows (https://docs.docker.com/desktop/setup/install/windows-install/). Use the WSL 2 backend, start Docker Desktop, and verify:

```powershell
docker --version
docker compose version
docker run hello-world
```

If Docker fails, verify Task Manager > Performance > CPU > Virtualization: Enabled. Consult your teacher/IT administrator before changing BIOS settings. M1 should ideally have 16 GB RAM and ample free storage (40 GB or more recommended); the custom build can consume substantial disk space. M2 can usually use 8–16 GB. Do not install Docker on the other four laptops unless they need it for independent practice.

## 3. Download, folder and GitHub setup

Extract Tokyo-Bytes-Starter.zip to a simple location, e.g. `C:\Tokyo-Bytes` (avoid OneDrive sync or nested duplicate folders). If you extracted to Downloads, use that actual path instead. Copy the entire folder to each laptop, not just its assigned subfolder. Shared imports need the folder structure.

```
Tokyo-Bytes/
  README.md                     this full tutorial
  .gitignore                    ignores secrets and local orders
  erpnext/
    apps.json                   ERPNext + HRMS build manifest
    menu.json                   20 item records; mock data and seed source
    menu.csv                    reference sheet for data entry
    seed-menu.mjs                optional automatic ERPNext menu entry
  backend/
    .env.example                template (no real secrets)
    package.json                start/test commands
    server.js                   main backend entry point
    data/                       created automatically, do not commit
  gateway/
    compose.yaml                Docker service for Kong
    kong.yml                    Kong routes and plugins
  apps/
    config.js                   local practice URL, then Member 2's actual IP
    serve.js                    frontend server entry point
    local-practice-proxy.cjs     optional local-only practice proxy (no Docker)
    shared/                     api.js, cart.js, style.css
    kiosk/                      index.html, app.js
    cashier/                    index.html, app.js
    kitchen/                    index.html, app.js
    display/                    index.html, app.js
  tests/api.test.js             automated mock acceptance checks
  docs/                         API contract and evidence templates
```

### 3.1 Create ONE private group repo (leader only)

GitHub > + > New repository > `Tokyo-Bytes` > Private > do not initialize with a README (already included). Invite all members under Settings > Collaborators. In the extracted root terminal:

```powershell
cd C:\Tokyo-Bytes
git init -b main
git add .
git status
git commit -m "Initial Tokyo Bytes starter project"
git remote add origin https://github.com/YOUR-LEADER/Tokyo-Bytes.git
git push -u origin main
```

Replace the sample URL with your actual repository URL. Authenticate through Git Credential Manager/browser. Never share your GitHub password. Verify `.env` and `backend/data/` are not staged. If the repo already contains work, don't overwrite it; clone it and add these files on a new branch after group agreement.

### 3.2 Members clone and use a branch

Do not clone into the already extracted nonempty folder; choose another path or remove only your own duplicate starter copy after checking it. Example for Member 3:

```powershell
cd C:\
git clone https://github.com/YOUR-LEADER/Tokyo-Bytes.git
cd Tokyo-Bytes
git switch -c member3-kiosk
```

Member 1 uses `member1-erp`, M2 `member2-gateway`, M4 `member4-cashier`, M5 `member5-kitchen`, M6 `member6-display`. Work on assigned files. Coordinate shared files with M2/M3. Save, then stage only your own files (example):

```powershell
git add apps/kiosk
git status
git commit -m "Improve kiosk menu and receipt"
git push -u origin member3-kiosk
```

Open a pull request on GitHub; another member checks code; merge into main. To get group changes later, first commit your own work, then `git switch main`, `git pull`, `git switch member3-kiosk`, `git merge main`. Resolve any conflicts with the team before pushing. Each member must make meaningful commits and understand the code, not simply submit the provided starter unchanged. Keep actual IPs and credentials out of public screenshots. Never commit real .env, Docker site databases, employee data or API tokens.

## 4. Member 2: build and test the mock API + Kong locally

Do this while Member 1 installs ERPNext. All apps can be built/tested without waiting for ERPNext, but final demo MUST change to `MODE=erp`. M2 opens root in VS Code, then a terminal:

```powershell
cd C:\Tokyo-Bytes\backend
Copy-Item .env.example .env
notepad .env
```

Replace the content of .env with the following structure. Generate two different secret strings (12+ characters) locally. Do not use the placeholders as passwords. Example command to generate a random key: `node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"` (run twice).

```dotenv
PORT=3000
HOST=0.0.0.0
MODE=mock
ERP_URL=http://localhost:8080
ERP_KEY=replace_me
ERP_SECRET=replace_me
ERP_PRICE_LIST=Tokyo Bytes Selling
CASHIER_KEY=YOUR_RANDOM_CASHIER_KEY
KITCHEN_KEY=YOUR_DIFFERENT_RANDOM_KITCHEN_KEY
```

Save the actual `.env` file; ensure Notepad did not add `.txt`. Keep these keys private until the final integration chapter; other members use their own practice keys for now. Kiosk and TV do not need keys. Do not use ERP administrator credentials as staff keys.

```powershell
npm.cmd start
```

Expected: `Tokyo Bytes API: mock mode on port 3000`. Leave terminal 1 running. Open terminal 2:

```powershell
curl.exe http://localhost:3000/api/v1/health
curl.exe http://localhost:3000/api/v1/menu
```

This direct backend call is for M2's local troubleshooting only. A good response is `{"ok":true,"mode":"mock"}`, followed by menu JSON. The 20 items come from `erpnext/menu.json` in mock mode. An entry in JSON is an object with `item_code`, `item_name`, `item_group`, `price`. Later it comes from ERPNext, not that mock file.

### 4.1 Install/start Kong CE

Open Docker Desktop first. In a second terminal:

```powershell
cd C:\Tokyo-Bytes\gateway
docker compose config
docker compose up -d
docker compose ps
docker compose logs --tail 60 kong
curl.exe http://localhost:8000/api/v1/health
curl.exe http://localhost:8000/api/v1/menu
```

Expected: proxy health returns the same JSON. Kong is a container, but backend is on Windows. `gateway/kong.yml` configures the service `order-api` upstream `http://host.docker.internal:3000`. Routes are prefix matches for `/api/v1/menu`, `/orders` (including payment/status actions), `/kitchen`, `/display`, `/health`; `strip_path: false` preserves the full path. `gateway/compose.yaml` turns off Kong's database and admin listener, publishes 8000, and mounts the YAML read-only. This is DB-less mode; there is no separate Kong database. `cors` allows localhost origins on port 5500; `rate-limiting` uses 300 requests/minute/IP (polling every 3 seconds is safe for this demo). Staff actions are authorized by the backend using `X-Staff-Key`, rather than duplicating staff secrets in Kong. CORS is NOT authentication.

After changing YAML, validate then restart:

```powershell
docker compose config
docker compose restart kong
docker compose logs --tail 60 kong
```

Do not paste Markdown fences or smart quotes into YAML. Indent with spaces, not tabs. If startup fails, `docker compose logs kong`. If 502/503, first check backend terminal, then `curl.exe http://localhost:3000/api/v1/health`. If routes are missing verify the correct mounted file. Do not test from M3 yet; the LAN URL will be tested in Section 11. Only the direct debugging request goes to port 3000; all final app requests use Kong.

### 4.2 Backend code walkthrough (what to defend)

Open `backend/server.js`. Its first lines import `http`, `fs`, `path` and `crypto`. `http.createServer` is the entry point. `menu()` fetches prices; `handle()` reads method/path and dispatches API operations. `locked()` serializes order creation/payment/status updates. `save()` writes to a temporary file and renames it so a partial write does not corrupt the previous state. `payment_status` and `fulfillment_status` are independent. The client sends item codes and quantities; the server recomputes prices (never trusts client-supplied price). `request_id` prevents duplicate order creation on retry, and the payment attempt is saved before recording in ERP. `recordPayment()` stores a paid mapping in ERP and uses the order number as the ERP document name, preventing duplicate records when retried. `publicOrder()` strips private details; `kitchenOrder()` excludes prices. Do not run two backend instances against one JSON file. `backend/data/mock-orders.json` and `erp-orders.json` are separate. The order number starts A1001 in each mode. Do not delete data during normal operations; demo resets require a coordinated backup of both backend and ERP data, or a new site. JSON persistence is suitable for a small single-server class demo, not commercial multi-server usage.

## 5. Member 1: ERPNext + HRMS installation and local setup

### 5.1 Build both applications into one image

Official ERPNext-only `pwd.yml` does not include HRMS by default. Do not just install HRMS in one running container; workers would be missing its code/assets. Build a custom image containing both applications first. This guide uses version-16 branches for Frappe, ERPNext and HRMS, following the official Frappe Docker build setup. Use Docker Desktop, Git and Node already installed. Open PowerShell:

```powershell
cd C:\
git clone https://github.com/frappe/frappe_docker.git
cd frappe_docker
Copy-Item C:\Tokyo-Bytes\erpnext\apps.json .\apps.json
Get-Content .\apps.json
```

The apps.json content is already provided:

```json
[
  {"url":"https://github.com/frappe/erpnext","branch":"version-16"},
  {"url":"https://github.com/frappe/hrms","branch":"version-16"}
]
```

Record the Frappe Docker revision for reproducibility (`git rev-parse HEAD`). Build with the official layered Containerfile:

```powershell
docker build --build-arg FRAPPE_PATH=https://github.com/frappe/frappe --build-arg FRAPPE_BRANCH=version-16 --secret id=apps_json,src=apps.json --tag tokyo-erp:16 --file images/layered/Containerfile .
docker image ls tokyo-erp
```

Use the current v16-compatible upstream `pwd.yml` as a classroom-only deployment base. Make a separate copy, replace ALL Frappe ERPNext image references with the new custom image, leave Redis/MariaDB unchanged:

```powershell
(Get-Content .\pwd.yml -Raw) -replace 'frappe/erpnext:[^\s]+','tokyo-erp:16' | Set-Content -Encoding utf8 .\tokyo.yml
docker compose -p tokyoerp -f tokyo.yml config --images
```

Verify no `frappe/erpnext:` references remain in the config; `tokyo-erp:16` should appear for backend, configurator, create-site, frontend and workers. Inspect the `create-site` command in tokyo.yml (official demo sets site name `frontend` and admin password `admin`). If upstream pwd.yml no longer uses v16, stop and align its compatible version and database per the official docs; do not mix versions. The following command starts the local demo using the custom image already built:

```powershell
docker compose -p tokyoerp -f tokyo.yml up -d
docker compose -p tokyoerp -f tokyo.yml ps -a
docker compose -p tokyoerp -f tokyo.yml logs create-site
```

A successful create-site job exits with code 0 (it is a one-time job, not a continuously running service). Wait until the log indicates site creation completed before the next command. If it failed, inspect logs rather than starting over or deleting volumes. Install HRMS on the same site:

```powershell
docker compose -p tokyoerp -f tokyo.yml exec backend bench --site frontend install-app hrms
docker compose -p tokyoerp -f tokyo.yml exec backend bench --site frontend migrate
docker compose -p tokyoerp -f tokyo.yml exec backend bench --site frontend list-apps
docker compose -p tokyoerp -f tokyo.yml restart backend frontend websocket queue-short queue-long scheduler
```

If service names differ, use `docker compose ... config --services` and restart the existing backend/frontend/worker/scheduler services. `list-apps` must show frappe, erpnext, hrms. Open http://localhost:8080. The upstream demo defaults are Administrator / admin; change the Administrator password immediately in the UI (User > Administrator > change password), keep it private. The demo DB password in pwd.yml is also weak and must never be exposed outside the private classroom network. Do not reuse this Compose for production. If login shows 502, check `docker compose -p tokyoerp -f tokyo.yml logs --tail 80 backend frontend`. If you already have a correctly running v15 stack from class, use consistent v15 app images/branches and keep the same REST contract; don't replace an existing database with a different version blindly.

### 5.2 First-time company setup

Log in as Administrator. Complete setup wizard with demo information (labels can vary). Country Philippines, language English, time zone Asia/Manila, currency PHP, company name Tokyo Bytes, abbreviation TB, chart of accounts Standard (or local template if available), fiscal year containing the demo date. Use sample company email/address rather than actual personal information. In the Desk search bar, search by DocType name rather than relying on a specific sidebar layout.

1. **Company**: open Tokyo Bytes, verify abbreviation, currency PHP, accounts created. Save.
2. **Branch**: New > Branch = Tokyo Bytes Main Branch > Save. If company link is shown, choose Tokyo Bytes.
3. **Warehouse**: New > Warehouse Name = Tokyo Bytes Main Warehouse, Company = Tokyo Bytes, choose a parent group warehouse for TB, Is Group unchecked. Save. ERP automatically appends company abbreviation to the name.
4. **Customer**: New > Customer Name = Walk-in Customer, Customer Type = Individual, choose existing Customer Group (e.g. Individual) and Territory (e.g. All Territories or Philippines), Save. This is the customer for the optional accounting workflow; no customer PII enters public display.
5. **UOM**: search `UOM`; verify `Nos` is enabled (one unit/orderable portion). Takoyaki quantity 1 means one six-piece serving, not one ball.
6. **Employee** (HRMS evidence): New > sample First Name = Tokyo, Last Name = Demo Cashier, Company Tokyo Bytes, Date of Joining = demo date, Gender/date of birth if mandatory use clearly fictional employee data, Branch = Tokyo Bytes Main Branch, Status Active. Save. Optionally create a demo kitchen employee. Do not use your classmates' private identity or real payroll data. Screenshot the HR workspace and employee record with fictional details.

### 5.3 Create Item Groups and Price List (manual)

Search `Item Group` > New. Create `Main Dishes`, `Drinks`, `Desserts` under `All Item Groups`. Each is a leaf group (Is Group unchecked). If already present, inspect and reuse the correct group. Search `Price List` > New > Price List Name `Tokyo Bytes Selling`, Currency PHP, Selling checked, Buying unchecked, Enabled checked > Save. Search `Item` > New > enter first item:

| Field | Example value |
|---|---|
| Item Code | M001-ORG |
| Item Name | Katsu Curry - Original |
| Item Group | Main Dishes |
| Stock UOM | Nos |
| Maintain Stock | unchecked |
| Is Sales Item | checked |
| Disabled | unchecked |
| Has Variants | unchecked |

Save. The same approach is used for every variation. Food is modeled as a non-stock sellable serving so the project does not require raw ingredient inventory/BOM setup. If your teacher explicitly wants inventory, make a separate approved stock/BOM design. Search `Item Price` > New > Item Code M001-ORG > Price List Tokyo Bytes Selling > Rate 479 > UOM Nos (if shown) > Save. Do not enter duplicate prices for the same code/list, customer-specific or date-specific prices. Currency should be PHP, Selling checked automatically by list. Repeat for all 20 entries in `erpnext/menu.csv` (open in Excel) or use the helper below. Do not enter a second Standard Selling price as a substitute for the required list.

### 5.4 Menu entry table (20 SKUs)

| Code | Name | Item Group | PHP |
|---|---|---|---:|
| M001-ORG | Katsu Curry - Original | Main Dishes | 479 |
| M001-SP | Katsu Curry - Spicy | Main Dishes | 489 |
| M002 | Shoyu Ramen | Main Dishes | 549 |
| M003 | Sushi Rolls | Main Dishes | 249 |
| M004 | Takoyaki (6 pcs) | Main Dishes | 229 |
| D001-S | Matcha - Small | Drinks | 50 |
| D001-M | Matcha - Medium | Drinks | 100 |
| D001-L | Matcha - Large | Drinks | 150 |
| D002 | Soda | Drinks | 50 |
| D003 | Milk | Drinks | 40 |
| DS001 | Dango | Desserts | 149 |
| DS002 | Pudding | Desserts | 149 |
| DS003-PL-NF | Plain Sando - Non-fried | Desserts | 149 |
| DS003-PL-F | Plain Sando - Fried | Desserts | 149 |
| DS003-ST-NF | Strawberry Sando - Non-fried | Desserts | 159 |
| DS003-ST-F | Strawberry Sando - Fried | Desserts | 159 |
| DS003-DC-NF | Dubai Chocolate Sando - Non-fried | Desserts | 159 |
| DS003-DC-F | Dubai Chocolate Sando - Fried | Desserts | 159 |
| DS003-CB-NF | Crème Brûlée Sando - Non-fried | Desserts | 159 |
| DS003-CB-F | Crème Brûlée Sando - Fried | Desserts | 159 |

Assumptions: ₱10 spicy sauce surcharge; plain sandwich ₱149; each named flavor ₱159; fried/non-fried costs the same. No Tempura in the latest price list. Confirm these choices with the group. Every option is a separate item, not an ERP variant template. If plain isn't sold, remove/disable the two plain SKUs and update mock file/tests/documentation by group agreement.

### 5.5 Optional automatic menu entry (instead of typing 20 items)

This is optional; manual entry helps M1 learn the UI. Do not do both if prices already exist, although the helper skips matching entries. First verify company/UOM setup. As Administrator search User > Administrator > API Access > Generate Keys. Copy API Key and API Secret securely (secret may only be displayed once). Do NOT send Administrator tokens to M2. On M1 open PowerShell:

```powershell
cd C:\Tokyo-Bytes\erpnext
$env:ERP_URL = 'http://localhost:8080'
$env:ERP_ADMIN_KEY = 'PASTE_TEMPORARY_ADMIN_API_KEY'
$env:ERP_ADMIN_SECRET = 'PASTE_TEMPORARY_ADMIN_API_SECRET'
node seed-menu.mjs
Remove-Item Env:ERP_ADMIN_KEY, Env:ERP_ADMIN_SECRET, Env:ERP_URL
```

The helper creates missing groups, price list, item records and item prices, skipping matching existing records and stopping on conflicting prices. Inspect the ERPNext Item and Item Price lists afterwards; correct any existing incompatible records manually. If the helper fails because a field/default differs in your ERP version, use manual entry. Rotate/revoke the temporary Administrator API token after seeding (and avoid including token-bearing terminal history in screenshots). Real integration must use a separate limited user.

### 5.6 Create automatic educational sales/payment record (teacher approval needed)

Search `DocType` in Desk as Administrator. New > Name `Tokyo Bytes Order Record`, Module `Selling`, Custom checked (normal custom DocType), not child table, not submittable, not single. Save form with these fields in order. Exact fieldnames matter; do not add `custom_` prefix because these are fields on a new custom DocType, not Customize Form additions to a standard DocType. Mark fields required if supported. For Select options enter one option per line.

| Label | Fieldname | Type | Options / notes |
|---|---|---|---|
| Order No | order_no | Data | unique, required |
| Total | total | Currency | PHP |
| Amount Received | amount_received | Currency | PHP |
| Change Amount | change_amount | Currency | PHP |
| Payment Status | payment_status | Select | PAID |
| Payment Method | payment_method | Select | Cash |
| Cashier | cashier | Data | controlled test identity |
| Items JSON | items_json | Long Text | exact JSON item snapshot |
| Paid At | paid_at | Datetime | stored timestamp is UTC in this starter |

Set document naming to **By fieldname** (field `order_no`) or set Auto Name to `field:order_no` depending on UI. Save. Check that the document Name equals its Order No. Do not create a trial record A1001 on the final site; use a clearly different sample name if testing manually. The backend uses the public order number as document name for idempotency. If the UI doesn't expose naming/permissions, use the DocType settings (not the record form); don't enable developer mode or modify ERP core without teacher approval. The mapping stores sale total, cash, change, item snapshot, cashier identity and paid timestamp, but it is not an accounting posting.

### 5.7 Integration user and access permissions

Create a new Role `Tokyo Bytes Integration`. In Role Permission Manager, choose each DocType and add permissions for this role: Item = Read, Item Price = Read, Tokyo Bytes Order Record = Read + Create. Set permlevel 0. If the UI requires linked reference read rights add Read for Item Group, Price List, UOM only if needed. No delete, submit, employee, accounting admin or System Manager privileges. Ensure the custom DocType also grants Administrator/System Manager access for M1 to view records. Create User `tokyo-integration@example.com` (demo identity) with first name Tokyo Integration, Enabled, System User; disable welcome email if option appears. Assign only the new role (and automatic Desk User role if applicable). Save. Open User > API Access > Generate Keys; store key and secret securely; give them privately to M2 only in Section 11. If API returns 403, use Role Permission Manager, not Administrator as permanent workaround.

Test on M1 using localhost and the new integration credentials (avoid screenshotting this command):

```powershell
$h = @{ Authorization = 'token YOUR_KEY:YOUR_SECRET' }
Invoke-RestMethod -Uri 'http://localhost:8080/api/method/frappe.auth.get_logged_user' -Headers $h
Invoke-RestMethod -Uri 'http://localhost:8080/api/resource/Item?limit_page_length=100' -Headers $h
Remove-Variable h
```

Expected user is the integration email; items returned under `data`. Test that an unauthorized resource, e.g. Employee, is not readable by this integration user (403 expected). ERP API uses `Authorization: token key:secret`; browser staff keys are unrelated and never sent to ERP directly.

### 5.8 Optional standard ERPNext accounting record (manual extension)

If the teacher requires a posted invoice/payment, ask whether the following manual workflow is acceptable or whether a separate automatic standard integration is mandatory. M1 configures default receivable/income accounts, cost center, company, Walk-in Customer, Cash mode of payment and cash account. In ERPNext search Sales Invoice > New > Customer Walk-in Customer, Company Tokyo Bytes, Currency PHP, Selling Price List Tokyo Bytes Selling. Add exactly the item codes and quantities from the paid mapping, rates from the order snapshot, no stock update for the non-stock demo items. Check net/grand total equals backend total and add public order number in Remarks/reference. Save, submit, then Create > Payment Entry. Set Mode of Payment Cash, allocate exactly invoice total (not cash tendered; change is not revenue), verify cash account/receivable account, save, submit. Verify invoice paid/outstanding zero and record the invoice/payment IDs in your mapping notes. This manual extension does not automatically prevent duplicates or synchronize refunds; check order number before creating records. Do not perform it on a real company's accounting system. For automatic GL posting, the team needs separate tested invoice/payment code with recovery/idempotency and appropriate accounting permissions.

## 6. Members 3–6: frontend setup and independent practice

Each member has the entire repository. You can develop and test your own component without Member 1 or Member 2 being online, without Docker, and without connecting laptops. You will run a private mock backend and a small local practice proxy on your own laptop. This proxy is a development helper, **not Kong**; the final system must use the real Kong gateway in Section 11. Your private practice orders will not be transferred to the shared system.

### 6.0 Set up a local practice environment (each of Members 3–6)

Open the project folder in VS Code. Terminal 1:

```powershell
cd C:\Tokyo-Bytes\backend
Copy-Item .env.example .env
notepad .env
```

If .env already exists, edit it instead of overwriting it. Use the following values for private practice:

```dotenv
PORT=3000
HOST=127.0.0.1
MODE=mock
ERP_URL=http://localhost:8080
ERP_KEY=replace_me
ERP_SECRET=replace_me
ERP_PRICE_LIST=Tokyo Bytes Selling
CASHIER_KEY=YOUR_LOCAL_CASHIER_KEY
KITCHEN_KEY=YOUR_LOCAL_KITCHEN_KEY
```

Replace both key placeholders with two different random strings (generate each using `node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"`). Keep the keys for testing the other local screens. Save .env and run:

```powershell
npm.cmd start
```

Leave Terminal 1 running. Terminal 2:

```powershell
cd C:\Tokyo-Bytes\apps
node local-practice-proxy.cjs
```

Expected: local practice proxy listening at 127.0.0.1:8000. This forwards API requests to your own mock backend and allows browser requests from your own local frontend. It is not a substitute for the actual Kong gateway. Leave it running. Terminal 3:

```powershell
cd C:\Tokyo-Bytes\apps
node serve.js
```

Open `apps/config.js` in VS Code and set:

```javascript
window.API_BASE = "http://127.0.0.1:8000/api/v1";
```

Save the file. In a fourth terminal you can verify:

```powershell
curl.exe http://127.0.0.1:8000/api/v1/health
curl.exe http://127.0.0.1:8000/api/v1/menu
```

Expected: mock mode and 20 menu entries. Open your assigned URL below. You may also open the other three pages on your own laptop to create test orders, simulate payment, and change kitchen status. Use the two local keys you generated. All four pages on this laptop share its local practice data only. Use the sample transaction in Section 7 to prepare test orders if needed. Each member should edit and understand their own component; do not commit local .env or backend/data. Avoid committing machine-specific changes to config.js without team agreement.

The frontend server uses localhost:5500. Do not double-click HTML files (ES modules require HTTP). `serve.js` binds to 127.0.0.1. No npm install or VS Code extension is needed. On edits Ctrl+S then Ctrl+R in browser. Press F12 for Console or Network. Stop the three running terminals with Ctrl+C when finished. Before final integration you will stop the private mock backend and practice proxy and point config.js at the real gateway (Section 11).

### 6.1 Member 3 — Customer kiosk

Open http://localhost:5500/kiosk/. Files: `apps/kiosk/index.html` contains header, categories, menu container, cart and receipt. `apps/kiosk/app.js` is entry JS; it imports `makeCart()` and shows the returned order number. `apps/shared/cart.js` implements category cards, add, plus/minus, remove, total, submit and duplicate prevention. `api.js` performs the fetch through Kong. `style.css` defines Japanese-inspired red/cream layout. Menu loads via `GET /menu`; browser sees 20 variants. Click Add on original curry + Matcha M; use +/- to adjust; remove a line; submit. Expected order number plus “Proceed to cashier”. Empty cart submit is disabled; server independently rejects empty cart. On network failure cart is kept and button retries the same request ID; do not reload before resolving uncertain submission, because cart state is in memory. Ask staff to verify the order list if unsure. If the backend rejects unavailable item and retry cannot succeed, verify no order was created with cashier before refreshing/rebuilding cart. Do not hardcode final menu names/prices in HTML.

Practice editing: find `<h1>TOKYO BYTES</h1>` in index.html, add a subtitle; change CSS spacing, labels, or category layout; maintain cart/API behavior. In your defense explain DOM, event listeners, arrays/maps, `fetch`, `async/await`, `JSON.stringify`, request ID and backend authority.

### 6.2 Member 4 — Cashier POS

Open http://localhost:5500/cashier/. Use your own local practice CASHIER_KEY (M2 supplies the shared key only in Section 11). Enter key and click Sign in; key is held in browser memory for this session, not persisted or hardcoded. `GET /orders` verifies access. `apps/cashier/index.html` defines login, order search, active list, assisted order and cart. `app.js` manages selected order, cash payment, cancel unpaid, complete, and audit display. Assisted ordering reuses `shared/cart.js` with source cashier; API requires cashier key for that source. Search A1001 (actual number from kiosk), check amounts. Cash received must cover total, amount and change are recorded by backend. Click Record cash payment ONLY after receiving demo cash. Confirm. If ERP error/timeout occurs, do not take cash twice: reload/search same order, retry with original amount. An uncertain payment attempt prevents cancellation until reconciled. When paid, kitchen receives it. Use Refresh list/search again after kitchen changes status, then Complete / release when READY. Cancellation only for unpaid orders without a payment attempt. Cashier cannot mark preparing/ready. Sign out reloads the page and clears the key. Never put staff key in source. Explain controlled test authentication and audit actor `cashier` (not individual login); production requires individual sessions, HTTPS, role-based identities and refund controls.

### 6.3 Member 5 — Kitchen display

Open http://localhost:5500/kitchen/. Enter your own local practice KITCHEN_KEY. `index.html` has a staff login and queue. `app.js` polls `/kitchen/orders` every 3 seconds without overlapping polls; it sorts by `created_at`, renders order number/time/item quantities, and allows Start preparing then Mark ready. Unpaid orders must not be visible. The kitchen API never returns payment/price fields, and kitchen key cannot access cashier endpoints. After cashier completes, queue removes order on next poll. Test loss of connection: stop your local practice proxy temporarily; screen displays error and retains previous data. Restart the proxy and verify refresh. Explain GET vs PATCH, role checks, oldest-first and state transition validation.

### 6.4 Member 6 — Public TV

Open http://localhost:5500/display/. No login. `index.html` has exactly three columns PAYMENT, PREPARING, READY. `app.js` polls `/display/orders` every 3 seconds and renders order number only. No names, cart, cash, ERP token or staff key. Press F11 for full screen; keep browser on this page. When cashier pays, order moves to PREPARING (even before kitchen presses Start); when kitchen presses Ready it moves to READY; complete removes it. If no orders, columns are empty. If API fails, error appears above retained previous data. Explain polling interval, public-safe response and read-only design. Do not display sensitive data or add state-changing buttons.

## 7. API contract and terminal practice (all members)

For individual practice on M2, the base URL is `http://localhost:8000/api/v1` (real local Kong). On M3–M6 use `http://127.0.0.1:8000/api/v1` (local practice proxy). Use your own mock keys. See `docs/api.md` for detailed request/response examples and roles. Shared LAN addresses are configured only in Section 11. This is how to test without using a browser UI; use PowerShell native Invoke-RestMethod to avoid JSON quoting issues:

```powershell
$base = 'http://127.0.0.1:8000/api/v1'
$cashier = @{ 'X-Staff-Key' = 'YOUR_CASHIER_KEY' }
$kitchen = @{ 'X-Staff-Key' = 'YOUR_KITCHEN_KEY' }
Invoke-RestMethod "$base/menu"
$orderBody = @{ request_id = [guid]::NewGuid().ToString(); source = 'kiosk'; items = @(@{ item_code='M001-SP'; qty=1 }, @{ item_code='D001-M'; qty=2 }) } | ConvertTo-Json -Depth 5
$o = Invoke-RestMethod "$base/orders" -Method Post -ContentType 'application/json' -Body $orderBody
$o
$n = $o.order_no
Invoke-RestMethod "$base/display/orders"
Invoke-RestMethod "$base/orders/$n" -Headers $cashier
Invoke-RestMethod "$base/orders/$n/payment" -Method Patch -Headers $cashier -ContentType 'application/json' -Body '{"amount_received":700}'
Invoke-RestMethod "$base/kitchen/orders" -Headers $kitchen
Invoke-RestMethod "$base/orders/$n/preparing" -Method Patch -Headers $kitchen -ContentType 'application/json' -Body '{}'
Invoke-RestMethod "$base/orders/$n/ready" -Method Patch -Headers $kitchen -ContentType 'application/json' -Body '{}'
Invoke-RestMethod "$base/display/orders"
Invoke-RestMethod "$base/orders/$n/complete" -Method Patch -Headers $cashier -ContentType 'application/json' -Body '{}'
Invoke-RestMethod "$base/display/orders"
Remove-Variable cashier,kitchen
```

Expected total 489 + (2 × 100) = 689; tender 700; change 11. The order number may differ from A1001 if other people already submitted orders. All calls should use same `$n`. Run only with mock data or approved demo cash; avoid extra paid test orders on final site unless intended. Use `curl.exe`, not PowerShell's ambiguous curl alias, for simple GETs. HTTP statuses: 200 success; 201 created; 400 invalid request; 401 missing/incorrect key; 403 wrong role; 404 missing order; 409 conflict/status; 429 rate limit; 502 ERP rejects/Kong upstream issue; 503 ERP network unavailable. If you receive 502 from ERP, see M2 console for limited details and ask M1 to verify permissions/data; do not share secrets.

### 7.1 Automated local backend tests (Member 2)

Run automated mock checks on M2 (these do not touch actual ERP orders):

```powershell
cd C:\Tokyo-Bytes\backend
npm.cmd test
```

The included test covers menu count, invalid cart, unknown item, client price tampering, duplicate request ID, invalid access, unpaid exclusion, wrong role, insufficient payment, duplicate payment, invalid transitions, completion, assisted order, cancellation and restart persistence. It uses a temporary data folder and loopback port 19387, and cleans it up. If port is occupied, change test port in `tests/api.test.js`. This test bypasses Kong intentionally to isolate backend logic; final LAN and ERP tests are separate (Section 11).

## 8. Debugging: common failures

| Symptom | What to check, in order |
|---|---|
| node not recognized | reinstall Node, reopen terminal, `node --version` |
| npm.ps1 blocked | use `npm.cmd start`/`npm.cmd test` |
| .env not found | correct folder backend; filename exactly .env; `Get-ChildItem -Force` |
| EADDRINUSE 3000/5500 | another server running; `Get-NetTCPConnection -LocalPort 3000`; stop your duplicate terminal, don't kill unknown processes |
| Docker daemon unavailable | start Docker Desktop; verify WSL/virtualization |
| YAML parse error | correct file, no Markdown fences/smart quotes/tabs; `docker compose config` |
| Kong 404 no route | route paths, correct port, strip_path false, restart Kong |
| Kong 502 | Node running? `localhost:3000/api/v1/health`; host.docker.internal; logs |
| LAN port fails | actual IP, same trusted Wi-Fi, no client isolation, firewall restricted rule, server running |
| CORS error | open localhost:5500 (not file:// or LAN-hosted page); correct allowed origins and headers, restart Kong; DevTools Network OPTIONS |
| ERP 401/403 | separate API key/secret, token format, permissions, enabled user, correct site |
| ERP record fails | DocType spelling/fieldnames/naming, permissions, required fields, inspect ERP and backend logs; do not collect cash twice |
| Fewer menu rows | Item enabled/is_sales_item, correct group, price list/currency PHP, missing/duplicate prices |
| UI stale | Ctrl+R, check config.js IP and browser Console, poll error banner |
| Completed order still visible | ensure cashier clicked Complete after Ready, wait a poll, inspect display API |

Debug one variable at a time. Use bug log with exact expected/actual behavior, screenshot/error, suspected cause, one attempted fix, retest result, owner and status. Never erase the database to fix networking. Use Docker `logs` before changing configuration.

## 9. Six-week schedule and required submission

| Week | M1 | M2 | M3 | M4 | M5 | M6 |
|---|---|---|---|---|---|---|
| 1 | install ERP/HRMS, company | Docker/Node/Kong, API draft | kiosk mock | cashier mock | queue mock | TV columns |
| 2 | groups, items, price list, users | mock backend and test | cart & validations | search/payment forms | sample tickets | sample status updates |
| 3 | live REST credentials/menu | route & CORS integration | live menu/order | live search/pay | live queue/PATCH | live polling |
| 4 | paid mapping and verify | full API happy path | order Axxxx | cash and change | prepare/ready | same order moves |
| 5 | data/permissions and backups | negative tests, LAN | error/retry | invalid/duplicate cash | permissions/queue | recovery/readability |
| 6 | screenshots/defense | docs/routes/defense | README & defense | README & defense | README & defense | README & defense |

Each week keep screenshots and git commits. Week 1 repository, roles, architecture/network diagram, draft API, UI setup. Week 2 local prototypes. Week 3 successful Kong API call for each application (after completing the individual work and following the final integration chapter). Week 4 one end-to-end order. Week 5 fixed/open bug log and LAN negative tests. Week 6 final demo, README, API spec, real IP diagram, test evidence, limitations, technical defense. Individual deliverables: working component, source code/config, meaningful commits, prerequisites/install/start/stop/troubleshooting, endpoint schemas, positive and negative tests, security notes, defense. Group deliverables: integrated six-component system, diagrams, API inventory, ERP mapping, E2E results, bug log, limitations/future improvements. The BUR rubric is individual 25%, integration 25%, implementation 15%, testing 10%, security 10%, documentation 10%, defense 5%.

### Defense prompts

M1: Why ERPNext instead of hardcoded menu? Why separate Item Price? Why non-stock? How does integration user access work? What is a custom DocType, and why isn't it a posted invoice? What HRMS evidence exists? M2: Why Kong, why host.docker.internal, why strip_path=false? How do state transitions, idempotency, role checks, persistence and ERP failures work? M3: How is cart total calculated? Why is server total authoritative? How does retry avoid duplicates? M4: Why use role checks and cash validation? How is change computed? What happens if ERP fails? M5: Why only paid orders? Why oldest-first? Which transitions can kitchen perform? M6: How does polling work, why public numbers only, why does paid received show PREPARING? Everyone: Explain an actual bug and fix; demonstrate a negative test and a limitation.

## 10. Official references and source decisions

- Uploaded Geek Restaurant Business User Requirements Version 2.0, sections 3–9, 12–17: component roles, API contract, status rules, milestones, required E2E test and deliverables.
- Docker Desktop Windows: https://docs.docker.com/desktop/setup/install/windows-install/
- Frappe Docker official repo/demo and custom image: https://github.com/frappe/frappe_docker and https://github.com/frappe/frappe_docker/blob/main/docs/02-setup/02-build-setup.md
- Frappe REST API: https://docs.frappe.io/framework/user/en/api/rest
- Frappe users/permissions: https://docs.frappe.io/framework/user/en/basics/users-and-permissions
- Frappe naming: https://docs.frappe.io/framework/user/en/basics/doctypes/naming
- ERPNext Sales Invoice: https://docs.frappe.io/erpnext/sales-invoice
- ERPNext Payment Entry: https://docs.frappe.io/erpnext/payment-entry
- Kong DB-less: https://developer.konghq.com/gateway/db-less-mode/
- Kong CORS: https://developer.konghq.com/plugins/cors/
- Kong rate limiting: https://developer.konghq.com/plugins/rate-limiting/
- Learn HTML/CSS/JS/fetch: https://www.w3schools.com/html/ , https://www.w3schools.com/css/ , https://www.w3schools.com/js/ , https://www.w3schools.com/js/js_api_fetch.asp

Limitations: single Node process/file, no real payment provider, no refunds, no full accounting automation, no inventory depletion, shared test staff credentials, plain HTTP, no multi-branch, no production security or compliance, no actual LAN test in this environment. Future upgrades: named staff accounts and TLS, transactional database, proper automatic ERP invoice/payment integration with idempotency, inventory/BOM, durable cart retry, monitoring and recovery. These are deliberately outside the minimum starter or require teacher approval. Use the supplied code as learning material, make meaningful individual changes, and record any limitations encountered during your real demo.
## 11. FINAL CHAPTER — Connect all six laptops and integrate Tokyo Bytes

Only begin this chapter once all six members have completed their individual setup and local tests. You do not need to have connected any laptops to complete the earlier chapters. This chapter is the first time you will use shared data, actual LAN IP addresses, and the final ERP-connected system.

### 11.1 Check that each component is ready

- M1: ERPNext and HRMS open locally, 20 item prices and integration user tested, paid-record mapping approved or limitations recorded.
- M2: mock API, real local Kong, and automated backend tests pass.
- M3–M6: assigned app opens locally and works with private mock data. Stop all local practice backends and practice proxies on these four laptops (Ctrl+C). Leave only the frontend server running, or restart it in Step 11.5. Do not copy practice order files to M2.
- All: agree on the final merged GitHub revision. Pull group changes without overwriting uncommitted work. Confirm actual demo keys and IPs will never be committed.

### 11.2 Network setup (all members)

Connect to one trusted, non-guest router. Run `ipconfig` in PowerShell and note each active Wi-Fi adapter's IPv4 address. Examples ONLY:

| Laptop | Example address | Service |
|---|---|---|
| M1 | 192.168.1.101 | ERPNext :8080 |
| M2 | 192.168.1.102 | Kong :8000; local upstream :3000 |
| M3 | 192.168.1.103 | localhost:5500/kiosk/ |
| M4 | 192.168.1.104 | localhost:5500/cashier/ |
| M5 | 192.168.1.105 | localhost:5500/kitchen/ |
| M6 | 192.168.1.106 | localhost:5500/display/ |

The example IPs do not have to match your router. Test `ping 192.168.1.102`; ping can be blocked, so use actual ports once services are running. After services are running in Step 11.5, from M3:

```powershell
Test-NetConnection 192.168.1.102 -Port 8000
```

`TcpTestSucceeded : True` means the TCP port is reachable. After M1 starts ERPNext, from M2 test M1 port 8080. Windows may mark public Wi-Fi as Public. Use a trusted Private network only; ask your teacher/IT if you cannot change it. Do not turn off the firewall. On M1 only, run in admin PowerShell (replace remote IP with actual M2):

```powershell
New-NetFirewallRule -DisplayName "Tokyo Bytes ERPNext LAN" -Direction Inbound -Protocol TCP -LocalPort 8080 -RemoteAddress 192.168.1.102 -Profile Private -Action Allow
```

On M2 only, allow the private subnet or known app laptops (example allows only 4 IPs):

```powershell
New-NetFirewallRule -DisplayName "Tokyo Bytes Kong LAN" -Direction Inbound -Protocol TCP -LocalPort 8000 -RemoteAddress 192.168.1.103,192.168.1.104,192.168.1.105,192.168.1.106 -Profile Private -Action Allow
```

Do NOT open port 3000 or 8001 to the LAN. Docker Desktop needs access to the host Node port 3000; if it is blocked, investigate its host-network firewall settings and allow only the Docker internal network, not all public clients. Restrict port 8080 to M2 and local M1; if Docker's forwarding behavior differs from these rules, verify from other devices and use an isolated network. The demo uses plain HTTP and shared test keys, so no real money/customer data or internet exposure. No router port forwarding. Record actual addresses in docs/network-and-tests.md, recheck after Wi-Fi changes.

### 11.3 Connect Member 2 to Member 1 (ERPNext)

M1 starts Docker Desktop and the ERP stack:

```powershell
cd C:\frappe_docker
docker compose -p tokyoerp -f tokyo.yml up -d
```

M1 verifies http://localhost:8080 and shares the integration API key/secret privately with M2. Use the actual M1 Wi-Fi IP in the commands below (the shown IP is an example). On M2:

```powershell
Test-NetConnection 192.168.1.101 -Port 8080
$h = @{ Authorization = 'token YOUR_KEY:YOUR_SECRET' }
Invoke-RestMethod -Uri 'http://192.168.1.101:8080/api/method/frappe.auth.get_logged_user' -Headers $h
Invoke-RestMethod -Uri 'http://192.168.1.101:8080/api/resource/Item?limit_page_length=100' -Headers $h
Remove-Variable h
```

Expect TCP success, the integration user email and item data. If it fails, check Step 11.2 and M1's local permission test. Do not use Administrator credentials as a workaround. Keep keys out of screenshots.

### 11.4 Switch M2 from mock to ERP mode

After ERPNext data/permissions are ready, M2 stops Node with Ctrl+C. Edit `backend/.env` (keep staff keys):

```dotenv
MODE=erp
ERP_URL=http://192.168.1.101:8080
ERP_KEY=ACTUAL_INTEGRATION_API_KEY
ERP_SECRET=ACTUAL_INTEGRATION_API_SECRET
ERP_PRICE_LIST=Tokyo Bytes Selling
```

Replace the example IP with the real M1 address. Keep other fields (HOST=0.0.0.0, PORT, CASHIER_KEY, KITCHEN_KEY). Restart `npm.cmd start`. Kong need not restart when backend mode changes. Test:

```powershell
curl.exe http://localhost:8000/api/v1/health
$menu = Invoke-RestMethod http://localhost:8000/api/v1/menu
$menu.data.Count
$menu.data | Format-Table item_code,item_name,price
```

Expected mode `erp` and 20 items. If fewer, check enabled sales item, group, currency PHP, price list name, duplicate/absent Item Price. If missing 3 items, they may be template rather than sellable SKUs; use the 20 separate item records above. If ERP fails, this starter returns an error, not a silent fallback to mock prices. Final demo cannot use mock mode. After the frontend laptops have been connected in Step 11.5, with teacher approval, M1 temporarily changes Soda from 50 to 51 in ERP, reloads kiosk menu and checks 51, then restores 50. This proves data comes from ERP. Existing order totals are snapshots, not repriced after creation.

### 11.5 Connect Members 3–6 to Member 2 (Kong)

M2 confirms the backend and real Kong are running (see Section 4), and checks `curl.exe http://localhost:8000/api/v1/health` returns ERP mode. Share the actual M2 Wi-Fi IPv4 address with M3–M6; privately share CASHIER_KEY only with M4 and KITCHEN_KEY only with M5. Each frontend laptop tests the actual M2 address (example):

```powershell
Test-NetConnection 192.168.1.102 -Port 8000
curl.exe http://192.168.1.102:8000/api/v1/health
curl.exe http://192.168.1.102:8000/api/v1/menu
```

Expected: True, ERP mode, 20 menu entries. If not, resolve the firewall/network/service issue before continuing. Each of Members 3–6 opens `apps/config.js` and changes the local practice URL to the actual M2 address:

```javascript
window.API_BASE = "http://192.168.1.102:8000/api/v1";
```

Do not use your own IP, M1's IP, port 3000, or the old local practice URL. Save. On each of these laptops, if the frontend is not already running:

```powershell
cd C:\Tokyo-Bytes\apps
node serve.js
```

Open your assigned local browser page, refresh, and use the shared staff key if needed:

| Member | Browser URL | Verification |
|---|---|---|
| M3 | http://localhost:5500/kiosk/ | ERP menu loads |
| M4 | http://localhost:5500/cashier/ | shared cashier key works |
| M5 | http://localhost:5500/kitchen/ | shared kitchen key works |
| M6 | http://localhost:5500/display/ | public status loads |

All four browsers now communicate with the same Kong instance and order backend. Their own HTML is still served locally. If testing on a different Wi-Fi network later, repeat IP discovery and update the configuration.

### 11.6 Mandatory six-laptop integration and negative tests

All six laptops on same private router. Start in this exact order: (1) M1 Docker + ERPNext + HRMS, (2) M2 backend in ERP mode, (3) M2 Kong, (4) M3–6 frontend servers and screens, (5) cashier/kitchen login. Check M2 health `mode: erp`, menu 20, API via LAN. Use one fresh order for final demo:

| Step | Action | Expected |
|---|---|---|
| 1 | M1 show ERP apps, menu and prices | ERPNext and HRMS installed, 20 sellable SKUs |
| 2 | M3 select spicy curry + 2 medium matcha | total ₱689 |
| 3 | M3 submit order | unique Axxxx; TV PAYMENT; kitchen empty for this order |
| 4 | M4 find same order, enter ₱700 | paid, change ₱11; ERP paid record name same Axxxx |
| 5 | M5 check queue | same Axxxx, 1 spicy curry, 2 matcha M, no prices |
| 6 | M5 Start preparing | fulfillment PREPARING; TV PREPARING |
| 7 | M5 Mark ready | TV READY within next poll |
| 8 | M4 refresh/search, Complete | COMPLETED; removed from TV and kitchen |
| 9 | M1 open Tokyo Bytes Order Record | same order code, total, tender, change, item snapshot |
| 10 | M2 show Kong logs | normal app requests went through port 8000 |

Manual negative checks: empty cart button disabled; wrong staff key rejected; kitchen key cannot pay; cashier cannot mark ready; search fake A999999 returns 404; invalid item/qty rejected; paid cancellation rejected; pending cancellation removes TV number; refresh during network loss shows error; repeated submit or retry must not create two orders; change ERP price and reload (restore afterwards); stop ERP during mock-cash payment test in ERP mode then reconcile/retry original cash amount; verify no paid status until record saved; no customer data on TV; no prices on KDS. Record each observed result, screenshot and bug ID in docs/network-and-tests.md. Do not claim “pass” until each is actually tested.

### 11.7 Daily startup, shutdown, recovery and backup

Daily startup: start Docker on M1/M2, M1 `cd C:\frappe_docker` then `docker compose -p tokyoerp -f tokyo.yml up -d`; M2 backend `npm.cmd start`, gateway `docker compose up -d`; each frontend `node serve.js`. Shutdown in reverse order: Ctrl+C frontends; M2 `docker compose stop` in gateway, Ctrl+C backend; M1 `docker compose -p tokyoerp -f tokyo.yml stop`. `stop` preserves data. Do NOT use `down -v`, delete Docker volumes, or delete `backend/data` unless intentionally resetting disposable data after backup. M2 stop backend before copying `backend/data/erp-orders.json` to a private backup location. M1 `docker compose -p tokyoerp -f tokyo.yml exec backend bench --site frontend backup --with-files`; locate/copy resulting private backup using Docker volume/compose tools under teacher guidance. Keep matching backend/ERP backup sets; never commit them. Recheck Wi-Fi IPs every day; update ERP_URL/config.js/firewall rules as needed. If backend and ERP restored to mismatched dates, reconcile paid order records before accepting more orders.


### 11.8 Final sign-off

Record actual IPs, test results, screenshots, ERP record and limitations in `docs/network-and-tests.md`. The final system must use real Kong and ERP mode, not the practice proxy. All six members should demonstrate one shared order from kiosk through payment, kitchen preparation, ready and completion. This is the last step of the tutorial.
