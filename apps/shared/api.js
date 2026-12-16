// Every browser request goes through Kong, never directly to ERPNext or port 3000.
export async function api(path, options={}){
 const {method='GET',data,key}=options;
 const headers={}; if(data!==undefined)headers['Content-Type']='application/json';if(key)headers['X-Staff-Key']=key;
 let response;try{response=await fetch(window.API_BASE+path,{method,headers,body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(65000)});}catch{throw Error('Cannot reach API. Check Wi-Fi, Kong, and config.js.');}
 let json;try{json=await response.json();}catch{throw Error('Invalid response from server: '+response.status);}
 if(!response.ok){const error=Error(json.error||json.message||'Request failed: '+response.status);error.status=response.status;throw error;}
 return json;
}
export const $=id=>document.getElementById(id);
export const peso=n=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(n);
// Use textContent rather than injecting strings into HTML, to keep API data safe.
export function el(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
export function button(text,fn){const b=el('button',text);b.addEventListener('click',fn);return b;}
export function notice(text,err=false){const n=$('notice');n.textContent=text;n.className=err?'notice error':'notice';}
export function keyForm(role,onLogin){const form=$('login');const input=$('key');form.addEventListener('submit',async e=>{e.preventDefault();const key=input.value.trim();try{await onLogin(key);input.value='';form.hidden=true;$('staff').hidden=false;notice(role+' session active');}catch(e){notice(e.message,true);}});$('logout').addEventListener('click',()=>location.reload());}
// Poll without overlapping requests; retain previous data if network drops.
export function poll(fn,ms=3000){let running=false;const tick=async()=>{if(running)return;running=true;try{await fn();}catch(e){notice(e.message,true);}finally{running=false;}};tick();return setInterval(tick,ms);}
