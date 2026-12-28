'use strict';
const assert=require('node:assert/strict');
const F=require('./finance.js'),M=require('./manager.js'),A=M.analyst;
const t='2026-04-06',day=n=>F.add(t,n);
let tests=0;
function test(name,check){check();tests++;console.log('OK '+name)}
const tx=(id,amount,n=0,other={})=>({id,amount,date:day(n),created:new Date(day(n)+'T18:00:00').getTime(),
 kind:'expense',category:'СИГИ',title:'Киоск',note:'',...other});
const base=()=>{
 const s=F.empty();
 s.manager=M.empty();
 s.settings.opening=20000000;
 return s;
};
const daily=(n=90)=>{
 const s=base();
 s.tx=Array.from({length:n},(_,i)=>tx('a'+i,10000,-i-1));
 return s;
};
const bill=(amount,n)=>({id:'b',amount,title:'Связь',due:day(n),monthly:false,anchor:2,paid:false,split:false,reserved:0});
const salary=(id,n,amount=1000000)=>({id,date:day(n),amount,title:'Зарплата'});
const goal=(id='g')=>({id,title:'Поездка',saved:0,history:[],priority:1,mode:'manual',target:1000000,weekly:70000});
const result=s=>M.dashboard(s,t);
const summary=s=>M.summary(s,t,t);
test('Без истории нет выдуманных покупок или оценки вероятности',()=>{
 const s=base(),q=result(s);
 assert.equal(q.history.preliminary,true);
 assert.equal(A.pace(s,q).chance,null);
 assert.equal(A.behavior(s,t).payday,null);
 assert.ok(A.comfort(q).budget>0&&A.comfort(q).budget<q.limit);
 assert.equal(A.accuracy(s,t).count,0);
});
test('Окна 7, 14, 30 и 90 дней, медианы, даты зарплат и повторения',()=>{
 const s=daily();
 for(const n of [-15,-41,-75]){
  s.manager.salaries.push(salary('p'+n,n));
  s.tx.push(tx('p'+n,1000000,n,{salaryId:'p'+n,kind:'income'}),tx('b'+n,20000,n,{title:'Книги'}));
 }
 const b=A.behavior(s,t);
 assert.deepEqual(b.periods.map(x=>x.report.current.n),[7,14,30,90]);
 assert.equal(b.periods[3].report.current.median,10000);
 assert.equal(b.repeat[0].interval,1);assert.equal(b.payday.samples,3);
 assert.ok(b.payday.after>b.payday.other);assert.equal(result(s).history.stableIncome,true);
});
test('Пустые дни и перерасход по сохранённому плану',()=>{
 let s=daily(14);
 s.tx=s.tx.filter(x=>x.date<day(-4));
 for(let n=-14;n<0;n++)s.manager.journal.push({date:day(n),limit:4000,gap:0,reserve:0,predicted:10000});
 const w=A.comparison(s,day(-7),day(-1));
 assert.equal(w.current.zero,4);assert.equal(w.current.over,3);
 assert.equal(w.current.without,4);assert.equal(w.prior.n,w.current.n);assert.ok(w.comparable);
 assert.equal(w.current.excess,18000);assert.equal(w.changes[0].amount,-40000);
 assert.equal(A.comparison(s,day(-12),day(-2)).comparable,false);
});
test('Выброс не меняет привычный прогноз. Факт и явный ответ сохраняются',()=>{
 const s=daily(35),q=result(s);
 s.tx.push(tx('large',1200000,-1,{category:'Покупки'}));
 assert.equal(result(s).history.weekly,q.history.weekly);
 assert.equal(result(s).living.weekly,q.living.weekly);
 assert.equal(A.period(s,day(-1),day(-1)).expense,1210000);
 s.feedback.large='обычный';assert.ok(result(s).history.weekly>q.history.weekly);
 s.feedback.large='разовый';assert.equal(A.period(s,day(-1),day(-1)).once,1200000);
});
test('Скорость трат опирается на время ввода только в день покупки',()=>{
 const s=daily(20),q=result(s);
 assert.equal(A.pace(s,q,new Date(t+'T13:00')).end,10000);
 assert.equal(A.pace(s,q,new Date(t+'T19:00')).end,0);
 s.tx.forEach(x=>x.created=1);
 assert.equal(A.pace(s,result(s)).chance,null);
});
test('Доход раньше или позже плана учитывается один раз',()=>{
 for(const delta of [-5,3]){
  const s=base();s.manager.salaries=[salary('s',delta)];
  if(delta<0)assert.equal(A.issues(s,result(s))[0].screen,'calendar');
  s.tx.push(tx('received',1000000,0,{salaryId:'s',kind:'income'}));
  const q=result(s);assert.equal(q.balance,s.settings.opening+1000000);
  assert.equal(q.forecast.nextSalary,null);assert.equal(q.forecast.overdue.length,0);
 }
});
test('Сценарии не записывают операции. Задержка сдвигает только первую зарплату',()=>{
 const s=base();s.settings.opening=310000;s.manager.limit=5000;
 s.manager.salaries=[salary('p',3),salary('z',9)];
 s.bills=[bill(500000,4)];s.goals=[goal()];
 const copy=structuredClone(s),q=result(s);
 const run=(type,value,date=t)=>A.scenario(s,q,{type,value,date});
 const delay=run('delay',9);
 assert.equal(delay.after.next,day(9));assert.equal(delay.after.gap,190000);
 assert.equal(delay.after.balance,delay.base.balance);assert.equal(delay.after.rows[12].received,1000000);
 const extra=run('income',50000,day(2));
 assert.equal(extra.after.balance-extra.base.balance,50000);
 assert.equal(run('cut',3000).after.ordinary,62000);
 assert.equal(run('buy',900).after.limit,q.daily-900);
 assert.equal(run('buy',500000).after.gap,190000);
 assert.equal(run('bridge').bridge,q.daily+2*q.forecast.rows[1].spending);
 assert.equal(run('goal').goals.length,1);
 assert.deepEqual(s,copy);
});
test('Резерв платежа не увеличивает прогнозируемый остаток',()=>{
 const s=base();s.bills=[{...bill(60000,4),reserved:20000}];
 const q=result(s),p=A.scenario(s,q,{type:'buy',value:10000,date:day(4)});
 assert.equal(p.after.balance,q.balance-70000);
 assert.equal(p.base.available,q.maximum);
});
test('Четыре состояния зависят от покрытия, профицита и достаточного резерва',()=>{
 const s=daily();s.bills=[bill(50000000,3)];
 assert.equal(result(s).state.id,'critical');
 s.bills=[];s.settings.opening=1000000;
 assert.equal(result(s).state.id,'risk');
 s.settings.opening=20000000;assert.equal(result(s).state.id,'stability');
 for(const n of [-10,-43])s.tx.push(tx('plus'+n,1000000,n,{kind:'income',incomeType:'regular',source:'Оклад'}));
 s.manager.reserveMin=50000;
 s.manager.reviews.push({status:'accepted',date:day(-1),applied:day(-1),limit:100000,spent:10000,reserve:50000,goals:[],future:0});
 assert.equal(result(s).state.id,'wellbeing');
});
test('Недельное пополнение учитывается один раз, даже для старой подушки',()=>{
 for(const title of ['Поездка','Подушка']){
  const s=daily();s.goals=[{...goal(),title}];
  const q=result(s),w=A.weekPlan(s,q);
  assert.equal(w.total,10000);
  s.goals[0].history.push({date:t,amount:10000});s.goals[0].saved=10000;
  assert.equal(A.weekPlan(s,result(s)).total,0);
  const a=summary(s).suggestion;
  const part=summary(s).basis.items.find(x=>x.title===title||title==='Подушка'&&x.cushion);
  assert.equal(part.request,0);
  assert.ok(part.amount>0);
  assert.equal(summary(s).basis.funding.planned,Math.min(part.left,part.amount));
  const accepted=M.setReview(s,t,a,t);
  assert.equal(A.weekPlan(accepted,result(accepted)).total,0);
  assert.equal(result(accepted).balance,q.balance);
  assert.equal(M.setReview(accepted,t,a,t),accepted);
  assert.deepEqual(M.release(accepted,t).goals,s.goals);
 }
});
test('Срок, скорость и сценарии цели меняются при пополнении и высвобождении',()=>{
 const s=base();s.goals=[{...goal(),mode:'deadline',deadline:day(3),saved:100000,history:[{date:day(-9),amount:100000}]}];
 s.settings.opening=200000;
 const analyze=()=>{const q=result(s);return A.goal(q,q.goals[0])};
 let a=analyze();assert.equal(a.speed,10000);assert.equal(a.need,225000);assert.equal(a.impossible,true);
 s.settings.opening=5000000;s.goals[0].deadline=day(29);a=analyze();assert.ok(!a.impossible);
 assert.ok(a.rates[0].budget>=a.rates[2].budget);
 s.goals[0].saved=0;s.goals[0].history.push({date:t,amount:-100000});
 assert.equal(analyze().speed,0);assert.equal(A.period(s,t,t).savings,-100000);
});
test('Предупреждения о повторе, пропущенном платеже и недостающем обеспечении не меняют данные',()=>{
 const s=base();s.settings.safety=s.settings.opening;
 s.tx=[tx('a',10000),tx('b',10000)];
 for(const i of [-58,-28])s.tx.push(tx('r'+i,90000,i,{category:'Обязательные платежи',title:'Аренда'}));
 const old=structuredClone(s);
 const issues=A.issues(s,result(s));
 assert.equal(issues.length,3);assert.deepEqual(old,s);
 s.bills=[{...bill(90000,2),title:'Аренда'}];assert.equal(A.issues(s,result(s)).length,2);
});
test('Ошибка по категориям, поправка смещения и неизменный исходный прогноз',()=>{
 const s=daily(30);
 for(let i=-12;i<=-1;i++)s.manager.journal.push({date:day(i),predicted:16000,categories:[{category:'СИГИ',amount:16000}],limit:20000,reserve:0,gap:0});
 const before=structuredClone(s.manager.journal);
 let q=result(s);
 assert.equal(q.history.score.bias,6000);assert.equal(q.history.score.error,6000);
 assert.equal(q.history.score.categories[0].error,6000);
 assert.equal(q.forecast.expectedTomorrow,8000);
 s.tx[0].amount=18000;q=result(s);
 assert.ok(q.history.score.error<6000);assert.deepEqual(s.manager.journal,before);
});
test('Одна рекомендация на этап. Коррекция меняет факт, не первоначальный прогноз',()=>{
 let s=daily(30);
 const observe=h=>{const q=result(s);s=M.capture(M.observe(s,q),q,h,()=>['План','Причина','Проверить'])};
 observe(7);const original=structuredClone(s.manager.plans[0]);
 s.tx.push(tx('today',2500));observe(7);observe(13);observe(20);observe(20);
 assert.equal(s.manager.plans.length,3);assert.deepEqual(s.manager.plans[0],original);assert.ok(M.valid(s));
 const closed=M.setReview(s,t,summary(s).suggestion,t);
 closed.tx.at(-1).amount+=10000;assert.ok(summary(closed).requiresCorrection);
 const updated=M.setReview(closed,t,summary(closed).suggestion,t);
 assert.equal(updated.manager.reviews.length,1);assert.equal(updated.manager.plans.length,3);
 assert.ok(M.valid(JSON.parse(JSON.stringify(updated))));
});
test('Изменение сроков и устойчивости поступлений влияет на рекомендации без ухода в минус',()=>{
 const s=daily(40);s.manager.reserveMin=1000000;
 s.manager.salaries.push(salary('p',2));const a=summary(s).suggestion;
 s.manager.salaries[0].date=day(-2);
 const b=summary(s).suggestion;
 assert.notEqual(a.reserve,b.reserve);
 for(let i=0;i<60;i++){
  const data=daily(15+i);data.settings.opening=200000+i*60890;data.goals=[goal()];
  data.manager.salaries=[salary('p',i%12+1)];data.bills=[bill(400000,i%16)];
  const r=summary(data),q=result(data),next=M.setReview(data,t,r.suggestion,t);
  assert.equal(M.reviewTotal(r.suggestion),r.available);
  assert.equal(result(next).balance,q.balance);
  assert.ok(result(next).forecast.gap<=q.forecast.gap);
  assert.ok(M.valid(next));
 }
});
test('Сценарий подушки объединяет базу, старую цель и распределение без второго списания',()=>{
 let s=base();s.settings.safety=13000;s.manager.cushionTarget=500000;
 s.goals=[{...goal(),title:'Подушка',saved:20000,history:[{date:day(-8),amount:20000}]}];
 s=M.setReview(s,t,{reserve:0,future:0,cushion:7000,goals:[]},t);
 const q=result(s),items=A.targets(q);
 assert.equal(items.length,1);assert.equal(items[0].saved,40000);
 assert.equal(q.free,q.balance-40000);assert.equal(A.goal(q,items[0]).remaining,460000);
 assert.equal(q.goals[0].added,7000);
 assert.equal(A.period(s,day(-9),t).savings,27000);
 const legacy=structuredClone(s.goals);A.scenario(s,q,{type:'goal'});assert.deepEqual(s.goals,legacy);
 s.goals=[];assert.equal(A.targets(result(s))[0].saved,20000);
});
test('Возможный дополнительный взнос сохраняет резерв в каждом дне сценария',()=>{
 const s=daily();s.manager.reserveMin=50000;
 s.manager.reviews.push({status:'accepted',date:day(-1),applied:day(-1),limit:100000,spent:10000,reserve:50000,goals:[],future:0});
 const q=result(s),{after}=A.scenario(s,q,{type:'income',value:100000,date:day(4)});
 assert.ok(after.room>0&&after.rows.every(row=>row.projected-after.room>=q.reserve));
});
console.log('Всего '+tests+' проверок аналитика');
