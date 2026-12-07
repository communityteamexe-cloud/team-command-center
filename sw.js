/* Team Command Center · Service Worker: ติดตั้งเป็นแอป + วิดเจ็ต Windows 11 */
const V='tcc-v1',WD='tcc-widget',DKEY='./widget/live.json',TAG='tcc-summary';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(V).then(c=>c.addAll(['./','./manifest.json','./icons/icon-192.png'])).catch(()=>{}))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
// หน้าเว็บ: ดึงจากเน็ตก่อน ถ้าออฟไลน์ใช้ของที่เก็บไว้ · ข้อมูลทีมไม่ถูกเก็บ (มาจาก Google API โดยตรง)
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 if(r.mode==='navigate')e.respondWith(fetch(r).then(x=>{const y=x.clone();caches.open(V).then(c=>c.put('./',y));return x}).catch(()=>caches.match('./')))});
async function wData(){const c=await caches.open(WD);const m=await c.match(DKEY);if(m)return m.text();const f=await fetch('./widget/data.json');return f.text()}
async function wUpdate(w){if(!self.widgets)return;const def=w?w.definition:(await self.widgets.getByTag(TAG)||{}).definition;if(!def)return;
 const tpl=await (await fetch(def.msAcTemplate||'./widget/template.json')).text();await self.widgets.updateByTag(def.tag||TAG,{template:tpl,data:await wData()})}
self.addEventListener('widgetinstall',e=>e.waitUntil(wUpdate(e.widget)));
self.addEventListener('widgetresume',e=>e.waitUntil(wUpdate(e.widget)));
self.addEventListener('widgetclick',e=>{if(e.action==='open')e.waitUntil((async()=>{const L=await self.clients.matchAll({type:'window'});if(L[0]&&L[0].focus)return L[0].focus();return self.clients.openWindow('./')})())});
self.addEventListener('message',e=>{const m=e.data||{};if(m.type==='widget-data')e.waitUntil((async()=>{const c=await caches.open(WD);await c.put(DKEY,new Response(JSON.stringify(m.data),{headers:{'Content-Type':'application/json'}}));await wUpdate().catch(()=>{})})())});
