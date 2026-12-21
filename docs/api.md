## Integration Checkout Extensions

### Menu capabilities

GET `/api/v1/menu` returns `online_demo` and `discount_demo`. Both are enabled in mock mode, and in ERP mode only when ERP_DEMO_CHECKOUT=true.

### Payment methods

- `cash`: Regular cashier payment.
- `online_demo`: Simulated online payment.

Supported demonstration providers: GCash, Maya, GoTyme Bank, BDO, BPI, Metrobank, UnionBank, LANDBANK and QR Ph.

### Discounts

Supported discount types:

- `none`
- `senior`
- `pwd`

Senior Citizen and PWD demonstration discounts require `discount_eligible: true`.

The backend calculates a single 20% discount from the order subtotal. The cashier must submit `discount_verified: true` before payment.

These discounts are simplified classroom demonstrations and are not statutory VAT calculations.

### Online payment confirmation

The cashier must submit `demo_online_confirmed: true` and an `amount_received` equal to the exact order total. No actual money is processed.

### Transaction history

GET `/api/v1/orders/history`

Authentication: Cashier key.

Returns active, completed, cancelled and refunded orders.

### Refund

PATCH `/api/v1/orders/{order_no}/refund`

Authentication: Cashier key.

Required JSON field: `reason`.

Only paid cash orders that have not started kitchen preparation may be refunded.

The original payment is preserved. Refunds are recorded separately.

Successful refund status:

- Payment status: REFUNDED
- Fulfillment status: CANCELLED

In ERP mode, the backend creates a Tokyo Bytes Refund Record with the order number, refund amount, refund reason, refund status, refunded timestamp, cashier and original ERP record.

### Operating mode restrictions

Online payment and discount demonstrations are available in mock mode and optionally in ERP mode with ERP_DEMO_CHECKOUT=true. Prepare and verify the ERP schema in ../database/README.md, including the demo fields and Online Demo payment_method option; then restart the backend and test actual persistence. Default ERP mode supports regular cash payments and eligible cash refunds.

The system does not process real online payments or automatically post accounting reversals.