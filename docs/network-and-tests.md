# Tokyo Bytes — Group evidence template (fill with actual results)

## Members and network
Date / router / project commit: ________

| Role | Name | Actual IP | Port | Verified from | Evidence |
|---|---|---|---|---|---|
| M1 ERPNext/HRMS | | | 8080 | M2 | |
| M2 Kong/API | | | 8000/3000 | M3–6 / local | |
| M3 Kiosk | | | 5500 local | M3 | |
| M4 Cashier | | | 5500 local | M4 | |
| M5 Kitchen | | | 5500 local | M5 | |
| M6 Display | | | 5500 local | M6 | |

Redraw the diagram in README with actual IPs. Capture `Test-NetConnection` and gateway response; redact tokens/keys. Record Docker image tags, `git rev-parse HEAD`, Node versions and Frappe `list-apps` output. Record teacher's approval or required revision of transaction mapping: ________.

## Actual acceptance test (do not prefill PASS)

| ID | Action | Expected | Actual / PASS or FAIL | Screenshot / owner |
|---|---|---|---|---|
| T01 | ERPNext/HRMS and Kong start | All apps; gateway reachable | | |
| T02 | Kiosk loads menu through Kong | ERP mode; 20 entries | | |
| T03 | Kiosk submits spicy curry + 2 M matcha | order no; ₱689 | | |
| T04 | Check TV and kitchen | PAYMENT; absent in kitchen | | |
| T05 | Cashier finds and pays ₱700 | same number PAID; change ₱11 | | |
| T06 | Kitchen queue | same number, quantities, no prices | | |
| T07 | Start preparing | PREPARING | | |
| T08 | Mark ready | READY on TV | | |
| T09 | Cashier completes | absent from active TV/KDS | | |
| T10 | ERP mapping | same order no and correct totals | | |
| T11 | Kong logs | requests through port 8000 | | |
| T12 (optional) | ERP demo checkout flag enabled, schema verified | Both capability flags true; simulated record accurately reflects provider/subtotal/discount if used | | |
| T13 | Confirm ERP inventory | Stock Balance / Ledger shows the physical deduction at Start Preparing; submitted Material Issue has matching order reference | | |
| N01 | Empty cart/invalid item | rejected | | |
| N02 | Wrong staff key | 401 | | |
| N03 | Kitchen pays / cashier marks ready | 403 | | |
| N04 | Insufficient cash | 400; still pending | | |
| N05 | Unpaid preparation / invalid ready | 409 | | |
| N06 | Duplicate submit / retry | same order number | | |
| N07 | Duplicate payment | same original tender | | |
| N08 | Invalid order number | 404 | | |
| N09 | Cancel unpaid | disappears | | |
| N10 | Paid cancellation | rejected | | |
| N11 | Stop ERP during payment | pending; reconcile/retry | | |
| N12 | Stop Kong/restart | error then recovery | | |
| N13 | Restart backend | orders persist | | |
| N14 | Change ERP price / restore | kiosk gets updated ERP price | | |
| N15 | TV response privacy | number + column only | | |
| N16 | Staff-only endpoints from public | rejected | | |

## Bug log (one change at a time)

| Bug ID | Date | Owner/component | Expected | Actual | Evidence | Suspected cause | Fix attempted | Retest | Status |
|---|---|---|---|---|---|---|---|---|---|
| BUG-001 | | | | | | | | | |

## ERP mapping evidence

| Order no | ERP paid record name | Backend total | ERP total | Optional invoice ID | Optional payment ID | Verified by |
|---|---|---|---|---|---|---|
| | | | | | | |

## Individual defense notes
Each member documents their own prerequisites, install, run, shutdown, configuration, code explanation, one positive/negative test, bug/fix, security considerations and limitations. Link meaningful Git commits. Do not put credentials in this document.
