// Tokyo Bytes: stock balances, local reservations and recoverable ERP material issues.
// No network calls in mock mode. All writes are serialized by server.js.
const enc = encodeURIComponent;
const orderField = 'custom_tokyo_bytes_order_no';
const stockResource = '/api/resource/Stock%20Entry';

export function openingMockStock(products) {
    return Object.fromEntries(products.map(({item_code, item_group}) => [
        item_code,
        item_code === 'D002' ? 40 :
        item_code === 'M004' || item_group === 'Drinks' ? 30 :
        item_code.startsWith('DS003-') ? 15 : 20
    ]));
}

export async function readPhysicalStock({list, warehouse, products}) {
    if (!warehouse) throw Error('ERP warehouse is not configured');
    if (!products.length) return new Map();
    const codes = [...new Set(products.map(p => p.item_code))];
    const bins = await list('Bin', ['item_code','warehouse','actual_qty'], [
        ['warehouse','=',warehouse], ['item_code','in',codes]
    ]);
    const result = new Map(codes.map(code => [code, 0]));
    const seen = new Set();
    for (const row of bins) {
        const qty = Number(row.actual_qty);
        if (row.actual_qty == null || !Number.isFinite(qty) ||
            row.warehouse !== warehouse || !result.has(row.item_code) || seen.has(row.item_code)) {
            throw Error('Invalid or duplicate Bin balance for ' + row.item_code);
        }
        seen.add(row.item_code);
        result.set(row.item_code, qty);
    }
    return result;
}

export function inventoryView({products, physical, orders, excludeOrder, lowStockThreshold=5}) {
    const reserved = new Map();
    for (const order of orders) {
        if (order.order_no === excludeOrder || !['RESERVED','DEDUCTION_PENDING'].includes(order.inventory_status)) continue;
        for (const item of order.items) {
            reserved.set(item.item_code, (reserved.get(item.item_code) || 0) + item.qty);
        }
    }
    return products.map(product => {
        const physical_qty = physical.get(product.item_code) ?? 0;
        const reserved_qty = reserved.get(product.item_code) || 0;
        const available_qty = Math.max(0, Math.floor(physical_qty - reserved_qty));
        return {...product, physical_qty, reserved_qty, available_qty,
            in_stock: available_qty > 0,
            low_stock: available_qty > 0 && available_qty <= lowStockThreshold,
            physical_low_stock: physical_qty > 0 && physical_qty <= lowStockThreshold};
    });
}

export function deductMockStock(next, order) {
    for (const {item_code, qty} of order.items) {
        const available = next.mock_stock[item_code];
        if (!Number.isSafeInteger(available) || available < qty) throw Error('Mock stock inconsistent: ' + item_code);
    }
    for (const {item_code, qty} of order.items) next.mock_stock[item_code] -= qty;
    return 'MOCK-STOCK-' + order.order_no;
}

// Every retry first searches the unique order reference. A cancelled entry or
// mismatching payload requires staff reconciliation; never issue a second entry.
export async function issueERPStock({erp, list, order, company, warehouse,
    expenseAccount, costCenter, stockUom='Nos', ensureAvailable, fail}) {
    const remarks = `Tokyo Bytes ${order.order_no}; request ${order.request_id}`;
    const document = {
        stock_entry_type: 'Material Issue', purpose: 'Material Issue', company,
        from_warehouse: warehouse, [orderField]: order.order_no, remarks,
        items: order.items.map(i => ({item_code:i.item_code, s_warehouse:warehouse,
            qty:i.qty, uom:stockUom, stock_uom:stockUom, conversion_factor:1,
            expense_account:expenseAccount, cost_center:costCenter}))
    };
    const conflict = () => fail(409, 'Stock Entry conflicts with this order; ask ERPNext administrator to reconcile');
    function verify(d) {
        if (!d?.name || d[orderField] !== order.order_no || d.company !== company ||
            d.stock_entry_type !== 'Material Issue' || d.purpose !== 'Material Issue' || d.remarks !== remarks ||
            !Array.isArray(d.items) || d.items.length !== document.items.length ||
            ![0,1].includes(Number(d.docstatus))) conflict();
        const expected = new Map(document.items.map(i => [i.item_code, i]));
        for (const row of d.items) {
            const want = expected.get(row.item_code);
            if (!want || Number(row.qty) !== want.qty || row.s_warehouse !== warehouse || row.t_warehouse ||
                row.stock_uom !== stockUom || row.uom !== stockUom || Number(row.conversion_factor) !== 1 ||
                row.expense_account !== expenseAccount || row.cost_center !== costCenter) conflict();
            expected.delete(row.item_code);
        }
        if (expected.size) conflict();
        return d;
    }
    async function lookup() {
        const rows = await list('Stock Entry', ['name'], [[orderField,'=',order.order_no]]);
        if (rows.length > 1) conflict();
        if (!rows.length) return null;
        return verify((await erp(stockResource + '/' + enc(rows[0].name))).data);
    }
    let existing = await lookup();
    if (!existing) {
        await ensureAvailable();
        try {
            existing = verify((await erp(stockResource, 'POST', document)).data);
        } catch (error) {
            existing = await lookup();
            if (!existing) throw error;
        }
    }
    if (Number(existing.docstatus) === 0) {
        await ensureAvailable();
        try {
            await erp('/api/method/frappe.client.submit', 'POST', {doc:existing});
        } catch (error) {
            const recovered = await lookup();
            if (!recovered || Number(recovered.docstatus) !== 1) throw error;
        }
    }
    const confirmed = await lookup();
    if (!confirmed || Number(confirmed.docstatus) !== 1) fail(503, 'Stock Entry not confirmed; retry Start Preparing');
    return confirmed.name;
}
