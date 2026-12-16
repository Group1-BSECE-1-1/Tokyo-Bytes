
// TOKYO BYTES - BACKEND VERSION 4
// Orders, payments, cancellations, refunds,
// transaction history and ERPNext integration

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { timingSafeEqual } from 'node:crypto';

/* =========================================
   SERVER CONFIGURATION
========================================= */

const root = path.dirname(
    fileURLToPath(import.meta.url)
);

const cfg = process.env;
const mode = cfg.MODE || 'mock';

if (!['mock', 'erp'].includes(mode)) {
    throw Error('MODE must be mock or erp');
}

/* STAFF KEY VALIDATION */

for (const key of ['CASHIER_KEY', 'KITCHEN_KEY']) {

    if (
        !cfg[key] ||
        cfg[key].length < 12 ||
        cfg[key].startsWith('replace-')
    ) {

        throw Error(
            'Set a unique ' + key +
            ' (12+ characters) in .env'
        );
    }
}

if (cfg.CASHIER_KEY === cfg.KITCHEN_KEY) {

    throw Error('Use two different staff keys');
}

if (
    mode === 'erp' &&
    (
        !cfg.ERP_URL ||
        !cfg.ERP_KEY ||
        !cfg.ERP_SECRET ||
        cfg.ERP_KEY === 'replace_me' ||
        cfg.ERP_SECRET === 'replace_me'
    )
) {

    throw Error('Configure ERP credentials');
}

/* =========================================
   MENU AND DATABASE
========================================= */

const menuFile = path.join(
    root,
    '../erpnext/menu.json'
);

const sampleMenu = JSON.parse(
    fs.readFileSync(menuFile, 'utf8')
);

const dataDir =
    cfg.DATA_DIR || path.join(root, 'data');

fs.mkdirSync(dataDir, {
    recursive: true
});

const file = path.join(
    dataDir,
    mode + '-orders.json'
);

let state = fs.existsSync(file)

    ? JSON.parse(
        fs.readFileSync(file, 'utf8')
    )

    : {
        next: 1001,
        orders: []
    };

/* SAVE DATABASE */

function save(next) {

    fs.writeFileSync(
        file + '.tmp',
        JSON.stringify(next, null, 2)
    );

    fs.renameSync(
        file + '.tmp',
        file
    );

    state = next;
}

/* PREVENT SIMULTANEOUS ORDER MODIFICATIONS */

let tail = Promise.resolve();

function locked(fn) {

    const result = tail.then(fn);

    tail = result.catch(() => {});

    return result;
}

/* =========================================
   ERROR HANDLING
========================================= */

class ApiError extends Error {

    constructor(status, message) {

        super(message);

        this.status = status;
    }
}

function fail(status, message) {

    throw new ApiError(status, message);
}

/* =========================================
   STAFF AUTHENTICATION
========================================= */

function equal(a, b) {

    const x = Buffer.from(a || '');
    const y = Buffer.from(b || '');

    return (
        x.length === y.length &&
        timingSafeEqual(x, y)
    );
}

function role(req) {

    const key = req.headers['x-staff-key'];

    if (typeof key !== 'string') {
        return null;
    }

    if (equal(key, cfg.CASHIER_KEY)) {
        return 'cashier';
    }

    if (equal(key, cfg.KITCHEN_KEY)) {
        return 'kitchen';
    }

    return null;
}

function requireRole(req, ...roles) {

    const r = role(req);

    if (!r) {

        fail(
            401,
            'Staff key required or incorrect'
        );
    }

    if (!roles.includes(r)) {

        fail(
            403,
            'This role cannot perform this action'
        );
    }

    return r;
}

/* =========================================
   API RESPONSE
========================================= */

function output(res, status, data) {

    res.writeHead(status, {

        'Content-Type':
            'application/json; charset=utf-8',

        'Cache-Control':
            'no-store'
    });

    res.end(JSON.stringify(data));
}

/* READ JSON REQUEST */

async function body(req) {

    let s = '';

    for await (const chunk of req) {

        s += chunk;

        if (s.length > 65536) {

            fail(413, 'Request too large');
        }
    }

    try {

        const v = JSON.parse(s || '{}');

        if (
            !v ||
            typeof v !== 'object' ||
            Array.isArray(v)
        ) {

            throw Error();
        }

        return v;

    } catch {

        fail(400, 'Invalid JSON object');
    }
}

const enc = encodeURIComponent;

/* =========================================
   ERPNEXT CONNECTION
========================================= */

async function erp(
    endpoint,
    method = 'GET',
    data
) {

    let res;

    try {

        res = await fetch(

            cfg.ERP_URL.replace(/\/$/, '') +
            endpoint,

            {
                method,

                headers: {

                    Authorization:
                        `token ${cfg.ERP_KEY}:${cfg.ERP_SECRET}`,

                    'Content-Type':
                        'application/json',

                    Accept:
                        'application/json'
                },

                body:

                    data === undefined

                        ? undefined

                        : JSON.stringify(data),

                signal:
                    AbortSignal.timeout(12000)
            }
        );

    } catch (e) {

        console.error(
            'ERP network:',
            e.message
        );

        fail(
            503,
            'ERPNext unavailable; retry after connection is restored'
        );
    }

    if (!res.ok) {

        console.error(

            'ERP response',

            method,

            endpoint.split('?')[0],

            res.status,

            (await res.text()).slice(0, 400)
        );

        const err = new ApiError(

            502,

            'ERPNext rejected request; ask Member 1 to inspect the backend logs'
        );

        err.erpStatus = res.status;

        throw err;
    }

    return res.json();
}

/* GET ERPNEXT RECORDS */

async function list(dt, fields, filters) {

    const rows = [];

    for (
        let start = 0;
        ;
        start += 100
    ) {

        const q = new URLSearchParams({

            fields:
                JSON.stringify(fields),

            filters:
                JSON.stringify(filters),

            limit_start:
                String(start),

            limit_page_length:
                '100',

            order_by:
                'name asc'
        });

        const r = await erp(

            '/api/resource/' +
            enc(dt) +
            '?' +
            q
        );

        rows.push(...r.data);

        if (r.data.length < 100) {

            return rows;
        }
    }
}

/* =========================================
   RESTAURANT MENU
========================================= */

async function menu() {

    if (mode === 'mock') {

        return sampleMenu;
    }

    const [items, prices] = await Promise.all([

        list(

            'Item',

            [
                'item_code',
                'item_name',
                'item_group'
            ],

            [
                ['disabled', '=', 0],

                ['is_sales_item', '=', 1],

                [
                    'item_group',
                    'in',
                    [
                        'Main Dishes',
                        'Drinks',
                        'Desserts'
                    ]
                ]
            ]
        ),

        list(

            'Item Price',

            [
                'item_code',
                'price_list_rate',
                'currency'
            ],

            [
                [
                    'price_list',
                    '=',
                    cfg.ERP_PRICE_LIST ||
                    'Tokyo Bytes Selling'
                ],

                ['selling', '=', 1],

                ['currency', '=', 'PHP']
            ]
        )
    ]);

    const byCode = new Map();

    for (const r of prices) {

        if (byCode.has(r.item_code)) {

            fail(
                502,
                'Duplicate ERP price for ' +
                r.item_code
            );
        }

        byCode.set(

            r.item_code,

            Number(r.price_list_rate)
        );
    }

    return items

        .filter(i =>

            byCode.has(i.item_code) &&

            Number.isFinite(
                byCode.get(i.item_code)
            ) &&

            byCode.get(i.item_code) > 0
        )

        .map(i => ({

            ...i,

            price:
                byCode.get(i.item_code)
        }));
}

/* =========================================
   ORDER MANAGEMENT HELPERS
========================================= */

const active = o =>

    ![
        'COMPLETED',
        'CANCELLED'
    ].includes(o.fulfillment_status);

const byNo = no => {

    const o = state.orders.find(

        x => x.order_no === no
    );

    if (!o) {

        fail(404, 'Order not found');
    }

    return o;
};

/* RECORD TRANSACTION EVENTS */

function audit(o, action, actor) {

    o.audit.push({

        action,

        actor,

        time:
            new Date().toISOString()
    });
}

/* CUSTOMER ORDER DISPLAY */

function publicOrder(o) {

    return {

        order_no:
            o.order_no,

        column:

            o.payment_status === 'PENDING'

                ? 'PAYMENT'

                : o.fulfillment_status === 'READY'

                    ? 'READY'

                    : 'PREPARING'
    };
}

/* KITCHEN ORDER DISPLAY */

function kitchenOrder(o) {

    return {

        order_no:
            o.order_no,

        created_at:
            o.created_at,

        fulfillment_status:
            o.fulfillment_status,

        items:

            o.items.map(

                ({
                    item_code,
                    item_name,
                    qty
                }) => ({

                    item_code,
                    item_name,
                    qty
                })
            )
    };
}

/* =========================================
   RECORD PAYMENT IN ERPNEXT
========================================= */

async function recordPayment(o) {

    if (mode === 'mock') {

        return 'MOCK-' + o.order_no;
    }

    const resource =

        '/api/resource/' +

        enc('Tokyo Bytes Order Record');

    const document = {

        order_no:
            o.order_no,

        total:
            o.total,

        amount_received:
            o.amount_received,

        change_amount:
            o.change_amount,

        payment_status:
            'PAID',

        payment_method:
            'Cash',

        cashier:
            'cashier',

        items_json:
            JSON.stringify(o.items),

        paid_at:

            o.paid_at

                .replace('T', ' ')

                .slice(0, 19)
    };

    /* CHECK EXISTING ERP RECORD */

    async function readExisting() {

        try {

            return (

                await erp(

                    resource +
                    '/' +
                    enc(o.order_no)
                )

            ).data;

        } catch (e) {

            if (e.erpStatus === 404) {

                return null;
            }

            throw e;
        }
    }

    /* PREVENT DUPLICATE PAYMENT RECORDS */

    function verify(d) {

        if (

            d.order_no !== o.order_no ||

            Number(d.total) !== o.total ||

            Number(d.amount_received) !==
                o.amount_received ||

            d.payment_status !== 'PAID' ||

            d.items_json !== document.items_json

        ) {

            fail(

                409,

                'ERP record conflicts with this order; do not collect payment again'
            );
        }

        return d.name;
    }

    const found = await readExisting();

    if (found) {

        return verify(found);
    }

    try {

        return verify(

            (
                await erp(
                    resource,
                    'POST',
                    document
                )
            ).data
        );

    } catch (e) {

        const again = await readExisting();

        if (again) {

            return verify(again);
        }

        throw e;
    }
}

/* =========================================
   MAIN API REQUEST HANDLER
========================================= */

async function handle(req, res) {

    const url = new URL(
        req.url,
        'http://localhost'
    );

    const pathname = url.pathname;

    const method = req.method;

    /* HEALTH CHECK */

    if (

        method === 'GET' &&

        pathname === '/api/v1/health'

    ) {

        return output(
            res,
            200,
            {
                ok: true,
                mode
            }
        );
    }

    /* GET MENU */

    if (

        method === 'GET' &&

        pathname === '/api/v1/menu'

    ) {

        return output(

            res,

            200,

            {
                data: await menu()
            }
        );
    }

    /* =====================================
       CREATE CUSTOMER ORDER
    ===================================== */

    if (

        method === 'POST' &&

        pathname === '/api/v1/orders'

    ) {

        const b = await body(req);

        if (

            typeof b.request_id !== 'string' ||

            !/^[a-zA-Z0-9-]{8,80}$/.test(
                b.request_id
            )

        ) {

            fail(

                400,

                'request_id required (8-80 letters, digits or hyphens)'
            );
        }

        if (

            !Array.isArray(b.items) ||

            !b.items.length ||

            b.items.length > 50

        ) {

            fail(

                400,

                'Cart must contain 1-50 lines'
            );
        }

        const quantities = new Map();

        for (const i of b.items) {

            if (

                !i ||

                typeof i.item_code !== 'string' ||

                !Number.isInteger(i.qty) ||

                i.qty < 1 ||

                i.qty > 99

            ) {

                fail(
                    400,
                    'Invalid item or quantity'
                );
            }

            const q =

                (quantities.get(i.item_code) || 0)

                + i.qty;

            if (q > 99) {

                fail(
                    400,
                    'Maximum 99 per item'
                );
            }

            quantities.set(
                i.item_code,
                q
            );
        }

        const signature = JSON.stringify(

            [...quantities].sort(

                (a, b) =>
                    a[0].localeCompare(b[0])
            )
        );

        const actor =

            b.source === 'cashier'

                ? requireRole(req, 'cashier')

                : 'kiosk';

        return locked(async () => {

            /* PREVENT DUPLICATE ORDERS */

            const existing = state.orders.find(

                o =>
                    o.request_id === b.request_id
            );

            if (existing) {

                if (

                    existing.signature !== signature ||

                    existing.source !== actor

                ) {

                    fail(

                        409,

                        'Request ID already used for another order'
                    );
                }

                return output(

                    res,

                    200,

                    {
                        order_no:
                            existing.order_no,

                        total:
                            existing.total,

                        payment_status:
                            existing.payment_status
                    }
                );
            }

            /* VALIDATE ITEM PRICES */

            const available = new Map(

                (await menu()).map(

                    i => [i.item_code, i]
                )
            );

            const items = [];

            let cents = 0;

            for (
                const [code, qty] of quantities
            ) {

                const m = available.get(code);

                if (!m) {

                    fail(

                        400,

                        'Unavailable item: ' + code
                    );
                }

                const unit = Math.round(

                    m.price * 100
                );

                items.push({

                    item_code:
                        code,

                    item_name:
                        m.item_name,

                    qty,

                    unit_price:
                        unit / 100,

                    subtotal:
                        unit * qty / 100
                });

                cents += unit * qty;
            }

            const next = structuredClone(state);

            const o = {

                order_no:
                    'A' + next.next++,

                request_id:
                    b.request_id,

                signature,

                source:
                    actor,

                created_at:
                    new Date().toISOString(),

                items,

                total:
                    cents / 100,

                payment_status:
                    'PENDING',

                fulfillment_status:
                    'RECEIVED',

                audit: []
            };

            audit(o, 'created', actor);

            next.orders.push(o);

            save(next);

            return output(

                res,

                201,

                {
                    order_no:
                        o.order_no,

                    total:
                        o.total,

                    payment_status:
                        o.payment_status
                }
            );

        });
    }

    /* =====================================
       VERSION 4 - TRANSACTION HISTORY
    ===================================== */

    if (

        method === 'GET' &&

        pathname === '/api/v1/orders/history'

    ) {

        requireRole(req, 'cashier');

        const history = state.orders

            .slice()

            .reverse()

            .map(

                ({
                    request_id,
                    signature,
                    ...o
                }) => o
            );

        return output(

            res,

            200,

            {
                mode,

                data: history
            }
        );
    }

    /* =====================================
       CASHIER ACTIVE ORDERS
    ===================================== */

    if (

        method === 'GET' &&

        pathname === '/api/v1/orders'

    ) {

        requireRole(req, 'cashier');

        return output(

            res,

            200,

            {
                data:
                    state.orders.filter(active)
            }
        );
    }

    /* =====================================
       KITCHEN ACTIVE ORDERS
    ===================================== */

    if (

        method === 'GET' &&

        pathname === '/api/v1/kitchen/orders'

    ) {

        requireRole(req, 'kitchen');

        return output(

            res,

            200,

            {
                data: state.orders

                    .filter(

                        o =>

                            active(o) &&

                            o.payment_status === 'PAID'
                    )

                    .map(kitchenOrder)
            }
        );
    }

    /* =====================================
       PUBLIC ORDER DISPLAY
    ===================================== */

    if (

        method === 'GET' &&

        pathname === '/api/v1/display/orders'

    ) {

        return output(

            res,

            200,

            {
                data: state.orders

                    .filter(active)

                    .map(publicOrder)
            }
        );
    }

    /* =====================================
       ORDER ACTIONS
       Payment, Cancel, Refund,
       Preparing, Ready and Complete
    ===================================== */

    const match = pathname.match(

        /^\/api\/v1\/orders\/(A\d+)(?:\/(payment|preparing|ready|complete|cancel|refund))?$/
    );

    if (match) {

        const [, no, action] = match;

        /* FIND SPECIFIC ORDER */

        if (method === 'GET' && !action) {

            requireRole(req, 'cashier');

            return output(

                res,

                200,

                {
                    data: byNo(no)
                }
            );
        }

        /* MODIFY ORDER */

        if (

            ['PATCH', 'POST'].includes(method) &&

            action

        ) {

            const actor = requireRole(

                req,

                ...(

                    ['preparing', 'ready']
                        .includes(action)

                        ? ['kitchen']

                        : ['cashier']
                )
            );

            const b = await body(req);

            return locked(async () => {

                const current = byNo(no);

                const next = structuredClone(state);

                const o = next.orders.find(

                    x => x.order_no === no
                );

                /* =========================
                   RECORD CASH PAYMENT
                ========================= */

                if (action === 'payment') {

                    if (
                        current.payment_status === 'PAID'
                    ) {

                        return output(

                            res,

                            200,

                            { data: o }
                        );
                    }

                    if (

                        current.payment_status !== 'PENDING' ||

                        !active(current)

                    ) {

                        fail(
                            409,
                            'Order cannot be paid'
                        );
                    }

                    if (

                        typeof b.amount_received !== 'number' ||

                        !Number.isFinite(b.amount_received) ||

                        b.amount_received < o.total ||

                        b.amount_received > 1000000 ||

                        Math.abs(

                            b.amount_received * 100 -

                            Math.round(
                                b.amount_received * 100
                            )

                        ) > 0.00001

                    ) {

                        fail(

                            400,

                            'Enter sufficient cash with at most two decimal places'
                        );
                    }

                    if (

                        current.payment_attempt &&

                        current.amount_received !==
                            b.amount_received

                    ) {

                        fail(

                            409,

                            'Retry with the original cash amount; do not collect again'
                        );
                    }

                    if (!current.payment_attempt) {

                        o.amount_received =
                            b.amount_received;

                        o.change_amount =

                            (
                                Math.round(
                                    b.amount_received * 100
                                )

                                -

                                Math.round(
                                    o.total * 100
                                )
                            ) / 100;

                        o.paid_at =
                            new Date().toISOString();

                        o.payment_attempt = true;

                        save(
                            structuredClone(next)
                        );
                    }

                    o.erp_record =
                        await recordPayment(o);

                    o.payment_status = 'PAID';

                    o.payment_attempt = false;
                }

                /* =========================
                   CANCEL UNPAID ORDER
                ========================= */

                else if (action === 'cancel') {

                    if (
                        o.payment_status === 'CANCELLED'
                    ) {

                        return output(

                            res,

                            200,

                            { data: o }
                        );
                    }

                    if (

                        o.payment_status !== 'PENDING' ||

                        o.payment_attempt

                    ) {

                        fail(

                            409,

                            'Only unpaid orders without a payment attempt may be cancelled; reconcile pending attempts with staff'
                        );
                    }

                    o.payment_status =
                        'CANCELLED';

                    o.fulfillment_status =
                        'CANCELLED';
                }

                /* =========================
                   VERSION 4 - FULL REFUND
                ========================= */

                else if (action === 'refund') {

                    /* MOCK REFUND ONLY */

                    if (mode !== 'mock') {

                        fail(

                            409,

                            'ERP refund workflow not configured; ask accounting'
                        );
                    }

                    /* PREVENT DUPLICATE REFUNDS */

                    if (
                        o.payment_status === 'REFUNDED'
                    ) {

                        return output(

                            res,

                            200,

                            { data: o }
                        );
                    }

                    /* REQUIRE CONFIRMED PAYMENT */

                    if (

                        o.payment_status !== 'PAID' ||

                        o.payment_attempt

                    ) {

                        fail(

                            409,

                            'Only confirmed paid orders can be refunded'
                        );
                    }

                    /* VALIDATE REFUND REASON */

                    if (

                        typeof b.reason !== 'string' ||

                        !b.reason.trim() ||

                        b.reason.length > 300 ||

                        b.confirmed !== true

                    ) {

                        fail(

                            400,

                            'Reason and refund confirmation required'
                        );
                    }

                    /* RECORD REFUND INFORMATION */

                    o.refund_amount =
                        o.total;

                    o.refund_reason =
                        b.reason.trim();

                    o.refunded_at =
                        new Date().toISOString();

                    o.refund_previous_fulfillment =
                        o.fulfillment_status;

                    o.payment_status =
                        'REFUNDED';

                    /* REMOVE FROM ACTIVE BOARDS */

                    if (
                        o.fulfillment_status !== 'COMPLETED'
                    ) {

                        o.fulfillment_status =
                            'CANCELLED';
                    }
                }

                /* =========================
                   KITCHEN AND ORDER STATUS
                ========================= */

                else {

                    const transitions = {

                        preparing: [

                            'RECEIVED',

                            'PREPARING'
                        ],

                        ready: [

                            'PREPARING',

                            'READY'
                        ],

                        complete: [

                            'READY',

                            'COMPLETED'
                        ]
                    };

                    const [from, to] =
                        transitions[action];

                    if (
                        o.payment_status !== 'PAID'
                    ) {

                        fail(

                            409,

                            'Order must be paid first'
                        );
                    }

                    if (
                        o.fulfillment_status === to
                    ) {

                        return output(

                            res,

                            200,

                            {
                                data:

                                    actor === 'kitchen'

                                        ? kitchenOrder(o)

                                        : o
                            }
                        );
                    }

                    if (
                        o.fulfillment_status !== from
                    ) {

                        fail(

                            409,

                            'Invalid status transition'
                        );
                    }

                    o.fulfillment_status = to;
                }

                /* RECORD AND SAVE ALL CHANGES */

                audit(o, action, actor);

                save(next);

                return output(

                    res,

                    200,

                    {
                        data:

                            actor === 'kitchen'

                                ? kitchenOrder(o)

                                : o
                    }
                );

            });
        }
    }

    fail(404, 'Endpoint not found');
}

/* =========================================
   START HTTP SERVER
========================================= */

const server = http.createServer(

    (req, res) =>

        handle(req, res).catch(e => {

            if (!e.status) {

                console.error(e);
            }

            if (!res.headersSent) {

                output(

                    res,

                    e.status || 500,

                    {
                        error:

                            e.status

                                ? e.message

                                : 'Internal server error'
                    }
                );
            }
        })
);

server.listen(

    Number(cfg.PORT || 3000),

    cfg.HOST || '0.0.0.0',

    () => console.log(

        `Tokyo Bytes API: ${mode} mode on port ${cfg.PORT || 3000}`
    )
);
