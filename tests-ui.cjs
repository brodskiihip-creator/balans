'use strict';
// Optional end-to-end checks. Requires Playwright only on the test machine.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const F=require('./finance.js'),M=require('./manager.js');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 const file=pathname==='/balans/'?'index.html':pathname.match(/^\/balans\/((?:assets\/)?[\w.-]+)$/)?.[1];
 if(!file||!mime[path.extname(file)]||!fs.existsSync(path.join(__dirname,file)))return res.writeHead(404).end();
 res.writeHead(200,{'Content-Type':mime[path.extname(file)]});
 res.end(fs.readFileSync(path.join(__dirname,file)));
});
const day='2026-04-06';
function fixture(){
 const s=F.empty();
 s.settings.opening=4000000;
 s.settings.safety=100000;
 s.settings.weeklyLiving=350000;
 s.bills=[{id:'bill',title:'Интернет',amount:100000,due:F.add(day,5),anchor:11,monthly:true,split:true,reserved:50000,paid:false}];
 s.goals=['Подушка','Отпуск'].map((title,i)=>({id:'goal'+i,title,target:5000000,weekly:70000,saved:25000,priority:1,history:[{date:F.add(day,-1),amount:25000}]}));
 s.tx=[10000,10000,11000,300000].map((amount,i)=>({id:'old'+i,kind:'expense',amount,title:'Пример '+i,category:'Продукты',note:'',date:F.add(day,-5+i),created:i}));
 return s; // version 2 without manager or goal modes
}
async function run(browser){
 const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,timezoneId:'Europe/Moscow',colorScheme:'dark'});
 const page=await ctx.newPage(),errors=[];
 page.setDefaultTimeout(4500);
 page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
 page.on('dialog',async d=>{if(d.type()==='alert')errors.push(d.message());await d.accept()});
 const saved=()=>page.evaluate(async()=>{await queue;return JSON.parse(localStorage.getItem('balans-phone-v2'))});
 const loc=selector=>page.locator(selector).first();
 const button=(act,key)=>loc(`[data-act="${act}"]${key?'[data-id="'+key+'"]':''}`);
 const click=(act,key)=>button(act,key).click();
 const tab=k=>click('tab',k),open=k=>click('open',k);
 const more=async k=>{await tab('more');await loc('.screen-more [data-id="'+k+'"]').click()};
 const field=name=>loc('#modal [name="'+name+'"]');
 const fill=(name,value)=>field(name).fill(value);
 async function submit(){
  await loc('#modal [type=submit]').click();
  assert.equal(await loc('#modal').isVisible(),false,await loc('#form-error').textContent());
 }
 async function importData(data){
  await more('backup');
  await loc('#restore').setInputFiles({name:'old.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('двух хранилищах'));
  await tab('home');
 }
 async function fits(){
  const issue=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('nav,main,dialog[open],.hero,button,form')].find(x=>x.scrollWidth>x.clientWidth+1&&x.clientWidth)?.outerHTML.slice(0,100));
  assert.equal(issue,undefined);
 }
 await page.clock.setFixedTime(new Date(day+'T19:59:00+03:00'));
 await page.goto(`http://127.0.0.1:${server.address().port}/balans/`);
 await loc('nav').waitFor();
 assert.deepEqual(await page.locator('nav button').allTextContents(),['Главная','Операции','Цели','Ещё']);
 const history=fixture();
 history.bills[0].due=day;
 history.tx.push(...Array.from({length:29},(_,i)=>({...history.tx[0],id:'extra'+i,date:day,created:10+i,
  category:i%2?'Транспорт':'Здоровье',amount:i?100:123450})));
 await importData(history);
 assert.equal(await page.locator('.recent .record').count(),4);
 await loc('.recent .text-action').click();
 assert.equal(await page.locator('#records .record').count(),30);
 await loc('#records summary').click();await click('moreRows');
 assert.equal(await page.locator('#records .record').count(),33);
 assert.equal(await page.locator('#records details[open]').count(),1);
 for(const query of ['01.04.2026','1 234,50 ₽']){
  await loc('#search').fill(query);assert.equal(await page.locator('#records .record').count(),1);
 }
 await tab('home');await loc('.recent .text-action').click();assert.equal(await loc('#search').inputValue(),'');
 await click('addExpense');await loc('[data-category="Транспорт"]').click();
 assert.equal(await field('category').inputValue(),'Транспорт');
 await loc('[name=kind][value=income]').check();assert.equal(await loc('.quick').isVisible(),false);
 await loc('[data-close]').click();
 await open('guide');await loc('.topic summary').click();
 await loc('.topic [data-id=settings]').click();await loc('#settings-form').waitFor();
 await loc('.date-link').click();await click('day',F.add(day,2));
 for(const [action,key] of [['addBill','due'],['salaryAdd','date']]){
  await click(action);assert.equal(await field(key).inputValue(),F.add(day,2));await loc('[data-close]').click();
 }
 await tab('home');assert.deepEqual((await saved()).tx,history.tx);
 await loc('.event [data-act=pay]').click();
 assert.equal((await saved()).tx.filter(x=>x.billId==='bill').length,1);
 assert.equal(await page.locator('.event [data-act=pay]').count(),0);
 console.log('OK Быстрые категории, календарь и оплата с главной, подсказки, страницы истории и поиск по сумме и дате');
 // A stored income, a calendar plan and a confirmed loan must each appear once.
 const incomes=fixture();
 await importData(incomes);
 const startCash=M.dashboard(await saved(),day).balance;
 await click('addExpense');
 await loc('[name=kind][value=income]').check();
 await field('incomeType').selectOption('regular');
 await fill('source','Фирма · аванс');await field('frequency').selectOption('month');
 await fill('amount','500');await fits();await submit();
 assert.equal((await saved()).tx.at(-1).frequency,'month');
 await tab('home');await open('assistant');
 await loc('summary').filter({hasText:'Регулярные доходы'}).click();
 assert.match(await loc('main').innerText(),/Фирма · аванс/);
 await more('calendar');await click('salaryAdd');
 await field('incomeType').selectOption('once');await fill('title','Продажа');
 await fill('amount','1500');await fill('date',F.add(day,1));await submit();
 assert.equal(M.dashboard(await saved(),day).balance,startCash+50000);
 await tab('home');await click('addExpense');await loc('[name=kind][value=income]').check();
 await field('matchPlan').selectOption({index:1});
 assert.equal(await field('incomeType').inputValue(),'once');
 assert.equal(await field('amount').inputValue(),'1500');
 await submit();
 let actual=await saved();
 assert.equal(actual.tx.at(-1).incomeType,'once');assert.equal(M.salaries(actual,day).length,0);
 assert.equal(M.dashboard(actual,day).balance,startCash+200000);
 await more('calendar');await click('salaryAdd');
 await field('incomeType').selectOption('borrowed');await fill('title','Тестовый заём');await fill('amount','600');await submit();
 assert.equal(M.dashboard(await saved(),day).forecast.nextSalary,null);
 await click('salaryReceive');await fill('returnDate',F.add(day,5));await submit();
 actual=await saved();assert.equal(actual.tx.at(-1).incomeType,'borrowed');assert.equal(M.debts(actual,day)[0].remaining,60000);
 assert.equal(M.dashboard(actual,day).balance,startCash+260000);assert.ok(M.valid(actual));
 await importData(actual);assert.deepEqual((await saved()).tx,actual.tx);
 await open('reserve');assert.match(await loc('main').innerText(),/Покрытие/);
 await tab('home');await open('assistant');await open('review');
 await loc('summary').filter({hasText:'Почему такое распределение'}).click();
 assert.match(await loc('main').innerText(),/выполнено/);
 assert.doesNotMatch(await loc('main').innerText(),/Infinity|NaN|undefined/);
 await fits();
 console.log('OK Типы доходов, источники, связь с календарём, заём, импорт, резерв и объяснения');
 const old=fixture();
 await importData(old);
 const loaded=await saved();
 for(const k of Object.keys(old))assert.deepEqual(loaded[k],old[k]);
 const initial=M.dashboard(loaded,day);
 assert.equal(initial.cushion,125000);assert.equal(initial.goalSaved,25000);
 assert.equal(initial.free,initial.balance-200000);
 const amount=key=>button('open',key).locator('b,strong').textContent();
 const rub=n=>page.evaluate(n=>rub(n),n);
 assert.equal(await amount('goals'),await rub(150000));
 assert.equal(await amount('budget'),await rub(initial.daily));
 assert.equal(await amount('plan'),await rub(F.evening(loaded,day,initial).total));
 assert.equal(await page.locator('main .tip').count(),1);
 assert.equal(await page.locator('main .forecast-list,main .bar,main input').count(),0);
 // A stale journal entry can come from an older installation or a restore.
 const snapshot=F.empty();
 snapshot.settings.opening=200000;snapshot.settings.safety=350000;
 snapshot.manager={...M.empty(),salaries:[{id:'salary',title:'Зарплата',date:F.add(day,4),amount:5000000}],
  journal:[{date:day,limit:0,safeLimit:0,reserve:0,gap:0,predicted:0}]};
 await importData(snapshot);
 assert.equal(await amount('budget'),await rub(0));
 assert.ok((await loc('.tip').textContent()).includes(await rub(150000)));
 await loc('.tip .text-action').click();
 const free=loc('input[name=freeOpening]'),safety=loc('input[name=safety]');
 assert.equal(await free.inputValue(),'-1500');
 assert.equal(await safety.inputValue(),'3500');
 assert.equal(await loc('#opening-total').textContent(),await rub(200000));
 await free.fill('4002.50');await safety.fill('5200.25');
 assert.equal(await loc('#opening-total').textContent(),await rub(920275));
 assert.equal(await loc('#opening-warning').textContent(),'');
 assert.deepEqual((await saved()).settings,snapshot.settings);
 await loc('#settings-form button').click();
 const corrected=await saved();
 assert.equal(corrected.settings.opening,920275);assert.equal(corrected.settings.safety,520025);
 assert.equal(corrected.manager.journal[0].safeLimit,100062);
 await tab('home');assert.equal(await amount('budget'),await rub(100062));
 snapshot.settings=corrected.settings;
 await importData(snapshot);
 assert.equal(await amount('budget'),await rub(100062));
 await click('addExpense');await fill('amount','1000.62');await submit();
 assert.equal(await amount('budget'),await rub(0));
 assert.match(await loc('.tip').textContent(),/израсходован/);
 await loc('.tip .text-action').click();await loc('#records').waitFor();
 await more('settings');await loc('#settings-form button').click();await tab('home');
 assert.equal(await amount('budget'),await rub(0));
 snapshot.bills=[{id:'b',title:'Платёж',amount:400250,due:F.add(day,2),anchor:8,monthly:false,split:false,reserved:0,paid:false}];
 await importData(snapshot);assert.match(await loc('.tip').textContent(),/нужны на платежи/);
 await loc('.tip .text-action').click();await loc('.calendar').waitFor();
 snapshot.bills[0].amount++;
 await importData(snapshot);assert.match(await loc('.tip').textContent(),/нехватка средств/);
 await loc('.tip .text-action').click();await loc('.screen-forecast').waitFor();
 console.log('OK Старый ноль, расхождение, ввод начальных сумм, импорт и переходы по причинам нулевого бюджета');
 await importData(old);
 await open('balance');await click('back');
 await open('budget');await click('back');
 await open('goals');assert.equal(await page.locator('.goal-row').count(),3);
 await open('cushion');await open('goal');await loc('[data-act=topup]').waitFor();await click('back');await click('back');
 await open('goal');assert.ok((await loc('main').innerText()).includes('История пополнений'));
 await click('topup');await fill('amount','10');await submit();
 await click('withdraw');await fill('amount','10');await submit();
 assert.equal(M.dashboard(await saved(),day).balance,initial.balance);
 await tab('home');await open('plan');await click('eveningConfirm');
 assert.equal(M.dashboard(await saved(),day).balance,initial.balance);
 assert.equal((await saved()).tx.length,old.tx.length);
 await tab('goals');await click('addGoal');await fill('title','Тест');await fill('target','500');await submit();
 await page.locator('button.goal-row').filter({hasText:'Тест'}).click();await click('editGoal');await fill('title','Тест 2');await submit();await click('delGoal');
 assert.equal((await saved()).goals.length,2);
 console.log('OK Старая копия, сверка сумм, единая подушка, цели и недельный план');
 await importData(old);await click('addExpense');
 assert.equal(await field('note').isVisible(),false);await fill('amount','75');await fits();await submit();
 assert.equal(await amount('budget'),await rub(initial.daily-7500));
 await tab('tx');await loc('#records summary').click();await click('editTx');await fill('amount','90');await loc('#modal summary').click();
 await fill('title','Магазин');await fill('note','Список');await submit();
 await loc('#search').fill('список');assert.equal(await page.locator('#records details').count(),1);
 await click('filter','income');assert.equal(await page.locator('#records details').count(),0);
 await click('filter','all');await loc('#records summary').click();await click('delTx');
 await loc('#search').fill('');await loc('details:has([data-act=feedbackOnce]) summary').click();await click('feedbackOnce');
 assert.equal((await saved()).feedback.old3,'разовый');
 await click('addExpense');await loc('[name=kind][value=income]').check();
 assert.equal(await field('category').isVisible(),false);await fill('amount','850');await submit();
 assert.equal((await saved()).tx.at(-1).kind,'income');
 console.log('OK Доходы, расходы, динамический бюджет, редактирование, поиск, фильтры и необычная покупка');
 await more('calendar');await click('salaryAdd');await fill('date',F.add(day,1));await fill('amount','850');await submit();
 await tab('home');await loc('.event .brief').click();await click('salaryReceive');
 await field('linked').selectOption({index:1});await submit();assert.equal((await saved()).tx.length,old.tx.length+1);
 await click('reserve','bill');await fill('amount','750');await submit();await click('pay','bill');
 assert.equal((await saved()).bills.length,2);
 await more('loans');await click('loanAdd');await fill('amount','500');await submit();
 await click('loanDue');await fill('due',F.add(day,8));await submit();await click('loanRepay');await fill('amount','100');await submit();
 assert.equal(M.debts(await saved(),day)[0].remaining,40000);
 await more('purchase');const before=await saved();
 await loc('#purchase-form [name=amount]').fill('90000');await loc('#purchase-form button').click();
 assert.match(await loc('#estimate').innerText(),/Не хватит/);assert.deepEqual(await saved(),before);
 console.log('OK Зарплата, календарь, заём, оценка покупки без записи');
 await importData(old);await page.clock.setFixedTime(new Date(day+'T20:00:00+03:00'));
 await page.evaluate(()=>checkEvening());
 await open('review');assert.equal(await field('reserve').isVisible(),false);
 await click('reviewDefer');await open('review');await click('reviewEdit');await submit();
 await click('reviewUndo');await click('reviewAccept');
 await tab('home');assert.match(await loc('.tip').textContent(),/Деньги уже распределены/);
 await loc('.tip .text-action').click();await button('reviewUndo').waitFor();
 assert.equal((await saved()).manager.reviews.length,1);
 await tab('home');await click('addExpense');await fill('amount','1');await submit();
 await open('review');await loc('.warn').waitFor();await click('reviewAccept');
 assert.equal((await saved()).manager.reviews.length,1);
 await click('reviewUndo');
 console.log('OK Итоги в 20:00, отложить, изменить, принять, скорректировать и отменить');
 await more('settings');
 await loc('input[name=reserveMin]').fill('5000');
 await loc('#settings-form button').click();
 await more('assistant');await open('review');
 const start=M.dashboard(await saved(),day);
 await click('reviewAccept');
 const funded=M.dashboard(await saved(),day);
 assert.ok(funded.reserve>1000);
 assert.equal(funded.forecast.minimumLoan,start.forecast.minimumLoan);
 assert.equal(funded.balance,start.balance);
 await more('assistant');await open('history');await loc('[data-act=reviewUndo]').waitFor();
 await tab('home');await open('reserve');await click('reserveRelease');await fill('amount','5');await submit();
 await click('reserveUse');await fill('amount','3');await submit();
 const used=M.dashboard(await saved(),day);
 assert.equal(used.balance,start.balance-300);
 assert.equal(used.reserve,funded.reserve-800);
 await click('reserveRelease');await submit();assert.equal(M.dashboard(await saved(),day).reserve,0);
 await more('backup');
 const exported=page.waitForEvent('download');await click('backup');
 const file=await exported;
 assert.deepEqual(JSON.parse(fs.readFileSync(await file.path(),'utf8')),await saved());
 console.log('OK Настройки, история рекомендаций, использование и высвобождение резерва, экспорт');
 const story=fixture();
 story.manager={...M.empty(),salaries:[{id:'p',title:'Зарплата',date:F.add(day,3),amount:1500000}]};
 await page.clock.setFixedTime(new Date(day+'T07:00:00+03:00'));
 await importData(story);
 assert.equal((await saved()).manager.plans[0].hour,7);
 await click('addExpense');await fill('amount','110');await field('category').selectOption('СИГИ');await submit();
 assert.equal((await saved()).tx.at(-1).category,'СИГИ');
 await tab('tx');await loc('#search').fill('сиги');assert.equal(await page.locator('#records details').count(),1);
 await loc('#records summary').click();await click('editTx');assert.equal(await field('category').inputValue(),'СИГИ');
 await fill('amount','120');await submit();
 await tab('home');await loc('.analyst-open').click();
 assert.match(await loc('main').innerText(),/Утренний план/);
 await page.clock.setFixedTime(new Date(day+'T13:00:00+03:00'));await page.evaluate(()=>checkEvening());
 await loc('.screen-assistant').getByText(/Темп расходов/).waitFor();
 const stateBefore=await saved();
 assert.deepEqual(stateBefore.manager.plans.map(x=>x.hour),[7,13]);
 for(const k of ['weekReport','monthReport','predictions','history','scenarios']){
  await loc('.analyst-tabs [data-id="'+k+'"]').click();await fits();
  assert.doesNotMatch(await loc('main').textContent(),/NaN|undefined|Infinity/);
 }
 for(const type of ['buy','income','delay','bridge','goal','cut']){
  await loc('#scenario-form select[name=type]').selectOption(type);
  if(['buy','income','cut'].includes(type))await loc('#scenario-form input[name=amount]').fill('300');
  await loc('#scenario-form [type=submit]').click();
  const result=await loc('#simulation').textContent();
  assert.match(result,type==='goal'?/Сбалансированный/:/Доступно по дневному плану/);
  assert.doesNotMatch(result,/NaN|undefined|Infinity/);
  await fits();
 }
 assert.deepEqual(await saved(),stateBefore);
 await page.clock.setFixedTime(new Date(day+'T20:01:00+03:00'));await tab('home');
 await page.evaluate(()=>checkEvening());await loc('.analyst-open').click();
 await loc('.screen-assistant').getByText(/Вечерний отчёт/).waitFor();
 assert.deepEqual((await saved()).manager.plans.map(x=>x.hour),[7,13,20]);
 assert.equal((await saved()).manager.reviews.length,0);
 console.log('OK СИГИ, три этапа, отчёты, 6 сценариев без записи, сохранение исходных прогнозов');
 for(const width of [320,375,430]){
  await page.setViewportSize({width,height:width===320?568:800});
  await tab('home');
  assert.ok(await page.evaluate(()=>document.querySelector('.add-op').getBoundingClientRect().bottom<=document.querySelector('nav').getBoundingClientRect().top),'Кнопка добавления на ширине '+width);
  for(const key of ['home','goals','tx','more']){await tab(key);await fits()}
  for(const key of ['calendar','analytics','assistant','forecast','purchase','loans','settings','backup','guide']){
   await more(key);await fits();
   if(key==='assistant')for(const section of ['weekReport','monthReport','predictions','scenarios','history']){
    await loc('.analyst-tabs [data-id="'+section+'"]').click();await fits();
   }
  }
 }
 assert.deepEqual(errors,[]);
 console.log('OK Все разделы на ширинах 320, 375 и 430');
}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const engine=process.env.BROWSER==='webkit'?webkit:chromium;
 const browser=await engine.launch({executablePath:process.env.BROWSER_PATH||undefined});
 try{await run(browser)}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>server.close());
