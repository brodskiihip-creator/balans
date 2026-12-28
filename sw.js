importScripts('./finance.js','./income.js','./analyst.js','./manager.js');
const PREFIX='balans-'+self.registration.scope+'-';
const CACHE=PREFIX+'v5.1';
const FILES=['./','./index.html','./style.css','./finance.js','./income.js','./analyst.js','./manager.js','./manager-view.js','./views.js','./analyst-view.js','./app.js','./push.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./assets/overview.webp','./assets/manrope.woff2'];
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  // A new release may reach CDN nodes at different times. Fetch the new
  // revision and cache it at the stable URLs used by installed shortcuts.
  await Promise.all(FILES.map(async file=>{
   const url=new URL(file,self.registration.scope);
   const request=new URL(url);
   request.searchParams.set('v','5.1');
   const response=await fetch(request,{cache:'reload'});
   if(!response.ok)throw Error('Missing asset: '+file);
   if(file==='./app.js'&&!(await response.clone().text()).includes("APP_VERSION='5.1'"))throw Error('Stale application');
   await cache.put(url,response);
  }));
  await self.skipWaiting();
 })());
});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;e.respondWith(caches.open(CACHE).then(async c=>{if(e.request.mode==='navigate'){return (await c.match('./index.html'))||fetch(e.request)}return (await c.match(e.request))||fetch(e.request)}))});

function readPushState() {
  return new Promise(resolve=>{
    let db;
    const done = value => {clearTimeout(timer);db?.close();resolve(value)};
    const timer=setTimeout(()=>done(null),2500);
    const req=indexedDB.open('balans-phone-v2',1);
    req.onupgradeneeded=()=>req.transaction.abort(); // Never create/modify the finance database here.
    req.onerror=req.onblocked=()=>done(null);
    req.onsuccess=()=>{
      db=req.result;
      try {
        const get=db.transaction('state').objectStore('state').get('main');
        get.onsuccess=()=>done(get.result);
        get.onerror=()=>done(null);
      } catch {done(null);}
    };
  });
}
async function showEveningNotice() {
  let body='Откройте «Баланс», чтобы подвести итоги дня.';
  try {
    const state=await readPushState();
    const result=state&&BalansManager.summary(state,Finance.day());
    if (Number.isSafeInteger(result?.savings)) {
      const amount=new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',maximumFractionDigits:2});
      body=result.overspend?'Перерасход '+amount.format(result.overspend/100)+'.':
        'Экономия '+amount.format(result.savings/100)+'. Откройте приложение, чтобы подвести итоги.';
    }
  } catch {}
  return self.registration.showNotification('Баланс · итоги дня',{
    body,tag:'balans-evening-'+Finance.day(),icon:'./icon-192.png'
  });
}
self.addEventListener('push',event=>{
  let payload;
  try {payload=event.data?.json();} catch {}
  if (payload?.kind==='test') {
    event.waitUntil(self.registration.showNotification('Баланс · проверка',{
      body:'Уведомления подключены.',tag:'balans-push-test',icon:'./icon-192.png'
    }));
  } else {
    event.waitUntil(showEveningNotice());
  }
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=windows.find(client=>client.url.startsWith(self.registration.scope));
    if(existing) return existing.focus();
    return self.clients.openWindow(self.registration.scope);
  })());
});
