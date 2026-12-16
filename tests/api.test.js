
// TOKYO BYTES - INTEGRATION API TESTS
// Run from backend: npm.cmd test
// No Docker or ERPNext required for mock testing.

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {once} = require('node:events');

test('mock API: complete lifecycle, validation, authorization, duplicate protection, persistence', async () => {

    const dir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'tokyo-test-')
    );

    const port = 19387;
    const base = `http://127.0.0.1:${port}/api/v1`;

    const env = {
        ...process.env,
        PORT: String(port),
        HOST: '127.0.0.1',
        MODE: 'mock',
        DATA_DIR: dir,
        CASHIER_KEY: 'test-cashier-1234',
        KITCHEN_KEY: 'test-kitchen-1234'
    };

    let proc;

    // START TEMPORARY BACKEND

    const start = async () => {

        proc = spawn(
            process.execPath,
            [path.join(__dirname, '../backend/server.js')],
            {
                env,
                stdio: ['ignore', 'pipe', 'inherit']
            }
        );

        for (let i = 0; i < 100; i++) {

            try {

                if ((await fetch(base + '/health')).ok) {
                    return;
                }

            } catch {}

            await new Promise(
                r => setTimeout(r, 50)
            );
        }

        throw Error('Server did not start');
    };

    // STOP TEMPORARY BACKEND

    const stop = async () => {

        if (proc && proc.exitCode === null) {

            proc.kill();

            await once(proc, 'exit');
        }
    };

    // API REQUEST HELPER

    const request = async (
        method,
        url,
        data,
        key,
        status = 200
    ) => {

        const res = await fetch(base + url, {

            method,

            headers: {
                'Content-Type': 'application/json',

                ...(key
                    ? {'X-Staff-Key': env[key]}
                    : {})
            },

            body: data === undefined
                ? undefined
                : JSON.stringify(data)
        });

        const json = await res.json();

        assert.equal(
            res.status,
            status,
            JSON.stringify(json)
        );

        return json;
    };

    const get = (url, key, status) =>
        request('GET', url, undefined, key, status);

    const patch = (url, data, key, status) =>
        request('PATCH', url, data, key, status);

    const c = 'CASHIER_KEY';
    const k = 'KITCHEN_KEY';

    try {

        await start();

        // =====================================
        // TEST 1 - MENU AND ORDER VALIDATION
        // =====================================

        const menu = await get('/menu');

        assert.equal(menu.data.length, 20);

        await request(
            'POST',
            '/orders',
            {
                request_id: 'empty-1234',
                items: []
            },
            null,
            400
        );

        await request(
            'POST',
            '/orders',
            {
                request_id: 'bad-code-1234',
                items: [
                    {item_code: 'UNKNOWN', qty: 1}
                ]
            },
            null,
            400
        );

        // =====================================
        // TEST 2 - REGULAR CASH ORDER
        // =====================================

        const data = {

            request_id: 'order-test-1234',

            items: [
                {
                    item_code: 'M001-SP',
                    qty: 1,
                    price: 1
                },
                {
                    item_code: 'D001-M',
                    qty: 2
                }
            ]
        };

        const order = await request(
            'POST',
            '/orders',
            data,
            null,
            201
        );

        assert.equal(order.total, 689);

        const no = order.order_no;
        const route = '/orders/' + no;

        // =====================================
        // TEST 3 - DUPLICATE ORDER PREVENTION
        // =====================================

        assert.equal(
            (await request(
                'POST',
                '/orders',
                data
            )).order_no,
            no
        );

        await request(
            'POST',
            '/orders',
            {
                ...data,
                items: [
                    {item_code: 'M002', qty: 1}
                ]
            },
            null,
            409
        );

        // =====================================
        // TEST 4 - AUTHORIZATION
        // =====================================

        assert.deepEqual(
            (await get('/display/orders')).data,
            [
                {
                    order_no: no,
                    column: 'PAYMENT'
                }
            ]
        );

        assert.deepEqual(
            (await get('/kitchen/orders', k)).data,
            []
        );

        await get('/orders', null, 401);

        await get(route, k, 403);

        await patch(
            route + '/payment',
            {amount_received: 700},
            k,
            403
        );

        await patch(
            route + '/preparing',
            {},
            k,
            409
        );

        await patch(
            route + '/payment',
            {amount_received: 1},
            c,
            400
        );

        // =====================================
        // TEST 5 - CASH PAYMENT
        // =====================================

        const paid = (
            await patch(
                route + '/payment',
                {amount_received: 700},
                c
            )
        ).data;

        assert.equal(paid.change_amount, 11);

        assert.equal(
            paid.payment_status,
            'PAID'
        );

        assert.equal(
            (
                await patch(
                    route + '/payment',
                    {amount_received: 800},
                    c
                )
            ).data.amount_received,
            700
        );

        // =====================================
        // TEST 6 - KITCHEN AND DISPLAY
        // =====================================

        assert.equal(
            (await get('/display/orders'))
                .data[0].column,
            'PREPARING'
        );

        const ticket = (
            await get('/kitchen/orders', k)
        ).data[0];

        assert.equal(ticket.order_no, no);

        assert.equal(
            ticket.items[0].unit_price,
            undefined
        );

        await patch(
            route + '/ready',
            {},
            k,
            409
        );

        await patch(
            route + '/preparing',
            {},
            k
        );

        await patch(
            route + '/ready',
            {},
            k
        );

        assert.equal(
            (await get('/display/orders'))
                .data[0].column,
            'READY'
        );

        await patch(
            route + '/complete',
            {},
            c
        );

        assert.deepEqual(
            (await get('/display/orders')).data,
            []
        );

        assert.deepEqual(
            (await get('/kitchen/orders', k)).data,
            []
        );

        // =====================================
        // TEST 7 - CASHIER-ASSISTED ORDERS
        // =====================================

        const assisted = {

            request_id: 'assisted-1234',

            source: 'cashier',

            items: [
                {
                    item_code: 'DS003-CB-F',
                    qty: 1
                }
            ]
        };

        await request(
            'POST',
            '/orders',
            assisted,
            null,
            401
        );

        const second = await request(
            'POST',
            '/orders',
            assisted,
            c,
            201
        );

        assert.equal(second.total, 159);

        await patch(
            '/orders/' + second.order_no + '/cancel',
            {},
            c
        );

        assert.deepEqual(
            (await get('/display/orders')).data,
            []
        );

        // =====================================
        // TEST 8 - CHECKOUT CAPABILITIES
        // =====================================

        const flags = await get('/menu');

        assert.equal(flags.online_demo, true);

        assert.equal(flags.discount_demo, true);

        // =====================================
        // TEST 9 - ONLINE PAYMENT AND SENIOR
        // CITIZEN DISCOUNT
        // =====================================

        const demo = {

            request_id: 'demo-senior-1234',

            source: 'kiosk',

            items: [
                {
                    item_code: 'M001-ORG',
                    qty: 1
                },
                {
                    item_code: 'D001-M',
                    qty: 1
                }
            ],

            checkout: {
                payment_method: 'online_demo',
                payment_provider: 'GCash',
                discount_type: 'senior',
                discount_eligible: true
            }
        };

        // Reject invalid payment provider

        await request(
            'POST',
            '/orders',
            {
                ...demo,
                checkout: {
                    ...demo.checkout,
                    payment_provider: 'Unknown'
                }
            },
            null,
            400
        );

        // Reject unconfirmed eligibility

        await request(
            'POST',
            '/orders',
            {
                ...demo,
                checkout: {
                    ...demo.checkout,
                    discount_eligible: false
                }
            },
            null,
            400
        );

        // Reject unsupported discount

        await request(
            'POST',
            '/orders',
            {
                ...demo,
                checkout: {
                    ...demo.checkout,
                    discount_type: 'other'
                }
            },
            null,
            400
        );

        const d = await request(
            'POST',
            '/orders',
            demo,
            null,
            201
        );

        assert.equal(d.total, 463.20);

        const dr = '/orders/' + d.order_no;

        const detail = (
            await get(dr, c)
        ).data;

        assert.equal(detail.subtotal, 579);

        assert.equal(
            detail.discount_amount,
            115.80
        );

        assert.equal(
            detail.payment_provider,
            'GCash'
        );

        assert.equal(
            detail.payment_method,
            'online_demo'
        );

        assert.equal(
            detail.discount_verified,
            false
        );

        // Confirm duplicate request is safe

        assert.equal(
            (await request(
                'POST',
                '/orders',
                demo
            )).order_no,
            d.order_no
        );

        // Reject changed payment provider
        // using the same request ID

        await request(
            'POST',
            '/orders',
            {
                ...demo,
                checkout: {
                    ...demo.checkout,
                    payment_provider: 'Maya'
                }
            },
            null,
            409
        );

        // Reject changed discount type
        // using the same request ID

        await request(
            'POST',
            '/orders',
            {
                ...demo,
                checkout: {
                    ...demo.checkout,
                    discount_type: 'pwd'
                }
            },
            null,
            409
        );

        // =====================================
        // TEST 10 - PAYMENT VERIFICATION
        // =====================================

        // Reject missing online confirmation

        await patch(
            dr + '/payment',
            {
                amount_received: d.total,
                discount_verified: true
            },
            c,
            409
        );

        // Reject missing discount verification

        await patch(
            dr + '/payment',
            {
                amount_received: d.total,
                demo_online_confirmed: true
            },
            c,
            409
        );

        // Reject incorrect online amount

        await patch(
            dr + '/payment',
            {
                amount_received: 500,
                demo_online_confirmed: true,
                discount_verified: true
            },
            c,
            409
        );

        // Successful online demonstration

        const dp = (
            await patch(
                dr + '/payment',
                {
                    amount_received: d.total,
                    demo_online_confirmed: true,
                    discount_verified: true
                },
                c
            )
        ).data;

        assert.equal(
            dp.discount_verified,
            true
        );

        assert.equal(dp.change_amount, 0);

        assert.equal(
            dp.payment_status,
            'PAID'
        );

        // Prevent cash refunds for online demo

        await patch(
            dr + '/refund',
            {
                reason: 'Do not return demo cash'
            },
            c,
            409
        );

        await patch(
            dr + '/preparing',
            {},
            k
        );

        await patch(
            dr + '/ready',
            {},
            k
        );

        await patch(
            dr + '/complete',
            {},
            c
        );

        // =====================================
        // TEST 11 - PWD CASH DISCOUNT
        // =====================================

        const pwd = {

            request_id: 'pwd-cash-1234',

            source: 'kiosk',

            items: demo.items,

            checkout: {
                payment_method: 'cash',
                discount_type: 'pwd',
                discount_eligible: true
            }
        };

        const p = await request(
            'POST',
            '/orders',
            pwd,
            null,
            201
        );

        assert.equal(p.total, 463.20);

        const pr = '/orders/' + p.order_no;

        // Reject payment without verification

        await patch(
            pr + '/payment',
            {
                amount_received: 500
            },
            c,
            409
        );

        // Reject online confirmation
        // for a cash order

        await patch(
            pr + '/payment',
            {
                amount_received: 500,
                discount_verified: true,
                demo_online_confirmed: true
            },
            c,
            409
        );

        // Successful verified cash payment

        const pp = (
            await patch(
                pr + '/payment',
                {
                    amount_received: 500,
                    discount_verified: true
                },
                c
            )
        ).data;

        assert.equal(
            pp.change_amount,
            36.80
        );

        assert.equal(
            pp.discount_verified,
            true
        );

        // =====================================
        // TEST 12 - REFUND FUNCTIONALITY
        // =====================================

        // Kitchen cannot issue refunds

        await patch(
            pr + '/refund',
            {
                reason: 'Customer changed mind'
            },
            k,
            403
        );

        // Refund reason cannot be empty

        await patch(
            pr + '/refund',
            {
                reason: ' '
            },
            c,
            400
        );

        const rf = (
            await patch(
                pr + '/refund',
                {
                    reason: 'Customer changed mind'
                },
                c
            )
        ).data;

        assert.equal(
            rf.refund_amount,
            463.20
        );

        assert.equal(
            rf.payment_status,
            'REFUNDED'
        );

        assert.equal(
            rf.fulfillment_status,
            'CANCELLED'
        );

        assert.equal(
            rf.refund_erp_record,
            'MOCK-REFUND-' + p.order_no
        );

        // Prevent duplicate refunds

        const repeated = (
            await patch(
                pr + '/refund',
                {
                    reason: 'Customer changed mind'
                },
                c
            )
        ).data;

        assert.equal(
            repeated.refund_erp_record,
            rf.refund_erp_record
        );

        // Reject changed reason after refund

        await patch(
            pr + '/refund',
            {
                reason: 'Changed reason'
            },
            c,
            409
        );

        // Refunded orders cannot be prepared

        await patch(
            pr + '/preparing',
            {},
            k,
            409
        );

        assert.deepEqual(
            (await get('/display/orders')).data,
            []
        );

        assert.deepEqual(
            (await get('/kitchen/orders', k)).data,
            []
        );

        // Completed orders cannot be refunded

        await patch(
            route + '/refund',
            {
                reason: 'Already released'
            },
            c,
            409
        );

        // =====================================
        // TEST 13 - TRANSACTION HISTORY
        // =====================================

        await get(
            '/orders/history',
            null,
            401
        );

        await get(
            '/orders/history',
            k,
            403
        );

        const history = (
            await get('/orders/history', c)
        ).data;

        assert(
            history.some(o =>
                o.order_no === p.order_no &&
                o.payment_status === 'REFUNDED'
            )
        );

        assert(
            history.some(o =>
                o.order_no === d.order_no &&
                o.fulfillment_status === 'COMPLETED'
            )
        );

        assert(
            history.some(o =>
                o.order_no === second.order_no &&
                o.payment_status === 'CANCELLED'
            )
        );

        assert.equal(
            history[0].request_id,
            undefined
        );

        // =====================================
        // TEST 14 - DATABASE PERSISTENCE
        // =====================================

        await stop();

        await start();

        assert.equal(
            (await get(pr, c))
                .data.payment_status,
            'REFUNDED'
        );

        assert.equal(
            (await get(dr, c))
                .data.discount_verified,
            true
        );

        assert.equal(
            (await get(route, c))
                .data.fulfillment_status,
            'COMPLETED'
        );

        const third = await request(
            'POST',
            '/orders',
            {
                request_id: 'restart-1234',
                items: [
                    {
                        item_code: 'M002',
                        qty: 1
                    }
                ]
            },
            null,
            201
        );

        assert.notEqual(
            third.order_no,
            no
        );

        assert.notEqual(
            third.order_no,
            second.order_no
        );

    } finally {

        await stop();

        fs.rmSync(dir, {
            recursive: true,
            force: true
        });
    }
});
