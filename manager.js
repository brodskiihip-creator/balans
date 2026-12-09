(function(root){
'use strict';
const F=typeof module==='undefined'?root.Finance:require('./finance.js');
const HORIZON=30;
const empty=()=>({limit:null,reserveMin:0,salaries:[],loans:[],reviews:[],journal:[]});
const data=s=>s.manager??empty();
const money=x=>Number.isSafeInteger(x)&&x>=0;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&F.day(F.parse(x))===x;
const key=x=>typeof x==='string'&&x.length>0;
const earlier=(a,b)=>a<b?a:b;
const later=(a,b)=>a>b?a:b;
const weekend=day=>[0,6].includes(F.parse(day).getDay());
const mean=values=>values.length?Math.round(F.sum(values)/values.length):0;
const ordinary=(s,x)=>F.isOrdinaryExpense(x)&&s.feedback[x.id]!=='разовый';
const reviewTotal=r=>r?F.sum([r.future,r.reserve,...r.goals.map(g=>g.amount)]):0;

function valid(s){
 const m=s.manager;
 if(m===undefined)return true;
 const list=(items,id,check)=>Array.isArray(items)&&items.every(x=>x&&check(x))&&new Set(items.map(x=>x[id])).size===items.length;
 if(!m||(m.limit!==null&&!money(m.limit))||!money(m.reserveMin))return false;
 if(!list(m.salaries,'id',x=>key(x.id)&&key(x.title)&&date(x.date)&&money(x.amount)&&x.amount>0))return false;
 if(!list(m.loans,'id',x=>key(x.id)&&key(x.title)&&(x.due===''||date(x.due))))return false;
 if(!list(m.journal,'date',x=>date(x.date)&&[x.limit,x.reserve,x.gap,x.predicted].every(money)))return false;
 if(!list(m.reviews,'date',x=>date(x.date)&&date(x.applied)&&x.date<=x.applied&&[x.limit,x.spent,x.future,x.reserve].every(money)&&
   ['deferred','accepted'].includes(x.status)&&list(x.goals,'id',g=>key(g.id)&&money(g.amount))&&money(reviewTotal(x))))return false;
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
function heldReserve(s,t){
 return F.sum(data(s).reviews.filter(r=>r.status==='accepted'&&r.applied<=t).map(r=>r.reserve));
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
 return {fundingEnd,reserveThrough,target};
}
function cost(x,bill,target){
 if(x.loanId)return Math.max(0,x.amount-(x.oldReserve||0));
 return x.billId?F.budgetExpense(x,bill,target):x.amount;
}
function capForDay(s,t,extraSpending){
 const limit=data(s).limit;
 if(limit===null)return null;
 const start=F.start(t);
 const paidBills=new Map(s.bills.filter(b=>b.paid).map(b=>[b.id,b]));
 const expenses=new Map();
 const rulesByDay=new Map();
 for(const tx of s.tx){
  if(tx.kind!=='expense'||tx.date<start||tx.date>=t)continue;
  const bill=paidBills.get(tx.billId);
  if(bill&&!money(tx.budgetCovered)&&!rulesByDay.has(tx.date))rulesByDay.set(tx.date,budgetRules(s,tx.date));
  const spent=cost(tx,bill,rulesByDay.get(tx.date)?.target);
  expenses.set(tx.date,(expenses.get(tx.date)||0)+spent);
 }
 if(extraSpending&&extraSpending.date>=start&&extraSpending.date<t){
  expenses.set(extraSpending.date,(expenses.get(extraSpending.date)||0)+extraSpending.amount);
 }
 const observed=new Set(data(s).journal.map(row=>row.date));
 for(const review of data(s).reviews)observed.add(review.date);
 let excess=0;
 for(let d=start;d<t;d=F.add(d,1)){
  if(expenses.has(d)||observed.has(d))excess=Math.max(0,excess+(expenses.get(d)||0)-limit);
 }
 return Math.max(0,limit-Math.ceil(excess/(F.days(t,F.end(t))+1)));
}
function core(s,t){
 const reserve=heldReserve(s,t);
 const rules=budgetRules(s,t);
 const loanBills=debts(s,t).filter(x=>x.remaining&&x.due).map(x=>({
  id:x.id,title:x.title,amount:x.remaining,due:x.due,reserved:0,paid:false,monthly:false,debt:true
 }));
 const configuredLimit=data(s).limit;
 const weeklyFromLimit=configuredLimit!==null&&money(configuredLimit*7)?configuredLimit*7:null;
 const settings={...s.settings,safety:s.settings.safety+reserve,weeklyLiving:s.settings.weeklyLiving??weeklyFromLimit};
 const effective={...s,bills:s.bills.concat(loanBills),settings};
 const q=F.snapshot(effective,t,{fundingEnd:rules.fundingEnd,targetForBill:rules.target,budgetCost:cost});
 const limit=Math.min(q.dailyAllowance,capForDay(s,t)??Infinity);
 return {...q,limit,reserve,fundingEnd:rules.fundingEnd,reserveThrough:rules.reserveThrough,daily:Math.max(0,Math.min(q.free,limit-q.todayBudgetSpent))};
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
 const expected=d=>configured!=null||preliminary?fallback:weekend(d)?weekendDaily:weekday;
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
function goalEvents(goals,t,through){
 const events=[];
 for(const g of goals){
  let remaining=g.remaining;
  const weeklyEnd=F.add(F.week(t),6);
  for(let d=t;d<=through&&remaining>0;d=F.add(d,1)){
   const offset=F.days(t,d);
   let planned=offset<g.transferDays?Math.floor(g.allocation/g.transferDays)+(offset<g.allocation%g.transferDays?1:0):0;
   if(d>weeklyEnd&&g.mode==='manual'){
    const offsetInWeek=F.days(F.week(d),d);
    planned=Math.floor(g.weekly/7)+(offsetInWeek<g.weekly%7?1:0);
   }
   const amount=Math.min(remaining,planned);
   if(amount){events.push({date:d,amount});remaining-=amount;}
  }
 }
 return events;
}
function project(s,t,q,history){
 const through=F.add(t,HORIZON);
 const planned=salaries(s,t);
 const incoming=planned.filter(x=>x.date>=t&&x.date<=through);
 const pays=eventTotals(incoming), mandatory=obligations(q,t,through), bills=eventTotals(mandatory);
 const released=eventTotals(mandatory,'reserved');
 const plannedGoals=eventTotals(goalEvents(q.goals,t,through));
 const spentOrdinary=F.sum(s.tx.filter(x=>x.date===t&&F.isOrdinaryExpense(x)).map(x=>x.amount));
 const closed=data(s).reviews.some(r=>r.date===t&&r.status==='accepted');
 const initial=q.balance-q.goalSaved-q.safety-F.sum(q.bills.map(b=>b.reserved));
 const days=Array.from({length:HORIZON+1},(_,i)=>{
  const date=F.add(t,i);
  return {date,income:pays.get(date)||0,mandatory:bills.get(date)||0,released:released.get(date)||0,goals:plannedGoals.get(date)||0,ordinary:history.expected(date)};
 });
 function simulate(cap,withGoals){
  let balance=initial;
  return days.map((d,i)=>{
   const spending=i===0&&closed?0:Math.max(0,Math.min(cap,d.ordinary)-(i===0?spentOrdinary:0));
   balance+=d.income+d.released-d.mandatory-spending-(withGoals?d.goals:0);
   return {...d,spending,balance};
  });
 }
 const rows=simulate(Infinity,true);
 const low=rows.reduce((a,b)=>a.balance<=b.balance?a:b);
 const gap=Math.max(0,-low.balance);
 const reserveMissing=Math.max(0,data(s).reserveMin-q.safety);
 const recommended=gap?gap+reserveMissing:0;
 let returnDate=null, alternative=null;
 if(gap){
  let tail=Infinity;
  for(let i=rows.length-1;i>=0&&rows[i].date>low.date;i--){
   tail=Math.min(tail,rows[i].balance);
   if(tail>=reserveMissing)returnDate=rows[i].date;
  }
  const minimum=simulate(0,false);
  const mandatoryGap=Math.max(0,-Math.min(...minimum.map(d=>d.balance)));
  if(mandatoryGap)alternative={gap:mandatoryGap,date:minimum.find(d=>d.balance<0).date};
  else{
   let lo=0, hi=Math.max(...days.map(d=>d.ordinary));
   while(lo<hi){
    const mid=lo+Math.ceil((hi-lo)/2);
    if(simulate(mid,false).every(d=>d.balance>=0))lo=mid;
    else hi=mid-1;
   }
   alternative={cap:lo,gap:0};
  }
 }
 const nextSalary=incoming[0]??null;
 const prior=nextSalary?rows.find((d,i)=>rows[i+1]?.date===nextSalary.date):null;
 const tomorrow=F.add(t,1);
 const followingPay=incoming.find(x=>x.date>tomorrow);
 const end=followingPay?F.add(followingPay.date,-1):F.end(tomorrow);
 const reserveDue=F.sum(mandatory.filter(x=>x.date>=tomorrow&&x.date<=(followingPay?.date??end)).map(x=>x.amount-x.reserved));
 const goalsHeld=F.sum(rows.filter(x=>x.date>=tomorrow&&x.date<=end).map(x=>x.goals));
 const tomorrowFunds=rows[0].balance+rows[1].income-reserveDue-goalsHeld;
 const tomorrowCap=capForDay(s,tomorrow,{date:t,amount:Math.max(0,rows[0].spending)});
 const tomorrowBudget=Math.max(0,Math.min(tomorrowCap??Infinity,Math.floor(tomorrowFunds/(F.days(tomorrow,end)+1))));
 return {rows,through,gap,firstGap:rows.find(x=>x.balance<0)?.date??null,low:low.balance,
  minimumLoan:gap,recommended,returnDate,alternative,reserveMissing,overdue:planned.filter(x=>x.date<t),
  nextSalary,beforeSalary:nextSalary?(prior?.balance??initial):null,tomorrowBudget,
  expectedTomorrow:history.expected(tomorrow),undatedDebts:debts(s,t).filter(x=>!x.due&&x.remaining)};
}
function classify(s,q,p,history){
 if(p.gap)return {id:'risk',color:'red',label:'Риск',reason:`Прогноз показывает нехватку средств с ${p.firstGap.split('-').reverse().join('.')}.`};
 if(q.shortage)return {id:'risk',color:'red',label:'Риск',reason:'Текущего остатка недостаточно, чтобы покрыть обязательства и защищённые суммы.'};
 if(p.reserveMissing)return {id:'risk',color:'yellow',label:'Риск',reason:'Свободный резерв ниже выбранного минимума.'};
 if(p.overdue.length||p.undatedDebts.length)return {id:'stability',color:'yellow',label:'Стабильность',reason:'Уточните даты просроченных зарплат и возврата долгов. Прогноз может измениться.'};
 if(history.preliminary||q.todayBudgetSpent>q.limit)return {id:'stability',color:'yellow',label:'Стабильность',reason:history.preliminary?'Истории пока мало, прогноз предварительный.':'Сегодня расходы превысили дневной лимит.'};
 const acceleration=Math.max(1,data(s).reserveMin,history.weekly);
 if(p.low>=acceleration&&q.goalPlan>0)return {id:'wellbeing',color:'blue',label:'Благополучие',reason:'Обязательства и резерв покрыты, прогнозируемого остатка хватает для ускорения накоплений.'};
 return {id:'stability',color:'green',label:'Стабильность',reason:'Обязательные платежи обеспечены, прогнозируемой нехватки нет.'};
}
function adaptiveLimit(s,t,q,history,forecast){
 if(data(s).limit!==null||history.preliminary)return q.limit;
 const p=forecast??project(s,t,q,history);
 if(!p.gap)return q.limit;
 return Math.min(q.limit,p.alternative.cap??0);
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
 const q=core(s,t), history=habits(s,t), forecast=project(s,t,q,history);
 const review=data(s).reviews.find(x=>x.date===t);
 const without=release(s,t);
 const preReview=review?.status==='accepted'?core(without,t):q;
 const limit=adaptiveLimit(without,t,preReview,history,preReview===q?forecast:undefined);
 const spent=q.todayBudgetSpent;
 const daily=Math.max(0,Math.min(q.free,limit-spent-reviewTotal(review)));
 return {...q,date:t,limit,daily,savings:Math.max(0,limit-spent),history,forecast,state:classify(s,{...q,limit},forecast,history),
  nextBill:q.bills[0]??null,loanChange:forecast.minimumLoan-(data(s).journal.filter(x=>x.date<t).at(-1)?.gap??forecast.minimumLoan)};
}
function summary(s,day,now=F.day(),current){
 const before=release(s,day);
 const dayState=day===now?before:historical(before,day);
 const planned=core(dayState,day);
 const limit=adaptiveLimit(dayState,day,planned,habits(dayState,day));
 const today=current??dashboard(s,now);
 const spent=planned.todayBudgetSpent;
 const savings=Math.max(0,limit-spent);
 const available=Math.min(savings,core(before,now).free);
 const old=data(s).reviews.find(r=>r.date===day)??null;
 const oldTotal=reviewTotal(old);
 const weights={risk:[80,0],stability:[30,20],wellbeing:[30,50]}[today.state.id];
 const reserve=Math.floor(available*weights[0]/100);
 let goalMoney=Math.floor(available*weights[1]/100);
 const goals=[];
 for(const goal of before.goals.slice().sort((a,b)=>a.priority-b.priority)){
  const amount=Math.min(goalMoney,goal.target?Math.max(0,goal.target-goal.saved):Infinity);
  if(amount){goals.push({id:goal.id,amount});goalMoney-=amount;}
 }
 const future=available-reserve-F.sum(goals.map(g=>g.amount));
 const previousForecast=old?.loan??data(s).journal.find(x=>x.date===day)?.gap??today.forecast.minimumLoan;
 const requiresCorrection=old?.status==='accepted'&&(old.spent!==spent||old.limit!==limit||oldTotal>available);
 return {date:day,limit,spent,totalSpent:planned.todaySpent,savings,overspend:Math.max(0,spent-limit),available,
  tomorrowBudget:today.forecast.tomorrowBudget,loan:today.forecast.minimumLoan,loanChange:today.forecast.minimumLoan-previousForecast,
  state:today.state,old,oldTotal,requiresCorrection,suggestion:{future,reserve,goals}};
}
function setReview(s,day,allocation,now=F.day()){
 if(!date(day)||day>now)throw Error('Проверьте дату закрытия дня.');
 const report=summary(s,day,now);
 const before=release(s,day);
 const {future,reserve,goals}=allocation;
 if(!money(future)||!money(reserve)||!Array.isArray(goals)||new Set(goals.map(g=>g.id)).size!==goals.length||
  goals.some(g=>!money(g.amount)||!before.goals.some(goal=>goal.id===g.id&&(!goal.target||goal.saved+g.amount<=goal.target)))){
  throw Error('Проверьте суммы и доступные остатки целей.');
 }
 const entry={date:day,applied:now,status:'accepted',limit:report.limit,spent:report.spent,loan:report.loan,future,reserve,goals:goals.filter(g=>g.amount)};
 if(reviewTotal(entry)>report.available)throw Error('Распределение превышает доступную экономию.');
 const amountByGoal=new Map(entry.goals.map(g=>[g.id,g.amount]));
 const old=report.old;
 if(old?.status==='accepted'&&!report.requiresCorrection&&old.future===future&&old.reserve===reserve&&
  old.goals.length===amountByGoal.size&&old.goals.every(g=>amountByGoal.get(g.id)===g.amount))return s;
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
 if(m.journal.some(x=>x.date===q.date))return s;
 if(!s.manager&&!s.tx.length&&!s.settings.opening&&!s.bills.length&&!s.goals.length)return s;
 const entry={date:q.date,limit:q.limit,reserve:q.safety,gap:q.forecast.minimumLoan,predicted:q.forecast.expectedTomorrow};
 return {...s,manager:{...m,journal:m.journal.concat(entry).sort((a,b)=>a.date.localeCompare(b.date))}};
}
function analytics(s,t=F.day()){
 const m=data(s);
 const records=m.journal.filter(x=>x.date<t);
 const settled=new Set(m.reviews.filter(x=>x.status==='accepted').map(x=>x.date));
 const dates=[...new Set(records.map(x=>x.date).concat([...settled],s.tx.map(x=>x.date)))].filter(d=>(d<t||d===t&&settled.has(t))&&d>=F.add(t,-56)).sort();
 const stats=dates.map(d=>{
  const view=historical(release(s,d),d);
  const q=core(view,d);
  const budget=adaptiveLimit(view,d,q,habits(view,d));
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
