(function(root){
'use strict';
const F=typeof module==='undefined'?root.Finance:require('./finance.js');
const income=typeof module==='undefined'?root.BalansIncome:require('./income.js');
const {add,days,sum,parse}=F;
const median=values=>{
 const sorted=values.slice().sort((a,b)=>a-b),n=sorted.length;
 return n?Math.round((sorted[(n-1)>>1]+sorted[n>>1])/2):0;
};
const mean=a=>a.length?Math.round(sum(a)/a.length):0;
const weekend=d=>[0,6].includes(parse(d).getDay());
const inc=(map,key,n)=>map.set(key,(map.get(key)||0)+n);
const range=(start,n)=>Array.from({length:n},(_,i)=>add(start,i));
const journal=s=>s.manager?.journal||[];
const reviews=s=>s.manager?.reviews||[];
const expenses=x=>x.kind==='expense';
const normal=x=>F.isOrdinaryExpense(x)&&!x.loanId;
const name=x=>x.title.trim().toLocaleLowerCase('ru').replace(/\s+/gu,' ');
const totals=rows=>{
 const amounts=new Map();
 for(const x of rows)inc(amounts,x.category,x.amount);
 return [...amounts].map(([category,amount])=>({category,amount})).sort((a,b)=>b.amount-a.amount);
};
function accuracy(s,t){
 const records=journal(s).filter(x=>x.date<t);
 const seen=new Set(records.map(x=>x.date).concat(reviews(s).map(x=>x.date)));
 const actual=new Map(),groups=new Map(),errors=[];
 for(const x of s.tx){
  if(x.date>=t)continue;
  seen.add(x.date);
  if(!normal(x)||s.feedback[x.id]==='разовый')continue;
  if(!actual.has(x.date))actual.set(x.date,new Map());
  inc(actual.get(x.date),x.category,x.amount);
 }
 for(const r of records.slice(-90)){
  const next=add(r.date,1);
  if(next>=t||!seen.has(next))continue;
  const by=actual.get(next)||new Map();
  errors.push(r.predicted-sum([...by.values()]));
  if(!r.categories)continue;
  const forecast=new Map(r.categories.map(x=>[x.category,x.amount]));
  for(const key of new Set([...by.keys(),...forecast.keys()])){
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push((forecast.get(key)||0)-(by.get(key)||0));
  }
 }
 const stats=values=>({count:values.length,error:mean(values.map(Math.abs)),bias:mean(values)});
 return {...stats(errors),recentBias:median(errors.slice(-14)),categories:[...groups].map(([category,v])=>({category,...stats(v)}))};
}
function habits(s,t){
 const start=add(t,-90),rows=s.tx.filter(x=>x.date<t&&x.date>=start);
 const first=journal(s).filter(x=>x.date>=start&&x.date<t).reduce((d,x)=>x.date<d?x.date:d,rows.reduce((d,x)=>x.date<d?x.date:d,t));
 const dates=range(first,days(first,t));
 const actual=rows.filter(x=>normal(x)&&s.feedback[x.id]!=='разовый');
 const positives=actual.map(x=>x.amount);
 const typical=median(positives);
 // Remove likely one-offs only from the baseline. Reports retain the entire spend.
 const unusual=new Set(F.unusualExpenses({...s,tx:actual}).map(x=>x.id));
 const regular=actual.filter(x=>s.feedback[x.id]==='обычный'||(!unusual.has(x.id)&&
  !(positives.length>=3&&x.amount>Math.max(4*typical,typical+100000))));
 const eligible=new Set(regular.map(x=>x.id));
 const byDate=new Map();
 for(const x of regular)inc(byDate,x.date,x.amount);
 const series=dates.map(d=>byDate.get(d)||0);
 const daily=mean(series),preliminary=dates.length<14||byDate.size<4;
 const split=flag=>series.filter((_,i)=>weekend(dates[i])===flag);
 const work=split(false),rest=split(true);
 const weekday=work.length?mean(work):daily,off=rest.length?mean(rest):daily;
 const settings=s.settings.weeklyLiving!=null?Math.ceil(s.settings.weeklyLiving/7):s.manager?.limit;
 const score=accuracy(s,t);
 const expected=d=>{
  if(preliminary)return settings??(regular.length>=3?daily:0);
  const base=weekend(d)?off:weekday;
  // Limit the effect of signed bias, and ignore isolated misses.
  const correction=score.count>=7?Math.sign(score.recentBias)*Math.min(Math.floor(base/5),Math.round(Math.abs(score.recentBias)/2)):0;
  return base-correction;
 };
 const sources=income.profile(s,t);
 const stableIncome=sources.status==='stable';
 const regularNet=[0,1].map(i=>sum(rows.filter(x=>x.date>=add(t,-30*(i+1))&&x.date<add(t,-30*i))
  .map(x=>expenses(x)?-x.amount:sources.regular.has(x.id)?x.amount:0)));
 const net=[0,1,2].map(i=>sum(rows.filter(x=>x.date>=add(t,-30*(i+1))&&x.date<add(t,-30*i))
  .map(x=>x.kind==='income'?(x.loanId?0:x.amount):-x.amount)));
 return {daily,weekday,weekend:off,averageWeekly:dates.length?Math.round(sum(series)*7/dates.length):0,
  weekly:sum(range(add(F.week(t),7),7).map(expected)),expected,preliminary,categories:totals(regular),
  stableIncome,sources,overdue:sources.overdue,salaryCount:sources.regular.size,
  surplus:dates.length>=60&&regularNet.every(n=>n>0),
  net,eligible,days:dates.length,samples:byDate.size,score};
}
function prediction(q){
 const categories=q.history.categories,all=sum(categories.map(x=>x.amount));
 let amount=q.forecast.expectedTomorrow;
 return categories.map((x,i)=>{
  const part=i===categories.length-1?amount:Math.min(amount,Math.round(q.forecast.expectedTomorrow*x.amount/all));
  amount-=part;
  return {category:x.category,amount:part};
 });
}
function strategy(q,p,h){
 if(p.gap)return {id:'critical',label:'Критическое состояние',color:'red',reason:'Без повседневных покупок свободных денег не хватит на защищённые суммы и обязательства.'};
 if(p.habitualGap)return {id:'risk',label:'Повышенный риск',color:'yellow',reason:'Платежи обеспечены только при сокращении привычных трат.'};
 if(p.overdue.length||p.undatedDebts.length)return {id:'stability',label:'Стабильность',color:'yellow',reason:'Известные платежи покрыты. Уточните просроченные доходы и долги без даты.'};
 const target=q.reserveGuide.target;
 if(!h.preliminary&&h.sources.status!=='unstable'&&h.surplus&&q.reserve>=target&&p.lockable>0&&q.todayBudgetSpent<=q.limit)
  return {id:'wellbeing',label:'Благополучие',color:'green',reason:'Регулярные доходы покрывали расходы два периода по 30 дней. Резерв достаточен, прогноз допускает взносы.'};
 return {id:'stability',label:'Стабильность',color:h.preliminary?'yellow':'green',
  reason:h.preliminary?'Известные платежи покрыты. Оценка привычных трат предварительная.':'При привычном темпе прогноз покрывает известные платежи и повседневные расходы.'};
}
function comfort(q){
 const p=q.forecast;
 const room=Math.max(0,q.limit-Math.ceil(q.goalPlan/Math.max(1,7-days(F.week(q.date),q.date))));
 const target=p.habitualToday||Math.floor(q.limit*.85);
 const budget=Math.min(Math.floor(q.limit*.95),target,room);
 return {budget,left:Math.min(q.daily,Math.max(0,budget-q.todayBudgetSpent))};
}
function pace(s,q,now=new Date()){
 const t=q.date,minute=now.getHours()*60+now.getMinutes(),spent=q.todayBudgetSpent;
 const groups=new Map(),from=add(t,-90);
 for(const x of s.tx){
  if(x.date<from||x.date>=t||!q.history.eligible.has(x.id))continue;
  const time=new Date(x.created);
  const row=groups.get(x.date)||{amount:0,late:0,valid:true};
  if(!Number.isFinite(time.getTime())||F.day(time)!==x.date)row.valid=false;
  row.amount+=x.amount;
  if(time.getHours()*60+time.getMinutes()>minute)row.late+=x.amount;
  groups.set(x.date,row);
 }
 const past=[...groups.values()].filter(x=>x.valid),timed=past.length>=7&&!q.history.preliminary;
 const left=timed?median(past.map(x=>x.late)):Math.max(0,q.forecast.habitualToday-spent);
 const chance=spent>q.limit?100:timed?Math.round(100*past.filter(x=>x.late+spent>q.limit).length/past.length):null;
 return {timed,samples:past.length,chance,end:spent+left,excess:Math.max(0,spent+left-q.limit)};
}
function daily(s,q){
 const t=q.date,rows=s.tx.filter(x=>x.date===t),p=q.forecast;
 const tx=rows.filter(x=>expenses(x)&&!x.billId&&!x.loanId);
 const groups=totals(tx),one=sum(tx.filter(x=>s.feedback[x.id]==='разовый').map(x=>x.amount));
 const first=journal(s).find(x=>x.date===t&&x.state);
 const old=first&&first.state!==q.state.label?first:journal(s).filter(x=>x.date<t&&x.state).at(-1);
 return {groups,one,change:sum(rows.map(x=>expenses(x)?-x.amount:x.amount)),old,
  deviation:q.todayBudgetSpent-q.limit,comfort:comfort(q),expected:p.habitualToday};
}
function savings(s,from,to){
 const inside=x=>x.date>=from&&x.date<=to;
 return sum(s.goals.flatMap(g=>g.history.filter(inside).map(x=>x.amount)))+
 sum(reviews(s).filter(r=>r.status==='accepted'&&r.applied>=from&&r.applied<=to).map(r=>r.cushion||0));
}
function period(s,from,to){
 const rows=s.tx.filter(x=>x.date>=from&&x.date<=to);
 const costs=rows.filter(expenses),mandatory=costs.filter(x=>!normal(x));
 const once=costs.filter(x=>normal(x)&&s.feedback[x.id]==='разовый');
 const ordinary=costs.filter(x=>normal(x)&&s.feedback[x.id]!=='разовый');
 const byDate=new Map(),byBudget=new Map();
 for(const x of ordinary)inc(byDate,x.date,x.amount);
 for(const x of costs)if(!x.billId&&!x.loanId)inc(byBudget,x.date,x.amount);
 const dates=range(from,days(from,to)+1),tot=dates.map(d=>byDate.get(d)||0);
 const limits=new Map(reviews(s).map(x=>[x.date,x.limit]));
 for(const r of journal(s))limits.set(r.date,r.safeLimit??r.limit);
 const counted=dates.filter(d=>limits.has(d));
 const over=counted.filter(d=>(byBudget.get(d)||0)>limits.get(d));
 const value=a=>sum(a.map(x=>x.amount));
 const income=value(rows.filter(x=>!expenses(x)&&!x.loanId)),loans=value(rows.filter(x=>!expenses(x)&&x.loanId));
 const first=s.tx.reduce((a,x)=>x.date<a?x.date:a,journal(s)[0]?.date||'9999-12-31');
 const largest=a=>a.slice().sort((x,y)=>y.amount-x.amount)[0];
 return {from,to,covered:first<=from,n:dates.length,income,loans,change:income+loans-value(costs),expense:value(costs),
  mandatory:value(mandatory),once:value(once),ordinary:value(ordinary),mean:mean(tot),median:median(tot),
  weekday:mean(tot.filter((_,i)=>!weekend(dates[i]))),weekend:mean(tot.filter((_,i)=>weekend(dates[i]))),
  without:counted.length-over.length,counted:counted.length,over:over.length,
  excess:sum(over.map(d=>byBudget.get(d)-limits.get(d))),zero:tot.filter(x=>!x).length,
  categories:totals(costs),flex:totals(ordinary),savings:savings(s,from,to),
  biggest:largest(costs),receipt:largest(rows.filter(x=>!expenses(x)))};
}
function comparison(s,from,to){
 const current=period(s,from,to),prior=period(s,add(from,-current.n),add(from,-1));
 const delta=(key)=>{
  const amounts=new Map();
  for(const x of current[key])inc(amounts,x.category,x.amount);
  for(const x of prior[key])inc(amounts,x.category,-x.amount);
  return [...amounts].map(([category,amount])=>({category,amount})).sort((a,b)=>b.amount-a.amount);
 };
 return {current,prior,comparable:prior.covered,changes:delta('categories'),flex:delta('flex')};
}
function behavior(s,t){
 const window=add(t,-90),rows=s.tx.filter(x=>x.date>=window&&x.date<t);
 const first=journal(s).filter(x=>x.date>=window&&x.date<t).reduce((d,x)=>x.date<d?x.date:d,rows.reduce((d,x)=>x.date<d?x.date:d,t));
 const periods=[7,14,30,90].map(n=>({n,report:first<t?comparison(s,first>add(t,-n)?first:add(t,-n),add(t,-1)):null}));
 const purchases=new Map(),daily=new Map();
 for(const x of rows){
  if(!normal(x)||s.feedback[x.id]==='разовый')continue;
  inc(daily,x.date,x.amount);
  const key=JSON.stringify([name(x),x.category]);
  if(!purchases.has(key))purchases.set(key,[]);
  purchases.get(key).push(x);
 }
 const repeat=[];
 for(const list of purchases.values()){
  const dates=[...new Set(list.map(x=>x.date))].sort();
  if(dates.length<3||name(list[0])===list[0].category.toLocaleLowerCase('ru'))continue;
  const gaps=dates.slice(1).map((d,i)=>days(dates[i],d)),interval=median(gaps);
  repeat.push({title:list[0].title,count:list.length,amount:sum(list.map(x=>x.amount)),
   interval:gaps.every(x=>Math.abs(x-interval)<=Math.max(1,interval*.2))?interval:null});
 }
 const regular=income.profile(s,t).regular;
 const salaries=new Set(rows.filter(x=>regular.has(x.id)&&x.date<add(t,-2)).map(x=>x.date));
 const after=new Set([...salaries].flatMap(d=>range(d,3)));
 const other=range(first,days(first,t)).filter(d=>!after.has(d));
 const payday=salaries.size>=3&&after.size>=7&&other.length>=7?
  {samples:salaries.size,after:mean([...after].map(d=>daily.get(d)||0)),other:mean(other.map(d=>daily.get(d)||0))}:null;
 return {periods,repeat:repeat.sort((a,b)=>b.amount-a.amount),payday};
}
function issues(s,q){
 const t=q.date,warnings=[];
 const warn=(message,amount,screen,key='')=>warnings.push({message,amount,screen,key});
 const held=q.cushion+q.goalSaved+sum(q.bills.map(x=>x.reserved));
 if(held>q.balance)warn('Защищённые суммы и резервы платежей превышают остаток',held-q.balance,'balance');
 for(const pay of q.forecast.overdue)warn('Проверьте поступление «'+pay.title+'»',pay.amount,'calendar',pay.date);
 for(const debt of q.forecast.undatedDebts)warn('Укажите дату возврата «'+debt.title+'»',debt.remaining,'loans');
 const seen=new Set(),dupes=new Set(),paid=new Map(),spent=new Map();
 for(const x of s.tx){
  if(x.date>t)continue;
  if(expenses(x)&&!x.loanId&&!x.billId)inc(spent,x.date,x.amount);
  const key=JSON.stringify([x.date,x.kind,name(x),x.category,x.amount]);
  if(seen.has(key)&&!dupes.has(key)){
   warn('Возможный повтор «'+x.title+'» за '+x.date.split('-').reverse().join('.'),x.amount,'calendar',x.date);
   dupes.add(key);
  }
  seen.add(key);
  if(!expenses(x)||normal(x)||x.loanId)continue;
  if(!paid.has(name(x)))paid.set(name(x),[]);
  paid.get(name(x)).push(x);
 }
 for(const [key,list] of paid){
  list.sort((a,b)=>a.date.localeCompare(b.date));
  const last=list.at(-1),prev=list.at(-2);
  if(s.bills.some(b=>!b.paid&&name(b)===key))continue;
  const monthly=s.bills.some(b=>b.monthly&&b.id===last.billId);
  if(!monthly&&(!prev||days(prev.date,last.date)<26||days(prev.date,last.date)>35))continue;
  const next=F.nextMonth(last.date,parse(last.date).getDate());
  if(next>=add(t,-35)&&next<=q.forecast.through)warn('Нет следующего платежа «'+last.title+'». Проверьте календарь',last.amount,'calendar',next);
 }
 for(const r of reviews(s)){
  if(r.status!=='accepted')continue;
  const total=r.future+r.reserve+(r.cushion||0)+sum(r.goals.map(x=>x.amount));
  const excess=total-Math.max(0,r.limit-(spent.get(r.date)||0));
  if(excess>0)warn('Проверьте распределение за '+r.date.split('-').reverse().join('.'),excess,'review',r.date);
 }
 return warnings;
}
// The weekly and evening views share the same outstanding requests.
function weekPlan(s,q){
 const plan=F.evening(s,q.date,q);
 if(reviews(s).some(x=>x.date===q.date&&x.status==='accepted')){
  plan.total=0;
  plan.goals.forEach(x=>x.recommended=0);
 }
 return plan;
}
function reserveGuide(q){
 const p=q.forecast,h=q.history;
 const base=Math.max(0,Math.ceil(h.weekly/7)||p.habitualToday||h.daily||0);
 const factors=[];
 const status=h.sources?.status;
 if(status==='stable')factors.push(['Подтверждённый регулярный доход',-2]);
 if(status==='unstable')factors.push(['Нестабильный регулярный доход',3]);
 if(h.overdue)factors.push(['Просрочено регулярное поступление',2]);
 if(p.gap||p.habitualGap)factors.push([p.gap?'Нехватка на обязательства':'Риск при обычных тратах',3]);
 if(p.undatedDebts.length)factors.push(['Долг без срока возврата',2]);
 const duration=Math.min(14,7+sum(factors.map(x=>x[1])));
 const target=q.reserveTarget||base*duration;
 return {current:q.reserve,manual:q.reserveTarget>0,base,duration,target,factors,
  need:Math.max(0,target-q.reserve),coverage:base?q.reserve/base:null};
}
function weeklyProgress(q){
 const target=sum(q.goals.map(x=>x.weekly));
 const funded=sum(q.goals.map(x=>Math.min(x.weekly,x.added)));
 return {target,funded,left:target-funded,percent:target?Math.floor(funded*100/target):null};
}
// The sum is split against outstanding weekly requests, not against the
// smaller instalment due today. It never credits a transfer a second time.
function splitFunding(items,choice){
 const byId=new Map(choice.goals.map(x=>[x.id,x.amount]));
 const planned=sum(items.map(item=>Math.min(item.left,item.cushion?choice.cushion||0:byId.get(item.id)||0)));
 return {planned,extra:(choice.cushion||0)+sum(choice.goals.map(x=>x.amount))-planned};
}
function allocate(s,q,available,capacity,headroom,personal){
 const p=q.forecast,h=q.history,risk=p.gap>0||p.habitualGap>0;
 const plan=weekPlan(s,q),byId=new Map(plan.goals.map(x=>[x.id,x]));
 const horizon=p.nextSalary?days(q.date,p.nextSalary.date):30;
 const rows=p.rows.slice(0,p.nextSalary?Math.max(1,horizon):p.rows.length);
 const due=sum(rows.map(x=>x.mandatory-x.released));
 const gross=sum(rows.map(x=>x.mandatory));
 const everyday=sum(rows.map((x,i)=>i?x.ordinary:Math.max(0,x.ordinary-(q.todayOrdinary||0))));
 const guide=q.reserveGuide||reserveGuide(q);
 const unstable=h.sources?.status==='unstable';
 const uncertain=Boolean(h.overdue||unstable||p.undatedDebts.length);
 const pressure=Math.min(1,(due+everyday)/Math.max(1,q.free));
 const weight=risk?(h.preliminary ? .8 : Math.min(.95,.6+.25*pressure+(uncertain ? .1 : 0))):
  Math.min(.7,.15+.25*pressure+(h.stableIncome?0:.15)+(uncertain ? .15 : 0));
 const percent=Math.round(100*weight);
 const reserve=Math.min(guide.need,capacity,Math.floor(available*percent/100));
 const safe=risk||p.undatedDebts.length?0:Math.max(0,Math.min(capacity-reserve,headroom));
 const target=q.cushionTarget;
 const cushionNeed=target==null?Infinity:Math.max(0,target-q.cushion);
 const legacy=q.goals.filter(x=>!personal.some(y=>y.id===x.id));
 const remaining=g=>Math.max(0,g.weekly-g.added);
 const pillow={cushion:true,title:'Финансовая подушка',cap:cushionNeed,
  left:sum(legacy.map(remaining)),request:sum(legacy.map(x=>byId.get(x.id).recommended)),amount:0};
 const items=personal.slice().sort((a,b)=>a.priority-b.priority||(a.deadline||'9999').localeCompare(b.deadline||'9999')).map(g=>{
  const goal=q.goals.find(x=>x.id===g.id);
  return {id:g.id,title:g.title,priority:g.priority,cap:g.target?Math.max(0,g.target-g.saved):Infinity,
   left:remaining(goal),request:byId.get(g.id).recommended,amount:0};
 });
 const all=[pillow,...items];
 // The safety ceiling is independent of the savings schedule. Pay the
 // outstanding daily instalments first, then use the remaining safe funds.
 let unallocated=safe;
 function fund(item,amount){
  const n=Math.min(unallocated,item.cap-item.amount,amount);
  item.amount+=n;
  unallocated-=n;
 }
 for(const item of all){
  item.beforePlan=unallocated;
  fund(item,item.request);
  item.instalment=item.amount;
 }
 const reference=target??Math.max(1,guide.base*30);
 const coverage=Math.min(1,q.cushion/reference);
 const cushionPercent=Math.round(20+30*(1-coverage));
 const supplement=unallocated;
 fund(pillow,Math.floor(supplement*cushionPercent/100));
 for(const item of items){
  item.beforeExtra=unallocated;
  fund(item,unallocated);
 }
 if(target!=null||!items.length)fund(pillow,unallocated);
 const cushion=pillow.amount;
 const goals=items.filter(x=>x.amount).map(x=>({id:x.id,amount:x.amount}));
 const future=available-reserve-cushion-sum(goals.map(x=>x.amount));
 const suggestion={future,reserve,cushion,goals};
 const funding=splitFunding(all,suggestion);
 return {suggestion,basis:{due,gross,horizon,everyday,pressure,uncertain,risk,guide,percent,capacity:safe,
  headroom,freeCapacity:capacity,reference,coverage,cushionBalance:q.cushion,plan:plan.total,already:plan.already,week:weeklyProgress(q),stable:h.stableIncome,
  need:guide.need,blockedDebt:!!p.undatedDebts.length,cushionPercent,supplement,items:all,funding,
  next:p.nextSalary,unallocated,habitualGap:p.habitualGap,gap:p.gap}};
}
// All scenario paths use a copy of the existing dated flows and integer kopecks.
function path(q,change={}){
 const p=q.forecast;
 const {cost=0,extra=0,cut=0,delay=0}=change;
 const initial=p.initial;
 let cash=initial,min=cash,first=cash<0?q.date:null,projected=cash;
 let low=cash,planned=0,ordinary=0;
 const salary=p.nextSalary;
 const shifted=salary?add(salary.date,delay):null;
 const next=change.next||shifted;
 const rows=[];
 for(const [i,row] of p.rows.entries()){
  const moved=delay&&salary?salary.amount*(Number(row.date===shifted)-Number(row.date===salary.date)):0;
  const received=row.income+moved+(row.date===change.date?extra:0);
  const buy=row.date===change.date?cost:0;
  const flow=received-row.mandatory+row.released-buy;
  cash+=flow;
  min=Math.min(min,cash);
  if(!first&&cash<0)first=row.date;
  const base=i?row.ordinary:q.closed?0:Math.max(0,row.ordinary-q.todayOrdinary);
  const spend=Math.max(0,base-cut);
  projected+=flow-spend;
  low=Math.min(low,projected);
  ordinary+=spend;
  planned+=flow-spend;
  rows.push({date:row.date,cash,projected,spend,flow,received});
 }
 const todayCash=Math.max(0,initial+(change.date===q.date?extra-cost:0));
 const available=Math.max(0,Math.min(todayCash,min));
 const room=p.undatedDebts.length?0:Math.max(0,Math.min(low,todayCash)-q.reserve);
 return {rows,limit:q.daily,available,room,first,gap:Math.max(0,-min),risk:Math.max(0,-low),
  balance:q.balance+planned-sum(p.rows.map(x=>x.released)),ordinary,next};
}
function eta(t,remaining,rate){
 if(!remaining)return t;
 const len=Math.ceil(remaining/rate);
 return rate>0&&len<=36525?add(t,len-1):null;
}
function targets(q){
 return q.goals.filter(g=>!g.cushionPart).concat(q.cushionPlan||[]).filter(g=>g.target&&g.saved<g.target);
}
function goal(q,g,flow=path(q)){
 if(g.cushionPart&&q.cushionPlan)g=q.cushionPlan;
 const t=q.date,from=g.history.filter(h=>h.date<=t).reduce((a,h)=>h.date<a?h.date:a,t);
 const age=days(from,t)+1,net=sum(g.history.filter(h=>h.date<=t).map(h=>h.amount));
 const speed=Math.round(net/age);
 const left=g.target?Math.max(0,g.target-g.saved):0;
 const n=g.target&&g.deadline?days(t,g.deadline)+1:null;
 const need=n===null?null:Math.ceil(left/Math.max(1,n));
 const week=need==null?g.weekly:Math.min(left,Math.ceil(left*7/Math.max(1,n)));
 const expected=n==null?null:Math.round((left+net)*Math.max(0,age-1)/Math.max(1,n+age-1));
 const deviation=expected===null?null:net-expected;
 const spendable=Math.max(0,flow.available-q.reserve);
 const max=q.forecast.undatedDebts.length?0:Math.min(spendable,Math.max(0,Math.min(...flow.rows.map((r,i)=>Math.floor((r.cash-q.reserve)/(i+1))))));
 // The comfortable option keeps ordinary spending intact and saves at
 // most half the available rate. The fast option is a theoretical ceiling.
 const comfortable=Math.min(Math.floor(max/2),Math.max(0,Math.min(...flow.rows.map((r,i)=>Math.floor((r.projected-q.reserve)/(i+1))))));
 const balanced=Math.min(max,Math.max(comfortable,need??Math.ceil(g.fundedWeekly/7),Math.floor((max+comfortable)/2)));
 const rates=[comfortable,balanced,max].map(rate=>{
  const amount=g.target?Math.min(left,rate):rate;
  const budget=Math.max(0,Math.min(flow.limit,flow.available-amount,...flow.rows.map((r,j)=>
   Math.floor((r.cash-q.reserve-(g.target?Math.min(left,amount*(j+1)):amount*(j+1)))/(j+1)))));
  return {amount,budget,eta:g.target?eta(t,left,amount):null};
 });
 const byDeadline=n>0?Math.min(n,flow.rows.length):1;
 const possible=Math.max(0,Math.min(...flow.rows.slice(byDeadline-1).map(r=>r.cash)));
 return {age,speed,need,week,deviation,rates,remaining:left,actualDate:g.target&&age>=7?eta(t,left,speed):null,
  impossible:left>0&&n!==null&&(n<=0||n<=flow.rows.length&&left>possible),outside:n>flow.rows.length};
}
function scenario(s,q,change){
 const p=q.forecast;
 const type=change.type;
 const value=change.value;
 if(!['buy','cut','income','delay','bridge','goal'].includes(type))throw Error('Выберите сценарий.');
 if(['buy','cut','income','delay'].includes(type)&&(!Number.isSafeInteger(value)||value<1))throw Error('Укажите положительное значение.');
 const date=change.date||q.date;
 if(date<q.date||date>p.through)throw Error('Выберите день в пределах прогноза.');
 const salary=p.nextSalary;
 if((type==='delay'||type==='bridge')&&!salary)throw Error('Сначала укажите ближайшее поступление на горизонте прогноза.');
 if(type==='delay'&&value>365)throw Error('Проверьте срок задержки.');
 const next=type==='delay'?[add(salary.date,value),...(s.manager?.salaries||[]).filter(x=>x.id!==salary.id&&income.type(x)!=='borrowed'&&x.date>=q.date&&
  !s.tx.some(tx=>tx.salaryId===x.id)).map(x=>x.date)].sort()[0]:salary?.date;
 const base=path(q);
 const after=path(q,{date,next,cost:type==='buy'?value:0,extra:type==='income'?value:0,cut:type==='cut'?value:0,delay:type==='delay'?value:0});
 // Recalculate the uniform limit from the opening budget, without crediting spent money again.
 const used=q.todayBudgetSpent,settled=reviews(s).find(x=>x.date===q.date&&x.status==='accepted');
 const held=settled?(settled.cushion||0)+sum(settled.goals.map(x=>x.amount)):0;
 const assigned=settled?held+settled.future+settled.reserve:0;
 const opening=p.initial;
 const adjusted=Math.min(opening+used+held+(date===q.date&&type==='income'?value:0),
  ...after.rows.map((x,i)=>Math.floor((x.cash+used+held)/(i+1))));
 base.limit=q.daily;
 after.limit=Math.max(0,Math.min(after.available,adjusted-used-assigned));
 if(type==='buy'&&date===q.date)after.limit=Math.max(0,Math.min(after.available,q.daily-value));
 if(type==='bridge'||type==='cut'||type==='goal')after.limit=q.daily;
 const bridge=salary?Math.min(q.maximum,q.daily+Math.max(0,days(q.date,salary.date)-1)*(p.rows[1]?.spending||0)):null;
 const goals=targets(q).map(g=>({id:g.id,title:g.title,
  before:goal(q,g,base),after:goal(q,g,after)}));
 return {base,after,bridge:salary?.date===q.date?0:bridge,goals};
}
const api={income,reserveGuide,weeklyProgress,splitFunding,targets,habits,accuracy,prediction,strategy,pace,daily,period,comparison,behavior,issues,weekPlan,allocate,comfort,goal,scenario};
if(typeof module!=='undefined')module.exports=api;else root.BalansAnalyst=api;
})(globalThis);
