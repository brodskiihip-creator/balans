(function(root){
'use strict';
const F=typeof module==='undefined'?root.Finance:require('./finance.js');
const HORIZON=30;
const empty=()=>({limit:null,reserveMin:0,cushionTarget:null,salaries:[],loans:[],reviews:[],journal:[]});
const data=s=>s.manager??empty();
const money=x=>Number.isSafeInteger(x)&&x>=0;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&F.day(F.parse(x))===x;
const key=x=>typeof x==='string'&&x.length>0;
const earlier=(a,b)=>a<b?a:b;
const later=(a,b)=>a>b?a:b;
const weekend=day=>[0,6].includes(F.parse(day).getDay());
const mean=values=>values.length?Math.round(F.sum(values)/values.length):0;
const ordinary=(s,x)=>F.isOrdinaryExpense(x)&&s.feedback[x.id]!=='разовый';
const heldTotal=r=>r?F.sum([r.reserve,r.cushion??0,...r.goals.map(g=>g.amount)]):0;
const reviewTotal=r=>r?r.future+heldTotal(r):0;

function valid(s){
 const m=s.manager;
 if(m===undefined)return true;
 const list=(items,id,check)=>Array.isArray(items)&&items.every(x=>x&&check(x))&&new Set(items.map(x=>x[id])).size===items.length;
 if(!m||(m.limit!==null&&!money(m.limit))||!money(m.reserveMin)||(m.cushionTarget!=null&&!money(m.cushionTarget)))return false;
 if(!list(m.salaries,'id',x=>key(x.id)&&key(x.title)&&date(x.date)&&money(x.amount)&&x.amount>0))return false;
 if(!list(m.loans,'id',x=>key(x.id)&&key(x.title)&&(x.due===''||date(x.due))))return false;
 if(!list(m.journal,'date',x=>date(x.date)&&[x.limit,x.reserve,x.gap,x.predicted].every(money)&&
   (x.safeLimit===undefined||money(x.safeLimit))))return false;
 if(!list(m.reviews,'date',x=>date(x.date)&&date(x.applied)&&x.date<=x.applied&&[x.limit,x.spent,x.future,x.reserve].every(money)&&
   ['deferred','accepted'].includes(x.status)&&(x.cushion===undefined||money(x.cushion))&&
   list(x.goals,'id',g=>key(g.id)&&money(g.amount))&&money(reviewTotal(x))))return false;
 const salaryIds=new Set(m.salaries.map(x=>x.id));
 const loanIds=new Set(m.loans.map(x=>x.id));
 const confirmed=new Set();
 for(const tx of s.tx){
  if(tx.salaryId){
   if(tx.kind!=='income'||tx.loanId||!salaryIds.has(tx.salaryId)||confirmed.has(tx.salaryId))return false;
   confirmed.add(tx.salaryId);
  }
  if(tx.loanId&&(!loanIds.has(tx.loanId)||(tx.oldReserve!==undefined&&!money(tx.oldReserve))))return false;
 }
 return m.loans.every(loan=>{
  const entries=s.tx.filter(tx=>tx.loanId===loan.id);
  const received=entries.filter(tx=>tx.kind==='income');
  return received.length===1&&entries.every(tx=>tx.date>=received[0].date)&&
   (!loan.due||loan.due>=received[0].date)&&F.sum(entries.filter(tx=>tx.kind==='expense').map(tx=>tx.amount))<=received[0].amount;
 });
}

function salaries(s,t){
 const confirmed=new Set(s.tx.filter(x=>x.salaryId&&x.date<=t).map(x=>x.salaryId));
 return data(s).salaries.filter(x=>!confirmed.has(x.id)).slice().sort((a,b)=>a.date.localeCompare(b.date));
}
function debts(s,t=F.day()){
 return data(s).loans.flatMap(loan=>{
  const entries=s.tx.filter(x=>x.loanId===loan.id&&x.date<=t);
  const received=entries.find(x=>x.kind==='income');
  if(!received)return [];
  const repaid=F.sum(entries.filter(x=>x.kind==='expense').map(x=>x.amount));
  return [{...loan,received:received.date,amount:received.amount,repaid,remaining:Math.max(0,received.amount-repaid)}];
 });
}
function balancesHeld(s,t){
 const accepted=data(s).reviews.filter(r=>r.status==='accepted'&&r.applied<=t);
 const reserve=F.sum(accepted.map(r=>r.reserve));
 const cushion=s.settings.safety+F.sum(accepted.map(r=>r.cushion??0));
 return {reserve,cushion,reserveTarget:data(s).reserveMin};
}
function paidByBill(s){
 return new Map(s.tx.filter(x=>x.billId&&x.kind==='expense').map(x=>[x.billId,x]));
}
function historical(s,t){
 const paid=paidByBill(s);
 const bills=s.bills.filter(b=>!b.previous||!paid.has(b.previous)||paid.get(b.previous).date<=t).map(b=>{
  const payment=paid.get(b.id);
  return payment&&payment.date>t?{...b,paid:false,reserved:payment.oldReserve||0}:b;
 });
 const goals=s.goals.map(g=>({...g,saved:Math.max(0,g.saved-F.sum(g.history.filter(h=>h.date>t).map(h=>h.amount)))}));
 return {...s,bills,goals};
}
function budgetRules(s,t){
 const planned=salaries(s,t).find(x=>x.date>=t);
 const cutoff=planned?.date;
 // A salary due today stays forecast-only. Until receipt, spread available cash across the regular period.
 const fundingEnd=cutoff>t?earlier(F.add(t,HORIZON-1),F.add(cutoff,-1)):F.end(t);
 const reserveThrough=cutoff??F.end(t);
 const target=(bill,reserved)=>bill.debt||cutoff?Math.max(reserved,bill.due<=reserveThrough?bill.amount:0):F.billTarget(bill,F.period(t),reserved);
 return {fundingEnd,target};
}
// Booked calendar payments and loan repayments already belong to mandatory cash flow.
const budgetCost=tx=>tx.billId||tx.loanId?0:tx.amount;
const legacyCost=(tx,bill,target)=>tx.loanId?Math.max(0,tx.amount-(tx.oldReserve||0)):F.budgetExpense(tx,bill,target);
function core(s,t,goalCap,cost=budgetCost){
 const held=balancesHeld(s,t);
 const rules=budgetRules(s,t);
 const loanBills=debts(s,t).filter(x=>x.remaining&&x.due).map(x=>({
  id:x.id,title:x.title,amount:x.remaining,due:x.due,reserved:0,paid:false,monthly:false,debt:true
 }));
 const configuredLimit=data(s).limit;
 const weeklyFromLimit=configuredLimit!==null&&money(configuredLimit*7)?configuredLimit*7:null;
 const settings={...s.settings,safety:held.reserve+held.cushion,weeklyLiving:s.settings.weeklyLiving??weeklyFromLimit};
 const effective={...s,bills:s.bills.concat(loanBills),settings};
 const q=F.snapshot(effective,t,{fundingEnd:rules.fundingEnd,targetForBill:rules.target,budgetCost:cost,goalCap});
 return {...q,...held};
}

function habits(s,t=F.day()){
 const completed=s.tx.filter(x=>x.date<t).sort((a,b)=>a.date.localeCompare(b.date));
 const first=completed.length?later(completed[0].date,F.add(t,-56)):t;
 const totals=new Map(), categories=new Map();
 for(const tx of completed){
  if(tx.date<first||!ordinary(s,tx))continue;
  totals.set(tx.date,(totals.get(tx.date)||0)+tx.amount);
  categories.set(tx.category,(categories.get(tx.category)||0)+tx.amount);
 }
 const weekdays=[], weekends=[];
 for(let d=first;d<t;d=F.add(d,1))(weekend(d)?weekends:weekdays).push(totals.get(d)||0);
 const ordinaryDays=weekdays.length+weekends.length;
 const daily=mean(weekdays.concat(weekends));
 const weekday=weekdays.length?mean(weekdays):daily;
 const weekendDaily=weekends.length?mean(weekends):daily;
 const preliminary=ordinaryDays<14||totals.size<4;
 const configured=s.settings.weeklyLiving;
 const fallback=configured!=null?Math.ceil(configured/7):data(s).limit??daily;
 const expected=d=>preliminary?fallback:weekend(d)?weekendDaily:weekday;
 const nextWeek=F.add(F.week(t),7);
 const weekly=F.sum(Array.from({length:7},(_,i)=>expected(F.add(nextWeek,i))));
 const averageWeekly=ordinaryDays?Math.round(7*F.sum([...totals.values()])/ordinaryDays):0;
 return {daily,averageWeekly,weekday,weekend:weekendDaily,weekly,expected,preliminary,
  categories:[...categories].map(([category,amount])=>({category,amount})).sort((a,b)=>b.amount-a.amount)};
}
function eventTotals(events,field='amount'){
 const totals=new Map();
 for(const e of events)totals.set(e.date,(totals.get(e.date)||0)+e[field]);
 return totals;
}
function obligations(q,t,through){
 const events=[];
 for(const bill of q.bills){
  let due=bill.due;
  while(due<=through){
   events.push({date:later(t,due),amount:bill.amount,reserved:due===bill.due?bill.reserved:0});
   if(!bill.monthly)break;
   due=F.nextMonth(due,bill.anchor);
  }
 }
 return events;
}
function cashFlow(s,t,q,history){
 const through=F.add(t,HORIZON);
 const planned=salaries(s,t);
 const income=planned.filter(x=>x.date>=t&&x.date<=through);
 const payments=obligations(q,t,through);
 const salaryAmounts=eventTotals(income), billAmounts=eventTotals(payments), released=eventTotals(payments,'reserved');
 const initial=q.balance-q.goalSaved-q.safety-F.sum(q.bills.map(b=>b.reserved));
 const days=Array.from({length:HORIZON+1},(_,i)=>{
  const date=F.add(t,i);
  return {date,income:salaryAmounts.get(date)||0,mandatory:billAmounts.get(date)||0,
   released:released.get(date)||0,ordinary:history.expected(date)};
 });
 return {initial,days,through,nextSalary:income[0]??null,overdue:planned.filter(x=>x.date<t),
  undatedDebts:debts(s,t).filter(x=>!x.due&&x.remaining)};
}
const net=row=>row.income+row.released-row.mandatory;
function balancePath(days,initial,spending){
 let balance=initial;
 return days.map((row,i)=>{
  const spend=spending(row,i);
  balance+=net(row)-spend;
  return {...row,spending:spend,balance};
 });
}
function lowest(rows,initial){
 return rows.reduce((low,row)=>Math.min(low,row.balance),initial);
}
// After n days of spending, the limit times n cannot exceed the cash left by mandatory flows.
function uniformLimit(days,initial){
 let cash=initial, limit=Infinity;
 for(const [i,row] of days.entries()){
  cash+=net(row);
  limit=Math.min(limit,Math.floor(cash/(i+1)));
 }
 return Math.max(0,limit);
}
function openingLimit(flow,spent){
 const beforeExpenses=flow.initial+spent;
 return Math.max(0,Math.min(beforeExpenses,uniformLimit(flow.days,beforeExpenses)));
}
function project(s,t,q,flow,limit,review,unallocatedLimit){
 const {initial,days}=flow;
 const mandatoryOnly=balancePath(days,initial,()=>0);
 const minimum=lowest(mandatoryOnly,initial);
 const maximum=Math.max(0,minimum);
 const liveLimit=Math.min(limit,unallocatedLimit);
 const daily=Math.max(0,Math.min(maximum,liveLimit-q.todayBudgetSpent-reviewTotal(review)));
 const closed=review?.status==='accepted';
 const spendToday=closed?0:daily;
 const afterActualToday=mandatoryOnly[0].balance;
 const tomorrowBudget=uniformLimit(days.slice(1),afterActualToday);
 const steady=uniformLimit(days.slice(1),afterActualToday-spendToday);
 const rows=balancePath(days,initial,(_,i)=>i===0?spendToday:steady);
 const todayHabitSpend=F.sum(s.tx.filter(x=>x.date===t&&F.isOrdinaryExpense(x)).map(x=>x.amount));
 const habitual=balancePath(days,initial,(row,i)=>i===0?
  (closed?0:Math.max(0,row.ordinary-todayHabitSpend)):row.ordinary);
 const gap=Math.max(0,-minimum);
 const habitualGap=Math.max(0,-lowest(habitual,initial));
 const firstGap=initial<0?t:mandatoryOnly.find(x=>x.balance<0)?.date??null;
 const habitualFirstGap=initial<0?t:habitual.find(x=>x.balance<0)?.date??null;
 const reference=balancePath(days,initial,(row,i)=>i===0?0:Math.max(liveLimit,row.ordinary));
 const lockable=gap||habitualGap?0:Math.max(0,lowest(reference,initial));
 let returnDate=null;
 if(gap){
  let tail=Infinity;
  for(let i=mandatoryOnly.length-1;i>=0&&mandatoryOnly[i].date>firstGap;i--){
   tail=Math.min(tail,mandatoryOnly[i].balance);
   if(tail>=0)returnDate=mandatoryOnly[i].date;
  }
 }
 const nextSalary=flow.nextSalary;
 const beforeSalary=nextSalary?rows.find((d,i)=>rows[i+1]?.date===nextSalary.date)?.balance??initial:null;
 return {rows,through:flow.through,daily,maximum,lockable,gap,firstGap,habitualGap,habitualFirstGap,
  minimumLoan:gap,returnDate,overdue:flow.overdue,undatedDebts:flow.undatedDebts,nextSalary,beforeSalary,
  tomorrowBudget,expectedTomorrow:days[1].ordinary,reserveMissing:Math.max(0,q.reserveTarget-q.reserve),
  habitualToday:days[0].ordinary};
}
function classify(q,p,history){
 if(p.gap)return {id:'risk',color:'red',label:'Риск',reason:`Даже без повседневных расходов прогноз показывает нехватку средств с ${p.firstGap.split('-').reverse().join('.')}.`};
 if(p.habitualGap)return {id:'risk',color:'yellow',label:'Риск при привычных расходах',reason:'Безопасный бюджет покрывает прогнозируемые платежи. При привычных тратах денег может не хватить.'};
 if(p.overdue.length||p.undatedDebts.length)return {id:'stability',color:'yellow',label:'Стабильность',reason:'Уточните даты просроченных зарплат и возврата долгов. Прогноз может измениться.'};
 if(history.preliminary||q.todayBudgetSpent>q.limit)return {id:'stability',color:'yellow',label:'Стабильность',reason:history.preliminary?'Истории пока мало, оценка привычных расходов предварительная.':'Сегодня расходы превысили зафиксированный безопасный бюджет.'};
 if(p.lockable>0&&q.goalPlan>0)return {id:'wellbeing',color:'blue',label:'Благополучие',reason:'Прогноз покрывает платежи и позволяет отложить часть экономии.'};
 return {id:'stability',color:'green',label:'Стабильность',reason:'При безопасном бюджете прогнозируемой нехватки нет.'};
}

// Track remaining units of one review contribution after later FIFO withdrawals from the same goal.
function releaseGoal(goal,reviewDate){
 const index=goal.history.findIndex(x=>x.reviewDate===reviewDate&&x.amount>0);
 if(index<0)return goal;
 const source=goal.history[index];
 const olderHistory=F.sum(goal.history.slice(0,index).map(x=>x.amount));
 let older=Math.max(0,goal.saved-F.sum(goal.history.map(x=>x.amount))+olderHistory);
 let left=source.amount;
 for(const x of goal.history.slice(index+1)){
  const used=Math.max(0,-x.amount);
  left=Math.max(0,left-Math.max(0,used-older));
  older=Math.max(0,older-used);
 }
 left=Math.min(goal.saved,left);
 const spent=source.amount-left;
 const remaining=spent?[{date:source.date,amount:spent}]:[];
 return {...goal,saved:goal.saved-left,history:goal.history.slice(0,index).concat(remaining,goal.history.slice(index+1))};
}
function release(s,day){
 const m=data(s);
 if(!m.reviews.some(r=>r.date===day))return s;
 return {...s,goals:s.goals.map(g=>releaseGoal(g,day)),manager:{...m,reviews:m.reviews.filter(r=>r.date!==day)}};
}
function dashboard(s,t=F.day()){
 const q=core(s,t), history=habits(s,t), flow=cashFlow(s,t,q,history);
 const fixed=data(s).journal.find(x=>x.date===t)?.safeLimit;
 const review=data(s).reviews.find(x=>x.date===t);
 let unallocatedLimit=openingLimit(flow,q.todayBudgetSpent);
 if(review?.status==='accepted'){
  const before=release(s,t), previous=core(before,t);
  unallocatedLimit=openingLimit(cashFlow(before,t,previous,history),previous.todayBudgetSpent);
 }
 const limit=fixed??unallocatedLimit;
 const forecast=project(s,t,q,flow,limit,review,unallocatedLimit);
 const goals=q.goalPlan>forecast.lockable?core(s,t,forecast.lockable):q;
 const next={...goals,date:t,limit,free:Math.max(0,flow.initial),daily:forecast.daily,maximum:forecast.maximum,
  shortage:forecast.gap,savings:Math.max(0,limit-q.todayBudgetSpent),history,forecast};
 return {...next,state:classify(next,forecast,history),
  nextBill:q.bills[0]??null,loanChange:forecast.minimumLoan-(data(s).journal.filter(x=>x.date<t).at(-1)?.gap??forecast.minimumLoan)};
}
function dayBasis(s,day,now){
 const record=data(s).journal.find(x=>x.date===day);
 const review=data(s).reviews.find(x=>x.date===day);
 const view=historical(release(s,day),day);
 const legacy=day<now&&record?.safeLimit===undefined&&(record||review);
 const q=core(view,day,undefined,legacy?legacyCost:budgetCost);
 const limit=record?.safeLimit??(legacy?(review?.limit??record?.limit):undefined)??
  openingLimit(cashFlow(view,day,q,habits(view,day)),q.todayBudgetSpent);
 return {limit,q};
}
function summary(s,day,now=F.day(),current){
 const {q:planned,limit}=dayBasis(s,day,now);
 const before=release(s,day);
 const today=current??dashboard(s,now);
 const revisable=before===s?today:dashboard(before,now);
 const spent=planned.todayBudgetSpent;
 const savings=Math.max(0,limit-spent);
 const available=Math.min(savings,revisable.free);
 const headroom=Math.min(available,revisable.forecast.lockable);
 const previouslyHeld=today.safety+today.goalSaved-revisable.safety-revisable.goalSaved;
 const lockable=Math.min(available,Math.max(headroom,previouslyHeld));
 const old=data(s).reviews.find(r=>r.date===day)??null;
 const oldTotal=reviewTotal(old);
 const reserve=Math.min(Math.floor(available*0.3),headroom,revisable.forecast.reserveMissing);
 const cushionTarget=data(s).cushionTarget;
 const cushionNeed=cushionTarget==null?Infinity:Math.max(0,cushionTarget-revisable.cushion);
 const cushion=Math.min(Math.floor(available*0.2),headroom-reserve,cushionNeed);
 let goalMoney=Math.min(headroom-reserve-cushion,Math.floor(available*(revisable.state.id==='wellbeing'?0.5:0.2)));
 const goals=[];
 for(const goal of before.goals.slice().sort((a,b)=>a.priority-b.priority)){
  const amount=Math.min(goalMoney,goal.target?Math.max(0,goal.target-goal.saved):Infinity);
  if(amount){goals.push({id:goal.id,amount});goalMoney-=amount;}
 }
 const future=available-reserve-cushion-F.sum(goals.map(g=>g.amount));
 const previousForecast=old?.loan??data(s).journal.find(x=>x.date===day)?.gap??today.forecast.minimumLoan;
 const requiresCorrection=old?.status==='accepted'&&(old.spent!==spent||old.limit!==limit||oldTotal>savings);
 return {date:day,limit,spent,totalSpent:planned.todaySpent,savings,overspend:Math.max(0,spent-limit),available,lockable,
  tomorrowBudget:today.forecast.tomorrowBudget,loan:today.forecast.minimumLoan,loanChange:today.forecast.minimumLoan-previousForecast,
  state:today.state,old,oldTotal,requiresCorrection,suggestion:{future,reserve,cushion,goals}};
}
function setReview(s,day,allocation,now=F.day()){
 if(!date(day)||day>now)throw Error('Проверьте дату закрытия дня.');
 const report=summary(s,day,now);
 const before=release(s,day);
 const {future,reserve,cushion=0,goals}=allocation;
 if(!money(future)||!money(reserve)||!money(cushion)||!Array.isArray(goals)||new Set(goals.map(g=>g.id)).size!==goals.length||
  goals.some(g=>!money(g.amount)||!before.goals.some(goal=>goal.id===g.id&&(!goal.target||goal.saved+g.amount<=goal.target)))){
  throw Error('Проверьте суммы и доступные остатки целей.');
 }
 const entry={date:day,applied:now,status:'accepted',limit:report.limit,spent:report.spent,loan:report.loan,future,reserve,cushion,goals:goals.filter(g=>g.amount)};
 const amountByGoal=new Map(entry.goals.map(g=>[g.id,g.amount]));
 const old=report.old;
 if(old?.status==='accepted'&&!report.requiresCorrection&&old.future===future&&old.reserve===reserve&&(old.cushion??0)===cushion&&
  old.goals.length===amountByGoal.size&&old.goals.every(g=>amountByGoal.get(g.id)===g.amount))return s;
 if(reviewTotal(entry)>report.available)throw Error('Распределение превышает доступную экономию.');
 if(heldTotal(entry)>report.lockable)throw Error('Эту сумму нужно сохранить для расходов по прогнозу. Уменьшите распределение в резерв, подушку и цели.');
 const nextGoals=before.goals.map(goal=>{
  const amount=amountByGoal.get(goal.id);
  return amount?{...goal,saved:goal.saved+amount,history:goal.history.concat({date:now,amount,reviewDate:day})}:goal;
 });
 const m=data(before);
 const updated={...before,goals:nextGoals,manager:{...m,reviews:m.reviews.concat(entry).sort((a,b)=>a.date.localeCompare(b.date))}};
 entry.loan=dashboard(updated,now).forecast.minimumLoan;
 return updated;
}
function deferReview(s,day,now=F.day()){
 const m=data(s);
 if(m.reviews.some(r=>r.date===day&&r.status==='accepted'))return s;
 const row=summary(s,day,now);
 const entry={date:day,applied:now,status:'deferred',limit:row.limit,spent:row.spent,loan:row.loan,future:0,reserve:0,goals:[]};
 return {...s,manager:{...m,reviews:m.reviews.filter(r=>r.date!==day).concat(entry).sort((a,b)=>a.date.localeCompare(b.date))}};
}
function observe(s,q){
 const m=data(s);
 const old=m.journal.find(x=>x.date===q.date);
 if(old?.safeLimit!==undefined)return s;
 if(!s.tx.length&&!s.settings.opening&&!s.bills.length&&!s.goals.length&&!m.salaries.length)return s;
 const entry={date:q.date,limit:old?.limit??q.limit,safeLimit:q.limit,reserve:q.safety,gap:q.forecast.minimumLoan,
  predicted:old?.predicted??q.forecast.expectedTomorrow};
 return {...s,manager:{...m,journal:m.journal.filter(x=>x.date!==q.date).concat(entry).sort((a,b)=>a.date.localeCompare(b.date))}};
}
function analytics(s,t=F.day()){
 const m=data(s);
 const records=m.journal.filter(x=>x.date<t);
 const settled=new Set(m.reviews.filter(x=>x.status==='accepted').map(x=>x.date));
 const dates=[...new Set(records.map(x=>x.date).concat([...settled],s.tx.map(x=>x.date)))].filter(d=>(d<t||d===t&&settled.has(t))&&d>=F.add(t,-56)).sort();
 const stats=dates.map(d=>{
  const {q,limit:budget}=dayBasis(s,d,t);
  return {date:d,budget,spent:q.todaySpent,budgetSpent:q.todayBudgetSpent,saved:Math.max(0,budget-q.todayBudgetSpent)};
 });
 function period(from){
  const items=stats.filter(x=>x.date>=from);
  return {days:items.length,withoutOverspend:items.filter(x=>x.budgetSpent<=x.budget).length,
   savings:F.sum(items.map(x=>x.saved)),avgLimit:mean(items.map(x=>x.budget)),avgSpent:mean(items.map(x=>x.spent)),
   savedDays:items.filter(x=>x.saved>0).length,overspent:items.filter(x=>x.budgetSpent>x.budget).length};
 }
 const observations=new Set(dates.filter(d=>d<t));
 const errors=records.filter(x=>observations.has(F.add(x.date,1))).map(x=>{
  const next=F.add(x.date,1);
  const actual=F.sum(s.tx.filter(r=>r.date===next&&ordinary(s,r)).map(r=>r.amount));
  return Math.abs(x.predicted-actual);
 });
 const habitual=habits(s,t);
 return {week:period(F.week(t)),month:period(t.slice(0,8)+'01'),habits:habitual,
  funded:F.sum(m.reviews.filter(x=>x.status==='accepted').flatMap(x=>x.goals.map(g=>g.amount))),
  trend:records.slice(-14),error:errors.length?mean(errors):null,predictions:errors.length,
  unusual:s.tx.filter(x=>x.kind==='expense'&&!x.billId&&!x.loanId&&F.unusual(s,x)).length,
  recurring:s.bills.filter(b=>b.monthly&&!b.paid).length,
  completedGoals:s.goals.filter(g=>g.target&&g.saved>=g.target).length,
  goalCount:s.goals.length};
}

const api={empty,data,valid,salaries,debts,dashboard,summary,setReview,deferReview,release,observe,analytics,habits,reviewTotal};
if(typeof module!=='undefined')module.exports=api;else root.BalansManager=api;
})(globalThis);
