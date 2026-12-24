const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), F=require('./finance.js'), M=require('./manager.js');
const script=['manager-view.js','views.js','analyst-view.js','app.js'].map(file=>fs.readFileSync(__dirname+'/'+file,'utf8')).join('\n'),key='balans-phone-v2';
const clone=x=>x==null?x:JSON.parse(JSON.stringify(x));
function state(title,revision){let s=F.empty();s.tx=[{id:'a',kind:'income',amount:6000000,title,category:'Доход',note:'',date:F.day(),created:Date.now()}];if(revision!==undefined)s._savedRevision=revision;return s;}
async function start(disk){
 const element=()=>({innerHTML:'',textContent:'',addEventListener(){},querySelector(){return null}}), elements={};const get=k=>elements[k]??=element();
 const localStorage={getItem(){if(disk.localFail)throw Error('read');return disk.local??null},setItem(k,v){if(disk.localFail)throw Error('write');disk.local=v}};
 const database={objectStoreNames:{contains:()=>true},close(){},transaction(_store,mode){
  const tx={};let writePending=false;
  tx.objectStore=()=>({
   get(){
    const request={};
    queueMicrotask(()=>{
     request.result=clone(disk.db);
     request.onsuccess?.();
     if(mode==='readwrite'&&!writePending)tx.oncomplete?.();
    });
    return request;
   },
   put(data){
    writePending=true;
    queueMicrotask(()=>{if(disk.dbFail)tx.onerror?.();else{disk.db=clone(data);tx.oncomplete?.()}});
   }
  });
  return tx;
 }};
 const indexedDB={open(){let q={};queueMicrotask(()=>{if(disk.dbFail)q.onerror?.();else{q.result=database;q.onsuccess?.()}});return q}};
 const doc={querySelector:get,documentElement:{dataset:{}},addEventListener(){}};
 const windowEvents={};
 const c=vm.createContext({Finance:F,BalansManager:M,document:doc,window:{addEventListener(type,fn){windowEvents[type]=fn}},navigator:{storage:{persisted:async()=>false,persist:async()=>true}},location:{protocol:'file:'},indexedDB,localStorage,matchMedia:()=>({matches:false,addEventListener(){}}),setInterval(){},setTimeout,clearTimeout,alert:m=>{disk.alert=m},console,Intl,Date,JSON,Number,Math,crypto:globalThis.crypto});
 vm.runInContext(script,c);await new Promise(r=>setImmediate(r));await vm.runInContext('queue',c);return {c,read:()=>vm.runInContext('JSON.parse(JSON.stringify(s))',c),run:x=>vm.runInContext(x,c),status:()=>get('#status').textContent,html:()=>get('#app').innerHTML,close:()=>windowEvents.pagehide?.()};
}
(async()=>{let n=0;async function test(name,fn){await fn();n++;console.log('OK '+name)}
 await test('Синхронная запись до завершения основной базы и повторный запуск',async()=>{let d={},a=await start(d);a.run(`s.tx.push(${JSON.stringify(state('Доход').tx[0])});save()`);assert.equal(JSON.parse(d.local).tx[0].title,'Доход');await a.run('queue');assert.equal(d.db.tx[0].title,'Доход');assert.equal((await start(d)).read().tx[0].title,'Доход')});
 await test('Восстановление отсутствующей локальной копии',async()=>{let d={db:state('База',12)},a=await start(d);assert.equal(a.read().tx[0].title,'База');assert.equal(JSON.parse(d.local).tx[0].title,'База')});
 await test('Восстановление отсутствующей основной базы',async()=>{let d={local:JSON.stringify(state('Копия',12))},a=await start(d);assert.equal(a.read().tx[0].title,'Копия');assert.equal(d.db.tx[0].title,'Копия')});
 await test('Выбор свежей версии независимо от места хранения',async()=>{for(const [x,y] of [[12,13],[13,12]]){let d={local:JSON.stringify(state('Локальная',x)),db:state('База',y)},a=await start(d);assert.equal(a.read().tx[0].title,x>y?'Локальная':'База')}});
 await test('Повреждённая локальная копия не мешает загрузке',async()=>{let d={local:'{bad',db:state('Целая',12)},a=await start(d);assert.equal(a.read().tx[0].title,'Целая');assert.equal(JSON.parse(d.local).tx[0].title,'Целая')});
 await test('Перенос старых данных без изменения формата',async()=>{let d={db:state('Старая')},a=await start(d);assert.equal(a.read().tx[0].title,'Старая');assert.ok(d.db._savedRevision>0);assert.equal(d.db.version,2)});
 await test('Запасное хранилище продолжает работать при отказе основной базы',async()=>{let d={dbFail:true,local:JSON.stringify(state('Копия',12))},a=await start(d);a.run('s.settings.safety=500000;save()');await a.run('queue');assert.equal(JSON.parse(d.local).settings.safety,500000);assert.equal((await start(d)).read().settings.safety,500000)});
 await test('Основная база продолжает работать при отказе запасной',async()=>{let d={localFail:true,db:state('База',12)},a=await start(d);a.run('s.settings.safety=500000;save()');await a.run('queue');assert.equal(d.db.settings.safety,500000)});
 await test('Повреждённые данные не перезаписываются пустой базой',async()=>{let d={local:'{bad'},a=await start(d);assert.match(a.html(),/Проверка хранилища/);assert.equal(d.local,'{bad');assert.equal(d.db,undefined)});
 await test('Вечерний пересчёт сохраняет экран восстановления',async()=>{
  const d={local:'{bad'},a=await start(d);
  a.run('app.querySelector=selector=>selector==="header"?{}:null;checkEvening()');
  assert.match(a.html(),/Проверка хранилища/);
  assert.equal(d.local,'{bad');
 });
 await test('Сброс не восстанавливает прежние операции',async()=>{let d={db:state('Старая',12)},a=await start(d);a.run('s=F.empty();save()');await a.run('queue');assert.equal((await start(d)).read().tx.length,0)});
 await test('Закрытие старого окна сохраняет свежую локальную копию',async()=>{
  const d={db:state('До изменений',12)},older=await start(d),newer=await start(d);
  newer.run('s.tx[0].title="Новая запись";save()');
  older.close();
  assert.equal(JSON.parse(d.local).tx[0].title,'Новая запись');
  await newer.run('queue');
 });
 await test('Запись из старого окна не заменяет данные другого окна',async()=>{
  for(const localFail of [false,true]){
   const d={db:state('До изменений',12),localFail},older=await start(d),newer=await start(d);
   newer.run('s.tx[0].title="Новая запись";save()');
   await newer.run('queue');
   older.run('s.settings.safety=500000;save()');
   await older.run('queue');
   assert.equal(d.db.tx[0].title,'Новая запись');
   assert.match(older.status(),/в другом окне/);
   assert.equal(older.read().settings.safety,500000);
  }
 });
 await test('При конфликте с основной базой локальная копия возвращается к подтверждённым данным',async()=>{
  const d={db:state('До изменений',12)},older=await start(d);
  d.db={...older.read(),tx:state('Новая запись').tx,_savedRevision:older.read()._savedRevision+1};
  older.run('s.settings.safety=500000;save();s.settings.safety=600000;save()');
  await older.run('queue');
  assert.equal(d.db.tx[0].title,'Новая запись');
  assert.deepEqual(JSON.parse(d.local),d.db);
  assert.match(older.status(),/в другом окне/);
 });
 await test('Старая база получает дневной план, исправленный остаток и пересчёт переживают повторный запуск',async()=>{
  const d={db:state('Старая база',12)},app=await start(d);
  const fixed=app.read().manager.journal[0].safeLimit;
  assert.ok(fixed>0);
  app.run('s.settings.opening=200000;changed()');
  await app.run('queue');
  const reopened=await start(d);
  const expected=Math.floor(6200000/31);
  assert.notEqual(expected,fixed);
  assert.equal(reopened.read().manager.journal[0].safeLimit,expected);
  assert.equal(reopened.run('M.dashboard(s).limit'),expected);
 });
 console.log('Всего '+n+' проверок хранилища пройдено (моделирование браузерных хранилищ).');})().catch(e=>{console.error(e);process.exitCode=1});
