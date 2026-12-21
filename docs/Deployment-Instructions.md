# Tokyo Bytes deployment instructions

## 1. Prerequisites and network

- Group source on every participating machine; Node.js 22+ on Member 2 and all client devices, Docker Desktop with Compose v2 on ERP and gateway hosts, Git if pulling the repository.
- Windows PowerShell is used in the examples. Extract this folder or use the group's verified Git checkout. Work from its root; examples assume C:\Tokyo-Bytes. Commands are entered one line at a time.
- Connect all machines to the same trusted private LAN/hotspot, or approved VPN. Run hostname and ipconfig on M1 and M2. Record the real IPv4 addresses; do not reuse old hotspot addresses. Host M1 and M2 on the same device only if necessary; at least one presentation/client computer must be physically separate from the backend server.
- ERP web: M1 TCP 8080; Kong proxy: M2 TCP 8000. Node API port 3000 must be reachable by Kong via host.docker.internal on Docker Desktop. Client static server binds only loopback 5500. Allow only necessary inbound ports on the trusted profile/subnet; keep the Kong admin port closed. Do not expose HTTP, staff keys, ERP credentials or database ports to the public internet. The classroom HTTP configuration is not appropriate for untrusted networks; use TLS and private authenticated access for production.

## 2. Member 1 — ERPNext and Frappe HRMS

Use the group's already configured ERPNext installation if available. The Tokyo Bytes source does not include the upstream ERPNext framework, Docker volumes, or the group's private Compose credentials.

Start the existing local stack (example assumes the earlier project name and compose filename; adapt if different):

```powershell
cd C:\frappe_docker
docker compose -p tokyoerp -f tokyo.yml up -d
docker compose -p tokyoerp -f tokyo.yml ps
docker compose -p tokyoerp -f tokyo.yml exec backend bench --site frontend list-apps
```

Use the actual site name in place of frontend if different. Open http://localhost:8080 on M1, then test the M1 network address from M2. Verify ERPNext and HRMS are listed and the actual company is Tokyo Bytes.

For a fresh machine with no stack, follow the official [Frappe Docker setup](https://github.com/frappe/frappe_docker) and [build guide](https://github.com/frappe/frappe_docker/blob/main/docs/02-setup/02-build-setup.md) to install the v16-compatible ERP and HRMS apps. The source includes erpnext/apps.json for the two apps. Example custom image build from the official repository directory:

```powershell
git clone https://github.com/frappe/frappe_docker.git C:\frappe_docker
cd C:\frappe_docker
Copy-Item C:\Tokyo-Bytes\erpnext\apps.json .\apps.json
docker build --build-arg FRAPPE_BRANCH=version-16 --secret id=apps_json,src=apps.json --tag tokyo-erp:16 --file images/layered/Containerfile .
```

Use the official Compose documentation and demo site creation procedure with this image for the Frappe services; configure database/site administrator secrets privately, make frontend port 8080 reachable on the trusted network, create a site, and install both apps (bench --site YOUR_SITE install-app erpnext / hrms separately if not already installed). Install HRMS only after ERPNext. The upstream setup is an external dependency and has not been rebuilt against a fresh installation here. Never copy the live site's .env or site_config.json into this submission. Do not reset working databases. Configure the custom schema, inventory and dedicated integration user using [the database setup guide](../database/README.md). Use its read-only plans before any additive setup.

## 3. Member 2 — Node API and Kong

1. From the project root, run the automated tests:

```powershell
cd C:\Tokyo-Bytes\backend
npm.cmd test
```

2. If there is no working private .env, make one from the example:

```powershell
Copy-Item .env.example .env
notepad .env
```

   Do not overwrite a working .env. Set MODE=erp; ERP_URL to http://M1_IP:8080 (replace M1_IP with actual address); ERP_KEY and ERP_SECRET to the integration user's privately generated pair. Set distinct private staff keys of at least 12 characters, INVENTORY_ENABLED=true and actual ERP warehouse/company/expense account/cost center, verifying values in ERPNext. Set ERP_PRICE_LIST=Tokyo Bytes Selling and stock UOM Nos if those match the inventory setup. Keep PORT=3000 and HOST=0.0.0.0 for the supplied Docker gateway. Do not copy credential values into config.js or Kong YAML. If old JSON data is already present, do not delete it: preserve and reconcile the backend state with the intended ERP database before switching modes or machines.

3. Start the backend:

```powershell
npm.cmd start
```

   Leave that terminal running.

4. Open another PowerShell terminal and ensure Docker Desktop is running. Then start Kong:

```powershell
cd C:\Tokyo-Bytes\gateway
docker compose up -d
docker compose ps
curl.exe http://localhost:8000/api/v1/health
```

   Health should return ok:true and mode:erp. Verify public menu:

```powershell
$m = Invoke-RestMethod http://localhost:8000/api/v1/menu
$m.data.Count
$m | Select-Object online_demo,discount_demo,inventory_enabled
```

   Expect 20 items and inventory enabled when ERP is correctly configured. ERP mode returns online_demo:false and discount_demo:false by default. The included backend supports enabling both with ERP_DEMO_CHECKOUT=true after the demo fields in the database schema are verified; restart and retest. Mock mode always enables both. Real online payments are not implemented. Health verifies the API only; menu verifies actual ERP reads. If the menu fails, check the ERP network and integration user's permission/warehouse/price list. Do not switch to mock and claim ERP works.

5. Verify another machine reaches the gateway:

```powershell
Test-NetConnection M2_IP -Port 8000
curl.exe http://M2_IP:8000/api/v1/health
```

   Replace M2_IP with the actual IPv4 address. Confirm the actual menu is accessible from the client. If port fails, confirm IP, LAN client isolation and firewall. For upstream failures locally try curl.exe http://localhost:3000/api/v1/health. Keep direct port 3000 internal to the API host and Kong.

## 4. Members 3–6 — Frontends

No ERPNext or Docker installation is required on the frontend computers.

1. Open the local project in VS Code. Edit apps/config.js, replacing localhost with the real M2 IP:

```javascript
window.API_BASE = "http://M2_IP:8000/api/v1";
```

   Do not edit this file to include a staff key, password or ERP API token. Use only the gateway URL.

2. In a terminal at project root:

```powershell
node apps/serve.js
```

3. Open the correct page using localhost:5500 and a trailing slash:

| Member | Page |
|---|---|
| 3 — Jamaillah | http://localhost:5500/kiosk/ |
| 4 — Khenjay | http://localhost:5500/cashier/ |
| 5 — Lourdes | http://localhost:5500/kitchen/ |
| 6 — Johnna | http://localhost:5500/display/ |

Cashier and kitchen authenticate with distinct staff keys entered privately; ERPNext employee login accounts are separate. All four applications use the same gateway and backend; no direct token-bearing ERP calls from browsers. Keep local static servers running.

## 5. Acceptance test and proof

Follow docs/System-Manual.md from menu to order, payment, preparation, stock deduction, ready and pickup. Capture actual test evidence in [network-and-tests.md](network-and-tests.md) and a deployment-evidence folder you create for the real screenshots/logs. Use an actual separate machine, not a second tab on the server. Compare hostnames, IPv4 addresses and running containers/processes. Demonstrate API calls and match one order ID across UI, API and submitted ERP stock entry. If testing discount/online functionality, label it simulated and use the supported mode. Do not represent mock results as actual ERP transactions.

## 6. Shut down and troubleshoot

Stop the static or Node API terminal with Ctrl+C after operations complete. To stop Kong: docker compose stop in gateway/. Stop existing ERP stack only when all users are done; do not remove volumes. Keep backups privately and avoid running destructive commands. For the final submission export source only, not live environment or data.
