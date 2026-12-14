# Tokyo Bytes API contract (v1)

Gateway base: `http://<member2-IP>:8000/api/v1`. JSON content type for POST/PATCH. `X-Staff-Key` contains cashier or kitchen secret when required; neither secret is in the repo. Public means no login on the trusted demo LAN. ERP integration tokens are backend-only. Use `GET /health` to check mode; it does not prove ERP is reachable. Use `GET /menu` for that.

| Method | Path (relative to base) | Role | Response | Purpose |
|---|---|---|---|---|
| GET | /health | Public | `{ok,mode}` | Basic service health |
| GET | /menu | Public | `{data:[menu item]}` | Menu and authoritative prices |
| POST | /orders | Public kiosk / cashier if source cashier | `{order_no,total,payment_status}` | Create order |
| GET | /orders | Cashier | `{data:[order]}` | Active orders |
| GET | /orders/A1001 | Cashier | `{data:order}` | Search by public number, even completed |
| PATCH or POST | /orders/A1001/payment | Cashier | `{data:order}` | Cash received, record ERP mapping, mark paid |
| PATCH or POST | /orders/A1001/preparing | Kitchen | `{data:kitchen order}` | PAID RECEIVED → PREPARING |
| PATCH or POST | /orders/A1001/ready | Kitchen | `{data:kitchen order}` | PREPARING → READY |
| PATCH or POST | /orders/A1001/complete | Cashier | `{data:order}` | READY → COMPLETED |
| PATCH or POST | /orders/A1001/cancel | Cashier | `{data:order}` | Unpaid, no payment attempt → CANCELLED |
| GET | /kitchen/orders | Kitchen | `{data:[kitchen order]}` | Paid active orders only |
| GET | /display/orders | Public | `{data:[public order]}` | Number and display column only |

## Example request/response bodies

GET /menu (shortened sample, actual array 20):
```json
{"data":[{"item_code":"M001-SP","item_name":"Katsu Curry - Spicy","item_group":"Main Dishes","price":489},{"item_code":"D001-M","item_name":"Matcha - Medium","item_group":"Drinks","price":100}]}
```

POST /orders:
```json
{"request_id":"unique-request-1234","source":"kiosk","items":[{"item_code":"M001-SP","qty":1},{"item_code":"D001-M","qty":2}]}
```
Source defaults to kiosk unless `cashier` is supplied. Request ID unique per logical submission; reuse on retry only. Quantities integer 1–99 per code, 1–50 cart lines; duplicate codes merged. Prices supplied by a client are ignored. Example response HTTP 201 (retry HTTP 200):
```json
{"order_no":"A1001","total":689,"payment_status":"PENDING"}
```

GET /orders/A1001 (abbreviated representative data; internal request/signature fields and audit also returned to cashier):
```json
{"data":{"order_no":"A1001","source":"kiosk","created_at":"2026-12-07T10:00:00.000Z","items":[{"item_code":"M001-SP","item_name":"Katsu Curry - Spicy","qty":1,"unit_price":489,"subtotal":489},{"item_code":"D001-M","item_name":"Matcha - Medium","qty":2,"unit_price":100,"subtotal":200}],"total":689,"payment_status":"PENDING","fulfillment_status":"RECEIVED","audit":[{"action":"created","actor":"kiosk","time":"2026-12-07T10:00:00.000Z"}]}}
```

PATCH /orders/A1001/payment:
```json
{"amount_received":700}
```
Result: order data now has `payment_status: PAID`, `amount_received: 700`, `change_amount: 11`, `paid_at`, `erp_record: A1001` (real mode) or `MOCK-A1001` (practice), `payment_attempt: false`, audit entry. If network/ERP rejects, order remains pending, with persisted original cash amount and an attempt flag; retry same amount, never collect again. No unpaid order enters kitchen. All other PATCH actions send `{}`. Repeat same successful state transition is harmless if still at that state; invalid jumps return 409.

GET /kitchen/orders example:
```json
{"data":[{"order_no":"A1001","created_at":"2026-12-07T10:00:00.000Z","fulfillment_status":"RECEIVED","items":[{"item_code":"M001-SP","item_name":"Katsu Curry - Spicy","qty":1},{"item_code":"D001-M","item_name":"Matcha - Medium","qty":2}]}]}
```
GET /display/orders example:
```json
{"data":[{"order_no":"A1001","column":"PREPARING"}]}
```
Errors: `{"error":"Staff key required or incorrect"}` from backend, or Kong's own `{"message":...}`. HTTP status 400 invalid data, 401 invalid key, 403 wrong role, 404 not found, 409 conflict, 429 rate limit, 502 ERP error, 503 ERP unreachable. API responses are no-store.

## ERP data mapping

Item.item_code → menu item_code; Item.item_name → name; Item.item_group → category; Item Price.price_list_rate (Tokyo Bytes Selling, PHP) → price. Filter active sales items, reject duplicate prices, omit missing price items. Order line unit_price is captured at creation; total is calculated in integer centavos. ERP custom DocType `Tokyo Bytes Order Record` holds the same order_no as document name, total, tender, change, paid status, Cash method, cashier test identity, item JSON and paid timestamp (UTC). The backend keeps full fulfillment status locally. This is an educational sales/payment mapping, not GL posting; approval required. No inventory decrement. Optional manual standard invoice/payment procedure is in README.
