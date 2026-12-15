
import {
    api,
    $,
    el,
    notice,
    poll
} from '../shared/api.js';

// Retrieve and display current orders
async function refresh() {

    const { data } = await api('/display/orders');

    // Available order status columns
    const columns = [
        'PAYMENT',
        'PREPARING',
        'READY'
    ];

    for (const col of columns) {

        // Locate the correct HTML column
        const container = $(col);

        // Filter orders according to status
        const orders = data.filter(
            order => order.column === col
        );

        // Clear previously displayed orders
        container.replaceChildren();

        // Update the order counter
        const count = $(col.toLowerCase() + '-count');

        count.textContent =
            orders.length +
            (orders.length === 1 ? ' order' : ' orders');

        // Display a message when the column is empty
        if (orders.length === 0) {

            container.append(
                el('p', 'No orders', 'empty')
            );

        } else {

            // Display each public order number
            for (const order of orders) {

                container.append(
                    el(
                        'div',
                        order.order_no,
                        'tvnum'
                    )
                );

            }

        }

    }

    // Display the latest successful update time
    notice(
        'Live | Last updated: ' +
        new Date().toLocaleTimeString()
    );

}

// Automatically refresh every three seconds
poll(refresh, 3000);
