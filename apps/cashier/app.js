import {limit,stockLabel,stockClass,isStockRejection} from '../shared/inventory.js';

// Tokyo Bytes Cashier V5
// Payment, Discount, Refund and Reports Upgrade

import {api, $, el, peso} from '../shared/api.js';

let key = '',
    busy = false,
    selected = null,
    orders = [],
    history = [],
    products = [];

let activeOK = false,
    historyOK = false,
    menuOK = false,
    historyError = '',
    pending = null;

const cart = new Map();
const variantChoice = new Map();
const invalidLine = l=>l.unavailable || l.qty>limit(l.item);
const uncertain = new Map();

const cents = n => Math.round(Number(n) * 100);
const money = n => peso(Number(n));
const path = no => '/orders/' + encodeURIComponent(no);

const isPaid = o =>
    ['PAID', 'REFUNDED'].includes(o.payment_status);

const norm = s => String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/* =========================================
   GENERAL HELPER FUNCTIONS
========================================= */

function b(text, fn, cls) {
    const n = el('button', text, cls);
    n.type = 'button';
    n.onclick = fn;
    return n;
}

function say(text, error = false) {
    $('notice').textContent = text;
    $('notice').className = error ? 'error' : '';
}

function show(page) {

    document.querySelectorAll('.page').forEach(
        n => n.hidden = n.id !== 'page-' + page
    );

    document.querySelectorAll('[data-page]').forEach(n => {
        n.classList.toggle('active', n.dataset.page === page);

        n.setAttribute(
            'aria-current',
            n.dataset.page === page ? 'page' : 'false'
        );
    });
    if(page==='inventory' && key && !busy) void run(loadInventory);
    if(page==='sale' && key && !busy && !pending) void run(refreshSale);
}

async function run(fn) {

    if (busy) return;

    busy = true;

    $('workspace').disabled = true;
    $('login-button').disabled = true;

    try {

        await fn();

    } catch (e) {

        say(e.message, true);

    } finally {

        busy = false;

        $('workspace').disabled = false;
        $('login-button').disabled = false;
    }
}

/* =========================================
   DATE AND TIME
========================================= */

function day(t) {

    if (arguments.length === 0) {
        t = new Date();
    }

    if (!t) return '';

    const d = new Date(t);

    if (!Number.isFinite(+d)) return '';

    const p = new Intl.DateTimeFormat(
        'en-CA',
        {
            timeZone: 'Asia/Manila',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }
    ).formatToParts(d);

    const get = k =>
        p.find(x => x.type === k).value;

    return `${get('year')}-${get('month')}-${get('day')}`;
}

function date(t) {

    return t && Number.isFinite(+new Date(t))

        ? new Date(t).toLocaleString(
            'en-PH',
            {timeZone: 'Asia/Manila'}
        )

        : '—';
}

function clock() {

    $('clock').textContent =
        date(new Date());
}

clock();

setInterval(clock, 1000);

$('report-date').value = day();

/* =========================================
   BACKEND CONNECTION STATUS
========================================= */

let checking = false;

async function health() {

    if (checking) return;

    checking = true;

    try {

        if (!window.API_BASE) {
            throw Error('Missing config.js API address');
        }

        const r = await api('/health');

        if (!r.ok) {
            throw Error('Health check failed');
        }

        $('health').textContent =
            '● API reachable';

        $('health').className = 'online';

        $('mode').textContent =
            'Mode: ' + String(r.mode).toUpperCase();

    } catch (e) {

        $('health').textContent =
            '● ' + e.message;

        $('health').className = 'offline';

        $('mode').textContent = '';

    } finally {

        checking = false;
    }
}

health();

setInterval(health, 15000);

/* =========================================
   NAVIGATION AND LOGIN
========================================= */

document.querySelectorAll('[data-page]').forEach(
    n => n.onclick = () => show(n.dataset.page)
);

$('login').onsubmit = e => {

    e.preventDefault();

    run(async () => {

        const k = $('key').value.trim();

        if (!window.API_BASE) {
            throw Error(
                'API_BASE missing: check apps/config.js'
            );
        }

        const r = await api(
            '/orders',
            {key: k}
        );

        if (!Array.isArray(r.data)) {
            throw Error('Unexpected orders response');
        }

        key = k;
        orders = r.data;
        activeOK = true;

        $('key').value = '';

        $('login').hidden = true;
        $('workspace').hidden = false;

        show('overview');

        await refresh();
    });
};

$('logout').onclick = () => {

    if (pending || uncertain.size) {

        say(
            'Resolve uncertain transactions before signing out.',
            true
        );

        return;
    }

    if (
        cart.size &&
        !confirm('Discard this unpaid cart?')
    ) {
        return;
    }

    key = '';

    location.reload();
};

window.addEventListener('beforeunload', e => {

    if (
        pending ||
        uncertain.size ||
        cart.size ||
        busy
    ) {

        e.preventDefault();

        e.returnValue = '';
    }
});

/* =========================================
   API DATA RETRIEVAL
========================================= */

async function readArray(endpoint, options) {

    const r = await api(endpoint, options);

    if (!Array.isArray(r.data)) {
        throw Error(
            'Unexpected response for ' + endpoint
        );
    }

    return r.data;
}

async function refresh() {

    const errors = [];

    await Promise.all([

        (async () => {

            try {

                orders = await readArray(
                    '/orders',
                    {key}
                );

                activeOK = true;

            } catch (e) {

                activeOK = false;

                errors.push('Orders: ' + e.message);
            }

        })(),

        (async () => {

            try {

                history = await readArray(
                    '/orders/history',
                    {key}
                );

                historyOK = true;
                historyError = '';

            } catch (e) {

                historyOK = false;
                historyError = e.message;

                errors.push(
                    'History unavailable: ' +
                    e.message +
                    ' (ask Member 2 to verify /orders/history)'
                );
            }

        })(),

        (async () => {

            if (pending) return;

            try {

                await loadMenu();

            } catch (e) {

                menuOK = false;

                errors.push('Menu: ' + e.message);
            }

        })()

    ]);

    renderOrders();
    renderMenu();
    renderCart();
    renderReports();
    renderHistory();
    await loadInventory();

    say(
        errors.length
            ? errors.join(' | ')
            : 'Data updated.',
        !!errors.length
    );
}

$('refresh').onclick = () => run(refresh);

/* =========================================
   PAYMENT AND DISCOUNT HELPERS
========================================= */

function methodLabel(o) {

    return o.payment_method === 'online_demo'

        ? 'ONLINE DEMO — ' + o.payment_provider

        : 'Cash';
}

function hasDiscount(o) {

    return ['senior', 'pwd'].includes(
        o.discount_type
    );
}

function discountLabel(o) {

    return o.discount_type === 'senior'

        ? 'Senior Citizen'

        : o.discount_type === 'pwd'

        ? 'PWD'

        : 'No discount';
}

/* =========================================
   ACTIVE ORDERS
========================================= */

function renderOrders() {

    const out = $('orders');

    out.replaceChildren();

    if (!activeOK) {

        out.append(
            el(
                'p',
                'Active list unavailable. Refresh to retry.'
            )
        );

        return;
    }

    for (const o of orders) {

        out.append(

            b(

                `${o.order_no} · ${o.payment_status} · ` +
                `${methodLabel(o)} · ${o.fulfillment_status}`,

                () => run(() => find(o.order_no)),

                o.payment_status === 'PENDING'
                    ? 'pending'
                    : ''
            )
        );
    }

    if (!orders.length) {

        out.append(
            el('p', 'No active orders.')
        );
    }
}

/* =========================================
   FIND AND RECONCILE ORDERS
========================================= */

async function fetchOrder(no) {

    const r = await api(
        path(no),
        {key}
    );

    if (
        !r.data ||
        r.data.order_no !== no
    ) {
        throw Error('Unexpected order response');
    }

    return r.data;
}

function reconcile(o) {

    const u = uncertain.get(o.order_no);

    if (
        u &&
        (
            (
                u.action === 'payment' &&
                isPaid(o)
            ) ||
            (
                u.action === 'refund' &&
                o.payment_status === 'REFUNDED'
            )
        )
    ) {

        uncertain.delete(o.order_no);
    }
}

async function find(no) {

    no = no.trim().toUpperCase();

    selected = null;

    renderDetails();

    selected = await fetchOrder(no);

    reconcile(selected);

    $('order-no').value = no;

    show('orders');

    renderDetails();
}

$('find').onsubmit = e => {

    e.preventDefault();

    run(() => find($('order-no').value));
};

/* =========================================
   SELECTED ORDER DETAILS
========================================= */

function renderDetails() {

    const out = $('details');

    out.replaceChildren();

    const o = selected;

    if (!o) {

        out.append(
            el('p', 'Select an order.')
        );

        return;
    }

    out.append(

        el('div', o.order_no, 'order-no'),

        el(
            'p',
            `${o.payment_status} / ${o.fulfillment_status}`
        ),

        el(
            'p',
            'Created: ' + date(o.created_at)
        ),

        el(
            'p',
            'Payment method: ' + methodLabel(o)
        )
    );

    out.append(el("p", "Inventory: "+(o.inventory_status||"NOT_TRACKED"), "stock-label"));
    if(o.stock_entry_reference)out.append(el("p","Stock Entry: "+o.stock_entry_reference));
    if(o.inventory_status==="DEDUCTION_PENDING")out.append(el("p","Stock deduction unresolved. Ask kitchen to retry the same order; do not refund.","warning"));
    /* ORDER ITEMS */

    for (const i of o.items || []) {

        out.append(

            el(
                'p',
                `${i.qty} × ${i.item_name} — ${money(i.subtotal)}`
            )
        );
    }

    /* DISCOUNT BREAKDOWN */

    if (hasDiscount(o)) {

        const panel = el(
            'div',
            undefined,
            'cashier-discount-box'
        );

        panel.append(

            el(
                'h3',
                discountLabel(o) + ' — 20% Demo'
            ),

            el(
                'p',
                'Subtotal: ' + money(o.subtotal)
            ),

            el(
                'p',
                'Discount: −' + money(o.discount_amount)
            ),

            el(
                'p',

                o.discount_verified

                    ? 'Eligibility verified'

                    : 'Sample ID verification required'
            )
        );

        out.append(panel);
    }

    /* FINAL TOTAL FROM BACKEND */

    out.append(

        el(
            'h3',
            'Total: ' + money(o.total)
        )
    );

    const u = uncertain.get(o.order_no);

    if (
        u ||
        o.payment_attempt ||
        o.refund_attempt
    ) {

        out.append(

            el(
                'p',
                'Unresolved transaction. Verify the existing record; ' +
                'do not collect or return cash twice.',
                'warning'
            )
        );
    }

    const actions = el(
        'div',
        undefined,
        'actions'
    );

    /* PENDING ORDERS */

    if (
        o.payment_status === 'PENDING' &&
        o.fulfillment_status === 'RECEIVED'
    ) {

        payment(out, o, u);

        if (!o.payment_attempt && !u) {

            actions.append(

                b(
                    'Cancel unpaid order',

                    () => {

                        if (confirm('Cancel ' + o.order_no + '?')) {

                            run(() => mutate(
                                o.order_no,
                                'cancel',
                                {}
                            ));
                        }
                    },

                    'danger'
                )
            );
        }
    }

    /* PAID ORDERS */

    if (o.payment_status === 'PAID') {

        out.append(

            el(
                'p',

                o.payment_method === 'online_demo'

                    ? 'Simulated payment: ' +
                      money(o.total) +
                      ' — No cash collected'

                    : 'Cash: ' +
                      money(o.amount_received) +
                      ' · Change: ' +
                      money(o.change_amount)
            )
        );

        if (!o.refund_attempt && !u) {

            actions.append(

                b(
                    'Print receipt',
                    () => run(() => printFresh(o.order_no))
                )
            );
        }

        /* CASH REFUNDS ONLY */

        if (

            o.payment_method !== 'online_demo' &&

            o.fulfillment_status === 'RECEIVED' &&
            o.inventory_status !== 'DEDUCTION_PENDING' &&
            !o.payment_attempt &&

            (!u || u.action === 'refund')

        ) {

            actions.append(

                b(
                    o.refund_attempt || u
                        ? 'Retry refund record'
                        : 'Full refund',

                    () => refund(o, u),

                    'danger'
                )
            );
        }

        /* RELEASE COMPLETED FOOD */

        if (

            o.fulfillment_status === 'READY' &&

            !o.refund_attempt &&

            !u

        ) {

            actions.append(

                b(
                    'Complete / release',

                    () => {

                        if (confirm('Release ' + o.order_no + '?')) {

                            run(() => mutate(
                                o.order_no,
                                'complete',
                                {}
                            ));
                        }
                    }
                )
            );
        }
    }

    /* REFUNDED ORDERS */

    if (o.payment_status === 'REFUNDED') {

        out.append(

            el(
                'p',
                'Refund: ' + money(o.refund_amount)
            ),

            el(
                'p',
                'Reason: ' + o.refund_reason
            ),

            el(
                'p',
                'Refunded: ' + date(o.refunded_at)
            )
        );

        actions.append(

            b(
                'Print refund record',
                () => run(() => printFresh(o.order_no))
            )
        );
    }

    actions.append(

        b(
            'Refresh selected order',
            () => run(() => find(o.order_no)),
            'secondary'
        )
    );

    out.append(actions);

    /* AUDIT TRAIL */

    const audit = el('details');

    audit.append(
        el('summary', 'Audit trail')
    );

    for (const a of o.audit || []) {

        audit.append(

            el(
                'p',
                `${a.action} · ${a.actor} · ${date(a.time)}`
            )
        );
    }

    out.append(audit);
}

/* =========================================
   CASH AND ONLINE PAYMENT
   DISCOUNT VERIFICATION
========================================= */

function payment(out, o, u) {

    const box = el(
        'div',
        undefined,
        'payment'
    );

    if (
        o.refund_attempt ||
        (u && u.action !== 'payment')
    ) {

        out.append(

            el(
                'p',
                'Resolve the existing transaction first.',
                'warning'
            )
        );

        return;
    }

    const prior =
        u?.action === 'payment'
            ? u.data
            : null;

    const retry = Boolean(
        o.payment_attempt || prior
    );

    let verification = null;

    /* =====================================
       DISCOUNT VERIFICATION
    ===================================== */

    if (hasDiscount(o)) {

        const panel = el(
            'div',
            undefined,
            'cashier-discount-verification'
        );

        verification = el('input');

        verification.type = 'checkbox';

        verification.checked =

            o.discount_verified === true ||

            prior?.discount_verified === true;

        const label = el(
            'label',
            undefined,
            'cashier-discount-check'
        );

        label.append(

            verification,

            el(
                'span',
                'Sample ID and eligibility verified'
            )
        );

        panel.append(

            el(
                'strong',
                discountLabel(o) +
                ' verification required'
            ),

            el(
                'p',
                'Check the sample ID and confirm all items ' +
                'are for the eligible customer.'
            ),

            label
        );

        box.append(panel);
    }

    const eligible = () =>
        !verification || verification.checked;

    /* SUBMIT VERIFIED PAYMENT */

    function record(data) {

        if (busy || !eligible()) return;

        const payload = {
            ...data
        };

        if (hasDiscount(o)) {

            payload.discount_verified = true;
        }

        run(() => mutate(

            o.order_no,

            'payment',

            payload
        ));
    }

    if (retry) {

        box.append(

            el(
                'p',
                'Unresolved payment. Retry the original record; ' +
                'do not collect money again.',
                'warning'
            )
        );
    }

    /* =====================================
       ONLINE PAYMENT DEMONSTRATION
    ===================================== */

    if (o.payment_method === 'online_demo') {

        const online = el(
            'div',
            undefined,
            'cashier-online-payment'
        );

        online.append(

            el(
                'h3',
                'Online Payment Demonstration'
            ),

            el(
                'p',
                'Provider: ' + o.payment_provider
            ),

            el(
                'h3',
                'Amount: ' + money(o.total)
            ),

            el(
                'p',
                'DEMO ONLY — No actual money transferred. ' +
                'Do not collect cash.'
            )
        );

        const pay = b(

            retry

                ? 'Retry simulated payment'

                : 'Confirm simulated online payment',

            () => {

                if (!eligible() || busy) return;

                if (!confirm(

                    retry

                        ? 'Retry original demonstration payment?'

                        : 'Confirm simulated payment only? ' +
                          'No money has been transferred.'

                )) {
                    return;
                }

                record({

                    amount_received:
                        Number(o.total),

                    demo_online_confirmed: true
                });
            }
        );

        const update = () => {

            pay.disabled = !eligible();
        };

        verification?.addEventListener(
            'change',
            update
        );

        online.append(pay);

        box.append(online);

        out.append(box);

        update();

        return;
    }

    /* =====================================
       CASH PAYMENT
    ===================================== */

    const input = el('input');

    const label = el(
        'label',
        'Cash received (₱)'
    );

    const change = el(
        'p',
        undefined,
        'change'
    );

    input.id = 'cash';

    label.htmlFor = 'cash';

    input.type = 'text';

    input.inputMode = 'decimal';

    /* PRESERVE ORIGINAL AMOUNT ON RETRY */

    const amount =

        o.payment_attempt

            ? o.amount_received

            : prior?.amount_received;

    input.value =

        retry

            ? String(amount ?? '')

            : Number(o.total).toFixed(2);

    input.readOnly = retry;

    /* VALIDATE CASH AMOUNT */

    const valid = () =>

        eligible() &&

        /^\d+(?:\.\d{0,2})?$/.test(
            input.value
        ) &&

        Number(input.value) <= 1000000 &&

        cents(input.value) >= cents(o.total);

    const pay = b(

        retry

            ? 'Retry payment record'

            : 'Record cash payment',

        () => {

            if (!valid() || busy) return;

            const amount = Number(input.value);

            if (!confirm(

                retry

                    ? 'Retry original payment; do not collect cash again.'

                    : `Confirm actual cash received: ${money(amount)}?`

            )) {
                return;
            }

            record({

                amount_received: amount
            });
        }
    );

    /* AUTOMATIC CHANGE CALCULATOR */

    function update() {

        const n = Number(input.value);

        if (
            input.value === '' ||
            !Number.isFinite(n)
        ) {

            change.textContent =
                'Enter cash received.';

        } else {

            const delta =
                cents(n) - cents(o.total);

            change.textContent =

                (
                    delta >= 0
                        ? 'Change: '
                        : 'Short by: '
                ) +

                money(
                    Math.abs(delta) / 100
                );
        }

        pay.disabled = !valid();
    }

    input.oninput = update;

    verification?.addEventListener(
        'change',
        update
    );

    box.append(label, input);

    /* =====================================
       QUICK CASH BUTTONS
    ===================================== */

    if (!retry) {

        const quick = el(
            'div',
            undefined,
            'quick'
        );

        for (
            const n
            of [100, 200, 500, 1000, 2000]
        ) {

            quick.append(

                b(
                    money(n),

                    () => {

                        input.value = String(n);

                        update();
                    }
                )
            );
        }

        quick.append(

            b(
                'Exact cash',

                () => {

                    input.value =
                        Number(o.total).toFixed(2);

                    update();
                }
            )
        );

        /* NUMERIC KEYPAD */

        const pad = el(
            'div',
            undefined,
            'keypad'
        );

        for (
            const k
            of [
                '1', '2', '3',
                '4', '5', '6',
                '7', '8', '9',
                '.', '0', '⌫',
                'Clear'
            ]
        ) {

            pad.append(

                b(
                    k,

                    () => {

                        let v = input.value;

                        if (k === 'Clear') {

                            v = '';

                        } else if (k === '⌫') {

                            v = v.slice(0, -1);

                        } else if (k === '.') {

                            if (!v.includes('.')) {

                                v = (v || '0') + '.';
                            }

                        } else if (

                            v.length < 12 &&

                            (
                                !v.includes('.') ||

                                v.split('.')[1].length < 2
                            )

                        ) {

                            v += k;
                        }

                        input.value = v;

                        update();
                    }
                )
            );
        }

        box.append(quick, pad);
    }

    box.append(change, pay);

    out.append(box);

    update();
}

/* =========================================
   REFUND SYSTEM
========================================= */

function refund(o, u) {

    if (o.payment_method === 'online_demo') {

        say(
            'Online demo cash refunds are not supported.',
            true
        );

        return;
    }

    const original =
        o.refund_attempt?.reason ||
        u?.data?.reason;

    const answer =

        original ||

        prompt(
            'Reason for full refund (maximum 300 characters):'
        );

    if (!answer?.trim()) return;

    const reason = answer.trim();

    if (reason.length > 300) {

        say('Refund reason too long.', true);

        return;
    }

    if (!confirm(

        original

            ? 'Retry the original refund record. ' +
              'Do not return cash twice.'

            : `Record full refund of ${money(o.total)} ` +
              `for ${o.order_no}? Coordinate cash return with staff.`

    )) {
        return;
    }

    run(() => mutate(

        o.order_no,

        'refund',

        {
            reason,
            confirmed: true
        }
    ));
}

/* =========================================
   BACKEND TRANSACTION PROCESSING
========================================= */

async function mutate(no, action, data) {

    const track =

        ['payment', 'refund'].includes(action);

    if (track) {

        uncertain.set(
            no,
            {action, data}
        );
    }

    try {

        const r = await api(

            path(no) + '/' + action,

            {
                method: 'PATCH',
                key,
                data
            }
        );

        const o = r.data;

        const expected = {

            payment: 'PAID',
            refund: 'REFUNDED',
            cancel: 'CANCELLED'

        }[action];

        if (

            !o ||

            o.order_no !== no ||

            (
                expected &&
                o.payment_status !== expected
            ) ||

            (
                action === 'complete' &&
                o.fulfillment_status !== 'COMPLETED'
            )

        ) {

            throw Error(
                'Unexpected transaction response'
            );
        }

        uncertain.delete(no);

        selected = o;

        renderDetails();

        await refresh();

        say(

            'Confirmed ' + action + ' for ' + no +

            (
                historyOK
                    ? ''
                    : ' · History unavailable'
            )
        );

    } catch (e) {

        try {

            selected = await fetchOrder(no);

            reconcile(selected);

        } catch {

            selected = null;
        }

        renderDetails();

        say(
            e.message +
            ' — verify this order before handling cash again.',
            true
        );
    }
}

/* =========================================
   CASHIER MENU
========================================= */

async function loadMenu() {

    if (pending) return;

    const rows = await readArray('/menu');

    products = rows.filter(

        p =>
            p.item_code &&
            Number.isFinite(Number(p.price)) &&
            Number(p.price) > 0
    );

    menuOK = true;

    const map = new Map(

        products.map(
            p => [p.item_code, p]
        )
    );

    for (const [code, line] of cart) {

        if (map.has(code)) {

            line.item = map.get(code);

            line.unavailable = false;

        } else {

            line.unavailable = true;
        }
    }
}

/* GROUP SIMILAR FOOD ITEMS */

function group(p) {

    const n = norm(p.item_name);

    return n.includes('katsu')

        ? 'Katsu Curry'

        : n.includes('matcha')

        ? 'Matcha'

        : n.includes('sando')

        ? 'Japanese Sando'

        : p.item_name;
}

/* =========================================
   FOOD PHOTOGRAPHS
========================================= */

function image(p) {

    const n = norm(p.item_name);

    let f = '';

    if (n.includes('katsu')) {

        f = n.includes('spicy')

            ? 'katsu-spicy'

            : 'katsu-original';

    } else if (n.includes('ramen')) {

        f = 'shoyu-ramen';

    } else if (n.includes('sushi')) {

        f = 'sushi-rolls';

    } else if (n.includes('takoyaki')) {

        f = 'takoyaki';

    } else if (n.includes('matcha')) {

        const s = [

            'small',
            'medium',
            'large'

        ].find(x => n.includes(x));

        if (s) {
            f = 'matcha-' + s;
        }

    } else if (n.includes('sando')) {

        const flavor =

            n.includes('strawberry')

                ? 'strawberry'

                : n.includes('dubai')

                ? 'dubai'

                : n.includes('creme')

                ? 'creme'

                : 'plain';

        f = 'sando-' + flavor + '-' +

            (
                /non[\s-]?fried/.test(n)

                    ? 'nonfried'

                    : 'fried'
            );

    } else {

        f = [

            'soda',
            'milk',
            'dango',
            'pudding'

        ].find(x => n.includes(x)) || '';
    }

    const fallback = () => el(

        'div',

        'Photo unavailable',

        'placeholder'
    );

    if (!f) return fallback();

    const img = el('img');

    img.src =
        '../kiosk/images/' + f + '.jpg';

    img.alt = p.item_name;

    img.loading = 'lazy';

    img.onerror = () =>
        img.replaceWith(fallback());

    return img;
}

/* =========================================
   DISPLAY CASHIER MENU
========================================= */

function renderMenu() {

    const out = $('menu');

    out.replaceChildren();

    if (!menuOK) {

        out.append(

            el(
                'p',
                'Menu unavailable. Reload menu to retry.'
            )
        );

        return;
    }

    const q = norm(
        $('menu-search').value
    );

    const cats = new Map();

    for (const p of products) {

        if (!norm([

            p.item_name,
            p.item_code,
            p.item_group,
            group(p)

        ].join(' ')).includes(q)) {

            continue;
        }

        const cat =
            p.item_group || 'Other';

        if (!cats.has(cat)) {

            cats.set(cat, new Map());
        }

        const g = cats.get(cat);

        const name = group(p);

        if (!g.has(name)) {

            g.set(name, []);
        }

        g.get(name).push(p);
    }

    for (const [cat, groups] of cats) {

        out.append(el('h3', cat));

        const grid = el(
            'div',
            undefined,
            'product-grid'
        );

        for (const [name, variants] of groups) {

            const card = el(
                'article',
                undefined,
                'product'
            );

            let current = variants.find(p=>p.item_code===variantChoice.get(name)) || variants.find(p=>limit(p)>0) || variants[0];
            const stock = el("p",stockLabel(current),stockClass(current));

            let photo = image(current);

            const price = el(
                'strong',
                money(current.price),
                'price'
            );

            card.append(

                photo,

                el('strong', name)
            );

            /* PRODUCT VARIANT SELECTOR */

            if (variants.length > 1) {

                const select = el('select');

                select.setAttribute(
                    'aria-label',
                    name + ' variant'
                );

                for (const p of variants) {

                    const opt = el(
                        'option',
                        p.item_name + " · " + stockLabel(p)
                    );

                    opt.value = p.item_code;

                    select.append(opt);
                }

                select.value=current.item_code;
                select.onchange = () => {

                    current = variants.find(

                        p => p.item_code === select.value
                    );

                    const next = image(current);

                    photo.replaceWith(next);

                    photo = next;

                    price.textContent =
                        money(current.price);
                    variantChoice.set(name,current.item_code);
                    stock.textContent=stockLabel(current);stock.className=stockClass(current);
                    updateAdd();
                };

                card.append(select);
            }

            /* ADD TO CASHIER CART */

            const add = b(

                'Add to cart',

                () => {

                    if (
                        pending ||
                        busy ||
                        !menuOK
                    ) {
                        return;
                    }

                    const existing =
                        cart.get(current.item_code);

                    if (!existing && cart.size >= 50) {

                        say(
                            'Maximum 50 different items.',
                            true
                        );

                        return;
                    }

                    const qty =
                        (existing?.qty || 0) + 1;

                    if (qty > limit(current)) {

                        say(
                            'Stock limit reached.',
                            true
                        );

                        return;
                    }

                    cart.set(

                        current.item_code,

                        {
                            item: current,
                            qty
                        }
                    );

                    renderCart();
                    updateAdd();
                }
            );
            function updateAdd(){add.disabled=!!pending || !menuOK || (cart.get(current.item_code)?.qty||0)>=limit(current);add.textContent=limit(current)===0?"Sold out":"Add to cart";}
            updateAdd();
            card.append(price, stock, add);

            grid.append(card);
        }

        out.append(grid);
    }

    if (!out.children.length) {

        out.append(
            el('p', 'No matching items.')
        );
    }
}

/* SEARCH AND RELOAD MENU */

$('menu-search').oninput = renderMenu;

$('reload-menu').onclick = () => run(async () => {

    if (pending) return;

    try {

        await loadMenu();

        say(
            'Menu refreshed; review current prices.'
        );

    } catch (e) {

        menuOK = false;

        throw e;

    } finally {

        renderMenu();

        renderCart();
    }
});

/* =========================================
   CASHIER SHOPPING CART
========================================= */

function total() {

    return [...cart.values()].reduce(

        (s, l) =>

            s +
            cents(l.item.price) * l.qty,

        0

    ) / 100;
}

function qty(code, d) {

    if (pending || busy) return;

    const l = cart.get(code);

    if (!l) return;

    if(d>0 && (!menuOK || l.unavailable || l.qty+d>limit(l.item)))return;
    l.qty += d;

    if (l.qty <= 0) {

        cart.delete(code);
    }

    renderCart();
    renderMenu();
}

function renderCart() {

    const out = $('cart');

    out.replaceChildren();

    if (!cart.size) {

        out.append(
            el('p', 'Cart is empty.')
        );
    }

    for (const [code, l] of cart) {

        const row = el(
            'div',
            undefined,
            'cart-line'
        );

        row.append(

            el(
                'strong',
                l.item.item_name
            ),

            el(
                'span',
                money(
                    cents(l.item.price) *
                    l.qty / 100
                )
            )
        );

        if (invalidLine(l)) {

            row.append(

                el(
                    'p',
                    'Stock changed — reduce or remove before ordering.',
                    'warning'
                )
            );
        }

        const buttons = el(
            'div',
            undefined,
            'actions'
        );

        const minus = b(
            '−',
            () => qty(code, -1)
        );

        const plus = b(
            '+',
            () => qty(code, 1)
        );

        const remove = b(

            'Remove',

            () => {

                if (!pending && !busy) {

                    cart.delete(code);

                    renderCart();renderMenu();
                }
            },

            'danger'
        );

        for (const n of [minus, plus, remove]) {

            n.disabled = !!pending;
        }

        plus.disabled=!!pending || !menuOK || l.unavailable || l.qty>=limit(l.item);
        buttons.append(

            minus,

            el('strong', l.qty),

            plus,

            remove
        );

        row.append(buttons);

        out.append(row);
    }

    $('total').textContent =
        money(total());

    $('clear-cart').disabled =
        !!pending || !cart.size;

    $('reload-menu').disabled =
        !!pending;

    $('submit').disabled =

        !pending &&

        (

            !menuOK ||

            !cart.size ||

            [...cart.values()].some(
                invalidLine
            )
        );

    $('submit').textContent =

        pending

            ? 'Retry same order'

            : 'Create order';

    $('cart-note').textContent =

        pending

            ? 'Order outcome uncertain. Retry the same request; ' +
              'do not refresh or create another order.'

            : 'Final total is confirmed by the backend.';
}

/* CLEAR CART */

$('clear-cart').onclick = () => {

    if (!pending && confirm('Clear cart?')) {

        cart.clear();

        renderCart();renderMenu();
    }
};

/* =========================================
   CREATE CASHIER ORDER
========================================= */

$('submit').onclick = () => run(async () => {
    const retrying=!!pending;

    if (!pending) {

        if (

            !cart.size ||

            !menuOK ||

            [...cart.values()].some(
                invalidLine
            )

        ) {

            return;
        }

        if (!confirm(

            'Create order? Estimated total ' +
            money(total())

        )) {
            return;
        }

        pending = {

            request_id: Array.from(

                crypto.getRandomValues(
                    new Uint8Array(16)
                ),

                n => n.toString(16).padStart(2, '0')

            ).join(''),

            source: 'cashier',

            items: [...cart].map(

                ([item_code, l]) => ({

                    item_code,

                    qty: l.qty
                })
            )
        };
    }

    renderMenu();
    renderCart();

    let r;

    try {

        r = await api(

            '/orders',

            {
                method: 'POST',
                key,
                data: pending
            }
        );

        if (!r.order_no) {

            throw Error(
                'Missing order number'
            );
        }

    } catch (e) {
        if(!retrying && isStockRejection(e)){pending=null;await refreshSale();throw Error(e.message+" — adjust cart and submit again.");}
        throw Error(

            e.message +

            ' — retry the same request or ask Member 2 ' +
            'to reconcile; do not recreate.'
        );
    }

    const no = r.order_no;

    pending = null;

    cart.clear();

    renderMenu();
    renderCart();

    $('order-no').value = no;

    show('orders');

    try {

        await find(no);

    } catch (e) {

        throw Error(

            'Order ' + no +

            ' created. Find it before payment: ' +

            e.message
        );
    }

    await refresh();

    say(

        'Order ' + no +

        ' created. Confirm the actual total before payment.'
    );
});

/* =========================================
   SALES REPORT CALCULATIONS
========================================= */

function activity(o, d) {

    return !d ||

        [

            o.created_at,

            o.paid_at,

            o.refunded_at,

            ...(o.audit || []).map(
                a => a.time
            )

        ].some(

            t => t && day(t) === d
        );
}

function calculate(d) {

    const paid = history.filter(

        o =>

            isPaid(o) &&

            day(o.paid_at) === d
    );

    const refunds = history.filter(

        o =>

            o.payment_status === 'REFUNDED' &&

            day(o.refunded_at) === d
    );

    const sum = (rows, field) => rows.reduce(

        (s, o) =>

            s + cents(o[field] ?? 0),

        0
    );

    const gross = sum(paid, 'total');

    const refunded = sum(
        refunds,
        'refund_amount'
    );

    const hourly = Array(24).fill(0);

    const sellers = new Map();

    /* CASH PAYMENTS */

    const cashGross = sum(

        paid.filter(

            o => o.payment_method !== 'online_demo'
        ),

        'total'
    );

    const cashRefunds = sum(

        refunds.filter(

            o => o.payment_method !== 'online_demo'
        ),

        'refund_amount'
    );

    /* ONLINE DEMONSTRATION PAYMENTS */

    const onlineGross = sum(

        paid.filter(

            o => o.payment_method === 'online_demo'
        ),

        'total'
    );

    const onlineRefunds = sum(

        refunds.filter(

            o => o.payment_method === 'online_demo'
        ),

        'refund_amount'
    );

    /* VERIFIED DISCOUNTS */

    const discounts = paid.filter(

        o =>

            hasDiscount(o) &&

            o.discount_verified === true
    );

    /* HOURLY SALES AND BEST SELLERS */

    for (const o of paid) {

        const h = Number(

            new Intl.DateTimeFormat(

                'en-GB',

                {
                    timeZone: 'Asia/Manila',
                    hour: '2-digit',
                    hourCycle: 'h23'
                }

            ).format(new Date(o.paid_at))
        );

        hourly[h] += cents(o.total);

        if (o.payment_status === 'REFUNDED') {

            continue;
        }

        for (const i of o.items || []) {

            sellers.set(

                i.item_name,

                (sellers.get(i.item_name) || 0) +

                i.qty
            );
        }
    }

    /* COMPLETE REPORT */

    return {

        gross: gross / 100,

        refunded: refunded / 100,

        net: (gross - refunded) / 100,

        cashGross: cashGross / 100,

        cashRefunds: cashRefunds / 100,

        cashNet:
            (cashGross - cashRefunds) / 100,

        onlineGross:
            onlineGross / 100,

        onlineNet:
            (onlineGross - onlineRefunds) / 100,

        onlineCount: paid.filter(

            o => o.payment_method === 'online_demo'

        ).length,

        discountTotal:
            sum(discounts, 'discount_amount') / 100,

        senior: discounts.filter(

            o => o.discount_type === 'senior'

        ).length,

        pwd: discounts.filter(

            o => o.discount_type === 'pwd'

        ).length,

        paid: paid.length,

        refunds: refunds.length,

        average:

            paid.length

                ? gross / 100 / paid.length

                : 0,

        hourly,

        sellers: [...sellers].sort(

            (a, b) => b[1] - a[1]
        ),

        cancelled: history.filter(

            o =>

                o.payment_status === 'CANCELLED' &&

                (o.audit || []).some(

                    a =>

                        a.action === 'cancel' &&

                        day(a.time) === d
                )

        ).length
    };
}

/* =========================================
   DISPLAY SALES REPORTS
========================================= */

function renderReports() {

    const m = $('metrics');

    const chart = $('chart');

    const sellers = $('sellers');

    const report = $('report-summary');

    for (
        const out
        of [m, chart, sellers, report]
    ) {

        out.replaceChildren();
    }

    $('report-state').textContent =

        historyOK

            ? 'Philippine local date ' +

              day() +

              ' · as of ' +

              date(new Date())

            : 'History unavailable — ' +

              historyError;

    const s = historyOK
        ? calculate(day())
        : null;

    /* DASHBOARD METRICS */

    const metrics = [

        [
            'Gross recorded payments (incl. demos)',
            s ? money(s.gross) : '—'
        ],

        [
            'Net recorded payments (incl. demos)',
            s ? money(s.net) : '—'
        ],

        [
            'Net cash collections',
            s ? money(s.cashNet) : '—'
        ],

        [
            'Simulated online payments',
            s ? money(s.onlineGross) : '—'
        ],

        [
            'Gross verified discounts',
            s ? money(s.discountTotal) : '—'
        ],

        [
            'Paid orders',
            s ? s.paid : '—'
        ],

        [
            'Refunds',
            s ? money(s.refunded) : '—'
        ],

        [
            'Pending payment',

            activeOK

                ? orders.filter(

                    o => o.payment_status === 'PENDING'

                ).length

                : '—'
        ],

        [
            'Average paid order',
            s ? money(s.average) : '—'
        ]
    ];

    for (const [label, value] of metrics) {

        const card = el(

            'div',

            undefined,

            'metric'
        );

        card.append(

            el('small', label),

            el('strong', value)
        );

        m.append(card);
    }

    /* HOURLY RECORDED PAYMENTS CHART */

    if (s) {

        const peak = Math.max(
            1,
            ...s.hourly
        );

        s.hourly.forEach((v, h) => {

            if (!v) return;

            const row = el(
                'div',
                undefined,
                'bar-row'
            );

            const track = el(
                'div',
                undefined,
                'track'
            );

            const bar = el(
                'div',
                undefined,
                'bar'
            );

            bar.style.width =
                v / peak * 100 + '%';

            track.append(bar);

            row.append(

                el(
                    'span',
                    String(h).padStart(2, '0') + ':00'
                ),

                track,

                el(
                    'span',
                    money(v / 100)
                )
            );

            chart.append(row);
        });

        for (
            const [name, n]
            of s.sellers.slice(0, 5)
        ) {

            sellers.append(

                el(
                    'p',
                    `${name} — ${n} sold`,
                    'seller'
                )
            );
        }
    }

    if (!chart.children.length) {

        chart.append(

            el(

                'p',

                s

                    ? 'No payments today.'

                    : 'History unavailable.'
            )
        );
    }

    if (!sellers.children.length) {

        sellers.append(

            el(

                'p',

                s

                    ? 'No best sellers yet.'

                    : 'History unavailable.'
            )
        );
    }

    /* SELECTED REPORT DATE */

    const d = $('report-date').value;

    $('export').disabled =
        !historyOK || !d;

    if (!historyOK || !d) {

        report.append(

            el(
                'p',
                'Report unavailable. Verify the history endpoint and date.'
            )
        );

        return;
    }

    const r = calculate(d);

    report.append(

        el(
            'h3',
            'Report — ' + d
        )
    );

    /* ORIGINAL SUMMARY */

    for (
        const [l, v]
        of [

            [
                'Gross recorded payments (incl. demos)',
                money(r.gross)
            ],

            ['Refunds', money(r.refunded)],

            [
                'Net recorded payments (incl. demos)',
                money(r.net)
            ],

            ['Originally paid orders', r.paid],

            ['Refunded orders', r.refunds],

            ['Unpaid cancellations', r.cancelled],

            ['Average paid order', money(r.average)]

        ]
    ) {

        report.append(
            el('p', l + ': ' + v)
        );
    }

    /* PAYMENT AND DISCOUNT BREAKDOWN */

    report.append(

        el(
            'h3',
            'Payment and discount breakdown'
        )
    );

    for (
        const [l, v]
        of [

            [
                'Gross cash collections',
                money(r.cashGross)
            ],

            [
                'Cash refunds',
                money(r.cashRefunds)
            ],

            [
                'Net cash collections',
                money(r.cashNet)
            ],

            [
                'Gross online demo payments',
                money(r.onlineGross)
            ],

            [
                'Net online demo payments',
                money(r.onlineNet)
            ],

            [
                'Online demo orders',
                r.onlineCount
            ],

            [
                'Senior Citizen orders',
                r.senior
            ],

            [
                'PWD orders',
                r.pwd
            ],

            [
                'Gross verified discounts',
                money(r.discountTotal)
            ]

        ]
    ) {

        report.append(

            el(
                'p',
                l + ': ' + v
            )
        );
    }

    /* BEST-SELLING PRODUCT VARIANTS */

    report.append(

        el(
            'h3',
            'Best-selling variants'
        )
    );

    for (
        const [n, q]
        of r.sellers.slice(0, 10)
    ) {

        report.append(

            el(
                'p',
                n + ': ' + q
            )
        );
    }
}

$('report-date').onchange = renderReports;

/* =========================================
   TRANSACTION HISTORY
========================================= */

function renderHistory() {

    const out = $('history-body');

    out.replaceChildren();

    const q = norm(
        $('history-search').value
    );

    const d =
        $('history-date').value;

    const status =
        $('history-status').value;

    if (historyOK) {

        for (

            const o

            of history.filter(

                o =>

                    norm([

                        o.order_no,

                        methodLabel(o),

                        discountLabel(o),

                        ...(o.items || []).map(
                            i => i.item_name
                        )

                    ].join(' ')).includes(q) &&

                    (
                        status === 'ALL' ||

                        o.payment_status === status
                    ) &&

                    activity(o, d)
            )
        ) {

            const row = el('tr');

            const actions = el('td');

            actions.append(

                b(
                    'View',
                    () => run(() => find(o.order_no))
                )
            );

            if (isPaid(o)) {

                actions.append(

                    b(
                        'Print',
                        () => run(() => printFresh(o.order_no)),
                        'secondary'
                    )
                );
            }

            /* PAYMENT AND DISCOUNT INFORMATION */

            const paymentDetails = [

                o.payment_status,

                methodLabel(o),

                hasDiscount(o)

                    ? discountLabel(o) +
                      ' −' +
                      money(o.discount_amount)

                    : ''

            ].filter(Boolean).join(' · ');

            row.append(

                el('td', o.order_no),

                el(
                    'td',
                    date(o.created_at)
                ),

                el(
                    'td',
                    money(o.total)
                ),

                el(
                    'td',
                    paymentDetails
                ),

                el(
                    'td',
                    o.fulfillment_status
                ),

                el("td",(o.inventory_status||"NOT_TRACKED")+(o.stock_entry_reference?" · "+o.stock_entry_reference:"")),
                actions
            );

            out.append(row);
        }
    }

    if (!out.children.length) {

        const tr = el('tr');

        const td = el(

            'td',

            historyOK

                ? 'No matching transactions.'

                : 'History unavailable: ' +
                  historyError
        );

        td.colSpan = 7;

        tr.append(td);

        out.append(tr);
    }
}

for (
    const id
    of [
        'history-search',
        'history-status',
        'history-date'
    ]
) {

    $(id).oninput = renderHistory;
}

$('clear-filters').onclick = () => {

    $('history-search').value = '';

    $('history-status').value = 'ALL';

    $('history-date').value = '';

    renderHistory();
};

/* =========================================
   PRINT PAYMENT OR REFUND RECEIPT
========================================= */

async function printFresh(no) {

    const o = await fetchOrder(no);

    if (

        !isPaid(o) ||

        o.refund_attempt ||

        uncertain.has(no)

    ) {

        throw Error(

            'Receipt unavailable until transaction is confirmed.'
        );
    }

    const lines = [

        'TOKYO BYTES',

        'Japanese Kitchen & Café',

        o.payment_status === 'REFUNDED'

            ? 'REFUNDED TRANSACTION'

            : 'PAYMENT CONFIRMATION',

        '--------------------------------',

        'Order: ' + no,

        'Paid: ' + date(o.paid_at),

        '--------------------------------'
    ];

    /* PURCHASED PRODUCTS */

    for (const i of o.items || []) {

        lines.push(

            `${i.qty} × ${i.item_name}`,

            money(i.subtotal)
        );
    }

    lines.push(

        '--------------------------------',

        'Subtotal: ' +

        money(o.subtotal ?? o.total)
    );

    /* DISCOUNT DETAILS */

    if (hasDiscount(o)) {

        lines.push(

            'Discount: ' +

            discountLabel(o) +

            ' (DEMO)',

            'Discount amount: −' +

            money(o.discount_amount),

            'Verified: ' +

            (
                o.discount_verified

                    ? 'Yes'

                    : 'No'
            )
        );
    }

    /* FINAL AMOUNT */

    lines.push(

        'Total: ' +

        money(o.total),

        'Method: ' +

        methodLabel(o)
    );

    /* PAYMENT METHOD */

    if (o.payment_method === 'online_demo') {

        lines.push(

            'DEMONSTRATION ONLY — No money transferred',

            'Change: Not applicable'
        );

    } else {

        lines.push(

            'Cash: ' +

            money(o.amount_received),

            'Change: ' +

            money(o.change_amount)
        );
    }

    lines.push(

        'Status: ' +

        o.payment_status
    );

    /* REFUND RECORD */

    if (o.payment_status === 'REFUNDED') {

        lines.push(

            'Refund: ' +

            money(o.refund_amount),

            'Reason: ' +

            o.refund_reason,

            'Refunded: ' +

            date(o.refunded_at)
        );
    }

    lines.push(

        '--------------------------------',

        'Educational demo transaction record',

        'Not an official tax invoice'
    );

    const receipt =
        $('print-receipt');

    receipt.textContent =
        lines.join('\n');

    receipt.hidden = false;

    try {

        window.print();

    } finally {

        receipt.hidden = true;
    }
}

window.addEventListener('afterprint', () => {

    $('print-receipt').hidden = true;
});

/* =========================================
   CSV SALES REPORT EXPORT
========================================= */

function csv(v) {

    let s = String(v ?? '');

    /* PREVENT SPREADSHEET FORMULA INJECTION */

    if (

        typeof v !== 'number' &&

        /^\s*[=+\-@\t\r]/.test(s)

    ) {

        s = "'" + s;
    }

    return '"' +

        s.replace(/"/g, '""') +

        '"';
}

$('export').onclick = () => {

    if (!historyOK) return;

    const d =
        $('report-date').value;

    if (!d) return;

    /* CSV COLUMN HEADINGS */

    const rows = [[

        'Order',

        'Created (PH)',

        'Paid (PH)',

        'Refunded (PH)',

        'Final Total',

        'Gross recorded on report date',

        'Refunds on report date',

        'Net recorded on report date',

        'Payment',

        'Payment method',

        'Subtotal before discount',

        'Discount type',

        'Discount amount',

        'Discount verified',

        'Cash net on report date',

        'Online demo net on report date',

        'Fulfillment',

        'Refund reason'
    ]];

    for (
        const o
        of history.filter(o => activity(o, d))
    ) {

        const g =

            isPaid(o) &&

            day(o.paid_at) === d

                ? cents(o.total)

                : 0;

        const r =

            o.payment_status === 'REFUNDED' &&

            day(o.refunded_at) === d

                ? cents(o.refund_amount)

                : 0;

        rows.push([

            o.order_no,

            date(o.created_at),

            date(o.paid_at),

            date(o.refunded_at),

            Number(o.total),

            g / 100,

            r / 100,

            (g - r) / 100,

            o.payment_status,

            methodLabel(o),

            Number(o.subtotal ?? o.total),

            discountLabel(o),

            Number(o.discount_amount ?? 0),

            hasDiscount(o)

                ? (
                    o.discount_verified
                        ? 'Yes'
                        : 'No'
                  )

                : 'Not applicable',

            o.payment_method === 'online_demo'

                ? 0

                : (g - r) / 100,

            o.payment_method === 'online_demo'

                ? (g - r) / 100

                : 0,

            o.fulfillment_status,

            o.refund_reason || ''
        ]);
    }

    /* GENERATE DOWNLOADABLE CSV */

    const url = URL.createObjectURL(

        new Blob(

            [

                '\uFEFF' +

                rows.map(

                    row => row.map(csv).join(',')

                ).join('\r\n')

            ],

            {
                type: 'text/csv;charset=utf-8'
            }
        )
    );

    const link = el('a');

    link.href = url;

    link.download =
        'Tokyo-Bytes-Sales-' + d + '.csv';

    document.body.append(link);

    link.click();

    link.remove();

    setTimeout(

        () => URL.revokeObjectURL(url),

        1000
    );

    say('CSV report exported.');
};

// Staff-only inventory monitor; never modifies stock.
let inventoryRows=[], inventoryFresh=false, inventoryLoaded=false;
function renderInventory(){
 const out=$('inventory-body');out.replaceChildren();
 const q=norm($('inventory-search').value);
 for(const r of inventoryRows.filter(r=>norm([r.item_code,r.item_name,r.item_group].join(' ')).includes(q))){
  const row=el('tr');row.append(el('td',r.item_name+' · '+r.item_code),el('td',r.physical_qty),el('td',r.reserved_qty),el('td',r.available_qty),el('td',stockLabel(r),stockClass(r)));out.append(row);
 }
 if(!out.children.length){const row=el('tr'),cell=el('td','No inventory rows.');cell.colSpan=5;row.append(cell);out.append(row);}
 const metrics=$('inventory-metrics');metrics.replaceChildren();
 const low=inventoryRows.filter(r=>r.low_stock&&r.in_stock).length,sold=inventoryRows.filter(r=>!r.in_stock).length;
 $('overview-stock').textContent=inventoryFresh?`Inventory: ${low} low-stock · ${sold} sold-out variants`:'Inventory unavailable — check Inventory tab for latest status.';
 $('overview-stock').className='stock-label '+(!inventoryFresh||sold?'stock-out':low?'stock-low':'stock-ok');
 for(const [name,n] of [['Variants',inventoryRows.length],['Low stock',inventoryRows.filter(r=>r.low_stock&&r.in_stock).length],['Sold out',inventoryRows.filter(r=>!r.in_stock).length]]){const card=el('div',undefined,'panel');card.append(el('span',name),el('h2',inventoryLoaded?n:'—'));metrics.append(card);}
}
async function loadInventory(){
 if(!key)return;
 try{const r=await api('/inventory',{key});if(!Array.isArray(r.data)||r.data.some(x=>!['physical_qty','reserved_qty','available_qty'].every(k=>Number.isFinite(x[k]))))throw Error('Invalid inventory response');inventoryRows=r.data;inventoryFresh=true;inventoryLoaded=true;$('inventory-state').textContent=`${r.mode==='mock'?'PRACTICE STOCK':r.warehouse} · Updated ${new Date().toLocaleTimeString()}`;}
 catch(e){inventoryFresh=false;$('inventory-state').textContent='Inventory unavailable — last known values only. '+e.message;}
 renderInventory();
}
async function refreshSale(){
 if(pending)return;
 try{await loadMenu();}catch(e){menuOK=false;say(e.message,true);}finally{renderMenu();renderCart();}
}
$('inventory-search').oninput=renderInventory;
$('inventory-refresh').onclick=()=>run(loadInventory);
setInterval(()=>{if(!key||busy||document.hidden)return;if(!$('page-inventory').hidden||!$('page-overview').hidden)void run(loadInventory);else if(!$('page-sale').hidden&&!pending)void run(refreshSale);},15000);
