'use strict';
const assert=require('node:assert/strict');
const F=require('./finance.js');
const M=require('./manager.js');
const today='2026-12-09';
const fixture=()=>{
 const s=F.empty();
 s.settings.opening=1500000;
 s.settings.safety=70000;
 s.manager={...M.empty(),limit:100000,reserveMin:400000,salaries:[
  {id:'p1',title:'Зарплата 15 декабря',date:'2026-12-15',amount:5000000},
  {id:'p2',title:'Зарплата 30 декабря',date:'2026-12-30',amount:6000000},
 ]};
 s.bills=[{id:'rent',title:'Обязательный платёж',amount:4500000,due:'2026-12-26',anchor:26,monthly:false,split:true,reserved:0,paid:false}];
 return s;
};
const tx=(id,kind,amount,date=today,links={})=>({id,kind,amount,date,title:id,created:1,category:kind==='expense'?'Продукты':'Доход',note:'',...links});
const q=s=>M.dashboard(s,today);
const review=s=>M.summary(s,today,today);
let count=0;
function test(name,check){check();count++;console.log('OK '+name);}

test('Старый формат данных читается без преобразования, дневной остаток совпадает',()=>{
 const s=F.empty();s.settings.opening=6000000;s.tx=[tx('a','expense',65000)];
 assert.ok(M.valid(s));assert.equal(q(s).daily,F.snapshot(s,today).daily);assert.equal(s.manager,undefined);
});
test('Прогноз находит кассовый разрыв, не прибавляя плановые зарплаты к текущим деньгам',()=>{
 const s=fixture(), d=q(s);
 assert.equal(d.balance,1500000);assert.equal(d.limit,100000);assert.equal(d.forecast.rows.length,31);
 assert.equal(d.forecast.firstGap,'2026-12-28');assert.equal(d.forecast.minimumLoan,170000);
 assert.equal(d.forecast.recommended,500000);assert.equal(d.forecast.returnDate,'2026-12-30');
 assert.deepEqual(d.forecast.alternative,{cap:91904,gap:0});assert.equal(d.state.id,'risk');
});
test('650 ₽ расхода оставляют 350 ₽, из которых 280 ₽ рекомендуются в резерв',()=>{
 const s=fixture();s.tx.push(tx('a','expense',65000));
 assert.equal(q(s).daily,35000);
 const r=review(s);assert.equal(r.savings,35000);assert.equal(r.totalSpent,65000);
 assert.deepEqual(r.suggestion,{future:7000,reserve:28000,goals:[]});
});
test('Нулевой расход оставляет весь дневной бюджет, подтверждение улучшает прогноз доступных денег',()=>{
 const s=fixture(), r=review(s);
 assert.equal(r.savings,100000);assert.equal(r.suggestion.reserve,80000);
 const settled=M.setReview(s,today,r.suggestion,today);
 assert.equal(q(settled).reserve,80000);assert.equal(q(settled).balance,q(s).balance);
 assert.equal(q(settled).forecast.minimumLoan,q(s).forecast.minimumLoan-20000);
 assert.equal(q(settled).daily,0);
});
test('Перерасход 1 500 ₽ даёт превышение 500 ₽ и понижает завтрашний лимит',()=>{
 const s=fixture(), original=q(s);s.tx.push(tx('a','expense',150000));
 const d=q(s);
 assert.equal(d.daily,0);assert.equal(review(s).overspend,50000);
 assert.equal(d.forecast.minimumLoan,original.forecast.minimumLoan+50000);
 assert.equal(M.dashboard(s,'2026-12-10').limit,91666);
});
test('Перерасход на 300 ₽ делится на пять оставшихся дней',()=>{
 const s=F.empty();s.settings.opening=10000000;s.manager={...M.empty(),limit:100000};
 s.tx.push(tx('a','expense',130000,'2026-12-10'));
 assert.equal(M.dashboard(s,'2026-12-11').limit,94000);
 s.tx.push(tx('b','expense',94000,'2026-12-11'));
 assert.equal(M.dashboard(s,'2026-12-12').limit,94000);
});
test('Прогноз разрыва снижает автоматический лимит, когда накоплена история расходов',()=>{
 const s=fixture();s.manager.limit=null;s.settings.opening+=1400000;
 for(let i=14;i>0;i--)s.tx.push(tx(`day${i}`,'expense',100000,F.add(today,-i)));
 const d=q(s);
 assert.equal(d.history.preliminary,false);
 assert.equal(d.forecast.minimumLoan,170000);
 assert.equal(d.limit,91904);
 assert.equal(review(s).limit,d.limit);
});
test('Стабильность и благополучие предлагают заданное распределение',()=>{
 const stable=F.empty();stable.settings.opening=20000000;stable.manager={...M.empty(),limit:100000};
 stable.goals.push({id:'goal',title:'Поездка',priority:1,target:1000000,weekly:0,mode:'manual',saved:0,history:[]});
 assert.equal(q(stable).state.id,'stability');
 assert.deepEqual(review(stable).suggestion,{future:50000,reserve:30000,goals:[{id:'goal',amount:20000}]});
 stable.goals[0].weekly=15000;
 for(let i=14;i>0;i--)stable.tx.push(tx(`day${i}`,'expense',100000,F.add(today,-i)));
 assert.equal(q(stable).state.id,'wellbeing');
 assert.deepEqual(review(stable).suggestion,{future:20000,reserve:30000,goals:[{id:'goal',amount:50000}]});
});
test('Изменение ожидаемой зарплаты и перенос платежа обновляют прогноз без изменения фактического остатка',()=>{
 const s=fixture(), baseline=q(s).forecast.minimumLoan;
 s.manager.salaries[0].amount+=1000000;
 assert.equal(q(s).forecast.minimumLoan,0);
 s.manager.salaries[0].amount-=1000000;
 assert.equal(q(s).forecast.minimumLoan,baseline);
 s.bills[0].due='2026-12-31';assert.equal(q(s).forecast.minimumLoan,0);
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
test('Получение займа и частичный возврат обновляют баланс, долг и прогноз',()=>{
 const s=fixture(), orig=q(s).forecast.minimumLoan;
 s.manager.loans=[{id:'loan',title:'Заём',due:'2026-12-31'}];
 s.tx.push(tx('receipt','income',250000,today,{loanId:'loan'}));
 assert.equal(q(s).balance,1750000);assert.equal(q(s).forecast.minimumLoan,0);assert.equal(M.debts(s,today)[0].remaining,250000);
 s.tx.push(tx('repayment','expense',100000,today,{loanId:'loan',category:'Обязательные платежи',oldReserve:0}));
 assert.ok(M.valid(s));assert.equal(q(s).balance,1650000);assert.equal(M.debts(s,today)[0].remaining,150000);
 assert.equal(q(s).forecast.rows.find(r=>r.date==='2026-12-31').mandatory,150000);
 assert.equal(q(s).forecast.minimumLoan,orig-150000);
 s.tx.push(tx('last','expense',150000,today,{loanId:'loan',category:'Обязательные платежи'}));
 assert.equal(M.debts(s,today)[0].remaining,0);assert.equal(q(s).balance,1500000);assert.equal(q(s).forecast.minimumLoan,orig);
});
test('Расход после закрытия помечает распределение на пересмотр, повторное подтверждение заменяет его',()=>{
 const s=fixture();s.tx.push(tx('first','expense',65000));
 let saved=M.setReview(s,today,review(s).suggestion,today);
 assert.equal(q(saved).reserve,28000);
 saved.tx.push(tx('late','expense',10000));
 assert.ok(review(saved).requiresCorrection);assert.equal(review(saved).savings,25000);
 const proposal=review(saved).suggestion;
 saved=M.setReview(saved,today,proposal,today);
 assert.equal(q(saved).reserve,20000);assert.equal(saved.manager.reviews.length,1);
 assert.deepEqual(M.setReview(saved,today,proposal,today),saved);
 saved=M.release(saved,today);assert.equal(q(saved).reserve,0);assert.equal(q(saved).daily,25000);
});
test('Редактирование и удаление задним числом обновляют итоги и прогноз',()=>{
 const s=fixture(), yesterday='2026-12-08';
 s.tx.push(tx('edit','expense',65000,yesterday));
 const open=M.summary(s,yesterday,today), initialGap=q(s).forecast.gap;
 assert.equal(open.savings,35000);
 const confirmed=M.setReview(s,yesterday,open.suggestion,today);
 confirmed.tx[0].amount=90000;
 assert.ok(M.summary(confirmed,yesterday,today).requiresCorrection);
 assert.equal(M.summary(confirmed,yesterday,today).savings,10000);
 assert.ok(q(confirmed).forecast.gap>initialGap);
 confirmed.tx.pop();
 assert.equal(M.summary(confirmed,yesterday,today).savings,100000);
 assert.ok(q(confirmed).forecast.gap<initialGap);
});
test('Подтверждённый резерв платежа освобождается один раз, сэкономированные деньги остаются внутренними',()=>{
 const s=F.empty();s.settings.opening=1000000;s.settings.safety=50000;
 s.bills=[{id:'bill',title:'Платёж',amount:300000,due:'2026-12-11',anchor:11,monthly:false,split:false,reserved:300000,paid:false}];
 const before=q(s);
 assert.equal(before.forecast.rows[0].balance,650000);assert.equal(before.forecast.rows[2].balance,650000);
 assert.equal(before.balance,1000000);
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
test('Перевод на цель сохраняет фактический баланс и историю цели, отмена учитывает последующий возврат',()=>{
 const s=fixture();s.goals.push({id:'goal',title:'Поездка',priority:1,target:1000000,weekly:0,mode:'manual',saved:0,history:[]});
 const saved=M.setReview(s,today,{future:0,reserve:0,goals:[{id:'goal',amount:30000}]},today);
 assert.equal(q(saved).balance,q(s).balance);assert.equal(saved.goals[0].saved,30000);
 assert.equal(saved.tx.length,0);
 saved.goals[0].history.push({date:today,amount:-10000},{date:today,amount:25000});
 saved.goals[0].saved=45000;
 const reverted=M.release(saved,today);
 assert.equal(reverted.goals[0].saved,25000);
 assert.ok(!reverted.goals[0].history.some(x=>x.reviewDate));assert.ok(M.valid(reverted));
});
test('Распределение сверх доступной суммы отклоняется без частичного изменения данных',()=>{
 const s=fixture();s.tx.push(tx('a','expense',65000));
 const before=JSON.stringify(s);
 assert.throws(()=>M.setReview(s,today,{future:35001,reserve:0,goals:[]},today),/превышает/);
 assert.equal(JSON.stringify(s),before);
 const deferred=M.deferReview(s,today,today);
 assert.equal(q(deferred).balance,q(s).balance);assert.equal(q(deferred).daily,35000);
 assert.equal(deferred.manager.reviews[0].status,'deferred');
});
test('Привычки различают будни и выходные, исключают разовые покупки и дают недельный прогноз',()=>{
 const s=F.empty();
 for(let i=14;i>0;i--){const d=F.add(today,-i);s.tx.push(tx(`d${i}`,'expense',[0,6].includes(F.parse(d).getDay())?10000:20000,d));}
 s.feedback.d1='разовый';
 const h=M.habits(s,today);
 assert.equal(h.preliminary,false);assert.equal(h.weekday,18000);assert.equal(h.weekend,10000);assert.equal(h.weekly,110000);
});
test('Аналитика хранит предыдущий прогноз и показывает фактическую ошибку после завершения дня',()=>{
 let s=fixture();
 const a='2026-12-07', b='2026-12-08';
 s=M.observe(s,M.dashboard(s,a));s.tx.push(tx('groceries','expense',65000,b));
 s=M.observe(s,M.dashboard(s,b));
 const r=M.analytics(s,today);
 assert.equal(r.predictions,1);assert.equal(r.error,35000);assert.equal(r.week.days,2);assert.equal(r.week.savings,135000);
 assert.equal(r.trend.length,2);
});
console.log(`Всего ${count} проверок финансового управляющего`);
