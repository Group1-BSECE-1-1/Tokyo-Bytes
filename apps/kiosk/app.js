
import {
    api,
    $,
    el,
    peso,
    button,
    notice
} from '../shared/api.js';

/* =========================================
   TOKYO BYTES - KIOSK VERSION 3
========================================= */

/* ALL 20 FOOD PHOTOGRAPHS */

const foodImages = {

    'Katsu Curry - Original':
        'katsu-original.jpg',

    'Katsu Curry - Spicy':
        'katsu-spicy.jpg',

    'Shoyu Ramen':
        'shoyu-ramen.jpg',

    'Sushi Rolls':
        'sushi-rolls.jpg',

    'Takoyaki (6 pcs)':
        'takoyaki.jpg',

    'Matcha - Small':
        'matcha-small.jpg',

    'Matcha - Medium':
        'matcha-medium.jpg',

    'Matcha - Large':
        'matcha-large.jpg',

    'Soda':
        'soda.jpg',

    'Milk':
        'milk.jpg',

    'Dango':
        'dango.jpg',

    'Pudding':
        'pudding.jpg',

    'Plain Sando - Non-fried':
        'sando-plain-nonfried.jpg',

    'Plain Sando - Fried':
        'sando-plain-fried.jpg',

    'Strawberry Sando - Non-fried':
        'sando-strawberry-nonfried.jpg',

    'Strawberry Sando - Fried':
        'sando-strawberry-fried.jpg',

    'Dubai Chocolate Sando - Non-fried':
        'sando-dubai-nonfried.jpg',

    'Dubai Chocolate Sando - Fried':
        'sando-dubai-fried.jpg',

    'Crème Brûlée Sando - Non-fried':
        'sando-creme-nonfried.jpg',

    'Crème Brûlée Sando - Fried':
        'sando-creme-fried.jpg'
};

/* MENU CATEGORIES */

const categories = {

    'Main Dishes': ['main-dishes', '🍛'],

    'Drinks': ['drinks', '🍵'],

    'Desserts': ['desserts', '🍡']
};

/* FOOD DESCRIPTIONS */

const descriptions = {

    'Katsu Curry - Original':
        'Crispy katsu with Japanese-style curry.',

    'Katsu Curry - Spicy':
        'Japanese-style katsu curry with a spicy kick.',

    'Shoyu Ramen':
        'Japanese noodles with a soy sauce-style broth.',

    'Sushi Rolls':
        'Japanese-style rolled sushi.',

    'Takoyaki (6 pcs)':
        'Six Japanese-style takoyaki bites.',

    'Matcha - Small':
        'A small serving of Japanese green tea drink.',

    'Matcha - Medium':
        'A medium serving of Japanese green tea drink.',

    'Matcha - Large':
        'A large serving of Japanese green tea drink.',

    'Soda':
        'A refreshing fizzy drink.',

    'Milk':
        'A smooth, classic milk drink.',

    'Dango':
        'Japanese-style sweet dumplings.',

    'Pudding':
        'A soft, sweet pudding dessert.'
};

/* NORMALIZE MENU ITEM NAMES */

function norm(name) {

    return String(name)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[–—]/g, '-')
        .replace(/\s*-\s*/g, '-')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
}

const images = new Map(
    Object.entries(foodImages).map(
        ([name, file]) => [norm(name), file]
    )
);

const descriptionMap = new Map(
    Object.entries(descriptions).map(
        ([name, desc]) => [norm(name), desc]
    )
);

/* GENERATE FOOD DESCRIPTIONS */

function describe(name) {

    const n = norm(name);

    if (descriptionMap.has(n)) {
        return descriptionMap.get(n);
    }

    if (n.includes('sando')) {

        const flavor =
            n.includes('strawberry')
                ? 'Strawberry'
                : n.includes('dubai')
                ? 'Dubai chocolate'
                : n.includes('creme')
                ? 'Crème brûlée'
                : 'Plain';

        const preparation =
            n.includes('non-fried')
                ? 'non-fried'
                : 'fried';

        return `${flavor} Japanese-style dessert sandwich, ${preparation}.`;
    }

    return 'A selection from our Tokyo Bytes menu.';
}

/* =========================================
   SHOPPING CART STATE
========================================= */

let products = [];
let cart = new Map();

let pending = null;
let busy = false;
let loading = false;
let completed = false;

const menu = $('menu');
const cartNode = $('cart');
const review = $('review-dialog');
const success = $('success-dialog');

/* PREVENT CHANGES DURING SUBMISSION */

const locked = () =>
    loading ||
    busy ||
    !!pending ||
    completed;

/* UNIQUE ORDER REQUEST ID */

function newId() {

    return Array.from(
        crypto.getRandomValues(
            new Uint8Array(16)
        ),

        x => x.toString(16).padStart(2, '0')

    ).join('');
}

/* =========================================
   FOOD PHOTO FUNCTION
========================================= */

function photo(item, cls = '') {

    const filename = images.get(
        norm(item.item_name)
    );

    const fallback = () => {

        return el(
            'div',
            'Photo unavailable',
            `image-placeholder ${cls}`.trim()
        );
    };

    if (!filename) {
        return fallback();
    }

    const img = el(
        'img',
        undefined,
        cls
    );

    img.src = new URL(
        'images/' + filename,
        import.meta.url
    ).href;

    img.alt = item.item_name;
    img.loading = 'lazy';

    img.addEventListener(
        'error',

        () => img.replaceWith(fallback()),

        { once: true }
    );

    return img;
}

/* GET SELECTED CART ITEMS */

function selected() {

    return [...cart].map(

        ([code, qty]) => ({

            item: products.find(
                p => p.item_code === code
            ),

            qty

        })

    ).filter(x => x.item);
}

/* CALCULATE CART TOTAL */

function total() {

    return selected().reduce(

        (sum, { item, qty }) =>

            sum +
            Math.round(
                Number(item.price) * 100
            ) * qty,

        0

    ) / 100;
}

/* CART ITEM COUNTER */

function count() {

    return [...cart.values()].reduce(

        (sum, n) => sum + n,

        0
    );
}

/* CHANGE PRODUCT QUANTITY */

function change(code, delta) {

    if (locked()) return;

    const next =
        (cart.get(code) || 0) + delta;

    if (next <= 0) {

        cart.delete(code);

    } else if (next <= 99) {

        cart.set(code, next);
    }

    renderCart();
    updateControls();
}

/* CREATE BUTTON */

function control(text, fn, cls) {

    const b = button(text, fn);

    b.type = 'button';

    if (cls) {
        b.className = cls;
    }

    return b;
}

/* =========================================
   DISPLAY MAIN MENU
========================================= */

function renderMenu() {

    menu.replaceChildren();

    for (
        const [group, [id, icon]]
        of Object.entries(categories)
    ) {

        const section = el(
            'section',
            undefined,
            'menu-group'
        );

        section.id = id;

        section.append(
            el('h3', icon + '  ' + group)
        );

        const grid = el(
            'div',
            undefined,
            'products'
        );

        const groupItems = products.filter(
            p => p.item_group === group
        );

        for (const item of groupItems) {

            const card = el(
                'div',
                undefined,
                'product'
            );

            card.id = 'dish-' + item.item_code;

            const add = control(

                '+ Add to cart',

                () => change(item.item_code, 1)
            );

            add.dataset.addCode = item.item_code;

            card.append(

                photo(item),

                el(
                    'strong',
                    item.item_name
                ),

                el(
                    'p',
                    describe(item.item_name),
                    'food-description'
                ),

                el(
                    'span',
                    peso(item.price),
                    'food-price'
                ),

                add
            );

            grid.append(card);
        }

        if (!grid.children.length) {

            grid.append(
                el(
                    'p',
                    'No items currently available.'
                )
            );
        }

        section.append(grid);
        menu.append(section);
    }

    /* HOUSE FAVORITES */

    const featured = $('featured-items');

    featured.replaceChildren();

    const favoriteNames = [

        'Katsu Curry - Original',

        'Matcha - Medium',

        'Strawberry Sando - Non-fried'
    ];

    for (const name of favoriteNames) {

        const item = products.find(

            p => norm(p.item_name) === norm(name)
        );

        if (!item) continue;

        const a = el(
            'a',
            undefined,
            'featured-card'
        );

        a.href = '#dish-' + item.item_code;

        a.append(

            photo(item),

            el('strong', item.item_name),

            el('span', peso(item.price))
        );

        featured.append(a);
    }

    if (!featured.children.length) {

        featured.append(
            el(
                'p',
                'No featured items currently available.'
            )
        );
    }
}

/* =========================================
   ENHANCED SHOPPING CART
========================================= */

function renderCart() {

    const focus = document.activeElement;

    const focusCode = focus?.dataset?.code;

    const focusAction = focus?.dataset?.action;

    cartNode.replaceChildren();

    for (
        const { item, qty }
        of selected()
    ) {

        const row = el(
            'div',
            undefined,
            'cart-line'
        );

        const info = el(
            'div',
            undefined,
            'cart-info'
        );

        const controls = el(
            'div',
            undefined,
            'quantity-controls'
        );

        /* MINUS BUTTON */

        const minus = control(

            '−',

            () => change(item.item_code, -1),

            'qty-button'
        );

        minus.setAttribute(
            'aria-label',
            'Decrease ' + item.item_name
        );

        /* PLUS BUTTON */

        const plus = control(

            '+',

            () => change(item.item_code, 1),

            'qty-button'
        );

        plus.setAttribute(
            'aria-label',
            'Increase ' + item.item_name
        );

        /* REMOVE BUTTON */

        const remove = control(

            'Remove',

            () => change(item.item_code, -qty),

            'remove-button'
        );

        remove.setAttribute(
            'aria-label',
            'Remove ' + item.item_name
        );

        const buttons = [

            [minus, 'minus'],

            [plus, 'plus'],

            [remove, 'remove']
        ];

        for (const [b, action] of buttons) {

            b.dataset.code = item.item_code;

            b.dataset.action = action;

            b.disabled =
                locked() ||
                (action === 'plus' && qty >= 99);
        }

        controls.append(

            minus,

            el(
                'span',
                String(qty),
                'quantity'
            ),

            plus,

            remove
        );

        const subtotal =
            Math.round(Number(item.price) * 100)
            * qty / 100;

        info.append(

            el(
                'strong',
                item.item_name
            ),

            el(
                'span',
                peso(subtotal),
                'line-price'
            ),

            controls
        );

        /* ADD FOOD THUMBNAIL TO CART */

        row.append(

            photo(item, 'cart-photo'),

            info
        );

        cartNode.append(row);
    }

    /* EMPTY CART MESSAGE */

    if (!cart.size) {

        cartNode.append(

            el(
                'p',
                'Your cart is empty. Choose something delicious.'
            )
        );
    }

    /* UPDATE CART COUNTERS */

    const n = count();

    $('cart-count').textContent = n;

    $('floating-count').textContent = n;

    $('cart-summary').textContent =
        `${n} item${n === 1 ? '' : 's'} · ` +
        `${cart.size} selection${cart.size === 1 ? '' : 's'}`;

    $('total').textContent = peso(total());

    $('floating-total').textContent = peso(total());

    /* RETAIN KEYBOARD FOCUS */

    if (focusCode && focusAction) {

        const next = [

            ...cartNode.querySelectorAll('button')

        ].find(

            b =>
                b.dataset.code === focusCode &&
                b.dataset.action === focusAction &&
                !b.disabled
        );

        next?.focus({
            preventScroll: true
        });
    }
}

/* =========================================
   UPDATE BUTTON STATES
========================================= */

function updateControls() {

    for (
        const b
        of menu.querySelectorAll('[data-add-code]')
    ) {

        b.disabled =
            locked() ||
            (cart.get(b.dataset.addCode) || 0) >= 99;
    }

    $('clear-cart').disabled =
        locked() || !cart.size;

    $('reload-menu').disabled = locked();

    $('submit').disabled =
        busy ||
        loading ||
        completed ||
        !cart.size;

    $('submit').replaceChildren();

    if (busy) {

        const spin = el(
            'span',
            undefined,
            'spinner'
        );

        spin.setAttribute(
            'aria-hidden',
            'true'
        );

        $('submit').append(

            spin,

            document.createTextNode(
                ' Sending order…'
            )
        );

    } else {

        $('submit').textContent =

            pending

                ? 'Retry same order'

                : 'Review order';
    }

    $('submit').setAttribute(
        'aria-busy',
        String(busy)
    );
}

/* =========================================
   MENU LOADING ANIMATION
========================================= */

function showLoading() {

    menu.replaceChildren();

    const label = el(
        'div',
        undefined,
        'loading-state'
    );

    const spin = el(
        'span',
        undefined,
        'spinner'
    );

    spin.setAttribute(
        'aria-hidden',
        'true'
    );

    label.append(

        spin,

        document.createTextNode(
            'Loading the menu…'
        )
    );

    menu.append(label);

    const grid = el(
        'div',
        undefined,
        'skeleton-grid'
    );

    grid.setAttribute(
        'aria-hidden',
        'true'
    );

    for (let i = 0; i < 6; i++) {

        grid.append(

            el(
                'div',
                undefined,
                'skeleton'
            )
        );
    }

    menu.append(grid);
}

/* =========================================
   LOAD MENU FROM BACKEND
========================================= */

async function load() {

    if (locked()) return;

    loading = true;

    menu.setAttribute(
        'aria-busy',
        'true'
    );

    showLoading();
    renderCart();
    updateControls();

    notice('Loading menu…');

    try {

        const response = await api('/menu');

        if (!Array.isArray(response.data)) {

            throw Error(
                'Invalid menu response'
            );
        }

        products = response.data;

        for (const code of cart.keys()) {

            const available = products.some(
                i => i.item_code === code
            );

            if (!available) {

                cart.delete(code);
            }
        }

        notice(
            `${products.length} menu items loaded.`
        );

    } catch (e) {

        notice(

            e.message +
            ' — Select Reload menu to try again.',

            true
        );

    } finally {

        loading = false;

        menu.setAttribute(
            'aria-busy',
            'false'
        );

        renderMenu();
        renderCart();
        updateControls();
    }
}

/* =========================================
   ORDER REVIEW WINDOW
========================================= */

function openReview() {

    if (locked() || !cart.size) return;

    const lines = $('review-items');

    lines.replaceChildren();

    for (
        const { item, qty }
        of selected()
    ) {

        const row = el(
            'div',
            undefined,
            'review-row'
        );

        const info = el('div');

        info.append(

            el(
                'strong',
                item.item_name
            ),

            el(
                'small',
                `${qty} × ${peso(item.price)}`
            )
        );

        const subtotal =
            Math.round(Number(item.price) * 100)
            * qty / 100;

        row.append(

            photo(item, 'cart-photo'),

            info,

            el(
                'strong',
                peso(subtotal)
            )
        );

        lines.append(row);
    }

    $('review-total').textContent =
        peso(total());

    review.showModal();
}

/* =========================================
   SUBMIT ACTUAL ORDER TO BACKEND
========================================= */

async function submitOrder() {

    if (
        busy ||
        loading ||
        completed ||
        !cart.size
    ) {
        return;
    }

    /*
       Keep the same request ID if submission fails.
       This prevents duplicate orders during retries.
    */

    if (!pending) {

        pending = {

            request_id: newId(),

            source: 'kiosk',

            items: [...cart].map(

                ([item_code, qty]) => ({

                    item_code,

                    qty

                })
            )
        };
    }

    if (review.open) {

        review.close();
    }

    busy = true;

    renderCart();
    updateControls();

    notice(
        'Sending your order. Please do not close or reload this page.'
    );

    try {

        const order = await api(

            '/orders',

            {
                method: 'POST',
                data: pending
            }
        );

        if (
            !order.order_no ||
            !Number.isFinite(Number(order.total))
        ) {

            throw Error(
                'Invalid order response'
            );
        }

        /* ORDER ACCEPTED BY BACKEND */

        pending = null;

        cart.clear();

        completed = true;

        $('receipt').textContent =
            order.order_no;

        $('receipt-hint').hidden = false;

        $('success-number').textContent =
            order.order_no;

        $('success-total').textContent =
            peso(order.total);

        notice(

            `Order ${order.order_no} accepted. ` +

            `Total ${peso(order.total)}. ` +

            'Proceed to cashier.'
        );

        /* SHOW ANIMATED SUCCESS WINDOW */

        success.showModal();

    } catch (e) {

        notice(

            e.message +

            ' — Retry the same order to avoid duplicates.' +

            ' If still rejected, ask staff to verify before reloading.',

            true
        );

    } finally {

        busy = false;

        renderCart();
        updateControls();
    }
}

/* =========================================
   BUTTON EVENT LISTENERS
========================================= */

/* RELOAD MENU */

$('reload-menu').addEventListener(

    'click',

    load
);

/* CLEAR CART */

$('clear-cart').addEventListener(

    'click',

    () => {

        if (

            !locked() &&

            cart.size &&

            window.confirm(
                'Remove every item from your cart?'
            )

        ) {

            cart.clear();

            renderCart();

            updateControls();
        }
    }
);

/* REVIEW ORDER */

$('submit').addEventListener(

    'click',

    () => {

        if (pending) {

            submitOrder();

        } else {

            openReview();
        }
    }
);

/* CONFIRM ORDER */

$('confirm-order').addEventListener(

    'click',

    () => {

        if (review.open) {

            submitOrder();
        }
    }
);

/* RETURN TO SHOPPING CART */

$('edit-order').addEventListener(

    'click',

    () => review.close()
);

$('close-review').addEventListener(

    'click',

    () => review.close()
);

/* KEEP SUCCESS WINDOW UNTIL CUSTOMER FINISHES */

success.addEventListener(

    'cancel',

    e => e.preventDefault()
);

/* =========================================
   START NEW ORDER
========================================= */

$('new-order').addEventListener(

    'click',

    () => {

        if (
            !completed ||
            busy ||
            pending
        ) {
            return;
        }

        success.close();

        completed = false;

        cart.clear();

        $('receipt').textContent = '';

        $('receipt-hint').hidden = true;

        renderCart();

        updateControls();

        notice(
            'Ready for your next order.'
        );

        document.getElementById(
            'menu-section'
        ).scrollIntoView();

        $('reload-menu').focus({

            preventScroll: true
        });
    }
);

/* PREVENT ACCIDENTAL LOSS OF ORDER */

window.addEventListener(

    'beforeunload',

    e => {

        if (
            cart.size ||
            pending ||
            busy
        ) {

            e.preventDefault();

            e.returnValue = '';
        }
    }
);

/* =========================================
   START THE WEBSITE
========================================= */

renderCart();

updateControls();

load();
