import {api,$,el,button,peso,notice,keyForm} from '../shared/api.js';
import {makeCart} from '../shared/cart.js';
let key='',selected=null,busy=false;
async function list(){const rows=(await api('/orders',{key})).data;const out=$('orders');out.replaceChildren();for(const o of rows){const b=button(`${o.order_no} • ${o.payment_status} • ${o.fulfillment_status}`,()=>find(o.order_no));out.append(b,document.createTextNode(' '));}if(!rows.length)out.append(el('p','No active orders.'));}
async function find(no){try{selected=(await api('/orders/'+encodeURIComponent(no.trim().toUpperCase()),{key})).data;$('order-no').value=selected.order_no;render();notice('Loaded '+selected.order_no);}catch(e){selected=null;render();notice(e.message,true);}}
function render(){const out=$('details');out.replaceChildren();if(!selected)return;const o=selected;out.append(el('h3',o.order_no),el('p',`${o.payment_status} / ${o.fulfillment_status}`));for(const i of o.items)out.append(el('p',`${i.item_name} × ${i.qty} — ${peso(i.subtotal)}`));out.append(el('strong','Total: '+peso(o.total)));const actions=el('div',undefined,'actions');
 if(o.payment_status==='PENDING'){const cash=el('input');cash.type='number';cash.min=String(o.total);cash.step='0.01';cash.value=String(o.payment_attempt?o.amount_received:o.total);if(o.payment_attempt){cash.readOnly=true;out.append(el('p','Payment attempt pending. Retry with the original cash amount; do not collect again.'));}cash.setAttribute('aria-label','Cash received');
 const changePreview = el(
    'p',
    '',
    'payment-preview'
);

function updateChange() {
    const received = Number(cash.value);

    if (!cash.value || !Number.isFinite(received)) {
        changePreview.textContent = 'Enter cash amount';
        return;
    }

    const change = received - o.total;

    if (change < 0) {
        changePreview.textContent =
            'Remaining balance: ' + peso(-change);
        changePreview.style.color = '#981D18';
    } else {
        changePreview.textContent =
            'Change: ' + peso(change);
        changePreview.style.color = '#287447';
    }
}

cash.addEventListener('input', updateChange);

out.append(changePreview);
updateChange();actions.append(cash,button('Record cash payment',()=>{if(!cash.value||!cash.checkValidity()){notice('Enter sufficient cash.',true);return;}if(confirm('Confirm cash received for '+o.order_no+'?'))act('payment',{amount_received:Number(cash.value)});}),button('Cancel unpaid order',()=>{if(confirm('Cancel '+o.order_no+'?'))act('cancel');}));if(o.payment_attempt)actions.lastChild.disabled=true;}
 if(o.payment_status==='PAID'){out.append(el('p','Cash: '+peso(o.amount_received)+' • Change: '+peso(o.change_amount)),el('small','ERP record: '+o.erp_record));if(o.fulfillment_status==='READY')actions.append(button('Complete / release',()=>act('complete')));}
 for(const b of actions.querySelectorAll('button'))b.disabled=b.disabled||busy;out.append(actions);}
async function act(action,data={}){if(busy||!selected)return;busy=true;render();try{selected=(await api('/orders/'+selected.order_no+'/'+action,{method:'PATCH',data,key})).data;await list();notice('Saved '+action+' for '+selected.order_no);}catch(e){const message=e.message;try{selected=(await api('/orders/'+selected.order_no,{key})).data;}catch{}notice(message+' — Verify current order before collecting any more cash.',true);}finally{busy=false;render();}}
keyForm('Cashier',async k=>{await api('/orders',{key:k});key=k;await list();makeCart({source:'cashier',key:()=>key,onOrder:o=>{ $('receipt').textContent=o.order_no;find(o.order_no);list().catch(e=>notice(e.message,true)); }});});
$('search').addEventListener('submit',e=>{e.preventDefault();if(!busy)find($('order-no').value);});$('refresh').addEventListener('click',()=>list().catch(e=>notice(e.message,true)));
