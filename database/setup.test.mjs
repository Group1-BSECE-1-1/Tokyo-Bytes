import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schema, inspectSchema, createMissingSchema } from './schema-tools.mjs';
import { planMenu } from '../erpnext/seed-menu.mjs';

function fakeERP(initial = {}) {
  const data = new Map(Object.entries(initial));
  let writes = 0;
  const key = (type,name) => type + '/' + name;
  return {
    get: async (type,name) => structuredClone(data.get(key(type,name)) ?? null),
    list: async (type, filters) => [...data].filter(([k,v]) => k.startsWith(type+'/') &&
      filters.every(([field,op,val]) => op === '=' && v[field] === val)).map(([,v]) => structuredClone(v)),
    create: async (type,row) => {
      const name = type === 'Custom Field' ? row.dt+'-'+row.fieldname : row.name;
      assert.ok(name);
      assert.ok(!data.has(key(type,name)));
      data.set(key(type,name),structuredClone(row));
      writes++;
    },
    writes: () => writes
  };
}
test('schema plan is read-only; explicit creation provisions missing records with ERP demo fields and verifies repeat run', async () => {
  const erp = fakeERP({'Module Def/Custom': {name:'Custom'}});
  const result = await inspectSchema(erp);
  assert.equal(result.missing.length,3);
  assert.equal(erp.writes(),0);
  await createMissingSchema(erp,result);
  const after = await inspectSchema(erp);
  assert.deepEqual(after,{missing:[],conflicts:[]});
  const order = await erp.get('DocType','Tokyo Bytes Order Record');
  assert.ok(order.fields.find(f=>f.fieldname==='payment_method').options.includes('Online Demo'));
  assert.ok(order.fields.find(f=>f.fieldname==='discount_verified'));
  await createMissingSchema(erp,after);
  assert.equal(erp.writes(),3);
});
test('existing incomplete schema is reported, and creation refuses to write anything', async () => {
  const order = structuredClone(schema.doctypes[0]);
  order.fields = order.fields.filter(f=>f.fieldname!=='demo_transaction');
  const erp = fakeERP({'DocType/Tokyo Bytes Order Record':order});
  const result = await inspectSchema(erp);
  assert.ok(result.conflicts.some(s=>s.includes('demo_transaction')));
  await assert.rejects(createMissingSchema(erp,result),/manual review/);
  assert.equal(erp.writes(),0);
});
const prerequisites = {'UOM/Nos':{name:'Nos'}, 'Item Group/All Item Groups':{name:'All Item Groups'}};
const menu = [{item_code:'EXAMPLE',item_name:'Test item',item_group:'Main Dishes',price:100}];
test('new item plan uses stock-enabled Item and a selling price; no stock transactions or writes', async () => {
  const erp = fakeERP(prerequisites);
  const result = await planMenu(erp,menu);
  assert.deepEqual(result.conflicts,[]);
  const item = result.plan.find(p=>p.type==='Item');
  assert.equal(item.row.is_stock_item,1);
  assert.equal(item.row.is_sales_item,1);
  assert.equal(result.plan.find(p=>p.type==='Item Price').row.price_list_rate,100);
  assert.ok(!result.plan.some(p=>p.type==='Stock Entry'));
  assert.equal(erp.writes(),0);
});
test('existing incompatible item or price is flagged without editing it', async () => {
  const erp = fakeERP({...prerequisites,
    'Price List/Tokyo Bytes Selling':{currency:'PHP',selling:1,enabled:1},
    'Item/EXAMPLE':{is_stock_item:0,is_sales_item:1,stock_uom:'Nos',item_group:'Main Dishes'},
    'Item Price/PRICE':{item_code:'EXAMPLE',price_list:'Tokyo Bytes Selling',price_list_rate:90,uom:'Nos'}});
  const result=await planMenu(erp,menu);
  assert.equal(result.conflicts.length,2);
  assert.equal(erp.writes(),0);
});
test('matching existing item and price do not get recreated', async () => {
  const erp = fakeERP({...prerequisites,
    'Price List/Tokyo Bytes Selling':{currency:'PHP',selling:1,enabled:1},
    'Item/EXAMPLE':{is_stock_item:1,is_sales_item:1,stock_uom:'Nos',item_group:'Main Dishes'},
    'Item Price/PRICE':{item_code:'EXAMPLE',price_list:'Tokyo Bytes Selling',price_list_rate:100,uom:'Nos'}});
  const result=await planMenu(erp,menu);
  assert.equal(result.conflicts.length,0);
  assert.ok(!result.plan.some(p=>['Item','Item Price'].includes(p.type)));
});
