(function(root){
'use strict';
const F=typeof module==='undefined'?root.Finance:require('./finance.js');
const A=typeof module==='undefined'?root.BalansAnalyst:require('./analyst.js');
const HORIZON=30;
const empty=()=>({limit:null,reserveMin:0,cushionTarget:null,salaries:[],loans:[],reviews:[],journal:[],reserveReleases:[]});
const data=s=>s.manager??empty();
const money=x=>Number.isSafeInteger(x)&&x>=0;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&F.day(F.parse(x))===x;
const key=x=>typeof x==='string'&&x.length>0;
const earlier=(a,b)=>a<b?a:b;
const later=(a,b)=>a>b?a:b;

const mean=values=>values.length?Math.round(F.sum(values)/values.length):0;
const ordinary=(s,x)=>F.isOrdinaryExpense(x)&&s.feedback[x.id]!=='разовый';
const savingsTotal=r=>r?F.sum([r.cushion??0,...r.goals.map(g=>g.amount)]):0;
const reviewTotal=r=>r?r.future+r.reserve+savingsTotal(r):0;
const isCushionGoal=g=>['подушка','финансовая подушка','подушка безопасности','финансовая подушка безопасности']
 .includes(g.title.trim().toLocaleLowerCase('ru').replace(/\s+/gu,' '));
const personalGoals=s=>s.goals.filter(g=>!isCushionGoal(g));
function allocationView(s,allocation){
 const cushionIds=new Set(s.goals.filter(isCushionGoal).map(g=>g.id));
 return {future:allocation.future,reserve:allocation.reserve,
  cushion:(allocation.cushion??0)+F.sum(allocation.goals.filter(g=>cushionIds.has(g.id)).map(g=>g.amount)),
  goals:allocation.goals.filter(g=>!cushionIds.has(g.id))};
}

function valid(s){
 const m=s.manager;
 if(!s.tx.every(x=>A.income.valid(x)&&(x.incomeType===undefined||
  x.kind==='income'&&Boolean(x.loanId)===(x.incomeType==='borrowed'))))return false;
 if(m===undefined)return !s.tx.some(x=>x.salaryId||x.loanId);
 const list=(items,id,check)=>Array.isArray(items)&&items.every(x=>x&&check(x))&&new Set(items.map(x=>x[id])).size===items.length;
 if(!m||(m.limit!==null&&!money(m.limit))||!money(m.reserveMin)||(m.cushionTarget!=null&&!money(m.cushionTarget)))return false;
 if(!list(m.salaries,'id',x=>A.income.valid(x)&&key(x.id)&&key(x.title)&&date(x.date)&&money(x.amount)&&x.amount>0))return false;
 if(!list(m.loans,'id',x=>key(x.id)&&key(x.title)&&(x.due===''||date(x.due))))return false;
 if(m.plans!==undefined&&!list(m.plans,'id',x=>date(x.date)&&[7,13,20].includes(x.hour)&&x.id===x.date+'-'+x.hour&&
  key(x.title)&&key(x.reason)&&key(x.action)&&key(x.state)&&[x.limit,x.spent,x.comfort,x.predicted,x.future,x.reserve,x.cushion,x.goals].every(money)))return false;
 if(!list(m.journal,'date',x=>date(x.date)&&[x.limit,x.reserve,x.gap,x.predicted].every(money)&&
   (x.safeLimit===undefined||money(x.safeLimit))&&
   (x.state===undefined||key(x.state))&&(x.categories===undefined||list(x.categories,'category',r=>typeof r.category==='string'&&money(r.amount)))))return false;
 if(!list(m.reserveReleases??[],'id',x=>key(x.id)&&date(x.date)&&money(x.created)&&money(x.amount)&&x.amount>0&&
   (x.unfunded===undefined||money(x.unfunded))&&money(x.amount+(x.unfunded??0))))return false;
 if(!list(m.reviews,'date',x=>date(x.date)&&date(x.applied)&&x.date<=x.applied&&[x.limit,x.spent,x.future,x.reserve].every(money)&&
   (x.funding===undefined||(x.funding&&money(x.funding.planned)&&money(x.funding.extra)&&
    x.funding.planned+x.funding.extra===savingsTotal(x)))&&
   (x.proposed===undefined||(x.proposed&&[x.proposed.future,x.proposed.reserve,x.proposed.cushion].every(money)&&
   list(x.proposed.goals,'id',g=>key(g.id)&&money(g.amount))))&&['deferred','accepted'].includes(x.status)&&(x.cushion===undefined||money(x.cushion))&&
   (x.reserveDate===undefined||date(x.reserveDate)&&x.date<=x.reserveDate&&x.reserveDate<=x.applied)&&
   (x.reserveCreated===undefined||money(x.reserveCreated))&&
   list(x.goals,'id',g=>key(g.id)&&money(g.amount))&&money(reviewTotal(x))))return false;
 const salaryById=new Map(m.salaries.map(x=>[x.id,x]));
 const loanIds=new Set(m.loans.map(x=>x.id));
 const confirmed=new Set();
 for(const tx of s.tx){
  if(tx.salaryId){
   const plan=salaryById.get(tx.salaryId);
   if(tx.kind!=='income'||!plan||confirmed.has(tx.salaryId)||
    Boolean(tx.loanId)!==(A.income.type(plan)==='borrowed'))return false;
   confirmed.add(tx.salaryId);
  }
  if(tx.loanId&&(!loanIds.has(tx.loanId)||(tx.oldReserve!==undefined&&!money(tx.oldReserve))))return false;
  if(tx.reserveUsed!==undefined&&(tx.kind!=='expense'||!money(tx.reserveUsed)||tx.reserveUsed>tx.amount))return false;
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
function reserveBalance(s,t){
 const m=data(s);
 const deposits=m.reviews.filter(r=>r.status==='accepted'&&r.reserve).map(r=>({
  date:r.reserveDate??r.applied,created:r.reserveCreated??0,delta:r.reserve
 }));
 const releases=(m.reserveReleases??[]).map(r=>({date:r.date,created:r.created,delta:-r.amount-(r.unfunded??0)}));
 const expenses=s.tx.filter(tx=>tx.kind==='expense'&&tx.reserveUsed).map(tx=>({date:tx.date,created:tx.created,delta:-tx.reserveUsed}));
 // A release can use earlier deposits. It cannot consume a later deposit after a historical correction.
 return deposits.concat(releases,expenses).filter(r=>r.date<=t)
  .sort((a,b)=>a.date.localeCompare(b.date)||a.created-b.created||b.delta-a.delta)
  .reduce((balance,r)=>Math.max(0,balance+r.delta),0);
}
function reserveTime(s,created=Date.now()){
 const m=data(s);
 const times=m.reviews.map(r=>r.reserveCreated??0).concat(
  (m.reserveReleases??[]).map(r=>r.created),s.tx.filter(x=>x.reserveUsed).map(x=>x.created));
 return times.reduce((next,time)=>Math.max(next,time+1),created);
}
function longTermBalances(s,t){
 const accepted=data(s).reviews.filter(r=>r.status==='accepted'&&r.applied<=t);
 const baseCushion=s.settings.safety+F.sum(accepted.map(r=>r.cushion??0));
 const cushionGoals=s.goals.filter(isCushionGoal);
 const legacyCushion=F.sum(cushionGoals.map(g=>g.saved));
 const legacyTarget=Math.max(0,...cushionGoals.map(g=>g.target));
 return {baseCushion,legacyCushion,cushionTarget:data(s).cushionTarget??(legacyTarget||null)};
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
 const planned=salaries(s,t).find(x=>x.date>=t&&A.income.type(x)!=='borrowed');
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
function core(s,t,goalCap,cost=budgetCost,history){
 const {baseCushion,legacyCushion,cushionTarget}=longTermBalances(s,t);
 const rules=budgetRules(s,t);
 const loanBills=debts(s,t).filter(x=>x.remaining&&x.due).map(x=>({
  id:x.id,title:x.title,amount:x.remaining,due:x.due,reserved:0,paid:false,monthly:false,debt:true
 }));
 const configuredLimit=data(s).limit;
 const weeklyFromLimit=configuredLimit!==null&&money(configuredLimit*7)?configuredLimit*7:null;
 const settings={...s.settings,safety:baseCushion,weeklyLiving:s.settings.weeklyLiving??weeklyFromLimit};
 // Direct pillow contributions are already protected in settings.safety.
 // Credit only the planning history of the legacy goal, never its cash twice.
 const legacy=s.goals.find(isCushionGoal);
 const credits=data(s).reviews.filter(r=>r.status==='accepted'&&r.cushion&&r.applied<=t);
 const goals=legacy&&credits.length?s.goals.map(g=>g!==legacy?g:{...g,
  history:g.history.concat(credits.map(r=>({date:r.applied,amount:r.cushion}))) }):s.goals;
 const effective={...s,goals,bills:s.bills.concat(loanBills),settings};
 if(history&&settings.weeklyLiving==null){
  const first=F.add(F.week(t),-14);
  const outliers=s.tx.filter(x=>x.date>=first&&x.date<t&&ordinary(s,x)&&!history.eligible.has(x.id));
  if(outliers.length)effective.feedback={...s.feedback,...Object.fromEntries(outliers.map(x=>[x.id,'разовый']))};
 }
 const q=F.snapshot(effective,t,{fundingEnd:rules.fundingEnd,targetForBill:rules.target,budgetCost:cost,goalCap});
 const cushion=baseCushion+legacyCushion;
 const sources=q.goals.filter(isCushionGoal);
 let cap=cushionTarget==null?Infinity:Math.max(0,cushionTarget-cushion);
 for(const source of sources){
  source.cushionPart=true;
  q.goalPlan-=Math.max(0,source.allocation-cap);
  source.allocation=Math.min(cap,source.allocation);
  source.fundedWeekly=source.added+source.allocation;
  cap-=source.allocation;
 }
 // One read-only projection, including the initial cushion, direct deposits
 // and legacy goal accounts. No synthetic goal is written to the ledger.
 const cushionPlan=cushionTarget?{
  id:legacy?.id??'@cushion',title:'Финансовая подушка',saved:cushion,target:cushionTarget,
  history:legacy?sources.flatMap(g=>g.history):credits.map(r=>({date:r.applied,amount:r.cushion})),
  deadline:legacy?.deadline,weekly:F.sum(sources.map(g=>g.weekly)),fundedWeekly:F.sum(sources.map(g=>g.fundedWeekly))
 }:null;
 return {...q,safety:cushion,cushion,cushionTarget,cushionPlan,goalSaved:q.goalSaved-legacyCushion,reserveTarget:data(s).reserveMin};
}

const habits=(s,t=F.day())=>A.habits(s,t);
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
 const planned=salaries(s,t).filter(x=>A.income.type(x)!=='borrowed');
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
// Reconstruct today's amount before ordinary purchases. The cash balance
// already includes them, so adding them back here keeps the plan invariant.
function openingLimit(flow,spent){
 const beforeExpenses=flow.initial+spent;
 return Math.max(0,Math.min(beforeExpenses,uniformLimit(flow.days,beforeExpenses)));
}
function project(s,t,q,flow,limit,review){
 const {initial,days}=flow;
 const mandatoryOnly=balancePath(days,initial,()=>0);
 const minimum=lowest(mandatoryOnly,initial);
 const maximum=Math.max(0,minimum);
 const daily=Math.max(0,Math.min(maximum,limit-q.todayBudgetSpent-reviewTotal(review)));
 // A partial settlement or a later income can leave money available today.
 const closed=review?.status==='accepted'&&daily===0;
 const spendToday=daily;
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
 const reference=balancePath(days,initial,(row,i)=>i===0?0:Math.max(limit,row.ordinary));
 const lockable=gap||habitualGap?0:Math.max(0,Math.min(lowest(reference,initial),lowest(habitual,initial)));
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
 return {initial,rows,through:flow.through,daily,maximum,lockable,gap,firstGap,habitualGap,habitualFirstGap,
  minimumLoan:gap,returnDate,overdue:flow.overdue,undatedDebts:flow.undatedDebts,nextSalary,beforeSalary,
  tomorrowBudget,expectedTomorrow:days[1].ordinary,
  habitualToday:days[0].ordinary};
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
 const history=habits(s,t),q=core(s,t,undefined,budgetCost,history),flow=cashFlow(s,t,q,history);
 const review=data(s).reviews.find(x=>x.date===t);
 // Today's journal is a snapshot for history. Always use the current forecast
 // for the active day, even immediately after restoring an older snapshot.
 // Undo today's settlement in the calculation only. project() subtracts its
 // full amount once, including money assigned to goals and the cushion.
 let limit;
 if(review?.status==='accepted'){
  const before=release(s,t), previous=core(before,t);
  limit=openingLimit(cashFlow(before,t,previous,history),previous.todayBudgetSpent);
 }else limit=openingLimit(flow,q.todayBudgetSpent);
 const forecast=project(s,t,q,flow,limit,review);
 const free=Math.max(0,flow.initial), reserve=Math.min(free,reserveBalance(s,t));
 const goalCap=forecast.undatedDebts.length?0:Math.min(forecast.lockable,free-reserve);
 const goals=q.goalPlan>goalCap?core(s,t,goalCap,budgetCost,history):q;
 const next={...goals,date:t,closed:review?.status==='accepted'&&!forecast.daily,limit,free,reserve,daily:forecast.daily,maximum:forecast.maximum,
  shortage:forecast.gap,savings:Math.max(0,limit-q.todayBudgetSpent),history,forecast};
 next.reserveGuide=A.reserveGuide(next);
 return {...next,state:A.strategy(next,forecast,history),
  nextBill:q.bills[0]??null,loanChange:forecast.minimumLoan-(data(s).journal.filter(x=>x.date<t).at(-1)?.gap??forecast.minimumLoan)};
}
function releaseReserve(s,amount,day,id,created){
 const m=data(s), releases=m.reserveReleases??[];
 if(!date(day)||!key(id)||releases.some(x=>x.id===id)||!money(amount)||amount<=0){
  throw Error('Укажите сумму в пределах доступного резерва.');
 }
 const current=dashboard(s,day).reserve;
 if(amount>current)throw Error('Сумма превышает доступный оперативный резерв.');
 const entry={id,date:day,created:reserveTime(s,created),amount,unfunded:reserveBalance(s,day)-current};
 return {...s,manager:{...m,reserveReleases:releases.concat(entry)}};
}
function spendReserve(s,expense){
 if(expense.kind!=='expense'||!date(expense.date)||!money(expense.amount)||!expense.amount)throw Error('Проверьте сумму и дату расхода.');
 const prior=s.tx.find(x=>x.id===expense.id);
 const without={...s,tx:s.tx.filter(x=>x.id!==expense.id)};
 const same=prior?.reserveUsed===expense.amount&&prior.date===expense.date;
 if(!same&&expense.amount>dashboard(historical(without,expense.date),expense.date).reserve)throw Error('Сумма превышает доступный оперативный резерв.');
 const entry={...expense,created:prior?.date===expense.date?prior.created:reserveTime(without,expense.created),reserveUsed:expense.amount};
 return {...s,tx:without.tx.concat(entry)};
}
function dayBasis(s,day,now,current){
 if(day===now){
  const q=current??dashboard(s,now);
  return {limit:q.limit,q};
 }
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
 const today=current??dashboard(s,now);
 const {q:planned,limit}=dayBasis(s,day,now,today);
 const before=release(s,day);
 const revisable=before===s?today:dashboard(before,now);
 const spent=planned.todayBudgetSpent;
 const savings=Math.max(0,limit-spent);
 const available=Math.min(savings,revisable.free);
 const unassigned=Math.max(0,revisable.free-revisable.reserve);
 const reserveAvailable=Math.min(available,unassigned);
 const headroom=revisable.forecast.undatedDebts.length?0:Math.min(reserveAvailable,revisable.forecast.lockable);
 const previouslyHeld=today.safety+today.goalSaved-revisable.safety-revisable.goalSaved;
 const lockable=Math.min(reserveAvailable,Math.max(headroom,previouslyHeld));
 const old=data(s).reviews.find(r=>r.date===day)??null;
 const oldTotal=reviewTotal(old);
 const {suggestion,basis}=A.allocate(before,revisable,available,reserveAvailable,headroom,personalGoals(before));
 const previousForecast=old?.loan??data(s).journal.find(x=>x.date===day)?.gap??today.forecast.minimumLoan;
 const requiresCorrection=old?.status==='accepted'&&(old.spent!==spent||old.limit!==limit||oldTotal>savings);
 return {date:day,limit,spent,totalSpent:planned.todaySpent,savings,overspend:Math.max(0,spent-limit),available,lockable,reserveAvailable,
  tomorrowBudget:today.forecast.tomorrowBudget,loan:today.forecast.minimumLoan,loanChange:today.forecast.minimumLoan-previousForecast,
  state:today.state,old,oldTotal,requiresCorrection,suggestion,basis};
}
function setReview(s,day,allocation,now=F.day()){
 if(!date(day)||day>now)throw Error('Проверьте дату закрытия дня.');
 const report=summary(s,day,now);
 const before=release(s,day);
 if(!money(allocation.future)||!money(allocation.reserve)||!money(allocation.cushion??0)||!Array.isArray(allocation.goals)||
  new Set(allocation.goals.map(g=>g.id)).size!==allocation.goals.length||allocation.goals.some(g=>!money(g.amount))){
  throw Error('Проверьте суммы распределения.');
 }
 const choice=allocationView(s,allocation);
 const {future,reserve,goals}=choice;
 if(!money(choice.cushion)||goals.some(g=>!before.goals.some(goal=>goal.id===g.id&&(!goal.target||goal.saved+g.amount<=goal.target)))){
  throw Error('Проверьте суммы и доступные остатки целей.');
 }
 const old=report.old;
 const prior=old&&allocationView(s,old);
 const amountByGoal=new Map(goals.filter(g=>g.amount).map(g=>[g.id,g.amount]));
 if(old?.status==='accepted'&&!report.requiresCorrection&&prior.future===future&&prior.reserve===reserve&&prior.cushion===choice.cushion&&
  prior.goals.length===amountByGoal.size&&prior.goals.every(g=>amountByGoal.get(g.id)===g.amount))return s;
 if(reviewTotal(choice)>report.available)throw Error('Распределение превышает доступную экономию.');
 if(reserve+savingsTotal(choice)>report.reserveAvailable)throw Error('Часть средств уже отмечена как оперативный резерв.');
 if(savingsTotal(choice)>report.lockable)throw Error('Эту сумму нужно сохранить для расходов по прогнозу. Уменьшите распределение в подушку и цели.');
 let cushion=choice.cushion;
 // Keep prior cushion-goal credits on their original goal when an older review is edited.
 for(const goal of before.goals.filter(isCushionGoal)){
  const priorCredit=old?.goals.find(g=>g.id===goal.id)?.amount??0;
  const amount=Math.min(cushion,priorCredit,goal.target?goal.target-goal.saved:Infinity);
  if(amount){amountByGoal.set(goal.id,amount);cushion-=amount;}
 }
 const recordedGoals=[...amountByGoal].map(([id,amount])=>({id,amount}));
 const entry={date:day,applied:now,status:'accepted',funding:A.splitFunding(report.basis.items,choice),proposed:report.suggestion,limit:report.limit,spent:report.spent,loan:report.loan,
  future,reserve,cushion,goals:recordedGoals};
 if(reserve){
  const originalDate=old?.reserveDate??old?.applied;
  const retainOriginal=old?.reserve>0&&originalDate<=now;
  entry.reserveDate=retainOriginal?originalDate:now;
  entry.reserveCreated=retainOriginal?old.reserveCreated??0:reserveTime(s);
 }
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
 if(old?.safeLimit===q.limit)return s;
 if(old){
  // Keep the original prediction and historical observations intact.
  const journal=m.journal.map(x=>x===old?{...x,safeLimit:q.limit}:x);
  return {...s,manager:{...m,journal}};
 }
 if(!s.tx.length&&!s.settings.opening&&!s.bills.length&&!s.goals.length&&!m.salaries.length)return s;
 const entry={date:q.date,limit:q.limit,safeLimit:q.limit,reserve:q.cushion+q.reserve,gap:q.forecast.minimumLoan,
  predicted:q.forecast.expectedTomorrow,state:q.state.label,categories:A.prediction(q)};
 return {...s,manager:{...m,journal:m.journal.concat(entry).sort((a,b)=>a.date.localeCompare(b.date))}};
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
  unusual:F.unusualExpenses(s).filter(x=>!x.loanId).length,
  recurring:s.bills.filter(b=>b.monthly&&!b.paid).length,
  completedGoals:s.goals.filter(g=>g.target&&g.saved>=g.target).length,
  goalCount:s.goals.length};
}

function capture(s,q,hour,advice){
 const m=data(s),plans=m.plans||[],id=q.date+'-'+hour;
 if(!hour||!m.journal.some(x=>x.date===q.date)||plans.some(x=>x.id===id))return s;
 const r=summary(s,q.date,q.date,q),a=r.suggestion;
 const [title,reason,action]=advice(q,r);
 const row={id,date:q.date,hour,title,reason,action,state:q.state.label,limit:q.limit,spent:q.todayBudgetSpent,
  comfort:A.comfort(q).budget,predicted:q.forecast.habitualToday,future:a.future,reserve:a.reserve,
  cushion:a.cushion,goals:F.sum(a.goals.map(x=>x.amount))};
 return {...s,manager:{...m,plans:plans.concat(row)}};
}
const api={analyst:A,capture,empty,data,valid,salaries,debts,dashboard,summary,setReview,deferReview,release,releaseReserve,spendReserve,
 observe,analytics,habits,reviewTotal,allocationView,personalGoals};
if(typeof module!=='undefined')module.exports=api;else root.BalansManager=api;
})(globalThis);
