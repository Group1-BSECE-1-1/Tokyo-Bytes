import {limit,stockLabel,stockClass,isStockRejection} from '../shared/inventory.js';

import {
    initCheckout,
    readCheckout,
    setCheckoutMode,
    resetCheckout,
    checkoutSummary,
    setDiscountMode,
    updateDiscountPreview
} from './checkout.js';

import {
    api,
    $,
    el,
    peso,
    button,
    notice
} from '../shared/api.js';

/* =========================================
   TOKYO BYTES - KIOSK
   UNIFORM MENU CARDS
   CUSTOMIZATION POP-UPS
   PAYMENT AND DISCOUNT SYSTEM
========================================= */

/* ALL 20 FOOD PHOTOGRAPHS */

const foodImages = {
    'Katsu Curry - Original': 'katsu-original.jpg',
    'Katsu Curry - Spicy': 'katsu-spicy.jpg',
    'Shoyu Ramen': 'shoyu-ramen.jpg',
    'Sushi Rolls': 'sushi-rolls.jpg',
    'Takoyaki (6 pcs)': 'takoyaki.jpg',
    'Matcha - Small': 'matcha-small.jpg',
    'Matcha - Medium': 'matcha-medium.jpg',
    'Matcha - Large': 'matcha-large.jpg',
    'Soda': 'soda.jpg',
    'Milk': 'milk.jpg',
    'Dango': 'dango.jpg',
    'Pudding': 'pudding.jpg',
    'Plain Sando - Non-fried': 'sando-plain-nonfried.jpg',
    'Plain Sando - Fried': 'sando-plain-fried.jpg',
    'Strawberry Sando - Non-fried': 'sando-strawberry-nonfried.jpg',
    'Strawberry Sando - Fried': 'sando-strawberry-fried.jpg',
    'Dubai Chocolate Sando - Non-fried': 'sando-dubai-nonfried.jpg',
    'Dubai Chocolate Sando - Fried': 'sando-dubai-fried.jpg',
    'Crème Brûlée Sando - Non-fried': 'sando-creme-nonfried.jpg',
    'Crème Brûlée Sando - Fried': 'sando-creme-fried.jpg'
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

/* NORMALIZE PRODUCT NAMES */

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
        ([n, f]) => [norm(n), f]
    )
);

const descriptionMap = new Map(
    Object.entries(descriptions).map(
        ([n, d]) => [norm(n), d]
    )
);

function describe(name) {

    const n = norm(name);

    if (descriptionMap.has(n)) {
        return descriptionMap.get(n);
    }

    if (n.includes('sando')) {

        const flavor =
            n.includes('strawberry') ? 'Strawberry' :
            n.includes('dubai') ? 'Dubai chocolate' :
            n.includes('creme') ? 'Crème brûlée' :
            'Plain';

        const prep =
            n.includes('non-fried')
                ? 'non-fried'
                : 'fried';

        return `${flavor} Japanese-style dessert sandwich, ${prep}.`;
    }

    return 'A selection from our Tokyo Bytes menu.';
}

/* =========================================
   APPLICATION STATE
========================================= */

let products = [];
let menuFresh = false;
let stockPolling = false;
const maxFor = code => limit(products.find(p => p.item_code === code));
const cartInvalid = () => [...cart].some(([code,qty])=>qty>maxFor(code));

const cart = new Map();

let pending = null;
let busy = false;
let loading = false;
let completed = false;

/* =========================================
   ORDER CONFIRMATION NOTIFICATION SOUND
========================================= */

let orderAudio = null;

function prepareOrderSound() {

    try {

        const Audio =
            window.AudioContext ||
            window.webkitAudioContext;

        if (!Audio) return;

        if (
            !orderAudio ||
            orderAudio.state === 'closed'
        ) {
            orderAudio = new Audio();
        }

        if (orderAudio.state !== 'running') {
            orderAudio.resume().catch(() => {});
        }

    } catch (e) {
        console.warn('Audio unavailable:', e.message);
    }
}

async function playOrderSound() {

    try {

        if (!orderAudio) return;

        if (orderAudio.state !== 'running') {
            await orderAudio.resume();
        }

        if (orderAudio.state !== 'running') return;

        const start =
            orderAudio.currentTime + 0.03;

        const notes = [
            523.25,
            659.25,
            783.99
        ];

        notes.forEach((frequency, i) => {

            const tone =
                orderAudio.createOscillator();

            const volume =
                orderAudio.createGain();

            const time =
                start + i * 0.16;

            tone.type = 'sine';
            tone.frequency.value = frequency;

            volume.gain.setValueAtTime(
                0.001,
                time
            );

            volume.gain.exponentialRampToValueAtTime(
                0.12,
                time + 0.025
            );

            volume.gain.exponentialRampToValueAtTime(
                0.001,
                time + 0.28
            );

            tone.connect(volume);
            volume.connect(orderAudio.destination);

            tone.start(time);
            tone.stop(time + 0.29);

            tone.onended = () => {
                tone.disconnect();
                volume.disconnect();
            };
        });

    } catch (e) {
        console.warn(
            'Notification sound unavailable:',
            e.message
        );
    }
}

/* =========================================
   HTML ELEMENTS
========================================= */

const menu = $('menu');
const cartNode = $('cart');
const review = $('review-dialog');
const success = $('success-dialog');

const locked = () =>
    loading ||
    busy ||
    !!pending ||
    completed;

/* UNIQUE REQUEST ID */

function newId() {

    return Array.from(
        crypto.getRandomValues(
            new Uint8Array(16)
        ),
        x => x.toString(16).padStart(2, '0')
    ).join('');
}

/* =========================================
   FOOD PHOTOGRAPHS
========================================= */

function photo(item, cls = '') {

   const filename = item.item_code === 'M004'
    ? 'takoyaki.jpg'
    : images.get(norm(item.item_name));

    const fallback = () => el(
        'div',
        'Photo unavailable',
        `image-placeholder ${cls}`.trim()
    );

    if (!filename) {
        return fallback();
    }

    const img = el('img', undefined, cls);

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

/* =========================================
   CART HELPER FUNCTIONS
========================================= */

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

function subtotal(item, qty) {

    return Math.round(
        Number(item.price) * 100
    ) * qty / 100;
}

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

function count() {

    return [...cart.values()].reduce(
        (sum, n) => sum + n,
        0
    );
}

function change(code, delta) {

    if (locked()) return;

    const next =
        (cart.get(code) || 0) + delta;

    if (next <= 0) {

        cart.delete(code);

    } else if (delta < 0 || (menuFresh && next <= maxFor(code))) {

        cart.set(code, next);
    }

    renderCart();
    updateControls();
}

function control(text, fn, cls) {

    const b = button(text, fn);

    b.type = 'button';

    if (cls) {
        b.className = cls;
    }

    return b;
}

/* =========================================
   GROUPED MENU CONFIGURATION
========================================= */

const groups = [

    {
        id: 'katsu',
        category: 'Main Dishes',
        title: 'Katsu Curry',
        label: 'Choose your sauce',

        options: [
            'Original',
            'Spicy'
        ],

        name: option =>
            `Katsu Curry - ${option}`
    },

    {
        id: 'matcha',
        category: 'Drinks',
        title: 'Matcha',
        label: 'Choose your size',

        options: [
            'Small',
            'Medium',
            'Large'
        ],

        name: option =>
            `Matcha - ${option}`
    },

    {
        id: 'sando',
        category: 'Desserts',
        title: 'Japanese Sando',
        label: 'Choose your flavor',

        options: [
            'Plain',
            'Strawberry',
            'Dubai Chocolate',
            'Crème Brûlée'
        ],

        preparations: [
            'Non-fried',
            'Fried'
        ],

        name: (option, prep) =>
            `${option} Sando - ${prep}`
    }
];

/* =========================================
   UNIFORM PRODUCT CARD
   CUSTOMIZATION POP-UP
========================================= */

function groupedCard(config, variants, destinations) {

    const defaultItem = variants[0].item;

    const prices = variants.map(
        v => Number(v.item.price)
    );

    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);

    const priceRange =
        minPrice === maxPrice
            ? peso(minPrice)
            : peso(minPrice) + ' – ' + peso(maxPrice);

    /* REGULAR-SIZED PRODUCT CARD */

    const card = el(
        'div',
        undefined,
        'product grouped-product'
    );

    card.id = 'dish-group-' + config.id;

    const chooseButton = control(
        'Choose options',
        () => openOptions(
            variants[0],
            chooseButton
        )
    );

    chooseButton.dataset.groupOpen = 'true';
    chooseButton.dataset.codes = variants.map(v=>v.item.item_code).join(',');

    const summary = {
        katsu: 'Choose your preferred curry sauce.',
        matcha: 'Choose your preferred drink size.',
        sando: 'Customize your flavor and preparation.'
    };

    card.append(
        photo(defaultItem),

        el('strong', config.title),

        el(
            'p',
            summary[config.id] ||
                'Customize your order.',
            'food-description'
        ),

        el(
            'span',
            priceRange,
            'food-price'
        ),

        el('p', variants.every(v=>limit(v.item)===0)?'Sold out':variants.some(v=>limit(v.item)===0)?'Some options sold out':'Choose an available variant', 'stock-label'),
        chooseButton
    );

    /* =====================================
       CUSTOMIZATION POP-UP WINDOW
    ===================================== */

    function openOptions(initial, trigger) {

        if (locked() || !menuFresh) return;

        let current = limit(initial.item)>0 ? initial : (variants.find(v=>limit(v.item)>0)||initial);
        let qty = 1;

        const dialog =
            document.createElement('dialog');

        dialog.className = 'variant-dialog';

        dialog.setAttribute(
            'aria-labelledby',
            'customize-title-' + config.id
        );

        /* POP-UP HEADER */

        const header = el(
            'div',
            undefined,
            'customize-header'
        );

        const close = control(
            '×',
            () => dialog.close(),
            'customize-close'
        );

        close.setAttribute(
            'aria-label',
            'Close customization'
        );

        header.append(
            el(
                'span',
                'CUSTOMIZE YOUR ORDER',
                'customize-eyebrow'
            ),
            close
        );

        /* PRODUCT PHOTOGRAPH */

        const picture = el(
            'div',
            undefined,
            'customize-picture'
        );

        /* PRODUCT INFORMATION */

        const info = el(
            'div',
            undefined,
            'customize-info'
        );

        const title = el(
            'h2',
            config.title,
            'customize-title'
        );

        title.id =
            'customize-title-' + config.id;

        const description = el(
            'p',
            '',
            'customize-description'
        );

        const price = el(
            'p',
            '',
            'customize-price'
        );

        price.setAttribute(
            'aria-live',
            'polite'
        );

        info.append(
            title,
            description,
            price
        );

        /* PRODUCT VARIATION OPTIONS */

        const optionButtons = new Map();
        const prepButtons = new Map();

        const choices = el(
            'div',
            undefined,
            'customize-options'
        );

        choices.setAttribute(
            'role',
            'group'
        );

        choices.setAttribute(
            'aria-label',
            config.label
        );

        info.append(
            el(
                'h4',
                config.label,
                'customize-label'
            ),
            choices
        );

        for (const option of config.options) {

            if (
                !variants.some(
                    v => v.option === option
                )
            ) {
                continue;
            }

            const b = control(

                option,

                () => {

                    const next = variants.find(
                        v =>
                            v.option === option &&
                            v.prep === current.prep
                    ) || variants.find(
                        v => v.option === option
                    );

                    selectVariant(next);
                },

                'customize-option'
            );

            optionButtons.set(option, b);
            choices.append(b);
        }

        /* FRIED / NON-FRIED OPTIONS */

        if (config.preparations) {

            const preparations = el(
                'div',
                undefined,
                'customize-options preparation-options'
            );

            preparations.setAttribute(
                'role',
                'group'
            );

            preparations.setAttribute(
                'aria-label',
                'Choose your preparation'
            );

            info.append(
                el(
                    'h4',
                    'Choose your preparation',
                    'customize-label'
                ),
                preparations
            );

            for (const prep of config.preparations) {

                const b = control(

                    prep,

                    () => {

                        const next = variants.find(
                            v =>
                                v.option === current.option &&
                                v.prep === prep
                        );

                        selectVariant(next);
                    },

                    'customize-option'
                );

                prepButtons.set(prep, b);
                preparations.append(b);
            }
        }

        /* CURRENT CUSTOMER SELECTION */

        const selection = el(
            'p',
            '',
            'customize-selection'
        );

        info.append(selection);

        /* MAIN POP-UP CONTENT */

        const body = el(
            'div',
            undefined,
            'customize-body'
        );

        body.append(picture, info);

        /* =================================
           QUANTITY CONTROLS
        ================================= */

        const quantityRow = el(
            'div',
            undefined,
            'customize-quantity-row'
        );

        const quantityControls = el(
            'div',
            undefined,
            'customize-quantity'
        );

        const quantityNumber = el(
            'strong',
            '1',
            'customize-quantity-number'
        );

        const minus = control(

            '−',

            () => {

                if (qty > 1) {
                    qty--;
                    updateQuantity();
                }
            },

            'customize-qty-button'
        );

        const plus = control(

            '+',

            () => {

                if (qty < remaining()) {
                    qty++;
                    updateQuantity();
                }
            },

            'customize-qty-button'
        );

        minus.setAttribute(
            'aria-label',
            'Decrease quantity'
        );

        plus.setAttribute(
            'aria-label',
            'Increase quantity'
        );

        quantityControls.append(
            minus,
            quantityNumber,
            plus
        );

        quantityRow.append(
            el('strong', 'Quantity'),
            quantityControls
        );

        /* ADD TO CART BUTTON */

        const add = control(

            'Add to cart',

            () => {

                if (
                    locked() || !menuFresh ||
                    qty > remaining()
                ) {
                    return;
                }

                change(
                    current.item.item_code,
                    qty
                );

                dialog.close();
            },

            'customize-add'
        );

        const footer = el(
            'div',
            undefined,
            'customize-footer'
        );

        footer.append(
            quantityRow,
            add
        );

        /* QUANTITY LIMIT */

        function remaining() {

            const existing =
                cart.get(
                    current.item.item_code
                ) || 0;

            return Math.max(
                0,
                maxFor(current.item.item_code) - existing
            );
        }

        function updateQuantity() {

            const available = remaining();

            qty = Math.max(
                1,
                Math.min(qty, available)
            );

            quantityNumber.textContent = qty;

            minus.disabled = qty <= 1;
            plus.disabled = qty >= available;

            add.disabled =
                locked() || !menuFresh ||
                available === 0;

            add.textContent =
                available === 0

                    ? 'Sold out / stock limit reached'

                    : 'Add to cart · ' +
                      peso(
                          subtotal(
                              current.item,
                              qty
                          )
                      );
        }

        /* CHANGE SELECTED VARIANT */

        function selectVariant(next) {

            if (!next || locked()) return;

            current = next;
            paint();
        }

        /* UPDATE POP-UP INFORMATION */

        function paint() {

            picture.replaceChildren(
                photo(current.item)
            );

            description.textContent =
                describe(current.item.item_name);

            price.textContent =
                peso(current.item.price);

            selection.textContent =
                current.item.item_name + " · " + stockLabel(current.item);

            /* UPDATE SAUCE, SIZE OR FLAVOR */

            for (const [option, b] of optionButtons) {

                const variant = variants.find(
                    v =>
                        v.option === option &&
                        v.prep === current.prep
                ) || variants.find(
                    v => v.option === option
                );

                b.textContent =
                    option + ' · ' +
                    peso(variant.item.price) + (limit(variant.item)===0 ? " · Sold out" : variant.item.low_stock ? " · "+stockLabel(variant.item) : "");

                b.setAttribute(
                    'aria-pressed',
                    String(
                        current.option === option
                    )
                );
            }

            /* UPDATE PREPARATION BUTTONS */

            for (const [prep, b] of prepButtons) {

                const available = variants.some(
                    v =>
                        v.option === current.option &&
                        v.prep === prep
                );

                b.disabled = !available;

                b.textContent =
                    prep + (variants.some(v=>v.option===current.option && v.prep===prep && limit(v.item)===0)?' · Sold out':'') +
                    (
                        available
                            ? ''
                            : ' (unavailable)'
                    );

                b.setAttribute(
                    'aria-pressed',
                    String(
                        current.prep === prep
                    )
                );
            }

            updateQuantity();
        }

        /* CLOSE WHEN CLICKING BACKDROP */

        dialog.addEventListener(
            'click',

            e => {

                if (e.target !== dialog) return;

                const rect =
                    dialog.getBoundingClientRect();

                const outside =
                    e.clientX < rect.left ||
                    e.clientX > rect.right ||
                    e.clientY < rect.top ||
                    e.clientY > rect.bottom;

                if (outside) {
                    dialog.close();
                }
            }
        );

        /* REMOVE CLOSED POP-UP */

        dialog.addEventListener(
            'close',

            () => {

                dialog.remove();

                if (
                    trigger?.isConnected &&
                    !trigger.disabled
                ) {
                    trigger.focus({
                        preventScroll: true
                    });
                }
            },

            { once: true }
        );

        /* SHOW CUSTOMIZATION WINDOW */

        dialog.append(
            header,
            body,
            footer
        );

        document.body.append(dialog);

        paint();

        dialog.showModal();
    }

    /* CONNECT HOUSE FAVORITES */

    for (const variant of variants) {

        destinations.set(
            variant.item.item_code,

            {
                id: card.id,

                select: event => {

                    event?.preventDefault();

                    if (locked()) return;

                    card.scrollIntoView({
                        block: 'center'
                    });

                    openOptions(
                        variant,
                        event?.currentTarget ||
                            chooseButton
                    );
                }
            }
        );
    }

    return card;
}

/* =========================================
   DISPLAY MAIN MENU
========================================= */

function renderMenu() {

    menu.replaceChildren();

    const destinations = new Map();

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

        const items = products.filter(
            p => p.item_group === group
        );

        const used = new Set();

        /* CREATE GROUPED PRODUCT CARDS */

        for (
            const config
            of groups.filter(
                g => g.category === group
            )
        ) {

            const variants = [];

            for (const option of config.options) {

                for (
                    const prep
                    of config.preparations || ['']
                ) {

                    const item = items.find(
                        p =>
                            norm(p.item_name) ===
                            norm(
                                config.name(
                                    option,
                                    prep
                                )
                            )
                    );

                    if (item) {
                        variants.push({
                            option,
                            prep,
                            item
                        });
                    }
                }
            }

            if (variants.length) {

                grid.append(
                    groupedCard(
                        config,
                        variants,
                        destinations
                    )
                );

                for (const v of variants) {

                    used.add(
                        v.item.item_code
                    );
                }
            }
        }

        /* REGULAR PRODUCT CARDS */

        for (const item of items) {

            if (used.has(item.item_code)) {
                continue;
            }

            const card = el(
                'div',
                undefined,
                'product'
            );

            card.id =
                'dish-' + item.item_code;

            const add = control(
                '+ Add to cart',

                () => change(
                    item.item_code,
                    1
                )
            );

            add.dataset.addCode =
                item.item_code;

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

                el('p', stockLabel(item), stockClass(item)),
                add
            );

            grid.append(card);

            destinations.set(
                item.item_code,
                { id: card.id }
            );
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

    /* =====================================
       HOUSE FAVORITES
    ===================================== */

    const featured = $('featured-items');

    featured.replaceChildren();

    const favoriteNames = [
        'Katsu Curry - Original',
        'Matcha - Medium',
        'Strawberry Sando - Non-fried'
    ];

    for (const name of favoriteNames) {

        const item = products.find(
            p =>
                norm(p.item_name) ===
                norm(name)
        );

        if (!item) continue;

        const dest =
            destinations.get(item.item_code);

        if (!dest) continue;

        const a = el(
            'a',
            undefined,
            'featured-card'
        );

        a.href = '#' + dest.id;

        if (dest.select) {

            a.addEventListener(
                'click',
                dest.select
            );
        }

        a.append(
            photo(item),

            el(
                'strong',
                item.item_name
            ),

            el(
                'span',
                peso(item.price)
            )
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

    const focusCode =
        focus?.dataset?.code;

    const focusAction =
        focus?.dataset?.action;

    cartNode.replaceChildren();

    for (const { item, qty } of selected()) {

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

        /* QUANTITY CONTROLS */

        const minus = control(
            '−',
            () => change(item.item_code, -1),
            'qty-button'
        );

        const plus = control(
            '+',
            () => change(item.item_code, 1),
            'qty-button'
        );

        const remove = control(
            'Remove',
            () => change(item.item_code, -qty),
            'remove-button'
        );

        minus.setAttribute(
            'aria-label',
            'Decrease ' + item.item_name
        );

        plus.setAttribute(
            'aria-label',
            'Increase ' + item.item_name
        );

        remove.setAttribute(
            'aria-label',
            'Remove ' + item.item_name
        );

        for (
            const [b, action]
            of [
                [minus, 'minus'],
                [plus, 'plus'],
                [remove, 'remove']
            ]
        ) {

            b.dataset.code = item.item_code;
            b.dataset.action = action;

            b.disabled =
                locked() ||
                (action === 'plus' && (!menuFresh || qty >= maxFor(item.item_code)));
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

        info.append(
            el(
                'strong',
                item.item_name
            ),

            el(
                'span',
                peso(subtotal(item, qty)),
                'line-price'
            ),

            ...(qty>maxFor(item.item_code)?[el("p","Stock changed — reduce quantity before ordering.","stock-label stock-out")]:[]),
            controls
        );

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

    /* CART COUNTERS */

    const n = count();

    $('cart-count').textContent = n;

    $('floating-count').textContent = n;

    $('cart-summary').textContent =
        `${n} item${n === 1 ? '' : 's'} · ` +
        `${cart.size} selection${cart.size === 1 ? '' : 's'}`;

    $('total').textContent =
        peso(total());

    $('floating-total').textContent =
        peso(total());

    /* PRESERVE KEYBOARD FOCUS */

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

    /* LOCK CUSTOMIZATION BUTTONS */

    for (
        const b
        of menu.querySelectorAll('[data-group-open]')
    ) {
        b.disabled = locked() || !menuFresh || b.dataset.codes.split(",").every(code=>maxFor(code)<=0);
    }

    /* LOCK VARIATION BUTTONS */

    for (
        const b
        of menu.querySelectorAll(
            '[data-variant-control]'
        )
    ) {

        b.disabled =
            locked() ||
            b.dataset.unavailable === 'true';
    }

    /* LOCK ADD TO CART BUTTONS */

    for (
        const b
        of menu.querySelectorAll('[data-add-code]')
    ) {

        b.disabled =
            locked() ||
            !menuFresh || (cart.get(b.dataset.addCode) || 0) >= maxFor(b.dataset.addCode);
    }

    $('clear-cart').disabled =
        locked() || !cart.size;

    $('reload-menu').disabled =
        locked();

    const submit = $('submit');

    submit.disabled =
        busy ||
        loading ||
        completed ||
        !cart.size || (!pending && (!menuFresh || cartInvalid()));

    submit.replaceChildren();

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

        submit.append(
            spin,

            document.createTextNode(
                ' Sending order…'
            )
        );

    } else {

        submit.textContent =
            pending
                ? 'Retry same order'
                : 'Review order';
    }

    submit.setAttribute(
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

    menu.append(label, grid);
}

/* =========================================
   LOAD MENU FROM BACKEND
========================================= */

async function load() {

    if (locked() || stockPolling) return;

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

        /* DISABLE PAYMENT AND DISCOUNT
           OPTIONS WHILE LOADING */

        setCheckoutMode(false);
        setDiscountMode(false);

        const response =
            await api('/menu');

        if (!Array.isArray(response.data)) {

            throw Error(
                'Invalid menu response'
            );
        }

        products = [...response.data, ...products.filter(p=>cart.has(p.item_code)&&!response.data.some(n=>n.item_code===p.item_code)).map(p=>({...p,available_qty:0,in_stock:false}))];
        menuFresh = true;

        /* CHECK ONLINE PAYMENT AVAILABILITY */

        setCheckoutMode(
            response.online_demo === true
        );

        /* CHECK DISCOUNT AVAILABILITY */

        setDiscountMode(
            response.discount_demo === true
        );

        /* REMOVE UNAVAILABLE CART ITEMS */

        for (const code of cart.keys()) {

            if (
                !products.some(
                    i => i.item_code === code
                )
            ) {
                cart.delete(code);
            }
        }

        notice(
            `${products.length} menu items loaded.`
        );

    } catch (e) {
        menuFresh = false;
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
   REVIEW ORDER WINDOW
========================================= */

function openReview() {

    if (locked() || !cart.size || !menuFresh || cartInvalid()) return;

    const lines = $('review-items');

    lines.replaceChildren();

    for (const { item, qty } of selected()) {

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

        row.append(
            photo(item, 'cart-photo'),

            info,

            el(
                'strong',
                peso(subtotal(item, qty))
            )
        );

        lines.append(row);
    }

    /* UPDATE DISCOUNT AND ESTIMATED TOTAL */

    updateDiscountPreview(total());

    review.showModal();
}

/* =========================================
   SUBMIT ORDER
   PAYMENT AND DISCOUNT SELECTION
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

    /* PREPARE NOTIFICATION SOUND */

    prepareOrderSound();

    /* CREATE REQUEST ONLY ONCE */

    const retrying = !!pending;
    if (!pending) {
        if (!menuFresh || cartInvalid()) { notice("Stock changed. Reload menu and adjust cart.",true); return; }
        let checkout;

        try {

            checkout = readCheckout();

            $('checkout-error').textContent = '';

        } catch (e) {

            $('checkout-error').textContent =
                e.message;

            notice(e.message, true);

            return;
        }

        pending = {

            request_id: newId(),

            source: 'kiosk',

            checkout,

            items: [...cart].map(
                ([item_code, qty]) => ({
                    item_code,
                    qty
                })
            )
        };
    }

    /* CLOSE REVIEW WINDOW */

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

        /* SUBMIT TO BACKEND */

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

        /* ORDER ACCEPTED */

        const checkout = pending.checkout;

        pending = null;

        cart.clear();

        completed = true;

        $('receipt').textContent =
            order.order_no;

        $('receipt-hint').hidden = false;

        $('success-number').textContent =
            order.order_no;

        /* USE AUTHORITATIVE BACKEND TOTAL */

        $('success-total').textContent =
            peso(order.total);

        /* SHOW PAYMENT AND DISCOUNT SELECTION */

        $('success-checkout').textContent =
            checkoutSummary(checkout);

        resetCheckout();

        notice(
            `Order ${order.order_no} accepted. ` +
            `Total ${peso(order.total)}. ` +
            'Proceed to cashier.'
        );

        /* DISPLAY SUCCESS WINDOW */

        success.showModal();

        /* PLAY CONFIRMATION SOUND */

        void playOrderSound();

    } catch (e) {
        if (!retrying && isStockRejection(e)) {
            pending = null; menuFresh = false;
            notice(e.message + " — reload menu and reduce the cart quantity.", true);
        } else notice(

            completed

                ? 'Order accepted. Ask staff to verify your order number. Do not submit again.'

                : e.message +
                  ' — Retry the same order to avoid duplicates. Ask staff to verify before reloading.',

            true
        );

    } finally {

        busy = false;

        renderCart();
        updateControls();
    }
}

/* =========================================
   EVENT LISTENERS
========================================= */

/* RELOAD MENU */

$('reload-menu').addEventListener(
    'click',
    load
);

/* CLEAR SHOPPING CART */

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

/* OPEN REVIEW WINDOW */

$('submit').addEventListener(
    'click',

    () =>
        pending
            ? submitOrder()
            : openReview()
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

/* PREVENT ACCIDENTAL SUCCESS WINDOW CLOSING */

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

        $('success-checkout').textContent = '';

        /* RESET PAYMENT AND DISCOUNT */

        resetCheckout();

        renderCart();
        updateControls();

        notice(
            'Ready for your next order.'
        );
        void load();

        $('menu-section').scrollIntoView();

        $('reload-menu').focus({
            preventScroll: true
        });
    }
);

/* =========================================
   PREVENT ACCIDENTAL LOSS OF ORDER
========================================= */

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

try {

    initCheckout();

    renderCart();

    updateControls();

    void load();

} catch (e) {

    notice(
        'Kiosk initialization failed: ' +
        e.message,
        true
    );

    console.error(e);
}

// Reuse the same authoritative menu; don't interrupt a modal or uncertain request.
setInterval(async()=>{
 if(locked() || stockPolling || document.querySelector('dialog[open]') || document.hidden) return;
 stockPolling=true;
 try {
   const r=await api('/menu');
   if(locked() || document.querySelector('dialog[open]')) return;
   if(!Array.isArray(r.data)) throw Error('Invalid menu response');
   const next=[...r.data,...products.filter(p=>cart.has(p.item_code)&&!r.data.some(n=>n.item_code===p.item_code)).map(p=>({...p,available_qty:0,in_stock:false}))];
   const changed=JSON.stringify(next)!==JSON.stringify(products)||!menuFresh;
   products=next; menuFresh=true;
   setCheckoutMode(r.online_demo===true); setDiscountMode(r.discount_demo===true);
   if(changed){renderMenu();renderCart();updateControls();if(cartInvalid())notice('Stock changed. Reduce unavailable quantities before ordering.',true);}
 } catch(e){if(!locked()){menuFresh=false;renderCart();updateControls();notice('Menu refresh failed. Reload menu before ordering.',true);}}
 finally {stockPolling=false;}
},15000);
/* =========================================
   MENU SEARCH — PRESENTATION ONLY
========================================= */
(() => {
    const form = $('kiosk-menu-search');
    const input = $('kiosk-search-input');
    const submit = $('kiosk-search-submit');
    const clear = $('kiosk-search-clear');
    const message = $('kiosk-search-message');
    if (!form || !input || !submit || !clear || !message || !menu) return;

    const normalize = value => norm(value).replace(/-/g, ' ');

    function filterMenu() {
        const query = normalize(input.value).trim();
        const words = query.split(/\s+/).filter(Boolean);
        const sections = menu.querySelectorAll('.menu-group');
        let found = 0;

        for (const section of sections) {
            let visible = 0;
            for (const card of section.querySelectorAll('.product')) {
                const title = card.querySelector('strong')?.textContent || '';
                const control = card.querySelector('[data-codes], [data-add-code]');
                const codes = (control?.dataset.codes ||
                               control?.dataset.addCode || '').split(',');
                const names = products
                    .filter(p => codes.includes(p.item_code))
                    .map(p => title + ' ' + p.item_name + ' ' +
                              p.item_group + ' ' + p.item_code);
                const matches = !words.length ||
                    [title, ...names].some(name =>
                        words.every(word => normalize(name).includes(word))
                    );
                card.hidden = !matches;
                if (matches) visible++;
            }
            section.hidden = !!query && visible === 0;
            found += visible;
        }

        message.hidden = !query || !sections.length || found > 0;
        message.textContent = message.hidden ? '' : 'No matching menu items.';
        clear.disabled = !input.value;
    }

    function resetSearch() {
        input.value = '';
        filterMenu();
    }

    input.addEventListener('input', filterMenu);
    form.addEventListener('submit', event => {
        event.preventDefault();
        filterMenu();
        $('menu-section')?.scrollIntoView({ block: 'start' });
    });

    clear.addEventListener('click', () => {
        resetSearch();
        input.focus({ preventScroll: true });
    });

    // Reapply the filter after the existing menu reload or stock refresh.
    new MutationObserver(filterMenu).observe(menu, { childList: true });

    $('new-order')?.addEventListener('click', resetSearch);
    document.addEventListener('click', event => {
        const link = event.target.closest?.('a[href^="#"]');
        if (!link) return;
        const target = link.getAttribute('href');
        if (link.closest('#featured-items') ||
            ['#menu-section', '#main-dishes', '#drinks', '#desserts'].includes(target)) {
            resetSearch();
        }
    }, true);

    input.disabled = false;
    submit.disabled = false;
    filterMenu();
})();
