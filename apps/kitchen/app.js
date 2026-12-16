
// TOKYO BYTES - KITCHEN VERSION 5
// Updated with standard 12-hour AM/PM time format

import { api } from '../shared/api.js';

/* =========================================
   HELPER FUNCTIONS
========================================= */

const $ = id => document.getElementById(id);

const el = (tag, text, cls) => {
    const n = document.createElement(tag);

    if (text !== undefined) {
        n.textContent = text;
    }

    if (cls) n.className = cls;

    return n;
};

const makeButton = (text, fn) => {
    const b = el('button', text);

    b.type = 'button';
    b.addEventListener('click', fn);

    return b;
};

/* =========================================
   APPLICATION STATE
========================================= */

const statuses = [
    'RECEIVED',
    'PREPARING',
    'READY'
];

const lists = [
    'received',
    'preparing',
    'ready'
];

let key = '';
let rows = [];
let busy = false;
let online = false;
let initial = false;
let interval = null;
let lastSignature = '';

const checks = new Map();
const seen = new Set();
const highlights = new Map();

let audio = null;
let sound = false;

/* =========================================
   FOOD PHOTOGRAPHS
========================================= */

const photoFiles = {

    'M001-ORG': 'katsu-original.jpg',
    'M001-SP': 'katsu-spicy.jpg',
    'M002': 'shoyu-ramen.jpg',
    'M003': 'sushi-rolls.jpg',
    'M004': 'takoyaki.jpg',

    'D001-S': 'matcha-small.jpg',
    'D001-M': 'matcha-medium.jpg',
    'D001-L': 'matcha-large.jpg',
    'D002': 'soda.jpg',
    'D003': 'milk.jpg',

    'DS001': 'dango.jpg',
    'DS002': 'pudding.jpg',

    'DS003-PL-NF': 'sando-plain-nonfried.jpg',
    'DS003-PL-F': 'sando-plain-fried.jpg',

    'DS003-ST-NF': 'sando-strawberry-nonfried.jpg',
    'DS003-ST-F': 'sando-strawberry-fried.jpg',

    'DS003-DC-NF': 'sando-dubai-nonfried.jpg',
    'DS003-DC-F': 'sando-dubai-fried.jpg',

    'DS003-CB-NF': 'sando-creme-nonfried.jpg',
    'DS003-CB-F': 'sando-creme-fried.jpg'

};

const norm = s =>
    String(s ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

function photoFile(i) {

    const n = norm(i.item_name);

    if (n.includes('katsu')) {

        return n.includes('spicy')
            ? 'katsu-spicy.jpg'
            : 'katsu-original.jpg';
    }

    if (n.includes('matcha')) {

        for (const size of ['small', 'medium', 'large']) {

            if (n.includes(size)) {
                return 'matcha-' + size + '.jpg';
            }
        }
    }

    if (n.includes('sando')) {

        const f =
            n.includes('strawberry') ? 'strawberry' :
            n.includes('dubai') ? 'dubai' :
            n.includes('creme') ? 'creme' :
            n.includes('plain') ? 'plain' : '';

        if (f && n.includes('fried')) {

            return 'sando-' + f + '-' +
                (/non[\s-]*fried/.test(n)
                    ? 'nonfried'
                    : 'fried') +
                '.jpg';
        }
    }

    for (const [word, file] of Object.entries({

        ramen: 'shoyu-ramen.jpg',
        sushi: 'sushi-rolls.jpg',
        takoyaki: 'takoyaki.jpg',
        soda: 'soda.jpg',
        milk: 'milk.jpg',
        dango: 'dango.jpg',
        pudding: 'pudding.jpg'

    })) {

        if (n.includes(word)) {
            return file;
        }
    }

    return photoFiles[i.item_code] || '';
}

function photo(i) {

    const fallback = () =>
        el('span', 'No photo', 'thumb-fallback');

    const file = photoFile(i);

    if (!file) return fallback();

    const img = el('img');

    img.alt = '';
    img.loading = 'lazy';

    img.src = new URL(
        '../kiosk/images/' + file,
        import.meta.url
    ).href;

    img.addEventListener(
        'error',
        () => img.replaceWith(fallback()),
        { once: true }
    );

    return img;
}

/* =========================================
   SYSTEM NOTIFICATIONS
========================================= */

function notice(text, error = false) {

    $('notice').textContent = text;

    $('notice').className =
        'notice' + (error ? ' error' : '');
}

/* =========================================
   PHILIPPINE STANDARD TIME

   12-HOUR FORMAT WITH AM AND PM
   Example: 3:34:08 PM
========================================= */

function localTime(value) {

    return new Intl.DateTimeFormat('en-US', {

        timeZone: 'Asia/Manila',

        hour: 'numeric',

        minute: '2-digit',

        second: '2-digit',

        hour12: true

    }).format(new Date(value));
}

/* =========================================
   ORDER AGE AND ELAPSED TIMER
========================================= */

function age(o) {

    const t = Date.parse(o.created_at);

    return Number.isFinite(t)

        ? Math.max(
            0,
            Math.floor((Date.now() - t) / 1000)
        )

        : null;
}

function elapsed(n) {

    if (n === null) return '—';

    const h = Math.floor(n / 3600);

    const m = Math.floor(n / 60) % 60;

    const s = n % 60;

    return (
        h ? String(h) + ':' : ''
    ) +

        String(m).padStart(2, '0') +

        ':' +

        String(s).padStart(2, '0');
}

/* =========================================
   ITEM PREPARATION CHECKLIST
========================================= */

function checked(o, i) {

    return o.fulfillment_status === 'READY' ||

        checks.get(o.order_no)
            ?.has(i.item_code) === true;
}

function progress(o) {

    const done = o.items.filter(
        i => checked(o, i)
    ).length;

    return {
        done,
        total: o.items.length
    };
}

function allChecked(o) {

    const p = progress(o);

    return p.total > 0 &&
        p.done === p.total;
}

/* =========================================
   VALIDATE KITCHEN API RESPONSE
========================================= */

function validated(r) {

    if (!Array.isArray(r?.data)) {

        throw Error('Invalid kitchen response');
    }

    const data = r.data;

    for (const o of data) {

        if (

            typeof o.order_no !== 'string' ||

            !statuses.includes(
                o.fulfillment_status
            ) ||

            !Array.isArray(o.items) ||

            !o.items.length ||

            o.items.some(i =>

                typeof i.item_code !== 'string' ||

                typeof i.item_name !== 'string' ||

                !Number.isInteger(i.qty) ||

                i.qty < 1

            )

        ) {

            throw Error('Invalid order data');
        }
    }

    return data.slice().sort(

        (a, b) =>

            String(a.created_at).localeCompare(
                String(b.created_at)
            ) ||

            a.order_no.localeCompare(
                b.order_no,
                undefined,
                { numeric: true }
            )
    );
}

/* =========================================
   CONNECTION STATUS
========================================= */

function setConnection(ok) {

    online = ok;

    $('connection').textContent = ok

        ? '● Kitchen API connected'

        : '● Disconnected — showing last known queue';

    $('connection').className =
        ok ? 'online' : 'offline';

    $('workspace').classList.toggle(
        'stale',
        !ok
    );

    updateButtons();
}

/* =========================================
   ENABLE AND DISABLE CONTROLS
========================================= */

function inventoryAllows(o,action){
    // Legacy/untracked orders require staff reconciliation before preparing.
    return action==='preparing' ? ['RESERVED','DEDUCTION_PENDING'].includes(o.inventory_status) : o.inventory_status==='DEDUCTED';
}
function updateButtons() {

    for (const b of
        document.querySelectorAll('[data-action]')) {

        const o = rows.find(
            r => r.order_no === b.dataset.order
        );

        b.disabled =

            busy ||

            !online ||

            !o ||
            !inventoryAllows(o,b.dataset.action) ||
            (
                b.dataset.action === 'ready' &&
                !allChecked(o)
            );
    }

    for (const c of
        document.querySelectorAll('.line-item input')) {

        c.disabled = busy || !online;
    }

    $('refresh').disabled = busy;

    $('logout').disabled = busy;
}

/* =========================================
   ACCEPT UPDATED KITCHEN QUEUE
========================================= */

function accept(data) {

    const before = new Set(

        rows.map(o => o.order_no)

    );

    let arrivals = 0;

    const activeIds = new Set(

        data.map(o => o.order_no)

    );

    for (const no of checks.keys()) {

        if (!activeIds.has(no)) {

            checks.delete(no);
        }
    }

    for (const o of data) {

        if (o.fulfillment_status !== 'PREPARING') {

            checks.delete(o.order_no);

        } else if (checks.has(o.order_no)) {

            const valid = new Set(

                o.items.map(i => i.item_code)

            );

            for (const code of checks.get(o.order_no)) {

                if (!valid.has(code)) {

                    checks.get(o.order_no).delete(code);
                }
            }
        }

        if (

            initial &&

            !seen.has(o.order_no) &&

            o.fulfillment_status === 'RECEIVED'

        ) {

            arrivals++;

            highlights.set(
                o.order_no,
                Date.now() + 15000
            );
        }

        seen.add(o.order_no);
    }

    for (const no of highlights.keys()) {

        if (!activeIds.has(no)) {

            highlights.delete(no);
        }
    }

    initial = true;

    rows = data;

    setConnection(true);

    $('last-update').textContent =

        'Last synced ' + localTime(Date.now());

    const sig = JSON.stringify(rows);

    if (sig !== lastSignature) {

        lastSignature = sig;

        render();

    } else {

        updateTimers();

        updateMetrics();

        updateButtons();
    }

    if (arrivals) {

        notice(

            arrivals +

            ' new paid order' +

            (arrivals === 1 ? '' : 's') +

            ' received.'
        );

        playSound();

    } else if (!before.size && !rows.length) {

        notice(
            'Connected. Waiting for paid orders.'
        );
    }
}

/* =========================================
   NEW ORDER SOUND NOTIFICATION
========================================= */

function playSound() {

    if (

        !sound ||

        !audio ||

        audio.state !== 'running'

    ) return;

    try {

        const t = audio.currentTime;

        for (const [k, f] of [660, 880].entries()) {

            const osc = audio.createOscillator();

            const g = audio.createGain();

            const start = t + k * .16;

            osc.type = 'sine';

            osc.frequency.value = f;

            g.gain.setValueAtTime(
                .0001,
                start
            );

            g.gain.exponentialRampToValueAtTime(
                .12,
                start + .02
            );

            g.gain.exponentialRampToValueAtTime(
                .0001,
                start + .14
            );

            osc.connect(g);

            g.connect(audio.destination);

            osc.start(start);

            osc.stop(start + .15);
        }

    } catch {}
}

/* =========================================
   SOUND TOGGLE
========================================= */

$('sound').onclick = async () => {

    if (sound) {

        sound = false;

        $('sound').textContent = 'Enable sound';

        $('sound').setAttribute(
            'aria-pressed',
            'false'
        );

        return;
    }

    try {

        const AC =

            window.AudioContext ||

            window.webkitAudioContext;

        if (!AC) {

            throw Error(
                'Sound unavailable in this browser'
            );
        }

        audio ??= new AC();

        await audio.resume();

        if (audio.state !== 'running') {

            throw Error('Could not enable sound');
        }

        sound = true;

        $('sound').textContent = 'Mute sound';

        $('sound').setAttribute(
            'aria-pressed',
            'true'
        );

        playSound();

    } catch (e) {

        notice(e.message, true);
    }
};

/* =========================================
   LIGHT AND DARK MODE
========================================= */

$('theme').onclick = () => {

    const dark =

        document.body.classList.toggle('dark');

    $('theme').textContent = dark

        ? 'Light mode'

        : 'Dark mode';

    $('theme').setAttribute(
        'aria-pressed',
        String(dark)
    );
};

/* =========================================
   FULLSCREEN MODE
========================================= */

$('fullscreen').onclick = async () => {

    try {

        if (document.fullscreenElement) {

            await document.exitFullscreen();

        } else if (
            document.documentElement.requestFullscreen
        ) {

            await document.documentElement
                .requestFullscreen();

        } else {

            notice('Use F11 for fullscreen.');
        }

    } catch {

        notice(
            'Fullscreen unavailable. Try F11.'
        );
    }
};

document.addEventListener(

    'fullscreenchange',

    () => {

        $('fullscreen').textContent =

            document.fullscreenElement

                ? 'Exit fullscreen'

                : 'Fullscreen';
    }
);

/* =========================================
   KITCHEN DASHBOARD METRICS
========================================= */

function updateMetrics() {

    const counts = statuses.map(

        s => rows.filter(

            o => o.fulfillment_status === s

        ).length
    );

    [
        'new-count',
        'prep-count',
        'ready-count'

    ].forEach(

        (id, i) => $(id).textContent = counts[i]
    );

    $('late-count').textContent =

        rows.filter(o =>

            o.fulfillment_status !== 'READY' &&

            age(o) !== null &&

            age(o) >= 600

        ).length;

    $('remaining-count').textContent =

        rows.filter(

            o => o.fulfillment_status !== 'READY'

        ).reduce(

            (sum, o) => sum +

                o.items.filter(

                    i => !checked(o, i)

                ).reduce(

                    (n, i) => n + i.qty,

                    0
                ),

            0
        );
}

/* =========================================
   CONSOLIDATED WORKLOAD SUMMARY
========================================= */

function renderWorkload() {

    const out = $('workload');

    out.replaceChildren();

    const map = new Map();

    for (const o of rows) {

        if (o.fulfillment_status === 'READY') {

            continue;
        }

        for (const i of o.items) {

            if (checked(o, i)) continue;

            const v = map.get(i.item_code) || {

                name: i.item_name,

                qty: 0
            };

            v.qty += i.qty;

            map.set(i.item_code, v);
        }
    }

    const entries = [...map.values()].sort(

        (a, b) =>

            b.qty - a.qty ||

            a.name.localeCompare(b.name)
    );

    const max = Math.max(

        1,

        ...entries.map(x => x.qty)
    );

    for (const i of entries) {

        const r = el(
            'div',
            undefined,
            'work-item'
        );

        const track = el(
            'div',
            undefined,
            'work-track'
        );

        const bar = el(
            'div',
            undefined,
            'work-bar'
        );

        bar.style.width =

            (i.qty / max * 100) + '%';

        track.append(bar);

        r.append(

            el('span', i.name),

            el('strong', i.qty),

            track
        );

        out.append(r);
    }

    if (!entries.length) {

        out.append(

            el(
                'p',
                'No unchecked items in the current queue.',
                'empty'
            )
        );
    }
}

/* =========================================
   LIVE ORDER TIMERS
========================================= */

function updateTimers() {

    for (const node of

        document.querySelectorAll('[data-timer]')) {

        const o = rows.find(

            r => r.order_no === node.dataset.timer
        );

        if (!o) continue;

        const n = age(o);

        node.textContent = elapsed(n);

        node.className =

            'timer' +

            (

                o.fulfillment_status === 'READY' ||

                n === null

                    ? ''

                    : n >= 600

                    ? ' late'

                    : n >= 300

                    ? ' warning'

                    : ''

            );

        node.title = 'Time since order creation';
    }

    for (const card of

        document.querySelectorAll('.ticket')) {

        card.classList.toggle(

            'fresh',

            (highlights.get(card.dataset.order) || 0)

                > Date.now()
        );
    }

    for (const [no, t] of highlights) {

        if (t <= Date.now()) {

            highlights.delete(no);
        }
    }

    updateMetrics();
}

/* =========================================
   CREATE INDIVIDUAL KITCHEN TICKET
========================================= */

function ticket(o) {

    const card = el(
        'article',
        undefined,
        'ticket'
    );

    card.dataset.order = o.order_no;

    const top = el(
        'div',
        undefined,
        'ticket-top'
    );

    const timer = el(
        'div',
        undefined,
        'timer'
    );

    timer.dataset.timer = o.order_no;

    top.append(

        el(
            'strong',
            o.order_no,
            'order-no'
        ),

        timer
    );

    card.append(

        top,

        el(

            'p',

            'Order age · ' +

            (

                Number.isFinite(
                    Date.parse(o.created_at)
                )

                    ? 'created ' + localTime(o.created_at)

                    : 'creation time unavailable'

            ),

            'ticket-meta'
        )
    );

    const state=o.inventory_status||'NOT_TRACKED';
    const labels={RESERVED:'Reserved — deduct on Start Preparing',DEDUCTION_PENDING:'Deduction unresolved — retry this same order',DEDUCTED:'Inventory deduction confirmed',ERROR:'Inventory error — ask staff',RELEASED:'Reservation released — do not prepare',NOT_TRACKED:'Inventory not tracked — ask staff to reconcile'};
    card.append(el('p',labels[state]||'Unknown inventory status — ask staff','stock-label '+(state==='DEDUCTED'?'stock-ok':state==='RESERVED'?'stock-low':'stock-out')));
    if(o.stock_entry_reference)card.append(el('p','Stock Entry: '+o.stock_entry_reference,'ticket-meta'));
    /* FOOD ITEMS */

    for (const i of o.items) {

        const line = el(
            'div',
            undefined,
            'line-item'
        );

        line.append(

            photo(i),

            el(
                'strong',
                i.qty + '×',
                'qty'
            )
        );

        const label = el(

            'label',

            i.item_name,

            'item-label' +

                (checked(o, i) ? ' checked' : '')
        );

        /* PREPARATION CHECKBOX */

        if (o.fulfillment_status === 'PREPARING') {

            const cb = el('input');

            cb.type = 'checkbox';

            cb.checked = checked(o, i);

            cb.setAttribute(

                'aria-label',

                'Prepared ' +

                i.qty +

                ' × ' +

                i.item_name +

                ' for ' +

                o.order_no
            );

            cb.addEventListener('change', () => {

                if (busy || !online) {

                    cb.checked = checked(o, i);

                    return;
                }

                if (!checks.has(o.order_no)) {

                    checks.set(
                        o.order_no,
                        new Set()
                    );
                }

                const set = checks.get(o.order_no);

                if (cb.checked) {

                    set.add(i.item_code);

                } else {

                    set.delete(i.item_code);
                }

                label.classList.toggle(

                    'checked',

                    cb.checked
                );

                updateTicketProgress(card, o);

                renderWorkload();

                updateMetrics();

                updateButtons();
            });

            line.append(label, cb);

            label.addEventListener('click', () => {

                if (!cb.disabled) {

                    cb.click();
                }
            });

        } else {

            line.append(label);
        }

        card.append(line);
    }

    /* PREPARATION PROGRESS BAR */

    const ptext = el(

        'div',

        undefined,

        'progress-text'
    );

    ptext.append(

        el(

            'span',

            o.fulfillment_status === 'READY'

                ? 'Confirmed ready'

                : 'Local preparation checklist'
        ),

        el('span')
    );

    const progress = el(

        'div',

        undefined,

        'progress'
    );

    progress.append(el('div'));

    card.append(ptext, progress);

    /* ORDER ACTIONS */

    if (o.fulfillment_status === 'READY') {

        card.append(

            el(

                'div',

                'Awaiting cashier release',

                'ready-label'
            )
        );

    } else {

        const action =

            o.fulfillment_status === 'RECEIVED'

                ? 'preparing'

                : 'ready';

        const b = makeButton(

            action === 'preparing'

                ? (o.inventory_status==='DEDUCTION_PENDING'?'Retry stock deduction':'Start preparing')

                : 'Mark ready',

            () => act(o.order_no, action)
        );

        b.dataset.action = action;

        b.dataset.order = o.order_no;

        card.append(b);
    }

    updateTicketProgress(card, o);

    return card;
}

/* =========================================
   UPDATE PREPARATION PROGRESS
========================================= */

function updateTicketProgress(card, o) {

    const p = progress(o);

    card.querySelector(

        '.progress-text span:last-child'

    ).textContent =

        p.done + '/' + p.total + ' lines';

    card.querySelector(

        '.progress>div'

    ).style.width =

        (

            p.total

                ? p.done / p.total * 100

                : 0

        ) + '%';
}

/* =========================================
   RENDER THREE KITCHEN COLUMNS
========================================= */

function render() {

    const q = norm(

        $('search').value

    ).trim();

    const filter = $('filter').value;

    for (let i = 0; i < statuses.length; i++) {

        const s = statuses[i];

        const list = $(lists[i] + '-list');

        const all = rows.filter(

            o => o.fulfillment_status === s
        );

        $(lists[i] + '-badge').textContent =

            all.length;

        const lane = list.closest('.lane');

        lane.hidden =

            filter !== 'ALL' &&

            filter !== s;

        list.replaceChildren();

        const found = all.filter(o =>

            norm(

                o.order_no +

                ' ' +

                o.items.map(

                    i => i.item_name +

                    ' ' +

                    i.item_code

                ).join(' ')

            ).includes(q)
        );

        for (const o of found) {

            list.append(ticket(o));
        }

        if (!found.length) {

            list.append(

                el(

                    'p',

                    q

                        ? 'No matching orders.'

                        : 'No orders.',

                    'empty'
                )
            );
        }
    }

    renderWorkload();

    updateTimers();

    updateButtons();
}

/* =========================================
   SEARCH AND FILTER EVENTS
========================================= */

$('search').addEventListener(

    'input',

    render
);

$('filter').addEventListener(

    'change',

    render
);

/* =========================================
   FETCH KITCHEN ORDERS
========================================= */

async function fetchQueue(k = key) {

    return validated(

        await api(

            '/kitchen/orders',

            { key: k }
        )
    );
}

/* =========================================
   REFRESH AND AUTOMATIC RECONNECTION
========================================= */

async function refresh() {

    if (!key || busy) return;

    busy = true;

    updateButtons();

    try {

        const wasOffline = !online;

        accept(await fetchQueue());

        if (wasOffline) {

            notice(

                'Kitchen queue connection restored.'
            );
        }

    } catch (e) {

        setConnection(false);

        notice(

            e.message +

            ' — Last known orders retained; ' +

            'actions paused until reconnection.',

            true
        );

    } finally {

        busy = false;

        updateButtons();
    }
}

$('refresh').onclick = refresh;

/* =========================================
   START PREPARING AND MARK READY
========================================= */

async function act(no, action) {

    if (busy || !online) return;

    const o = rows.find(

        x => x.order_no === no
    );

    if (

        !o ||
        !inventoryAllows(o,action) ||
        o.fulfillment_status !==

            (

                action === 'preparing'

                    ? 'RECEIVED'

                    : 'PREPARING'

            ) ||

        (

            action === 'ready' &&

            !allChecked(o)

        )

    ) return;

    const confirmed = confirm(

        (

            action === 'preparing'

                ? 'Start preparing '

                : 'Mark all items ready for '

        ) +

        no +

        '?'
    );

    if (!confirmed) return;

    busy = true;

    updateButtons();

    let error = null;

    try {

        const result=await api(

            '/orders/' +

            encodeURIComponent(no) +

            '/' +

            action,

            {

                method: 'PATCH',

                data: {},

                key
            }
        );
        if(result.data?.order_no!==no || result.data?.inventory_status!=="DEDUCTED" || result.data?.fulfillment_status!==(action==="preparing"?"PREPARING":"READY"))throw Error("Inventory or order transition not confirmed");

    } catch (e) {

        error = e;
    }

    try {

        accept(await fetchQueue());

        if (error) {

            notice(

                error.message +

                ' — Queue refreshed. Check the ' +

                'confirmed status before retrying.',

                true
            );

        } else {

            notice(

                no +

                (

                    action === 'preparing'

                        ? ' is now preparing.'

                        : ' is now ready.'

                )
            );
        }

    } catch (e) {

        setConnection(false);

        notice(

            'Could not confirm latest order status. ' +

            'Wait for reconnection or refresh ' +

            'before retrying. ' +

            e.message,

            true
        );

    } finally {

        busy = false;

        updateButtons();
    }
}

/* =========================================
   KITCHEN STAFF AUTHENTICATION
========================================= */

$('login-form').addEventListener(

    'submit',

    async e => {

        e.preventDefault();

        if (busy) return;

        busy = true;

        $('login-button').disabled = true;

        try {

            const entered =

                $('staff-key').value.trim();

            if (!entered) {

                throw Error(

                    'Enter your kitchen staff key'
                );
            }

            const data = await fetchQueue(entered);

            key = entered;

            $('staff-key').value = '';

            $('login-panel').hidden = true;

            $('workspace').hidden = false;

            accept(data);

            notice(

                'Kitchen session active. ' +

                'Checklists are local to this page.'
            );

            // Refresh the kitchen every 3 seconds.

            interval = setInterval(

                refresh,

                3000
            );

        } catch (e) {

            notice(e.message, true);

        } finally {

            busy = false;

            $('login-button').disabled = false;

            updateButtons();
        }
    }
);

/* =========================================
   SIGN OUT
========================================= */

$('logout').onclick = () => {

    if (busy) return;

    if (

        [...checks.values()].some(s => s.size) &&

        !confirm(

            'Sign out and discard local ' +

            'preparation checklists?'
        )

    ) return;

    clearInterval(interval);

    key = '';

    location.reload();
};

/* =========================================
   LIVE PHILIPPINE STANDARD CLOCK

   Updated every second.
   Displays standard AM/PM time.
========================================= */

function tick() {

    $('clock').textContent =

        localTime(Date.now());

    if (key) {

        updateTimers();
    }
}

tick();

setInterval(tick, 1000);
