
import {
    api,
    $,
    el,
    button,
    notice,
    keyForm,
    poll
} from '../shared/api.js';

let key = '';
let busy = false;

// Retrieve and display paid kitchen orders
async function refresh() {

    if (busy) return;

    const rows = (await api('/kitchen/orders', { key })).data;

    if (busy) return;

    const out = $('queue');

    out.replaceChildren();

    // Sort orders from oldest to newest
    rows.sort((a, b) =>
        a.created_at.localeCompare(b.created_at)
    );

    for (const o of rows) {

        // Create a card with a status-specific CSS class
        const card = el(
            'article',
            undefined,
            'ticket ' + o.fulfillment_status.toLowerCase()
        );

        // Calculate elapsed time since order creation
        const elapsedMinutes = Math.max(
            0,
            Math.floor(
                (Date.now() -
                    new Date(o.created_at).getTime()) / 60000
            )
        );

        const elapsedText = el(
            'p',
            'Ordered ' + elapsedMinutes + ' min ago',
            'order-age'
        );

        // Display order information
        card.append(
            el('h2', o.order_no),
            el('p', o.fulfillment_status),
            el('small', new Date(o.created_at).toLocaleString()),
            elapsedText
        );

        // Display ordered items and quantities
        for (const i of o.items) {

            card.append(
                el('p', i.qty + ' × ' + i.item_name)
            );

        }

        // Button for newly received paid orders
        if (o.fulfillment_status === 'RECEIVED') {

            card.append(
                button(
                    'Start preparing',
                    () => act(o.order_no, 'preparing')
                )
            );

        }

        // Button for orders currently being prepared
        if (o.fulfillment_status === 'PREPARING') {

            card.append(
                button(
                    'Mark ready',
                    () => act(o.order_no, 'ready')
                )
            );

        }

        // Message for completed food preparation
        if (o.fulfillment_status === 'READY') {

            card.append(
                el('p', 'Awaiting customer pickup', 'ready-message')
            );

        }

        out.append(card);

    }

    // Display a message when the kitchen queue is empty
    if (!rows.length) {

        out.append(
            el('p', 'No paid orders. Waiting for new orders.')
        );

    }

    // Display the latest refresh time
    notice(
        'Live | Last updated: ' +
        new Date().toLocaleTimeString()
    );

}

// Update the order's preparation status
async function act(no, action) {

    if (busy) return;

    busy = true;

    // Prevent multiple clicks during an API request
    for (const b of $('queue').querySelectorAll('button')) {

        b.disabled = true;

    }

    try {

        await api('/orders/' + no + '/' + action, {
            method: 'PATCH',
            data: {},
            key
        });

    } catch (e) {

        notice(e.message, true);

        busy = false;

        for (const b of $('queue').querySelectorAll('button')) {

            b.disabled = false;

        }

        return;

    }

    busy = false;

    try {

        await refresh();

    } catch (e) {

        notice(e.message, true);

        for (const b of $('queue').querySelectorAll('button')) {

            b.disabled = false;

        }

    }

}

// Authenticate kitchen staff
keyForm('Kitchen', async k => {

    await api('/kitchen/orders', { key: k });

    key = k;

    // Automatically refresh every three seconds
    poll(refresh, 3000);

});
