
/* =========================================
   TOKYO BYTES
   PAYMENT AND DISCOUNT SYSTEM
========================================= */

const byId = id =>
    document.getElementById(id);

const providers = new Set([
    'GCash',
    'Maya',
    'GoTyme Bank',
    'BDO',
    'BPI',
    'Metrobank',
    'UnionBank',
    'LANDBANK',
    'QR Ph'
]);

const discountTypes = new Set([
    'none',
    'senior',
    'pwd'
]);

let onlineEnabled = false;
let discountEnabled = false;
let currentSubtotal = 0;

const money = new Intl.NumberFormat(
    'en-PH',
    {
        style: 'currency',
        currency: 'PHP'
    }
);

/* =========================================
   PAYMENT SELECTION
========================================= */

function syncPayment() {

    byId('online-options').hidden =
        !byId('online-method').checked;

    byId('checkout-error').textContent = '';
}

export function setCheckoutMode(enabled) {

    onlineEnabled = enabled === true;

    byId('online-method').disabled =
        !onlineEnabled;

    if (!onlineEnabled) {

        document.querySelector(
            '[name="payment-method"][value="cash"]'
        ).checked = true;

        byId('payment-provider').value = '';
    }

    byId('checkout-mode').textContent =

        onlineEnabled

            ? 'Cash and simulated online payments available.'

            : 'Cash only. Online payment unavailable.';

    syncPayment();
}

/* =========================================
   DISCOUNT AVAILABILITY
========================================= */

export function setDiscountMode(enabled) {

    discountEnabled = enabled === true;

    byId('discount-type').disabled =
        !discountEnabled;

    if (!discountEnabled) {

        byId('discount-type').value = 'none';

        byId('discount-eligible').checked = false;
    }

    byId('discount-mode').textContent =

        discountEnabled

            ? '20% demonstration discounts available.'

            : 'Discount demonstration unavailable.';

    syncDiscount();
}

/* =========================================
   UPDATE DISCOUNT DISPLAY
========================================= */

function syncDiscount() {

    const type =
        byId('discount-type').value;

    const requested =
        discountEnabled &&
        type !== 'none';

    byId('discount-options').hidden =
        !requested;

    byId('discount-breakdown').hidden =
        !requested;

    if (!requested) {

        byId('discount-eligible').checked =
            false;
    }

    updateDiscountPreview(currentSubtotal);

    byId('checkout-error').textContent = '';
}

/* =========================================
   CALCULATE ESTIMATED DISCOUNT
========================================= */

export function updateDiscountPreview(subtotal) {

    currentSubtotal =
        Number.isFinite(Number(subtotal))

            ? Math.max(0, Number(subtotal))

            : 0;

    const subtotalCents =
        Math.round(currentSubtotal * 100);

    const type =
        byId('discount-type').value;

    const eligible =
        byId('discount-eligible').checked;

    const applies =
        discountEnabled &&
        eligible &&
        type !== 'none' &&
        discountTypes.has(type);

    const discountCents = applies

        ? Math.round(subtotalCents * 0.20)

        : 0;

    const totalCents =
        subtotalCents - discountCents;

    byId('discount-subtotal').textContent =
        money.format(subtotalCents / 100);

    byId('discount-amount').textContent =
        '−' + money.format(discountCents / 100);

    byId('discount-final-total').textContent =
        money.format(totalCents / 100);

    byId('review-total').textContent =
        money.format(totalCents / 100);
}

/* =========================================
   VALIDATE DISCOUNT SELECTION
========================================= */

function readDiscount() {

    const type =
        byId('discount-type').value;

    if (!discountTypes.has(type)) {

        throw Error('Invalid discount type.');
    }

    if (type === 'none') {

        return {
            discount_type: 'none'
        };
    }

    if (!discountEnabled) {

        throw Error(
            'Discount demonstration unavailable.'
        );
    }

    if (!byId('discount-eligible').checked) {

        throw Error(
            'Confirm that all items are for the eligible customer.'
        );
    }

    return {

        discount_type: type,

        discount_eligible: true
    };
}

/* =========================================
   READ COMPLETE CHECKOUT INFORMATION
========================================= */

export function readCheckout() {

    const discount = readDiscount();

    /* CASH PAYMENT */

    if (!byId('online-method').checked) {

        return {

            payment_method: 'cash',

            ...discount
        };
    }

    /* ONLINE PAYMENT */

    if (!onlineEnabled) {

        throw Error(
            'Online payment unavailable.'
        );
    }

    const provider =
        byId('payment-provider').value;

    if (!providers.has(provider)) {

        throw Error(
            'Please select your payment provider.'
        );
    }

    return {

        payment_method: 'online_demo',

        payment_provider: provider,

        ...discount
    };
}

/* =========================================
   RESET CHECKOUT
========================================= */

export function resetCheckout() {

    document.querySelector(
        '[name="payment-method"][value="cash"]'
    ).checked = true;

    byId('payment-provider').value = '';

    byId('discount-type').value = 'none';

    byId('discount-eligible').checked = false;

    currentSubtotal = 0;

    syncPayment();

    syncDiscount();
}

/* =========================================
   ORDER CONFIRMATION MESSAGE
========================================= */

export function checkoutSummary(checkout) {

    let message =

        checkout?.payment_method === 'online_demo'

            ? 'Payment selected: ' +
              checkout.payment_provider +
              ' (DEMO ONLY). No money transferred.'

            : 'Payment selected: Cash.';

    if (checkout?.discount_type === 'senior') {

        message +=
            ' Senior Citizen discount requested.';
    }

    if (checkout?.discount_type === 'pwd') {

        message +=
            ' PWD discount requested.';
    }

    if (
        checkout?.discount_type &&
        checkout.discount_type !== 'none'
    ) {

        message +=
            ' Present your sample ID for verification.';
    }

    return message +
        ' Proceed to the cashier.';
}

/* =========================================
   INITIALIZE CHECKOUT
========================================= */

export function initCheckout() {

    /* PAYMENT EVENT LISTENERS */

    for (
        const input of document.querySelectorAll(
            '[name="payment-method"]'
        )
    ) {

        input.addEventListener(
            'change',
            syncPayment
        );
    }

    byId('payment-provider').addEventListener(
        'change',
        syncPayment
    );

    /* DISCOUNT EVENT LISTENERS */

    byId('discount-type').addEventListener(

        'change',

        () => {

            byId('discount-eligible').checked =
                false;

            syncDiscount();
        }
    );

    byId('discount-eligible').addEventListener(
        'change',
        syncDiscount
    );

    /* DEFAULT CONFIGURATION */

    setCheckoutMode(false);

    setDiscountMode(false);
}
