'use strict';
const assert=require('node:assert/strict');
const F=require('./finance.js');
const M=require('./manager.js');
const today='2026-12-09';
const tomorrow=F.add(today,1);
const fixture=()=>{
 const s=F.empty();
 s.settings.opening=1500000;
 s.settings.safety=70000;
 s.manager={...M.empty(),limit:100000,reserveMin:400000,salaries:[
  {id:'p1',title:'Доход в середине месяца',date:'2026-12-15',amount:5000000},
  {id:'p2',title:'Доход в конце месяца',date:'2026-12-30',amount:6000000},
 ]};
 s.bills=[{id:'rent',title:'Обязательный платёж',amount:4500000,due:'2026-12-26',anchor:26,monthly:false,split:true,reserved:0,paid:false}];
 return s;
};
const plentiful=()=>{
 const s=F.empty();s.settings.opening=20000000;
 s.manager={...M.empty(),limit:100000,reserveMin:40000,cushionTarget:50000};
 s.goals=[{id:'goal',title:'Поездка',priority:1,target:1000000,weekly:0,mode:'manual',saved:0,history:[]}];
 return s;
};
const tx=(id,kind,amount,date=today,links={})=>({id,kind,amount,date,title:id,created:1,category:kind==='expense'?'Продукты':'Доход',note:'',...links});
const q=s=>M.dashboard(s,today);
const review=s=>M.summary(s,today,today);
const lock=s=>M.observe(s,q(s));
let count=0;
function test(name,check){check();count++;console.log('OK '+name);}

test('Исходные операции и версия формата для старой резервной копии сохраняются',()=>{
 const s=F.empty();s.settings.opening=6000000;s.tx=[tx('a','expense',65000)];
 assert.ok(M.valid(s));assert.equal(q(s).balance,5935000);assert.equal(q(s).limit,193548);
 assert.equal(s.manager,undefined);assert.equal(lock(s).version,2);
 assert.deepEqual(lock(s).tx,s.tx);
});
test('Лимит ограничивает самый напряжённый день 30-дневного прогноза с точностью до копейки',()=>{
 const s=fixture(), d=q(s);
 assert.equal(d.balance,1500000);assert.equal(d.maximum,1430000);assert.equal(d.limit,91904);
 assert.equal(d.forecast.habitualToday,100000);assert.equal(d.forecast.rows.length,31);
 assert.equal(d.forecast.gap,0);assert.equal(d.forecast.minimumLoan,0);
 const low=d.forecast.rows.find(x=>x.date==='2026-12-29');
 assert.equal(low.balance,16);assert.ok(d.forecast.rows.every(x=>x.balance>=0));
 assert.ok(low.balance-F.days(F.add(today,-1),low.date)<0);
 assert.equal(d.forecast.habitualFirstGap,'2026-12-28');assert.equal(d.forecast.habitualGap,170000);
});
test('Фактические траты меняют остаток и завтрашний прогноз, привычная сумма берётся отдельно',()=>{
 const s=lock(fixture());s.tx.push(tx('a','expense',65000));
 assert.equal(q(s).daily,26904);assert.equal(q(s).limit,91904);
 assert.equal(q(s).forecast.tomorrowBudget,93250);assert.equal(q(s).forecast.habitualToday,100000);
 assert.equal(review(s).savings,26904);assert.equal(review(s).totalSpent,65000);
 assert.deepEqual(review(s).suggestion,{future:5381,reserve:21523,cushion:0,goals:[]});
});
test('Лимит обновляется при изменении зарплаты, даты платежа и записи расходов задним числом',()=>{
 let s=fixture();
 s.manager.journal=[{date:today,limit:100000,reserve:70000,gap:170000,predicted:100000}];
 s=lock(s);
 assert.equal(s.manager.journal[0].limit,100000);assert.equal(s.manager.journal[0].safeLimit,91904);
 s.manager.salaries[0].amount+=1000000;
 s.bills[0].due='2026-12-31';
 s.tx.push(tx('retro','expense',40000,'2026-12-08'));
 assert.equal(q(s).limit,231666);
 assert.equal(review(s).limit,231666);
 assert.notEqual(q(s).forecast.tomorrowBudget,96500);
 assert.notEqual(M.dashboard(s,tomorrow).limit,231666);
 const updated=lock(s);
 assert.deepEqual(updated.manager.journal,[{...s.manager.journal[0],safeLimit:231666}]);
 assert.equal(lock(updated),updated);
});
test('Нулевой расход оставляет всю экономию ликвидной и пополняет оперативный резерв при риске',()=>{
 const s=lock(fixture()), r=review(s);
 assert.equal(r.savings,91904);assert.equal(r.suggestion.future,18381);assert.equal(r.suggestion.reserve,73523);
 const settled=M.setReview(s,today,r.suggestion,today);
 assert.equal(q(settled).reserve,73523);assert.equal(q(settled).balance,q(s).balance);assert.equal(q(settled).free,q(s).free);
 assert.equal(q(settled).forecast.habitualGap,70000);assert.equal(q(settled).forecast.gap,0);
 assert.equal(q(settled).daily,0);
});
test('Перерасход вычитается из фиксированного бюджета, а будущие дни делят фактический остаток',()=>{
 const s=lock(fixture());s.tx.push(tx('a','expense',150000));
 const d=q(s);
 assert.equal(d.daily,0);assert.equal(review(s).overspend,58096);assert.equal(review(s).savings,0);
 assert.equal(d.forecast.tomorrowBudget,89000);assert.equal(d.forecast.minimumLoan,0);
 assert.equal(M.dashboard(s,tomorrow).limit,89000);
});
test('Будущая зарплата в прогнозе за сегодня не увеличивает доступную сумму',()=>{
 const s=F.empty();s.settings.opening=100000;s.manager={...M.empty(),salaries:[{id:'p',title:'Доход',date:today,amount:5000000}]};
 assert.equal(q(s).maximum,100000);assert.equal(q(s).limit,100000);assert.equal(q(s).balance,100000);
 assert.equal(q(s).forecast.rows[0].income,5000000);
});
test('Изменение только желаемого резерва не меняет лимит, деньги или нужную сумму покрытия',()=>{
 const s=fixture(), a=q(s);
 s.manager.reserveMin=10000000;
 const b=q(s);
 assert.equal(b.reserveTarget,10000000);assert.equal(b.reserve,a.reserve);
 assert.equal(b.free,a.free);assert.equal(b.limit,a.limit);
 assert.equal(b.forecast.minimumLoan,a.forecast.minimumLoan);
});
test('При нехватке безопасный лимит обнуляется, незакрытая цель резерва не раздувает сумму покрытия',()=>{
 const s=fixture();s.bills[0].amount=7000000;
 const d=q(s);
 assert.equal(d.limit,0);assert.equal(d.daily,0);assert.equal(d.forecast.gap,570000);
 assert.equal(d.forecast.minimumLoan,570000);assert.equal(d.forecast.firstGap,'2026-12-26');
 s.manager.reserveMin=0;assert.equal(q(s).forecast.minimumLoan,570000);
});
test('Резерв, подушка и цели доступны для распределения при покрытых платежах',()=>{
 const s=lock(plentiful()), d=q(s), r=review(s);
 assert.equal(d.forecast.gap,0);assert.equal(d.forecast.habitualGap,0);
 assert.equal(r.suggestion.reserve,40000);assert.equal(r.suggestion.cushion,50000);
 const extra=r.savings-r.suggestion.reserve-r.suggestion.cushion;
 assert.deepEqual(r.suggestion.goals,[{id:'goal',amount:extra}]);
 assert.equal(r.basis.funding.extra,r.savings-r.suggestion.reserve);
 assert.equal(M.reviewTotal(r.suggestion),r.savings);
 const updated=M.setReview(s,today,r.suggestion,today);
 assert.equal(q(updated).balance,d.balance);assert.equal(q(updated).reserve,40000);assert.equal(q(updated).cushion,50000);
 assert.equal(updated.goals[0].saved,extra);assert.deepEqual(updated.tx,s.tx);
 assert.equal(q(updated).forecast.gap,0);assert.ok(M.valid(updated));
 const undone=M.release(updated,today);
 assert.equal(q(undone).cushion,0);assert.equal(q(undone).reserve,0);assert.equal(undone.goals[0].saved,0);
});
test('При риске распределение в цели и подушку отклоняется, оперативный резерв доступен',()=>{
 const s=lock(fixture());s.goals=plentiful().goals;
 const before=JSON.stringify(s);
 for(const allocation of [{cushion:100},{goals:[{id:'goal',amount:100}]}]){
  assert.throws(()=>M.setReview(s,today,{future:0,reserve:0,cushion:0,goals:[],...allocation},today),/сохранить для расходов/);
 }
 assert.equal(JSON.stringify(s),before);assert.equal(q(s).goalPlan,0);
 const kept=M.setReview(s,today,{future:0,reserve:100,cushion:0,goals:[]},today);
 assert.equal(q(kept).reserve,100);assert.equal(q(kept).free,q(s).free);
});
test('Пополнение оперативного резерва разрешено даже при неизбежном разрыве и не увеличивает заём',()=>{
 const s=lock(fixture());s.bills[0].amount=7000000;
 const initial=q(s);
 assert.equal(initial.forecast.minimumLoan,570000);
 assert.equal(review(s).savings,0); // No fictitious savings after the bill change.
 const previous=F.add(today,-1);
 s.manager.journal.unshift({...s.manager.journal[0],date:previous});
 const proposed=M.summary(s,previous,today).suggestion;
 assert.equal(proposed.reserve,73523);
 const updated=M.setReview(s,previous,proposed,today);
 assert.equal(q(updated).reserve,73523);assert.equal(q(updated).forecast.minimumLoan,initial.forecast.minimumLoan);
 assert.equal(q(updated).free,initial.free);assert.equal(q(updated).balance,initial.balance);assert.deepEqual(updated.tx,s.tx);
});
test('При риске резерв округляется до копейки, достижение цели перенаправляет остаток на расходы',()=>{
 const s=lock(fixture()), previous=F.add(today,-1);
 s.manager.reviews.push({date:previous,applied:previous,status:'accepted',limit:100000,spent:0,future:0,reserve:90000,goals:[]});
 s.tx.push(tx('spend','expense',18162));
 assert.equal(review(s).savings,73742);
 assert.deepEqual(review(s).suggestion,{future:14749,reserve:58993,cushion:0,goals:[]});
 const expected=M.setReview(s,today,review(s).suggestion,today);
 assert.equal(q(expected).reserve,148993);
 s.manager.reserveMin=92000;
 assert.deepEqual(review(s).suggestion,{future:71742,reserve:2000,cushion:0,goals:[]});
 s.manager.reserveMin=90000;
 assert.deepEqual(review(s).suggestion,{future:73742,reserve:0,cushion:0,goals:[]});
 s.manager.reserveMin=0;
 assert.equal(review(s).suggestion.reserve,58993);
});
test('Частичное и полное высвобождение резерва меняют только его распределение',()=>{
 const s=lock(fixture()), reserved=M.setReview(s,today,{future:0,reserve:10000,goals:[]},today);
 const part=M.releaseReserve(reserved,3500,today,'a',1);
 const full=M.releaseReserve(part,6500,today,'b',2);
 assert.equal(q(part).reserve,6500);assert.equal(q(full).reserve,0);
 for(const updated of [part,full]){
  assert.equal(q(updated).balance,q(s).balance);assert.equal(q(updated).free,q(s).free);
  assert.equal(q(updated).forecast.minimumLoan,q(s).forecast.minimumLoan);assert.deepEqual(updated.tx,s.tx);assert.ok(M.valid(updated));
 }
 assert.throws(()=>M.releaseReserve(full,1,today,'c'),/превышает/);
 const fresh=M.setReview(M.release(full,today),today,{future:0,reserve:2000,goals:[]},today);
 assert.equal(q(fresh).reserve,2000);
});
test('Расход из оперативного резерва записывается один раз, правка и удаление возвращают разницу',()=>{
 const s=lock(fixture()), reserved=M.setReview(s,today,{future:0,reserve:10000,goals:[]},today);
 const expense=tx('use','expense',4000);
 const used=M.spendReserve(reserved,expense);
 assert.equal(q(used).reserve,6000);assert.equal(q(used).balance,q(s).balance-4000);
 assert.equal(q(used).todaySpent,4000);assert.equal(used.tx.length,1);
 const edited=M.spendReserve(used,{...expense,amount:2500});
 assert.equal(q(edited).reserve,7500);assert.equal(q(edited).balance,q(s).balance-2500);assert.equal(edited.tx.length,1);
 assert.equal(q({...edited,tx:[]}).reserve,10000);
 assert.throws(()=>M.spendReserve(edited,{...expense,id:'extra',amount:7501}),/превышает/);
 assert.ok(M.valid(edited));
});
test('При дефиците наличных высвобождается только покрытая деньгами часть резерва',()=>{
 const s=lock(fixture()), reserved=M.setReview(s,today,{future:0,reserve:10000,goals:[]},today);
 reserved.settings.opening=75000;
 assert.equal(q(reserved).reserve,5000);
 const updated=M.releaseReserve(reserved,2000,today,'partial');
 assert.equal(q(updated).reserve,3000);assert.equal(q(updated).balance,75000);assert.ok(M.valid(updated));
});
test('Остаток прежнего лимита не становится доступными деньгами при резком ухудшении прогноза',()=>{
 const s=lock(fixture());
 s.settings.opening=0;
 const r=review(s);
 assert.equal(r.limit,0);assert.equal(r.savings,0);
 assert.equal(q(s).daily,0);assert.equal(r.available,0);
 assert.deepEqual(r.suggestion,{future:0,reserve:0,cushion:0,goals:[]});
 assert.throws(()=>M.setReview(s,today,{future:100,reserve:0,goals:[]},today),/превышает/);
});
test('Уточнение будущих дат и сумм меняет прогноз и не меняет текущий остаток',()=>{
 const s=lock(fixture());
 s.manager.salaries[0].amount+=1000000;
 assert.equal(q(s).forecast.habitualGap,0);
 s.manager.salaries[0].amount-=1000000;
 assert.equal(q(s).forecast.habitualGap,170000);
 s.bills[0].due='2026-12-31';assert.equal(q(s).forecast.habitualGap,0);
 assert.equal(q(s).balance,1500000);
});
test('Полученная зарплата отмечает план исполненным, фактическую дату можно изменить',()=>{
 const s=fixture();s.tx.push(tx('salary','income',5000000,'2026-12-08',{salaryId:'p1'}));
 assert.equal(q(s).balance,6500000);
 assert.equal(q(s).forecast.rows.find(r=>r.date==='2026-12-15').income,0);
 assert.equal(q(s).forecast.nextSalary.id,'p2');assert.ok(M.valid(s));
 s.tx[0].date='2026-12-09';assert.equal(q(s).balance,6500000);
 s.tx.pop();assert.equal(q(s).balance,1500000);assert.equal(q(s).forecast.nextSalary.id,'p1');
});
test('Получение займа и частичный возврат обновляют баланс, обязательство и сумму покрытия',()=>{
 const s=fixture();s.bills[0].amount=7000000;
 s.manager.loans=[{id:'loan',title:'Заём',due:'2026-12-31'}];
 s.tx.push(tx('receipt','income',700000,today,{loanId:'loan'}));
 assert.equal(q(s).balance,2200000);assert.equal(q(s).forecast.minimumLoan,0);
 s.tx.push(tx('repayment','expense',500000,today,{loanId:'loan',category:'Обязательные платежи',oldReserve:0}));
 assert.ok(M.valid(s));assert.equal(q(s).balance,1700000);assert.equal(M.debts(s,today)[0].remaining,200000);
 assert.equal(q(s).forecast.rows.find(r=>r.date==='2026-12-31').mandatory,200000);
 assert.equal(q(s).forecast.minimumLoan,370000);assert.equal(q(s).todayBudgetSpent,0);
 s.tx.push(tx('last','expense',200000,today,{loanId:'loan',category:'Обязательные платежи'}));
 assert.equal(M.debts(s,today)[0].remaining,0);assert.equal(q(s).balance,1500000);assert.equal(q(s).forecast.minimumLoan,570000);
});
test('Поздний расход помечает распределение на пересмотр, повторное подтверждение заменяет его',()=>{
 const s=lock(fixture());s.tx.push(tx('first','expense',65000));
 let saved=M.setReview(s,today,review(s).suggestion,today);
 saved.tx.push(tx('late','expense',10000));
 assert.ok(review(saved).requiresCorrection);assert.equal(review(saved).savings,16904);
 const proposal=review(saved).suggestion;
 saved=M.setReview(saved,today,proposal,today);
 assert.equal(saved.manager.reviews[0].future,3381);assert.equal(saved.manager.reviews.length,1);
 assert.equal(M.setReview(saved,today,proposal,today),saved);
 saved=M.release(saved,today);assert.equal(q(saved).reserve,0);assert.equal(q(saved).daily,16904);
});
test('Правка вчерашней операции меняет экономию, зафиксированный исходный лимит сохраняется',()=>{
 let s=plentiful();const yesterday='2026-12-08';
 const fixed=M.dashboard(s,yesterday).limit;
 s=M.observe(s,M.dashboard(s,yesterday));
 s.tx.push(tx('edit','expense',65000,yesterday));
 const r=M.summary(s,yesterday,today);
 assert.equal(r.savings,fixed-65000);
 const confirmed=M.setReview(s,yesterday,r.suggestion,today);
 confirmed.tx[0].amount=90000;
 assert.ok(M.summary(confirmed,yesterday,today).requiresCorrection);
 assert.equal(M.summary(confirmed,yesterday,today).savings,fixed-90000);
 confirmed.tx.pop();
 assert.equal(M.summary(confirmed,yesterday,today).savings,fixed);
});
test('Старое распределение и накопления доступны после обновления',()=>{
 const s=fixture(),yesterday=F.add(today,-1);
 delete s.manager.cushionTarget;
 s.manager.reviews.push({date:yesterday,applied:yesterday,status:'accepted',limit:100000,spent:65000,loan:134000,future:5000,reserve:10000,goals:[{id:'goal',amount:20000}]});
 s.goals=[{...plentiful().goals[0],saved:20000,history:[{date:yesterday,reviewDate:yesterday,amount:20000}]}];
 assert.ok(M.valid(s));const updated=lock(s);
 assert.deepEqual(updated.manager.reviews,s.manager.reviews);assert.deepEqual(updated.goals,s.goals);
 assert.equal(q(updated).reserve,10000);assert.equal(M.summary(updated,yesterday,today).limit,100000);
});
test('Старая цель-подушка включена в одну строку распределения без двойной защиты и остаётся в истории',()=>{
 const s=lock(plentiful());
 const pillow={...s.goals[0],id:'pillow',title:' Финансовая   подушка ',saved:30000,
  history:[{date:today,amount:30000,reviewDate:today}]};
 s.settings.safety=10000;
 s.goals.push(pillow);
 const r={date:today,applied:today,status:'accepted',limit:Math.floor((s.settings.opening-s.settings.safety)/31),spent:0,future:5000,reserve:10000,cushion:20000,
  goals:[{id:'pillow',amount:30000}]};
 s.manager.reviews.push(r);
 assert.deepEqual(M.allocationView(s,r),{future:5000,reserve:10000,cushion:50000,goals:[]});
 assert.deepEqual(M.personalGoals(s).map(goal=>goal.id),['goal']);
 assert.equal(q(s).cushion,60000);assert.equal(q(s).goalSaved,0);
 assert.equal(q(s).free,q(s).balance-60000);
 assert.equal(M.setReview(s,today,M.allocationView(s,r),today),s);
 const revised=M.setReview(s,today,{...M.allocationView(s,r),future:10000},today);
 assert.deepEqual(revised.goals.find(g=>g.id==='pillow').history,pillow.history);
 assert.equal(q(revised).cushion,60000);assert.ok(M.valid(JSON.parse(JSON.stringify(revised))));
});
test('Резерв обязательного платежа освобождается один раз, оплата не уменьшает дневной лимит повторно',()=>{
 const s=F.empty();s.settings.opening=1000000;s.settings.safety=50000;
 s.bills=[{id:'bill',title:'Платёж',amount:300000,due:'2026-12-11',anchor:11,monthly:false,split:false,reserved:300000,paid:false}];
 const before=q(s);
 assert.equal(before.maximum,650000);
 assert.equal(before.forecast.rows[2].released,300000);
 s.tx.push(tx('payment','expense',300000,today,{billId:'bill',oldReserve:300000,budgetCovered:300000,category:'Обязательные платежи'}));
 s.bills[0].paid=true;s.bills[0].reserved=0;
 assert.equal(q(s).todayBudgetSpent,0);assert.equal(q(s).daily,before.daily);
});
test('Прогноз повторяет месячный платёж по исходному дню, включая короткий февраль',()=>{
 const s=F.empty();s.settings.opening=1000000;
 s.bills=[{id:'bill',title:'Платёж',amount:300000,due:'2027-01-31',anchor:31,monthly:true,split:false,reserved:0,paid:false}];
 const projected=M.dashboard(s,'2027-01-30').forecast.rows;
 assert.deepEqual(projected.filter(x=>x.mandatory).map(x=>x.date),['2027-01-31','2027-02-28']);
});
test('Отмена перевода на цель учитывает последующий ручной возврат',()=>{
 const s=lock(plentiful());
 const saved=M.setReview(s,today,{future:0,reserve:0,goals:[{id:'goal',amount:30000}]},today);
 saved.goals[0].history.push({date:today,amount:-10000},{date:today,amount:25000});
 saved.goals[0].saved=45000;
 const reverted=M.release(saved,today);
 assert.equal(reverted.goals[0].saved,25000);
 assert.ok(!reverted.goals[0].history.some(x=>x.reviewDate));assert.ok(M.valid(reverted));
});
test('Экономию можно отложить, а распределение сверх её суммы отклоняется',()=>{
 const s=lock(fixture());s.tx.push(tx('a','expense',65000));
 assert.throws(()=>M.setReview(s,today,{future:26905,reserve:0,goals:[]},today),/превышает/);
 const deferred=M.deferReview(s,today,today);
 assert.equal(q(deferred).balance,q(s).balance);assert.equal(q(deferred).daily,26904);
 assert.equal(deferred.manager.reviews[0].status,'deferred');
});
test('Привычки различают будни и выходные, исключают разовые покупки и дают недельный прогноз',()=>{
 const s=F.empty();s.settings.weeklyLiving=700000;
 for(let i=14;i>0;i--){const d=F.add(today,-i);s.tx.push(tx(`d${i}`,'expense',[0,6].includes(F.parse(d).getDay())?10000:20000,d));}
 s.feedback.d1='разовый';
 const h=M.habits(s,today);
 assert.equal(h.preliminary,false);assert.equal(h.weekday,18000);assert.equal(h.weekend,10000);assert.equal(h.weekly,110000);
});
test('Аналитика рассчитывает экономию по сохранённому лимиту и сравнивает прогноз с фактом',()=>{
 let s=fixture();
 const a='2026-12-07', b='2026-12-08';
 s=M.observe(s,M.dashboard(s,a));s.tx.push(tx('groceries','expense',65000,b));
 s=M.observe(s,M.dashboard(s,b));
 const r=M.analytics(s,today);
 assert.equal(r.predictions,1);assert.equal(r.error,35000);assert.equal(r.week.days,2);
 const [first,second]=s.manager.journal;
 assert.equal(r.week.savings,first.safeLimit+second.safeLimit-65000);assert.equal(r.trend.length,2);
});
// A four-day bridge until the first salary, with no transaction history.
function bridge(){
 const s=F.empty();
 s.settings.opening=900200;s.settings.safety=500000;
 s.manager={...M.empty(),cushionTarget:25000000,
  journal:[{date:today,limit:0,safeLimit:0,reserve:0,gap:0,predicted:0}],
  salaries:[4,9].map((n,i)=>({id:'pay'+i,title:'Зарплата',date:F.add(today,n),amount:4000000}))};
 s.bills=[4,10].map((n,i)=>({id:'due'+i,title:'Платёж',due:F.add(today,n),anchor:9+n,amount:600000,monthly:false,paid:false,split:true,reserved:0}));
 s.goals=[{...plentiful().goals[0],mode:'fast',target:20000000}];
 return s;
}
test('Старый ноль заменяется прогнозом до зарплаты без истории и недельного плана',()=>{
 const s=bridge(),d=q(s);
 assert.equal(d.balance,900200);assert.equal(d.free,400200);assert.equal(d.cushion,500000);
 assert.equal(d.limit,100050);assert.equal(d.daily,100050);
 assert.equal(review(s).savings,d.daily);
 assert.equal(d.forecast.rows[3].balance,0);
 assert.equal(d.forecast.rows[4].income,4000000);assert.equal(d.forecast.rows[4].mandatory,600000);
 const updated=lock(s);
 assert.equal(updated.manager.journal[0].safeLimit,d.limit);
 assert.equal(lock(updated),updated);assert.ok(M.valid(updated));
});
test('Исправления начальных сумм, освобождение цели и даты поступления меняют только сегодняшний план',()=>{
 let s=bridge();
 const yesterday=F.add(today,-1);
 const past={...s.manager.journal[0],date:yesterday,safeLimit:120000};
 s.manager.journal.unshift({...past});
 s.settings.opening=s.settings.safety;
 s=lock(s);assert.equal(q(s).daily,0);
 s.settings.opening+=400000;
 s=lock(s);assert.equal(q(s).daily,100000);
 s.settings.safety+=40000;
 s=lock(s);assert.equal(q(s).daily,90000);
 s.goals[0].saved=40000;
 s=lock(s);assert.equal(q(s).daily,80000);
 s.goals[0].saved-=20000;
 s.goals[0].history.push({date:today,amount:-20000});
 s=lock(s);assert.equal(q(s).daily,85000);
 s.manager.salaries[0].date=F.add(today,5);
 s=lock(s);assert.equal(q(s).daily,0);assert.equal(q(s).forecast.gap,260000);
 s.bills[0].due=F.add(today,5);
 s=lock(s);assert.equal(q(s).daily,68000);
 assert.deepEqual(s.manager.journal[0],past);
 assert.equal(M.summary(s,yesterday,today).limit,past.safeLimit);
});
test('После расхода при создании, правке и удалении платежа вычитается вся покупка',()=>{
 let s=lock(bridge());
 s.tx.push(tx('shop','expense',25000));
 s=lock(s);assert.equal(q(s).daily,75050);assert.equal(q(s).limit,100050);
 s.bills.push({...s.bills[0],id:'extra',amount:40000,due:tomorrow});
 s=lock(s);assert.equal(q(s).daily,65050);
 s.bills.at(-1).amount=400200;
 s=lock(s);assert.equal(q(s).daily,0);assert.equal(review(s).savings,0);
 s.bills.at(-1).due=F.add(today,6);
 s=lock(s);assert.equal(q(s).daily,75050);
 s.bills.at(-1).due=tomorrow;s=lock(s);s.bills.pop();
 s=lock(s);assert.equal(q(s).daily,75050);
 s.tx[0].amount=35000;assert.equal(q(s).daily,65050);
 s.tx.pop();assert.equal(q(s).daily,100050);
});
test('Доход, его исправление, удаление и фактическая зарплата учитываются по одному разу',()=>{
 let s=lock(bridge());
 s.tx.push(tx('shop','expense',20000),tx('extra','income',40000));
 s=lock(s);assert.equal(q(s).daily,90050);
 s.tx.at(-1).amount=80000;
 s=lock(s);assert.equal(q(s).daily,100050);
 s.tx.pop();s=lock(s);assert.equal(q(s).daily,80050);
 s.tx.push(tx('received','income',4000000,today,{salaryId:'pay0'}));
 s=lock(s);
 const d=q(s);
 assert.equal(d.balance,4880200);assert.equal(d.forecast.rows[4].income,0);
 assert.equal(d.forecast.nextSalary.id,'pay1');
 assert.equal(d.limit,Math.floor((4400200+4000000-1200000)/31));
 assert.equal(d.daily,d.limit-20000);
});
test('Пересчёт после распределения не возвращает резерв, взнос в подушку, цели и деньги на будущее',()=>{
 let s=lock(plentiful());s.tx.push(tx('food','expense',35000));
 const original=q(s).limit;
 const allocation={reserve:10000,cushion:20000,future:30000,goals:[{id:'goal',amount:15000}]};
 s=lock(M.setReview(s,today,allocation,today));
 assert.equal(q(s).limit,original);assert.equal(q(s).daily,original-35000-75000);
 const saved=JSON.stringify(s.manager.reviews);
 s.tx.push(tx('income','income',310000),tx('late','expense',1000));
 s=lock(s);
 assert.equal(q(s).limit,original+10000);
 assert.equal(q(s).daily,original+10000-36000-75000);
 assert.equal(q(s).forecast.rows[0].spending,q(s).daily);
 assert.equal(review(s).savings,original+10000-36000);assert.ok(review(s).requiresCorrection);
 assert.equal(JSON.stringify(s.manager.reviews),saved);
 assert.equal(lock(s),s);assert.equal(q(s).reserve,10000);assert.equal(q(s).cushion,20000);
 const updated=lock(M.setReview(s,today,review(s).suggestion,today));
 assert.equal(q(updated).daily,0);assert.equal(updated.manager.reviews.length,1);
 assert.equal(q(updated).limit,q(s).limit);assert.equal(q(updated).balance,q(s).balance);
});
test('Повседневные расходы любой величины не увеличивают дневной план',()=>{
 let s=lock(bridge()),spent=0;
 for(const amount of [1,5022,65000,30027,400000]){
  spent+=amount;s.tx.push(tx(String(amount),'expense',amount));
  s=lock(s);
  assert.equal(q(s).limit,100050);
  assert.equal(q(s).daily,Math.max(0,100050-spent));
  assert.equal(review(s).savings,q(s).daily);
 }
});
console.log(`Всего ${count} проверок финансового управляющего`);
