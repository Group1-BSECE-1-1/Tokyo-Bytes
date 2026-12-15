import {makeCart} from '../shared/cart.js';
import {$} from '../shared/api.js';
makeCart({source:'kiosk',onOrder:o=>{$('receipt').textContent=o.order_no;}});
