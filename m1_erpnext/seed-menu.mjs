// Optional one-time menu entry helper. Run only against Member 1's DEMO ERPNext.
// Uses an Administrator token temporarily from environment variables, never from source code.
import fs from 'node:fs';
const rows=JSON.parse(fs.readFileSync(new URL('./menu.json',import.meta.url),'utf8'));
const {ERP_URL,ERP_ADMIN_KEY,ERP_ADMIN_SECRET}=process.env;
if(!ERP_URL||!ERP_ADMIN_KEY||!ERP_ADMIN_SECRET)throw Error('Set ERP_URL, ERP_ADMIN_KEY and ERP_ADMIN_SECRET first');
const enc=encodeURIComponent,priceList='Tokyo Bytes Selling';
async function request(url,method='GET',data){const r=await fetch(ERP_URL.replace(/\/$/,'')+url,{method,headers:{Authorization:`token ${ERP_ADMIN_KEY}:${ERP_ADMIN_SECRET}`,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(15000)});if(r.status===404&&method==='GET')return null;if(!r.ok)throw Error(method+' '+url+' '+r.status+' '+(await r.text()).slice(0,600));return (await r.json()).data;}
async function createIfMissing(type,name,data){const existing=await request('/api/resource/'+enc(type)+'/'+enc(name));if(existing){console.log('Exists:',type,name);return existing;}const result=await request('/api/resource/'+enc(type),'POST',data);console.log('Created:',type,name);return result;}
for(const group of ['Main Dishes','Drinks','Desserts'])await createIfMissing('Item Group',group,{item_group_name:group,parent_item_group:'All Item Groups',is_group:0});
await createIfMissing('Price List',priceList,{price_list_name:priceList,currency:'PHP',selling:1,buying:0,enabled:1});
for(const i of rows){await createIfMissing('Item',i.item_code,{item_code:i.item_code,item_name:i.item_name,item_group:i.item_group,stock_uom:'Nos',is_stock_item:0,is_sales_item:1,disabled:0});const q=new URLSearchParams({fields:JSON.stringify(['name','price_list_rate']),filters:JSON.stringify([['item_code','=',i.item_code],['price_list','=',priceList]]),limit_page_length:'100'});const existing=await request('/api/resource/Item%20Price?'+q);if(existing.length){if(existing.length!==1||Number(existing[0].price_list_rate)!==i.price)throw Error('Existing price differs or is duplicated: '+i.item_code+'; inspect manually.');console.log('Price exists:',i.item_code);}else{await request('/api/resource/Item%20Price','POST',{item_code:i.item_code,price_list:priceList,price_list_rate:i.price,uom:'Nos'});console.log('Price created:',i.item_code);}}
console.log('Menu seeded. Verify all 20 records in ERPNext.');
