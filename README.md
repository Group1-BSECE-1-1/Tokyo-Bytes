# Tokyo Bytes — Group 1, BSECE 1-1

Restaurant ordering and fulfillment system. Six assigned components: ERPNext/HRMS, Kong and Node.js API, customer kiosk, cashier POS, kitchen display, and public order status display.

## Submission status

This package is based on the previously supplied inventory-integration source snapshot (commit 23d3efc, archived 18 December 2026). It is a sanitized, tested submission copy, not an independently fetched latest GitHub main branch. Compare it with the actual deployed revision before submission; this archive does not contain any later unprovided commits. The original snapshot has mock-only online payment/discount demonstrations and ERP-mode cash payments/refunds; it does not process real online transactions or automatically post Sales Invoices. Live LAN evidence must be supplied by the group; confirmed member assignments are included with first names.

The package corrections are limited to replacing laptop-specific network and credential examples, generating test keys at runtime, correcting the optional fresh-site inventory menu seeder, and replacing outdated documentation. Existing application and backend logic is preserved.

## Package index

| Requirement | Location |
|---|---|
| Complete source code and README | This folder: apps/, backend/, gateway/, erpnext/, tests/ |
| API Dictionary | docs/API-Dictionary.md |
| System architecture diagram | docs/System-Architecture.png, .pdf and .dot |
| System manual | docs/System-Manual.md |
| Database scripts and setup | database/README.md, database/schema.json, database/verify-schema.mjs, erpnext/seed-menu.mjs, erpnext/menu.csv and menu.json |
| Deployment instructions | docs/Deployment-Instructions.md |
| Separate-machine proof | deployment-proof/README.md, Capture-Deployment-Evidence.ps1, Acceptance-Results.md; group adds real logs/screenshots |
| Members and responsibilities | docs/Members-and-Responsibilities.md |
| Automated test evidence | deployment-proof/automated-test-results.txt (local tests, not live LAN proof) |
| Final submission check | SUBMISSION-CHECKLIST.md |

## Quick start for local practice only

Requires Node.js 22+; Windows PowerShell commands are used.

1. In `backend`, copy `.env.example` to `.env` if no private working configuration exists. Set two distinct random staff keys (12+ characters); do not reuse example strings. Keep MODE=mock. Run `npm.cmd test`, then `npm.cmd start`.
2. On the same laptop, run Docker Desktop, then from `gateway` run `docker compose up -d`. Test `http://localhost:8000/api/v1/health`. For offline mock practice only, `node apps/local-practice-proxy.cjs` can replace Kong, never for final demo.
3. Set `apps/config.js` to the gateway address, then run `node apps/serve.js` from root. Open `http://localhost:5500/kiosk/`, `cashier/`, `kitchen/`, or `display/` with trailing slash.
4. For the actual demo see Deployment Instructions: M1 hosts ERPNext/HRMS, M2 hosts Kong + API using MODE=erp, M3–6 open local frontends using the M2 gateway address.

Never submit the real .env, staff keys, API key/secret, database backups, private logs, employee personal data or Git history. Do not expose the demo to the public internet. No real money is processed.
