'use strict';
const assert=require('node:assert/strict');
const F=require('./finance.js'),M=require('./manager.js'),A=M.analyst,I=A.income;
const t='2026-03-29',day=i=>F.add(t,i);
let count=0;
function test(name,check){check();count++;console.log('OK '+name)}
const state=()=>{
 const s=F.empty();s.manager=M.empty();s.settings.opening=20000000;s.settings.weeklyLiving=350000;
 return s;
};
const view=s=>M.dashboard(s,t);
const summary=s=>M.summary(s,t,t);
function receipt(s,n,amount,source='Работа',kind='regular',shift=0,expected=amount){
 const id='id'+s.tx.length,attributes={incomeType:kind,source,frequency:'month'};
 s.manager.salaries.push({id,title:source,date:day(n),amount:expected,...attributes});
 s.tx.push({id,kind:'income',amount,date:day(n+shift),created:1,category:'Доход',title:source,salaryId:id,...attributes});
}
const periods=[-92,-60,-30];
const goal=(id,priority=1)=>({id,title:id,priority,weekly:10000,target:1000000,saved:10000,mode:'manual',history:[{date:day(-1),amount:10000}]});
test('Разовая продажа, премия и заём не меняют оценку регулярного дохода',()=>{
 const s=state();periods.forEach(n=>receipt(s,n,500000));
 const q=view(s);
 receipt(s,-4,12000000,'Продажа','once');
 receipt(s,-3,10000,'Премия','irregular',2);
 s.manager.loans.push({id:'l',title:'Долг',due:day(4)});
 s.tx.push({id:'loan',kind:'income',loanId:'l',amount:10000,category:'Доход',title:'Заём',date:t});
 assert.deepEqual(view(s).history.sources,q.history.sources);
 assert.equal(view(s).balance,q.balance+12020000);
 assert.equal(view(s).history.sources.status,'stable');
 assert.equal(M.debts(s,t)[0].remaining,10000);
});
test('Аванс и зарплата сравниваются с собственными датами и суммами',()=>{
 const s=state();
 for(const n of periods){receipt(s,n,120000,'Аванс');receipt(s,n+14,990000,'Зарплата')}
 let h=I.profile(s,t);
 assert.deepEqual(h.sources.map(x=>x.status),['stable','stable']);
 s.tx.forEach(x=>{x.source='Работа';x.frequency='twice'});
 h=I.profile(s,t);
 assert.equal(h.sources[0].short,0);assert.equal(h.status,'stable');
});
test('Будущая регулярная выплата и короткая история не считаются нестабильными',()=>{
 const s=state();s.manager.salaries.push({id:'p',title:'Оклад',source:'Работа',incomeType:'regular',frequency:'month',date:day(3),amount:3000000});
 const before=view(s);
 assert.equal(before.history.sources.status,'unknown');assert.equal(before.balance,s.settings.opening);
 assert.equal(before.forecast.rows[3].income,3000000);
 receipt(s,-27,3000000);
 assert.equal(view(s).history.sources.status,'preliminary');
 assert.equal(view(s).state.id,'stability');
});
test('Задержки и недоплаты учитываются по источнику. Ранний приход не является задержкой',()=>{
 const s=state();
 periods.forEach((n,i)=>receipt(s,n,300000,'Оклад','regular',i?6:-3,500000));
 const h=view(s).history.sources.sources[0];
 assert.equal(h.status,'unstable');assert.equal(h.matched,3);assert.equal(h.late,2);
 assert.equal(h.short,3);assert.equal(h.difference,-200000);assert.equal(h.shift,3);
});
test('Фактические записи с ручной периодичностью анализируются без календаря',()=>{
 const s=state();
 for(let i=1;i<=5;i++)s.tx.push({id:'f'+i,kind:'income',incomeType:'regular',title:'Оплата',source:'Проект',frequency:'week',amount:300000,date:day(-7*i)});
 const h=view(s).history.sources.sources[0];assert.equal(h.status,'stable');assert.equal(h.matched,0);
 assert.equal(h.interval,7);assert.equal(h.difference,null);
});
test('Старые зарплаты и обычные доходы не требуют перезаписи',()=>{
 const s=state();periods.forEach(n=>receipt(s,n,200000));
 for(const x of s.tx.concat(s.manager.salaries)){delete x.incomeType;delete x.source;delete x.frequency}
 s.tx.push({kind:'income',title:'Личные деньги',amount:100000,date:t,id:'old'});
 const copy=structuredClone(s);
 assert.equal(view(s).history.sources.sources[0].count,3);
 assert.equal(view(s).balance,s.settings.opening+700000);assert.ok(M.valid(s));assert.deepEqual(s,copy);
});
test('Будущий заём не покрывает обязательства до получения. После получения есть одно обязательство',()=>{
 const s=state();s.settings.opening=1000;
 s.manager.salaries=[{id:'p',title:'Кредит',date:day(1),incomeType:'borrowed',amount:100000}];
 s.bills=[{id:'bill',amount:50000,due:day(3),paid:false,reserved:0,monthly:false}];
 assert.equal(view(s).forecast.gap,49000);
 s.tx.push({id:'t',kind:'income',incomeType:'borrowed',title:'Кредит',date:t,amount:100000,salaryId:'p',loanId:'l'});
 s.manager.loans.push({id:'l',title:'Кредит',due:day(5)});
 assert.equal(M.salaries(s,t).length,0);assert.equal(view(s).balance,101000);
 assert.equal(view(s).forecast.rows[5].mandatory,100000);assert.ok(M.valid(s));
 const duplicate={...s.tx[0],id:'other'};s.tx.push(duplicate);assert.equal(M.valid(s),false);
});
test('Контрольный остаток плана не ограничивает дополнительное пополнение',()=>{
 // Isolate the allocation stage. The reported 30-day ceiling is an input.
 const q={date:t,free:500000,reserveTarget:700000,reserve:100703,cushionTarget:30000000,cushion:100000,
  history:{weekly:700000,preliminary:false,stableIncome:false,overdue:1},
  forecast:{gap:0,habitualGap:0,nextSalary:{date:day(2)},habitualToday:100000,overdue:[],undatedDebts:[],
   rows:Array.from({length:31},()=>({mandatory:0,released:0,ordinary:100000}))},
  goals:[{...goal('Подушка'),added:9463,allocation:537,transferDays:1},
   {...goal('Цель'),added:10000,allocation:0,transferDays:1}]};
 const run=(cash,headroom)=>A.allocate({},q,cash,cash,headroom,[q.goals[1]]);
 const {suggestion:a,basis:b}=run(57552,25899);
 assert.equal(a.reserve,31653);assert.equal(b.need,599297);
 assert.equal(b.plan,537);assert.equal(b.capacity,25899);assert.equal(b.horizon,2);assert.equal(b.gross,0);
 assert.equal(a.cushion,13218);assert.equal(a.goals[0].amount,12681);
 assert.deepEqual(b.funding,{planned:537,extra:25362});assert.equal(M.reviewTotal(a),57552);
 assert.equal(run(20000,2100).basis.funding.extra,1563);
 assert.equal(run(57552,300).basis.funding.extra,0);
});
test('Выполненный план, приоритеты, ограничение цели и компенсация после отмены',()=>{
 const s=state();s.goals=[goal('Низкий',3),{...goal('Высокий'),target:13000}];
 const q=view(s),r=summary(s);
 assert.equal(r.basis.week.percent,100);assert.equal(r.basis.plan,0);
 assert.equal(r.basis.funding.planned,0);assert.ok(r.basis.funding.extra>0);
 assert.equal(r.suggestion.goals[0].amount,3000);assert.equal(r.suggestion.goals[0].id,'Высокий');
 assert.ok(r.suggestion.goals[1].amount>0);
 const accepted=M.setReview(s,t,r.suggestion,t);
 assert.equal(M.setReview(accepted,t,r.suggestion,t),accepted);
 assert.equal(view(accepted).balance,q.balance);assert.equal(view(accepted).daily,0);
 assert.equal(A.weekPlan(accepted,view(accepted)).total,0);
 assert.deepEqual(M.release(accepted,t).goals,s.goals);
 assert.ok(M.valid(JSON.parse(JSON.stringify(accepted))));
});
test('Изменение решения заменяет прошлый взнос без удвоения',()=>{
 const s=state();s.goals=[goal('Учёба')];
 let updated=M.setReview(s,t,summary(s).suggestion,t);
 updated=M.setReview(updated,t,{future:0,reserve:0,cushion:500,goals:[{id:'Учёба',amount:1500}]},t);
 assert.equal(updated.goals[0].saved,11500);assert.equal(updated.manager.reviews.length,1);
 assert.deepEqual(updated.manager.reviews[0].funding,{planned:0,extra:2000});
 assert.equal(view(updated).daily,view(s).daily-2000);
 assert.equal(view(updated).balance,view(s).balance);
});
test('Расчётный резерв ограничен, ручной ориентир имеет приоритет',()=>{
 const s=state();periods.forEach(n=>receipt(s,n,2000000));
 const g=view(s).reserveGuide;
 assert.equal(g.duration,5);assert.equal(g.target,250000);
 s.manager.reviews=[{date:day(-1),applied:day(-1),limit:500000,spent:0,status:'accepted',future:0,goals:[],reserve:250000}];
 assert.equal(view(s).reserveGuide.coverage,5);assert.equal(summary(s).suggestion.reserve,0);
 s.manager.reserveMin=251000;assert.equal(summary(s).suggestion.reserve,1000);
 assert.equal(view(s).reserveGuide.need,1000);
 s.manager.reserveMin=500;assert.equal(summary(s).suggestion.reserve,0);assert.equal(view(s).reserve,250000);
});
test('При риске гибкий резерв не растёт сверх автоматического ориентира',()=>{
 const s=state();s.settings.opening=1200000;s.goals=[goal('Курс')];
 assert.ok(view(s).forecast.habitualGap>0);
 const target=view(s).reserveGuide.target;
 s.manager.reviews=[{date:day(-1),applied:day(-1),status:'accepted',limit:target,spent:0,future:0,goals:[],reserve:target}];
 const r=summary(s);assert.equal(r.suggestion.reserve,0);assert.equal(r.suggestion.cushion,0);
 assert.equal(r.suggestion.goals.length,0);assert.equal(r.suggestion.future,r.available);
 assert.ok(view(s).reserveGuide.duration<=14);
});
test('Валидация не допускает подмену типа и неподкреплённый заём',()=>{
 const s=state();receipt(s,-1,10000);
 s.tx[0].incomeType='unknown';assert.ok(!M.valid(s));
 s.tx[0].incomeType='borrowed';assert.ok(!M.valid(s));
 s.tx[0].incomeType='regular';s.manager.salaries[0].frequency='bad';assert.ok(!M.valid(s));
});
console.log('Всего '+count+' проверок доходов и взносов');
