'use strict';
const APP_VERSION='5.1';
const F=Finance,M=BalansManager,$=s=>document.querySelector(s),app=$('#app'),modal=$('#modal');
const cats=['Продукты','Транспорт','Жильё','Кафе и развлечения','Бытовые покупки','Здоровье','Подписки','СИГИ','Покупки','Обязательные платежи','Прочее'];
const id=()=>crypto.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const currency=digits=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',minimumFractionDigits:digits,maximumFractionDigits:2});
const wholeRub=currency(0),withKopecks=currency(2);
const rub=n=>(n%100?withKopecks:wholeRub).format(n/100);
const date=s=>F.parse(s).toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
const val=n=>n/100;const money=x=>Math.round(Number(String(x).replace(',','.'))*100);const today=()=>F.day();
const btn=(a,t,cls='small',key='')=>`<button class="${cls}" data-act="${a}" data-id="${esc(key)}">${esc(t)}</button>`;
const inp=(name,label,value='',type='text',extra='')=>`<label>${esc(label)}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const amt=(name,label,n='',min=0)=>inp(name,label,n===''?'':val(n),'number',`inputmode="decimal" min="${min}" step="0.01" required`);
const select=(name,label,opts,value)=>`<label>${esc(label)}<select name="${name}">${opts.map(([k,t])=>`<option value="${esc(k)}" ${String(k)===String(value)?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
let s=F.empty(), tab='home', search='', filter='all', month=today().slice(0,7), selected=today(), db=null, storage='';
// Keep the original database and key so existing installations retain their history.
const STORAGE_KEY='balans-phone-v2';
let queue=Promise.resolve(), revision=0, latest=null, storageConflict=false, persistAsked=false, durable=false;
const safeValid=x=>{try{return validBackup(x)}catch{return false}};
const rev=x=>Number.isSafeInteger(x?._savedRevision)&&x._savedRevision>=0?x._savedRevision:0;
function showStorageStatus(){
 return tab==='backup'||storageConflict||storage.startsWith('ВНИМАНИЕ')||storage.includes('одно хранилище');
}
function status(text){
 storage=text;
 const el=$('#status');
 if(el){el.textContent=text;el.hidden=!showStorageStatus();}
}
function openDB(){return new Promise((ok,fail)=>{let q,finished=false;const timer=setTimeout(()=>{finished=true;fail(Error('База не ответила'))},4000);try{q=indexedDB.open(STORAGE_KEY,1);q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains('state'))q.result.createObjectStore('state')};q.onsuccess=()=>{clearTimeout(timer);if(finished){q.result.close();return}let d=q.result;d.onversionchange=()=>{d.close();if(db===d)db=null};ok(d)};q.onerror=()=>{clearTimeout(timer);fail(q.error)};q.onblocked=()=>{clearTimeout(timer);finished=true;fail(Error('База заблокирована'))}}catch(e){clearTimeout(timer);fail(e)}})}
function dbRead(){return new Promise((ok,fail)=>{let timer=setTimeout(()=>fail(Error('Не удалось прочитать базу')),4000);try{let q=db.transaction('state').objectStore('state').get('main');q.onsuccess=()=>{clearTimeout(timer);ok(q.result)};q.onerror=()=>{clearTimeout(timer);fail(q.error)}}catch(e){clearTimeout(timer);fail(e)}})}
function dbSave(data, baseRevision){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('state','readwrite');
  const store=tx.objectStore('state');
  let newer=null;
  tx.oncomplete=()=>resolve(newer);
  tx.onerror=tx.onabort=()=>reject(tx.error);
  const read=store.get('main');
  read.onsuccess=()=>{
   const current=read.result;
   if(safeValid(current)){
    const currentRevision=rev(current);
    if(currentRevision===rev(data)&&JSON.stringify(current)===JSON.stringify(data))return;
    if(currentRevision>baseRevision||currentRevision===rev(data)){
     newer=current;
     return;
    }
   }
   store.put(data,'main');
  };
 });
}
function localRead(){try{const raw=localStorage.getItem(STORAGE_KEY);if(raw===null)return {ok:true,data:null};return {ok:true,data:JSON.parse(raw)}}catch{return {ok:false,data:null}}}
function localWrite(data){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(data));return true}catch{return false}}
function persistLabel(){let el=$('#persist-state');if(el)el.textContent=durable?'Защита от автоматической очистки предоставлена системой.':'Система пока не подтвердила защиту от автоматической очистки.';}
async function requestPersistence(){persistAsked=true;try{durable=!!(await navigator.storage?.persisted?.());if(!durable)durable=!!(await navigator.storage?.persist?.())}catch{}persistLabel()}
function markStorageConflict(){
 storageConflict=true;
 status('Данные изменились в другом окне. Изменения в этом окне не записаны. При необходимости выгрузите их в «Ещё → Резервное копирование» и откройте «Баланс» заново.');
}
function persistCopy(copy, baseRevision=rev(copy)){
 const current=localRead().data;
 if(storageConflict||(safeValid(current)&&rev(current)>baseRevision)){
  markStorageConflict();
  return;
 }
 const localOK=localWrite(copy);latest=copy;
 status(localOK?'Сохранена локальная копия · проверяем базу…':'Сохраняем в локальную базу…');
 queue=queue.catch(()=>{}).then(async()=>{
  if(storageConflict)return;
  let databaseOK=false;
  try{
   if(!db)db=await openDB();
   if(storageConflict)return;
   const newer=await dbSave(copy,baseRevision);
   if(newer){
    // Replace only our tentative copy. Another window may already have saved here.
    if(JSON.stringify(localRead().data)===JSON.stringify(latest))localWrite(newer);
    markStorageConflict();
    return;
   }
   databaseOK=true;
  }catch{
   if(db){try{db.close()}catch{}db=null}
  }
  if(storageConflict||latest!==copy)return;
  if(databaseOK&&localOK)status('Сохранено в двух хранилищах · '+new Date(copy._savedRevision).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}));
  else if(databaseOK||localOK)status('Сохранено на телефоне (одно хранилище доступно)');
  else{status('ВНИМАНИЕ: данные не сохранены. Не закрывайте приложение! Выгрузите копию в «Ещё → Резервное копирование».');alert('Не удалось сохранить данные на телефоне. Не закрывайте приложение, пока не сохраните резервную копию.');}
 });
}
function save(){
 const baseRevision=revision;
 revision=Math.max(Date.now(),revision+1);
 s._savedRevision=revision;
 persistCopy(JSON.parse(JSON.stringify(s)),baseRevision);
 if(!persistAsked)requestPersistence();
}
function stage(){
 const h=new Date().getHours();
 return h>=20?20:h>=13?13:h>=7?7:0;
}
function observePlan(q){
 return M.capture(M.observe(s,q),q,stage(),advice);
}
function changed(){
 const q=M.dashboard(s);
 s=observePlan(q);
 save();
 render(q);
}
function refresh(show=true){
 const q=M.dashboard(s);
 const next=observePlan(q);
 if(next!==s){s=next;save();}
 if(show)render(q);
}
function theme(){document.documentElement.dataset.theme=s.settings.theme==='auto'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):s.settings.theme;
 const color=$('meta[name=theme-color]');
 if(color)color.content=document.documentElement.dataset.theme==='dark'?'#191917':'#f9f9f7';
}
function billRow(b){
 if(b.debt)return `<div class="listitem"><div class="line"><b>${esc(b.title)}</b><b>${rub(b.amount)}</b></div><small>${date(b.due)} · Возврат займа</small><div class="row">${btn('loanRepay','Записать возврат','small',b.id)}</div></div>`;
 return `<div class="listitem"><div class="line"><div><b>${esc(b.title)}</b><br><small>${date(b.due)} · ${b.paid?'Оплачено':b.monthly?'Ежемесячно':'Разовый платёж'}</small></div><b>${rub(b.amount)}</b></div>${b.paid?'':`<div class="bar"><i style="width:${100*Math.min(1,b.reserved/b.amount)}%"></i></div><small>Подтверждённый резерв: ${rub(b.reserved)} · Учтено в бюджете: ${rub(b.target??b.reserved)}</small><div class="row" style="margin-top:8px">${btn('reserve','Резерв','small',b.id)}${btn('pay','Оплатить','primary small',b.id)}${btn('editBill','Изменить','small',b.id)}${btn('delBill','Удалить','small',b.id)}</div>`}</div>`}
function calendar(q){let d=F.parse(month+'-01'),n=new Date(d.getFullYear(),d.getMonth()+1,0).getDate(),pad=(d.getDay()+6)%7;const salaryDays=M.salaries(s,q.date);
 const dates=new Set(s.tx.map(x=>x.date));
 for(const b of q.bills)dates.add(b.due);
 for(const pay of salaryDays)dates.add(pay.date);
 let cells=Array.from({length:pad},()=>'<span></span>').join('');for(let i=1;i<=n;i++){let k=month+'-'+String(i).padStart(2,'0'),mark=dates.has(k);cells+=`<button data-act="day" data-id="${k}" class="${mark?'mark ':''}${k===today()?'current ':''}${k===selected?'selected':''}">${i}${mark?' ·':''}</button>`}return `<div class="heading"><h2>Календарь платежей</h2><div class="row">${btn('salaryAdd','＋ Доход','small')}${btn('addBill','＋ Платёж','primary small')}</div></div><div class="card"><div class="heading">${btn('prev','‹')}<b>${d.toLocaleDateString('ru-RU',{month:'long',year:'numeric'})}</b>${btn('next','›')}</div><div class="calendar" style="margin-top:15px">${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(x=>`<small>${x}</small>`).join('')}${cells}</div></div><h2>${date(selected)}</h2><div class="card">${s.tx.filter(x=>x.date===selected).map(x=>rowTx(x,true)).join('')}${s.bills.filter(b=>b.due===selected).map(b=>billRow(q.bills.find(x=>x.id===b.id)||b)).join('')}${q.bills.filter(b=>b.debt&&b.due===selected).map(billRow).join('')}${salaryDays.filter(x=>x.date===selected).map(x=>moneyLine(`Ожидается · ${x.title}`,x.amount)).join('')}${!s.tx.some(x=>x.date===selected)&&!s.bills.some(b=>b.due===selected)&&!q.bills.some(b=>b.debt&&b.due===selected)&&!salaryDays.some(x=>x.date===selected)?'<div class="empty">Нет событий</div>':''}</div><h2>Другие неоплаченные платежи</h2><div class="card">${q.bills.filter(b=>b.due!==selected).map(billRow).join('')||'<div class="empty">Нет платежей</div>'}</div>${salaryCard(q)}`}
function cushionWarning(balance,cushion,initial=false){
 if(!cushion||cushion<=balance)return '';
 const name=initial?'На начало учёта финансовая подушка':'Финансовая подушка';
 return `${name} превышает общий остаток на ${rub(cushion-balance)}.`;
}
function openingWarning(q,opening,safety){
 // Only the starting amounts are editable. Keep transactions, accepted
 // distributions and any legacy cushion goals in the current comparison.
 const actual=cushionWarning(q.balance-s.settings.opening+opening,q.cushion-s.settings.safety+safety);
 return actual||cushionWarning(opening,safety,true);
}
function openingFields(q){
 const {opening,safety}=s.settings;
 return `<h3>На начало учёта</h3>
 ${inp('freeOpening','Свободные деньги, ₽',val(opening-safety),'number','inputmode="decimal" step="0.01" required')}
 ${amt('safety','Финансовая подушка, ₽',safety)}
 <div class="line listitem"><label for="opening-total">Общий остаток</label><b><output id="opening-total" aria-live="polite">${rub(opening)}</output></b></div>
 <div id="opening-warning" class="warn" role="alert">${esc(openingWarning(q,opening,safety))}</div>
 <small>Укажите свободные деньги без подушки. Уже записанные операции и переводы учтутся отдельно.</small>`;
}
function openingValues(v){
 const free=money(v.freeOpening),safety=nonnegative(v.safety);
 const opening=free+safety;
 if(!Number.isSafeInteger(free)||!Number.isSafeInteger(opening))throw Error('Проверьте начальные суммы.');
 return {opening,safety};
}
function previewOpening(form){
 const total=$('#opening-total'),warning=$('#opening-warning');
 try{
  const {opening,safety}=openingValues(Object.fromEntries(new FormData(form)));
  total.textContent=rub(opening);
  warning.textContent=openingWarning(M.dashboard(s),opening,safety);
 }catch(err){
  total.textContent='—';warning.textContent=err.message;
 }
}
function settings(q){return `<h2>Настройки</h2><form id="settings-form" class="card">${openingFields(q)}
 <h3>Планирование</h3>${inp('weeklyLiving','Обычные расходы в неделю, ₽ (необязательно)',s.settings.weeklyLiving==null?'':val(s.settings.weeklyLiving),'number','inputmode="decimal" min="0" step="0.01"')}<small>Без аренды и других платежей из календаря. Оставьте пустым для оценки по завершённым неделям. Пока истории нет, автоматические цели не резервируют деньги.</small>${managerSettings(q)}${select('theme','Оформление',[['auto','Как на телефоне'],['light','Светлое'],['dark','Тёмное']],s.settings.theme)}<p class="muted">Периоды фиксированы: 1–15 и 16–последнее число. Не включайте в начальный остаток доходы, которые уже внесены в историю.</p><button class="primary full" type="submit">Сохранить</button></form><div class="card"><h3>Напоминание в 20:00</h3><p>Создайте в приложении «Напоминания» на iPhone ежедневное напоминание на 20:00: «Баланс: подвести итоги дня». В 20:00 итоги появятся в приложении или при следующем открытии. Фоновые уведомления требуют подключённого сервиса.</p></div><section class="card" id="balans-push" hidden></section>${linkRow('backup','Резервное копирование','archive')}<p class="muted">Баланс · Версия ${APP_VERSION}</p>`}
function backup(){return `<h2>Резервное копирование</h2><div class="card"><h3>Хранение на телефоне</h3><p>Версия ${APP_VERSION}. Все изменения сохраняются автоматически. Резервную копию не нужно загружать при каждом открытии.</p><p id="persist-state" class="muted">${durable?'Защита от автоматической очистки предоставлена системой.':'Система пока не подтвердила защиту от автоматической очистки.'}</p>${btn('persist','Запросить постоянное хранение','full')}<p class="muted">Запускайте приложение с одного и того же значка. Резервная копия нужна на случай удаления данных сайта или смены телефона.</p>${btn('backup','Скачать резервную копию','full')}<label>Восстановить из файла<input type="file" id="restore" accept=".json,application/json"></label></div>${btn('reset','Удалить все данные','danger full')}`}
function form(title,body,submit){modal.innerHTML=`<div class="heading"><h2>${esc(title)}</h2><button data-close aria-label="Закрыть" type="button">×</button></div><form>${body}<p class="warn" id="form-error"></p><button class="primary full" type="submit">Сохранить</button></form>`;modal.querySelector('[data-close]').onclick=()=>modal.close();modal.querySelector('form').onsubmit=e=>{e.preventDefault();try{submit(Object.fromEntries(new FormData(e.target)));modal.close();changed()}catch(err){modal.querySelector('#form-error').textContent=err.message}};modal.showModal();modal.scrollTop=0}
function positive(v){let n=money(v);if(!Number.isSafeInteger(n)||n<=0)throw Error('Введите положительную сумму');return n}
function nonnegative(v){let n=money(v);if(!Number.isSafeInteger(n)||n<0)throw Error('Проверьте сумму');return n}
function quickCategories(){
 const counts=new Map();
 for(const x of s.tx){
  if(!F.isOrdinaryExpense(x)||!cats.includes(x.category))continue;
  counts.set(x.category,(counts.get(x.category)||0)+1);
 }
 const top=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,3);
 if(top.length<2)return '';
 return `<div class="quick" aria-label="Частые категории">${top.map(([name])=>
  `<button type="button" class="small" data-category="${esc(name)}">${esc(name)}</button>`).join('')}</div>`;
}
function txForm(old,kind,reserveExpense=false){
 const useReserve=reserveExpense||Boolean(old?.reserveUsed);
 const type=old?.kind||kind;
 const choose=useReserve||old?.salaryId?'':`<div class="switcher">${[['expense','Расход'],['income','Доход']].map(([value,label])=>
  `<label><input type="radio" name="kind" value="${value}" ${value===type?'checked':''}><span>${label}</span></label>`).join('')}</div>`;
 const linked=old?.salaryId?M.data(s).salaries.find(x=>x.id===old.salaryId):null;
 const pending=linked||useReserve?[]:M.salaries(s,today());
 const categories=[...new Set([...cats,...(old?.kind==='expense'?[old.category]:[])])];
 form(old?'Изменить операцию':useReserve?'Расход из оперативного резерва':'Новая операция',choose+
  amt('amount','Сумма, ₽',old?.amount??'')+
  '<div id="tx-income">'+(pending.length?select('matchPlan','Ожидаемое поступление',[['','Отдельный доход'],...pending.map(p=>[p.id,p.title+' · '+date(p.date)+' · '+rub(p.amount)])],''):'')+
  incomeFields(old?.kind==='income'?old:null,linked)+'</div>'+
  '<div id="tx-category">'+select('category','Категория',categories.map(x=>[x,x]),old?.category||cats[0])+(old?'':quickCategories())+'</div>'+
  '<details><summary>Дополнительно</summary>'+
  inp('title','Название',old?.title||'','text','maxlength="100" placeholder="Можно оставить пустым"')+
  inp('date','Дата',old?.date||today(),'date',`required max="${today()}"`)+
  inp('note','Комментарий',old?.note||'','text','maxlength="200"')+'</details>',v=>{
   const kind=v.kind||type,category=kind==='income'?'Доход':v.category;
   const x={id:old?.id||id(),kind,amount:positive(v.amount),title:v.title.trim()||category,category,
    date:v.date,note:v.note.trim(),created:old?.created??Date.now()};
   if(!x.date||x.date>today())throw Error('Проверьте дату');
   if(useReserve){s=M.spendReserve(s,x);return;}
   if(kind==='income'){
    const plan=linked||pending.find(p=>p.id===v.matchPlan);
    if(!v.title.trim())x.title=plan?.title||v.source.trim()||Income.types[v.incomeType];
    classifyReceipt(x,v,plan);
   }
   s.tx=s.tx.filter(y=>y.id!==x.id);
   s.tx.push(x);
  });
 const category=modal.querySelector('[name=category]');
 const buttons=modal.querySelectorAll('[data-category]');
 const mark=()=>buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.category===category.value)));
 buttons.forEach(b=>b.onclick=()=>{category.value=b.dataset.category;mark();});
 category.onchange=mark;mark();
 const syncIncome=bindIncomeFields();
 const sync=()=>{
  const income=($('input[name=kind]:checked')?.value||type)==='income';
  $('#tx-category').hidden=income;
  $('#tx-income').hidden=!income;
  syncIncome();
 };
 modal.querySelectorAll('[name=kind]').forEach(el=>el.onchange=sync);
 sync();
 modal.querySelector('[name=amount]').focus();

}
function billForm(old){form(old?'Изменить платёж':'Новый платёж',inp('title','Название',old?.title||'','text','required maxlength="100"')+amt('amount','Сумма, ₽',old?.amount??'')+inp('due','Дата платежа',old?.due||(tab==='calendar'?selected:today()),'date','required')+`<label><input type="checkbox" name="monthly" ${old?.monthly?'checked':''}>Повторять ежемесячно</label><label><input type="checkbox" name="split" ${old?.split!==false?'checked':''}>Разделять резерв между двумя периодами</label>`,v=>{let amount=positive(v.amount);if(!v.title.trim()||!v.due)throw Error('Укажите название и дату');if(old&&old.reserved>amount)throw Error('Сначала уменьшите резерв');let b={...old,id:old?.id||id(),title:v.title.trim(),amount,due:v.due,anchor:F.parse(v.due).getDate(),monthly:!!v.monthly,split:!!v.split,reserved:old?.reserved||0,paid:false};s.bills=s.bills.filter(x=>x.id!==b.id);s.bills.push(b)})}
function goalForm(old){const modes=[['deadline','К определённой дате'],['fast','Как можно быстрее'],['open','Бессрочная копилка'],['manual','Вручную']];form(old?'Изменить цель':'Новая цель',inp('title','Название',old?.title||'','text','required maxlength="100"')+select('mode','Способ накопления',modes,old?(old.mode||'manual'):'fast')+`<div id="goal-target">${amt('target','Целевая сумма, ₽',old?.target??0)}</div><div id="goal-weekly">${amt('weekly','Ручной план в неделю, ₽',old?.weekly??0)}</div><div id="goal-deadline">${inp('deadline','Желаемый срок',old?.deadline||'','date')}</div>`+select('priority','Приоритет',[[1,'Высокий'],[2,'Средний'],[3,'Низкий']],old?.priority||2)+`<p class="muted" id="goal-mode-help"></p>`,v=>{let target=v.mode==='open'?0:nonnegative(v.target);if(!v.title.trim())throw Error('Укажите название');if(['fast','deadline'].includes(v.mode)&&!target)throw Error('Укажите сумму цели');if(target&&old&&old.saved>target)throw Error('Целевая сумма меньше накопленной');if(v.mode==='deadline'&&!v.deadline)throw Error('Укажите желаемую дату');let g={id:old?.id||id(),title:v.title.trim(),target,mode:v.mode,weekly:v.mode==='manual'?nonnegative(v.weekly):0,saved:old?.saved||0,priority:Number(v.priority),deadline:v.mode==='deadline'||v.mode==='manual'?v.deadline||'':'',history:old?.history||[]};s.goals=s.goals.filter(x=>x.id!==g.id);s.goals.push(g)});
 const formEl=modal.querySelector('form'),mode=formEl.elements.mode;function toggle(){let m=mode.value;for(const [key,show] of [['target',m!=='open'],['weekly',m==='manual'],['deadline',m==='deadline'||m==='manual']]){let box=modal.querySelector('#goal-'+key);box.hidden=!show;box.querySelector('input').disabled=!show;}modal.querySelector('#goal-mode-help').textContent={deadline:'Приложение вычислит необходимый темп по сроку и ограничит его доступными деньгами.',fast:'Приложение само подберёт доступную сумму с учётом обычных расходов, резервов и других целей.',open:'Регулярные автоматические накопления без конечной суммы.',manual:'Укажите недельную сумму самостоятельно. Целевая сумма 0 означает бессрочную копилку.'}[m];}mode.addEventListener('change',toggle);toggle();}
function download(name,data,type){let url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
function csv(){let cell=v=>'"'+String(v??'').replace(/"/g,'""')+'"';download('Баланс-операции.csv','\ufeff'+[['Дата','Тип','Название','Категория','Сумма','Комментарий'],...s.tx.map(x=>[x.date,x.kind==='income'?'Доход':'Расход',x.title,x.category,(x.amount/100).toFixed(2).replace('.',','),x.note])].map(r=>r.map(cell).join(';')).join('\r\n'),'text/csv;charset=utf-8')}
function validBackup(o){const int=n=>Number.isSafeInteger(n),nn=n=>int(n)&&n>=0,dt=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&F.day(F.parse(d))===d,st=x=>typeof x==='string',unique=a=>new Set(a.map(x=>x.id)).size===a.length;return o?.version===2&&o.settings&&int(o.settings.opening)&&nn(o.settings.safety)&&(o.settings.weeklyLiving==null||nn(o.settings.weeklyLiving))&&['auto','light','dark'].includes(o.settings.theme)&&Array.isArray(o.tx)&&unique(o.tx)&&o.tx.every(x=>st(x.id)&&st(x.title)&&st(x.category)&&st(x.note)&&['income','expense'].includes(x.kind)&&nn(x.amount)&&x.amount>0&&dt(x.date)&&int(x.created))&&Array.isArray(o.bills)&&unique(o.bills)&&o.bills.every(b=>st(b.id)&&st(b.title)&&nn(b.amount)&&b.amount>0&&nn(b.reserved)&&b.reserved<=b.amount&&dt(b.due)&&int(b.anchor)&&b.anchor>=1&&b.anchor<=31&&typeof b.paid==='boolean'&&typeof b.monthly==='boolean'&&typeof b.split==='boolean')&&Array.isArray(o.goals)&&unique(o.goals)&&o.goals.every(g=>st(g.id)&&st(g.title)&&nn(g.target)&&nn(g.saved)&&(!g.target||g.saved<=g.target)&&nn(g.weekly)&&(g.mode===undefined||['manual','deadline','fast','open'].includes(g.mode))&&(g.mode!=='deadline'||(g.target>0&&dt(g.deadline)))&&(g.mode!=='fast'||g.target>0)&&(g.mode!=='open'||g.target===0)&&[1,2,3].includes(g.priority)&&(!g.deadline||dt(g.deadline))&&Array.isArray(g.history)&&g.history.every(h=>int(h.amount)&&dt(h.date)))&&o.feedback&&typeof o.feedback==='object'&&!Array.isArray(o.feedback)&&M.valid(o)}
app.addEventListener('click',e=>{let el=e.target.closest('button[data-act]');if(!el)return;let a=el.dataset.act,k=el.dataset.id;if(navigate(a,k,el)||manageAction(a,k))return;let b=s.bills.find(x=>x.id===k),g=s.goals.find(x=>x.id===k),x=s.tx.find(x=>x.id===k);switch(a){case'eveningConfirm':{let e=M.analyst.weekPlan(s,M.dashboard(s));if(!e.total)break;let lines=e.goals.filter(g=>g.recommended>0).map(g=>g.title+': '+rub(g.recommended)).join('\n');if(confirm('Подтвердите только после фактического перевода денег в банке:\n'+lines+'\nИтого: '+rub(e.total))){let fresh=M.analyst.weekPlan(s,M.dashboard(s));if(fresh.date!==e.date||JSON.stringify(fresh.goals)!==JSON.stringify(e.goals)){alert('Расчёт изменился. Проверьте суммы ещё раз.');render();break}for(let item of e.goals){if(!item.recommended)continue;let goal=s.goals.find(g=>g.id===item.id);goal.saved+=item.recommended;goal.history.push({date:e.date,amount:item.recommended});}changed()}break}case'addExpense':txForm(null,'expense');break;case'editTx':txForm(x,x.kind);break;case'delTx':if(confirm('Удалить операцию?')){if(x.loanId&&x.kind==='income'){if(s.tx.some(row=>row.loanId===x.loanId&&row.kind==='expense')){alert('Сначала удалите операции возврата этого займа.');break}updateManager({loans:M.data(s).loans.filter(loan=>loan.id!==x.loanId)});}if(x.billId){let old=s.bills.find(b=>b.id===x.billId),next=s.bills.find(b=>b.previous===x.billId);if(next&&(next.paid||next.reserved)){alert('Нельзя отменить: следующий платёж уже оплачен или зарезервирован.');break}if(old){old.paid=false;old.reserved=x.oldReserve||0;}s.bills=s.bills.filter(b=>b.previous!==x.billId)}s.tx=s.tx.filter(y=>y.id!==k);delete s.feedback[k];changed()}break;case'addBill':billForm(null);break;case'editBill':billForm(b);break;case'delBill':if(confirm('Удалить платёж и освободить резерв?')){s.bills=s.bills.filter(y=>y.id!==k);changed()}break;case'reserve':form('Подтвердить резерв',amt('amount','Всего отложено, ₽',b.reserved)+`<small>Плановый резерв уже учитывается в доступном бюджете. Подтверждение не вычитает деньги повторно.</small>`,v=>{let n=nonnegative(v.amount);if(n>b.amount)throw Error('Резерв больше платежа');b.reserved=n});break;case'pay':if(confirm('Записать оплату '+rub(b.amount)+'?')){s.tx.push({id:id(),kind:'expense',amount:b.amount,title:b.title,category:'Обязательные платежи',date:today(),note:'Оплата по календарю',created:Date.now(),billId:b.id,oldReserve:b.reserved,budgetCovered:M.dashboard(s).bills.find(row=>row.id===b.id)?.target??b.reserved});b.paid=true;b.reserved=0;if(b.monthly)s.bills.push({...b,id:id(),due:F.nextMonth(b.due,b.anchor),paid:false,reserved:0,previous:b.id});changed()}break;case'addGoal':goalForm(null);break;case'editGoal':goalForm(g);break;case'delGoal':if(confirm('Удалить цель и вернуть накопленные деньги в свободный остаток?')){s.goals=s.goals.filter(y=>y.id!==k);changed();if(tab==='goal')goBack()}break;case'topup':case'withdraw':form(a==='topup'?'Пополнить цель':'Вернуть из цели',amt('amount','Сумма, ₽',a==='topup'?(M.dashboard(s).goals.find(y=>y.id===k).allocation||''):'')+`<small>Перевод внутри бюджета, не расход.</small>`,v=>{let n=positive(v.amount),q=M.dashboard(s);if(a==='withdraw'&&n>g.saved)throw Error('Недостаточно накоплений');if(a==='topup'&&n>Math.min(q.maximum,q.free-q.reserve))throw Error('Проверьте свободные деньги сверх оперативного резерва и обязательных платежей.');if(a==='topup'&&g.target&&g.saved+n>g.target)throw Error('Сумма превышает цель');n*=a==='withdraw'?-1:1;g.saved+=n;g.history.push({date:today(),amount:n})});break;case'feedbackOnce':case'feedbackNormal':s.feedback[k]=a==='feedbackOnce'?'разовый':'обычный';changed();break;case'filter':filter=k;visibleRows=batchSize;render();break;case'day':selected=k;render();break;case'prev':case'next':{let d=F.parse(month+'-01');d.setMonth(d.getMonth()+(a==='next'?1:-1));month=F.day(d).slice(0,7);selected=month+'-01';render();break}case'persist':requestPersistence();break;case'backup':download('Баланс-копия-'+today()+'.json',JSON.stringify(s,null,2),'application/json');break;case'csv':csv();break;case'reset':if(confirm('Удалить всю финансовую историю? Это действие нельзя отменить без резервной копии.')){s=F.empty();changed()}break}});
app.addEventListener('submit',e=>{
 if(e.target.id==='scenario-form'){
  e.preventDefault();
  try{$('#simulation').innerHTML=simulate(Object.fromEntries(new FormData(e.target)))}
  catch(err){$('#simulation').textContent=err.message}
  return;
 }
 if(e.target.id==='purchase-form'){
  e.preventDefault();
  try{$('#estimate').innerHTML=estimatePurchase(Object.fromEntries(new FormData(e.target)))}
  catch(err){$('#estimate').textContent=err.message}
  return;
 }
 if(e.target.id!=='settings-form')return;
 e.preventDefault();
 const v=Object.fromEntries(new FormData(e.target));
 try{
  const {opening,safety}=openingValues(v);
  const prefs={limit:optionalAmount(v,'dailyLimit'),reserveMin:nonnegative(v.reserveMin),cushionTarget:optionalAmount(v,'cushionTarget')};
  const weeklyLiving=optionalAmount(v,'weeklyLiving');
  const warning=openingWarning(M.dashboard(s),opening,safety);
  if(warning&&!confirm(warning+' Сохранить суммы в таком виде?'))return;
  s.settings={...s.settings,opening,safety,theme:v.theme,weeklyLiving};
  updateManager(prefs);
  changed();
 }catch(err){alert(err.message)}
});
app.addEventListener('input',e=>{
 const field=e.target;
 if(field.form?.id==='scenario-form'){
  $('#simulation').textContent='';
  if(field.name==='type')scenarioFields(field.form);
 }
 if(field.form?.id==='settings-form'&&['freeOpening','safety'].includes(field.name))previewOpening(field.form);
 if(field.form?.id==='purchase-form')$('#estimate').textContent='';
 if(field.id==='search'){search=field.value;visibleRows=batchSize;$('#records').innerHTML=records()}
});
app.addEventListener('change',async e=>{if(e.target.id!=='restore'||!e.target.files[0])return;try{let o=JSON.parse(await e.target.files[0].text());if(!validBackup(o))throw Error('Неподходящий или повреждённый файл');if(confirm('Заменить текущие данные резервной копией?')){s=o;changed()}}catch(err){alert(err.message)}e.target.value=''});
async function init(){
 let remote=null, dbOK=false;
 try{db=await openDB();remote=await dbRead();dbOK=true}catch{if(db){try{db.close()}catch{}db=null}}
 const local=localRead();
 // Legacy fallback takes precedence when both old copies have no revision:
 // older versions wrote it only when the main database write failed.
 const candidates=[local.data,remote].filter(safeValid).sort((a,b)=>rev(b)-rev(a));
 if(candidates.length){s=candidates[0];revision=rev(s);if(!revision){revision=Date.now();s._savedRevision=revision;}persistCopy(JSON.parse(JSON.stringify(s)));refresh();}
 else if(local.data!==null||remote!=null||!local.ok||!dbOK){
 // Never silently replace unreadable existing data with an empty state.
 app.innerHTML='<header><h1>Баланс</h1></header><div class="card"><h2>Проверка хранилища</h2><p>Не удалось прочитать сохранённые данные. Мы не будем перезаписывать их пустой базой.</p><button id="retry-load" class="primary full">Повторить загрузку</button><label>Восстановить из файла<input type="file" id="recover-file" accept=".json,application/json"></label><p class="muted">Если это первый запуск и данных точно нет, можно начать новый учёт.</p><button id="new-local" class="full">Начать новый учёт</button></div>';
 $('#retry-load').onclick=()=>location.reload();$('#new-local').onclick=()=>{if(confirm('Начать новый учёт? Существующие недоступные данные могут быть перезаписаны.')){s=F.empty();changed()}};
 $('#recover-file').onchange=async e=>{try{let x=JSON.parse(await e.target.files[0].text());if(!safeValid(x))throw Error('Неподходящая копия');if(confirm('Восстановить данные из файла?')){s=x;revision=Math.max(revision,rev(x));changed()}}catch(err){alert(err.message)}};
 }else{status(`Локальное хранилище готово · версия ${APP_VERSION}`);render();}
 try{durable=!!(await navigator.storage?.persisted?.());persistLabel()}catch{}
 if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(r=>r.update()).catch(()=>{});
}
init();
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change',theme);

// Refresh the local-date recommendation when returning to the app or crossing a daily checkpoint.
let eveningStamp='', pendingRefresh=false;
function checkEvening(){
 if(!app.querySelector('nav')||document.hidden)return;
 const stamp=today()+'-'+stage();
 if(stamp===eveningStamp)return;
 eveningStamp=stamp;
 pendingRefresh=modal.open;
 refresh(!pendingRefresh&&!['settings','tx','purchase','backup','scenarios'].includes(tab));
}
modal.addEventListener('close',()=>{if(pendingRefresh){pendingRefresh=false;refresh();}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){eveningStamp='';checkEvening()}});window.addEventListener('pageshow',checkEvening);setInterval(checkEvening,30000);
