(function(root){
'use strict';
const day=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const parse=s=>new Date(Number(s.slice(0,4)),Number(s.slice(5,7))-1,Number(s.slice(8,10)),12);
const add=(s,n)=>{let d=parse(s);d.setDate(d.getDate()+n);return day(d)};
const period=s=>{let d=parse(s);return d.getFullYear()*24+d.getMonth()*2+(d.getDate()>=16?1:0)};
const end=s=>{let d=parse(s);return day(d.getDate()<16?new Date(d.getFullYear(),d.getMonth(),15):new Date(d.getFullYear(),d.getMonth()+1,0))};
const start=s=>s.slice(0,8)+(parse(s).getDate()<16?'01':'16');
const days=(a,b)=>Math.round((Date.UTC(...parts(b))-Date.UTC(...parts(a)))/86400000);
function parts(s){let [y,m,d]=s.split('-').map(Number);return [y,m-1,d]}
const week=s=>add(s,-((parse(s).getDay()+6)%7));
const nextMonth=(s,anchor)=>{let d=parse(s), y=d.getFullYear(),m=d.getMonth()+1;return day(new Date(y,m,Math.min(anchor,new Date(y,m+1,0).getDate())))};
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const empty=()=>({version:2,settings:{opening:0,safety:0,theme:'auto',weeklyLiving:null},tx:[],bills:[],goals:[],feedback:{}});
const isOrdinaryExpense=x=>x.kind==='expense'&&!x.billId&&x.category!=='Обязательные платежи';
// A user-entered weekly living budget takes precedence over recorded history.
function livingEstimate(s,t=day()){
 const configured=s.settings.weeklyLiving;
 if(Number.isSafeInteger(configured)&&configured>=0)return {weekly:configured,source:'настройки',weeks:0};
 const w=week(t),tx=s.tx.filter(x=>x.date<=t),first=tx.reduce((a,x)=>!a||x.date<a?x.date:a,'');
 const samples=[];
 for(let i=1;i<=2;i++){
  const a=add(w,-7*i),b=add(a,7);
  if(!first||first>a)continue;
  const rows=tx.filter(x=>isOrdinaryExpense(x)&&x.date>=a&&x.date<b);
  if(rows.length)samples.push(sum(rows.filter(x=>s.feedback[x.id]!=='разовый').map(x=>x.amount)));
 }
 return samples.length?{weekly:Math.ceil(sum(samples)/samples.length),source:'история',weeks:samples.length}:{weekly:null,source:'нет данных',weeks:0};
}
function billTarget(bill,currentPeriod,reserved=bill.reserved){
 const distance=period(bill.due)-currentPeriod;
 const lead=bill.split?2:1;
 const fraction=Math.max(0,Math.min(1,(lead-distance)/lead));
 return Math.max(reserved,Math.min(bill.amount,Math.ceil(bill.amount*fraction)));
}
function fundGoals(requests,surplus,hasLivingEstimate,n,weekDays){
 const goals=requests.map(goal=>({...goal}));
 // The automatic budget uses only confirmed cash, never an expected salary.
 // Add back this week's completed transfers before estimating the week's share.
 const already=sum(goals.map(g=>g.added));
 let left=surplus,autoLeft=hasLivingEstimate?Math.min(surplus,Math.max(0,Math.floor((surplus+already)*Math.min(7,Math.max(n,weekDays))/Math.max(7,n))-already)):0;
 const allocate=(g,amount)=>{g.allocation=Math.min(left,amount);left-=g.allocation;autoLeft=Math.max(0,autoLeft-g.allocation)};
 for(const priority of [1,2,3]){
  const group=goals.filter(g=>g.priority===priority);
  // Fixed requirements first within each priority, then equal shares for flexible goals.
  for(const g of group.filter(g=>g.mode==='manual'||g.mode==='deadline'))allocate(g,Math.min(g.want,g.mode==='manual'?left:autoLeft));
  let flexible=group.filter(g=>g.mode==='fast'||g.mode==='open');
  while(flexible.length&&autoLeft>0){
   const share=Math.ceil(autoLeft/flexible.length);let progressed=false;
   for(const g of flexible){const a=Math.min(autoLeft,left,share,g.remaining-g.allocation);if(a>0){g.allocation+=a;left-=a;autoLeft-=a;progressed=true;}}
   flexible=flexible.filter(g=>g.allocation<g.remaining);if(!progressed)break;
  }
  for(const g of group.filter(g=>g.mode==='fast'||g.mode==='open')){g.weekly=g.added+g.allocation;g.want=g.allocation;}
 }
 return goals;
}
function budgetExpense(expense,paidBill,targetForBill){
 if(!expense.billId)return expense.amount;
 if(Number.isSafeInteger(expense.budgetCovered)&&expense.budgetCovered>=0)return Math.max(0,expense.amount-expense.budgetCovered);
 const confirmed=expense.oldReserve||0;
 const covered=paidBill?targetForBill(paidBill,confirmed):confirmed;
 return Math.max(0,expense.amount-covered);
}
function snapshot(s,t=day(),options={}){
 const tx=s.tx.filter(x=>x.date<=t),balance=s.settings.opening+sum(tx.map(x=>x.kind==='income'?x.amount:-x.amount));
 const currentPeriod=period(t),goalSaved=sum(s.goals.map(g=>g.saved));
 const targetForBill=options.targetForBill??((bill,reserved)=>billTarget(bill,currentPeriod,reserved));
 const bills=s.bills.filter(b=>!b.paid).map(b=>{
  const target=targetForBill(b,b.reserved);
  return {...b,target,extra:target-b.reserved};
 }).sort((a,b)=>a.due.localeCompare(b.due));
 const billReserve=sum(bills.map(b=>b.target)),safety=s.settings.safety,n=days(t,options.fundingEnd??end(t))+1,w=week(t),weekDays=7-days(w,t);
 const living=livingEstimate(s,t);
 const todayExpenses=tx.filter(x=>x.kind==='expense'&&x.date===t);
 const todaySpent=sum(todayExpenses.map(x=>x.amount));
 const todayOrdinary=sum(todayExpenses.filter(isOrdinaryExpense).map(x=>x.amount));
 const paidBills=new Map(s.bills.filter(b=>b.paid).map(b=>[b.id,b]));
 const budgetCost=options.budgetCost??budgetExpense;
 const todayBudgetSpent=sum(todayExpenses.map(expense=>budgetCost(expense,paidBills.get(expense.billId),targetForBill)));
 const livingPerDay=Math.ceil((living.weekly??0)/7);
 const laterLiving=Math.ceil((living.weekly??0)*(n-1)/7);
 const livingNeed=laterLiving+Math.max(0,livingPerDay-todayOrdinary);
 const afterReserves=balance-billReserve-goalSaved-safety;
 const goalCap=options.goalCap??Infinity;
 const surplus=Math.max(0,Math.min(goalCap,afterReserves-livingNeed));
 const requests=[...s.goals].sort((a,b)=>a.priority-b.priority).map(g=>{
  const net=sum(g.history.filter(h=>h.date>=w&&h.date<=t).map(h=>h.amount)),added=Math.max(0,net),remaining=g.target?Math.max(0,g.target-g.saved):Infinity;
  const mode=g.mode||'manual',span=g.deadline?Math.max(1,days(w,g.deadline)+1):7;
  const need=mode==='deadline'&&g.target&&g.deadline?Math.min(remaining+added,Math.ceil(Math.max(0,g.target-g.saved+net)*Math.min(7,span)/span)):mode==='manual'?Math.min(g.weekly,remaining+added):0;
  return {...g,mode,added,remaining,weekly:need,want:Math.max(0,Math.min(remaining,need-added)),allocation:0};
 });
 const hasLivingEstimate=living.weekly!==null;
 const goals=fundGoals(requests,surplus,hasLivingEstimate,n,weekDays);
 for(const g of goals){
  g.fundedWeekly=g.added+g.allocation;
  g.transferDays=g.mode==='deadline'&&g.deadline?Math.max(1,Math.min(weekDays,days(t,g.deadline)+1)):weekDays;
  g.projected=null;
  if(g.target&&g.remaining===0)g.projected=t;
  else if(g.target&&g.fundedWeekly>0){
   const d=g.remaining<=g.allocation?Math.max(0,Math.ceil(g.remaining/g.allocation*g.transferDays)-1):g.transferDays-1+Math.ceil((g.remaining-g.allocation)*7/g.fundedWeekly);
   if(Number.isFinite(d)&&d<=36525)g.projected=add(t,d);
  }
  g.atRisk=!!(g.target&&g.remaining>0&&g.deadline&&(!g.projected||g.projected>g.deadline||g.deadline<t));
 }
 const goalPlan=sum(goals.map(g=>g.allocation)),available=afterReserves-goalPlan;
 // Rebuild today's starting allowance without letting reduced goal allocations offset purchases.
 const beforeSpending=afterReserves+todayBudgetSpent;
 const beforeSurplus=Math.max(0,Math.min(goalCap,beforeSpending-laterLiving-livingPerDay));
 const beforeGoalPlan=beforeSurplus===surplus?goalPlan:sum(fundGoals(requests,beforeSurplus,hasLivingEstimate,n,weekDays).map(g=>g.allocation));
 const allowance=Math.floor((beforeSpending-beforeGoalPlan)/n);
 const daily=Math.max(0,Math.min(available,allowance-todayBudgetSpent));
 return {todayOrdinary,balance,bills,billReserve,goalSaved,safety,goals,goalPlan,living,livingNeed,free:Math.max(0,available),shortage:Math.max(0,-available),daily,dailyAllowance:Math.max(0,allowance),days:n,start:start(t),end:end(t),spent:sum(tx.filter(x=>x.kind==='expense'&&x.date>=start(t)).map(x=>x.amount)),todaySpent,todayBudgetSpent};
}
function evening(s,t=day(),q=snapshot(s,t)){
 const remainingDays=7-days(week(t),t);
 const goals=q.goals.map(g=>{
  const todayAdded=Math.max(0,sum(g.history.filter(h=>h.date===t).map(h=>h.amount)));
  const recommended=Math.min(g.allocation,Math.max(0,Math.ceil((g.allocation+todayAdded)/g.transferDays)-todayAdded));
  return {id:g.id,title:g.title,priority:g.priority,recommended,todayAdded,weekly:g.weekly,allocation:g.allocation};
 });
 return {date:t,remainingDays,goals,total:sum(goals.map(g=>g.recommended)),already:sum(goals.map(g=>g.todayAdded))};
}
function forecast(s,t=day()){
 const currentWeek=week(t), lastWeek=add(currentWeek,-7), priorWeek=add(currentWeek,-14);
 const rows=s.tx.filter(x=>isOrdinaryExpense(x)&&s.feedback[x.id]!=='разовый'&&x.date>=priorWeek&&x.date<currentWeek);
 const grouped=Object.create(null);
 for(const expense of rows){
  const weeklyTotals=grouped[expense.category]??=[0,0];
  weeklyTotals[expense.date>=lastWeek?1:0]+=expense.amount;
 }
 return Object.entries(grouped).map(([category,[prior,last]])=>({
  category,
  last,
  estimate:prior?Math.round((prior+last)/2):last,
  confidence:prior&&last?'средняя':'низкая',
 })).filter(row=>row.estimate>0).sort((a,b)=>b.estimate-a.estimate);
}
function unusual(s,x){let a=s.tx.filter(y=>y.id!==x.id&&y.kind==='expense'&&!y.billId&&y.category===x.category&&s.feedback[y.id]!=='разовый').map(y=>y.amount).sort((a,b)=>a-b);let m=a[Math.floor(a.length/2)]||0;return a.length>=3&&x.amount>Math.max(2*m,m+100000);}
// Sort once per category. Each comparison excludes the current purchase,
// including when multiple purchases have the same amount.
function unusualExpenses(s){
 const category=new Map();
 for(const x of s.tx){
  if(x.kind!=='expense'||x.billId||s.feedback[x.id]==='разовый')continue;
  if(!category.has(x.category))category.set(x.category,[]);
  category.get(x.category).push(x.amount);
 }
 for(const values of category.values())values.sort((a,b)=>a-b);
 return s.tx.filter(x=>{
  if(x.kind!=='expense'||x.billId)return false;
  const values=category.get(x.category)||[];
  const included=s.feedback[x.id]!=='разовый';
  const size=values.length-Number(included);
  if(size<3)return false;
  const mid=Math.floor(size/2);
  const median=values[included&&x.amount<=values[mid]?mid+1:mid];
  return x.amount>Math.max(2*median,median+100000);
 });
}
const api={unusualExpenses,day,parse,add,period,end,start,days,week,nextMonth,sum,empty,snapshot,evening,forecast,unusual,livingEstimate,billTarget,budgetExpense,isOrdinaryExpense};if(typeof module!=='undefined')module.exports=api;else root.Finance=api;
})(globalThis);
