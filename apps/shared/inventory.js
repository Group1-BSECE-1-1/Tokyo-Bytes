// The backend is authoritative; never invent local stock.
export function limit(item) {
 if (!item) return 0;
 if (item.available_qty === undefined) return 99; // inventory disabled / legacy API
 return Number.isFinite(item.available_qty) ? Math.max(0, Math.min(99, Math.floor(item.available_qty))) : 0;
}
export function stockLabel(item) {
 if (!item || item.available_qty === undefined) return 'Stock tracking unavailable';
 if (limit(item) === 0) return 'Sold out';
 return item.low_stock ? `Only ${item.available_qty} left` : 'In stock';
}
export function stockClass(item) { return 'stock-label '+(limit(item)===0?'stock-out':item?.low_stock?'stock-low':'stock-ok'); }
export function isStockRejection(e) { return e?.status === 409 && /^Insufficient stock:/.test(e.message); }
