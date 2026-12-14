import {api,$,el,notice,poll} from '../shared/api.js';
async function refresh(){const {data}=await api('/display/orders');for(const col of ['PAYMENT','PREPARING','READY']){$(col).replaceChildren();for(const o of data.filter(x=>x.column===col))$(col).append(el('div',o.order_no,'tvnum'));}notice('Live • '+new Date().toLocaleTimeString());}
poll(refresh,3000);
