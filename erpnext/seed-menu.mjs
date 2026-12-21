// Optional, additive ERPNext menu setup. No data changes unless --apply is supplied.
// Never changes existing Item stock flags, prices or stock quantities.
import fs from 'node:fs';
import { createERPClient } from '../database/erp-rest.mjs';
const rows = JSON.parse(fs.readFileSync(new URL('./menu.json', import.meta.url), 'utf8'));
const priceList = 'Tokyo Bytes Selling';
const groups = ['Main Dishes', 'Drinks', 'Desserts'];

export async function planMenu(erp, products = rows) {
  if (!Array.isArray(products) || new Set(products.map(i => i.item_code)).size !== products.length ||
      products.some(i => !i.item_code || !i.item_name || !groups.includes(i.item_group) ||
        !Number.isFinite(i.price) || i.price <= 0)) throw Error('Invalid or duplicate menu records.');
  const plan = [], conflicts = [];
  if (!await erp.get('UOM', 'Nos')) conflicts.push('Create/enable stock UOM Nos first.');
  if (!await erp.get('Item Group', 'All Item Groups')) conflicts.push('Missing root Item Group.');
  for (const group of groups) {
    const actual = await erp.get('Item Group', group);
    if (!actual) plan.push({ type: 'Item Group', name: group, row: { item_group_name: group, parent_item_group: 'All Item Groups', is_group: 0 } });
  }
  const list = await erp.get('Price List', priceList);
  if (!list) plan.push({ type: 'Price List', name: priceList, row: { price_list_name: priceList, currency: 'PHP', selling: 1, buying: 0, enabled: 1 } });
  else if (list.currency !== 'PHP' || Number(list.selling) !== 1 || Number(list.enabled) !== 1)
    conflicts.push(priceList + ': must be enabled, selling and PHP.');
  const prices = [];
  for (const i of products) {
    const item = await erp.get('Item', i.item_code);
    if (!item) plan.push({ type: 'Item', name: i.item_code, row: {
      item_code: i.item_code, item_name: i.item_name, item_group: i.item_group,
      stock_uom: 'Nos', is_stock_item: 1, is_sales_item: 1, disabled: 0
    }});
    else if (Number(item.is_stock_item) !== 1 || Number(item.is_sales_item) !== 1 ||
        Number(item.disabled || 0) !== 0 || item.stock_uom !== 'Nos' || item.item_group !== i.item_group)
      conflicts.push(i.item_code + ': existing item is not a matching enabled stock/sales item; review manually.');
    if (list) {
      const existing = await erp.list('Item Price', [['item_code','=',i.item_code],['price_list','=',priceList]], ['name','price_list_rate','uom']);
      if (existing.length) {
        if (existing.length !== 1 || Number(existing[0].price_list_rate) !== i.price ||
            (existing[0].uom && existing[0].uom !== 'Nos'))
          conflicts.push(i.item_code + ': existing price differs or is duplicated; review manually.');
        continue;
      }
    }
    prices.push({ type: 'Item Price', name: i.item_code,
      row: { item_code: i.item_code, price_list: priceList, price_list_rate: i.price, uom: 'Nos' } });
  }
  return { plan: [...plan,...prices], conflicts };
}

export async function seedMenu(erp, apply = false) {
  const {plan, conflicts} = await planMenu(erp);
  for (const c of conflicts) console.log('REVIEW ' + c);
  for (const p of plan) console.log((apply ? 'PLANNED ' : 'WOULD CREATE ') + p.type + ': ' + p.name);
  if (conflicts.length) throw Error('Menu conflicts found. No changes made.');
  if (!apply) { console.log('Read-only plan. Use --apply only after reviewing it.'); return; }
  for (const p of plan) await erp.create(p.type, p.row);
  console.log('Menu setup complete. Verify menu and enter approved opening stock in ERPNext; no stock quantities were posted.');
}
import { pathToFileURL } from 'node:url';
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    if (args.some(a => a !== '--apply')) throw Error('Usage: node erpnext/seed-menu.mjs [--apply]');
    await seedMenu(createERPClient(), args.includes('--apply'));
  } catch (error) {
    console.error('Menu setup stopped: ' + error.message);
    process.exitCode = 1;
  }
}
