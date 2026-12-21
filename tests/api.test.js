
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
const {randomBytes} = require('node:crypto');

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
        INVENTORY_ENABLED: 'true',
        DATA_DIR: dir,
        CASHIER_KEY: randomBytes(24).toString('hex'),
        KITCHEN_KEY: randomBytes(24).toString('hex')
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
        assert.equal(menu.inventory_enabled, true);
        await get('/inventory', null, 401);
        await get('/inventory', k, 403);
        const stock = async code => (await get('/inventory', c)).data.find(i=>i.item_code===code);
        const counts = async (code, physical, reserved, available) => {
            const row=await stock(code);
            assert.deepEqual([row.physical_qty,row.reserved_qty,row.available_qty],[physical,reserved,available]);
        };
        await counts('M001-SP',20,0,20);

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
        await counts('M001-SP',20,1,19);
        await counts('D001-M',30,2,28);
        const publicRow=(await get('/menu')).data.find(i=>i.item_code==='M001-SP');
        assert.equal(publicRow.available_qty,19);
        assert.equal(publicRow.reserved_qty,undefined);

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
        assert.equal(paid.inventory_status,'RESERVED');
        await counts('M001-SP',20,1,19);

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
        await counts('M001-SP',19,0,19);
        await counts('D001-M',28,0,28);
        const issued=(await get(route,c)).data;
        assert.equal(issued.inventory_status,'DEDUCTED');
        assert.equal(issued.stock_entry_reference,'MOCK-STOCK-'+no);
        await patch(route+'/preparing',{},k);
        await counts('M001-SP',19,0,19);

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
        await counts('DS003-CB-F',15,1,14);

        await patch(
            '/orders/' + second.order_no + '/cancel',
            {},
            c
        );
        await counts('DS003-CB-F',15,0,15);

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
        await counts('M001-ORG',19,1,18);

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

        assert.equal(rf.inventory_status,'RELEASED');
        await counts('M001-ORG',19,0,19);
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


        // TEST 15 - concurrency, sold out, persistence and no double issue
        await counts('M001-SP',19,0,19);
        await counts('D001-M',27,0,27);
        const soda = id => ({request_id:id,items:[{item_code:'D002',qty:40}]});
        const two = await Promise.all(['stock-race-one','stock-race-two'].map(id=>fetch(base+'/orders',{
            method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(soda(id))
        }).then(async r=>({status:r.status,data:await r.json()}))));
        assert.deepEqual(two.map(x=>x.status).sort(),[201,409]);
        const winner=two.find(x=>x.status===201).data;
        const wr='/orders/'+winner.order_no;
        await counts('D002',40,40,0);
        assert.equal((await stock('D002')).in_stock,false);
        await stop(); await start();
        await counts('D002',40,40,0);
        await patch(wr+'/payment',{amount_received:winner.total},c);
        await patch(wr+'/preparing',{},k);
        await counts('D002',0,0,0);
        await stop(); await start();
        await patch(wr+'/preparing',{},k);
        await counts('D002',0,0,0);
        await request('POST','/orders',{request_id:'sold-out-test',items:[{item_code:'D002',qty:1}]},null,409);
        await patch(wr+'/ready',{},k);
        await patch(wr+'/complete',{},c);
        await counts('D002',0,0,0);

    } finally {

        await stop();

        fs.rmSync(dir, {
            recursive: true,
            force: true
        });
    }
});


// Simulated ERP transport: a lost create/submit response must not create a second issue.
test('inventory ERP adapter: recover lost responses and reject conflicting Stock Entry', async()=>{
    const {issueERPStock}=await import('../backend/inventory.js');
    let doc,creates=0,submits=0,checks=0;
    const order={order_no:'A1234',request_id:'test-erp-reference',items:[{item_code:'M001-ORG',qty:2}]};
    const list=async()=>doc?[{name:doc.name}]:[];
    const erp=async(endpoint,method='GET',data)=>{
        if(method==='GET') return {data:structuredClone(doc)};
        if(endpoint==='/api/resource/Stock%20Entry'){
            creates++; doc={...structuredClone(data),name:'MAT-STE-TEST',docstatus:0};
            throw Error('simulated lost create response');
        }
        if(endpoint==='/api/method/frappe.client.submit'){
            submits++; doc.docstatus=1; throw Error('simulated lost submit response');
        }
        throw Error('Unexpected endpoint');
    };
    const options={erp,list,order,company:'Tokyo Bytes',warehouse:'Food - TB',expenseAccount:'Stock Adjustment - TB',costCenter:'Main - TB',ensureAvailable:async()=>{checks++},fail:(status,message)=>{throw Object.assign(Error(message),{status})}};
    assert.equal(await issueERPStock(options),'MAT-STE-TEST');
    assert.equal(await issueERPStock({...options,ensureAvailable:async()=>{throw Error('Already issued: no stock left')}}),'MAT-STE-TEST');
    assert.equal(creates,1); assert.equal(submits,1); assert.equal(checks,2);
    doc.items[0].qty=3;
    await assert.rejects(issueERPStock(options),/conflicts/);
});
