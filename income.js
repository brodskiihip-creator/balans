(function(root){
'use strict';
const F=typeof module==='undefined'?root.Finance:require('./finance.js');
const types={regular:'Регулярный',irregular:'Нерегулярный',once:'Разовый',borrowed:'Заёмные средства'};
const frequencies={auto:'По истории',week:'Еженедельно',twice:'Дважды в месяц',fortnight:'Раз в две недели',month:'Ежемесячно',quarter:'Ежеквартально'};
const intervals={week:7,twice:15,fortnight:14,month:30,quarter:91};
const statuses={unknown:'Недостаточно данных',preliminary:'Предварительно стабильный',stable:'Подтверждённый стабильный',unstable:'Нестабильный'};
const normalize=text=>text.trim().replace(/\s+/gu,' ').toLocaleLowerCase('ru');
const med=a=>{
 const v=a.slice().sort((x,y)=>x-y);
 return v.length?(v[Math.floor(v.length/2)]+v[Math.floor((v.length-1)/2)])/2:0;
};
const mean=a=>a.length?Math.round(F.sum(a)/a.length):null;
// Legacy calendar rows were salary plans. Unlinked cash entries have no known cadence.
function type(x,plan){
 if(x.loanId)return 'borrowed';
 return x.incomeType||plan?.incomeType||(x.salaryId||!x.kind?'regular':'irregular');
}
function valid(x){
 return (x.incomeType===undefined||Object.hasOwn(types,x.incomeType))&&
  (x.frequency===undefined||Object.hasOwn(frequencies,x.frequency))&&
  (x.source===undefined||typeof x.source==='string'&&x.source.trim().length>0);
}
function profile(s,t){
 const plans=new Map((s.manager?.salaries||[]).map(x=>[x.id,x]));
 const groups=new Map(),paid=new Set(),regular=new Set();
 const start=F.add(t,-365);
 function group(title){
  const key=normalize(title);
  if(!groups.has(key))groups.set(key,{title,rows:[],pending:[]});
  return groups.get(key);
 }
 for(const x of s.tx){
  if(x.kind!=='income'||x.date>t)continue;
  const plan=plans.get(x.salaryId);
  if(plan)paid.add(plan.id);
  if(type(x,plan)!=='regular')continue;
  regular.add(x.id);
  if(x.date<start)continue;
  group(x.source||plan?.source||plan?.title||x.title).rows.push({
   date:x.date,amount:x.amount,plan,frequency:x.frequency||plan?.frequency
  });
 }
 for(const p of plans.values()){
  if(!paid.has(p.id)&&type(p)==='regular'&&p.date>=start)group(p.source||p.title).pending.push(p);
 }
 const sources=[...groups.values()].map(g=>assess(g,t));
 // An unobserved new source does not dilute an established salary.
 const status=['unstable','stable','preliminary','unknown'].find(k=>sources.some(x=>x.status===k))||'unknown';
 return {sources,status,regular,overdue:F.sum(sources.map(x=>x.pending)),late:F.sum(sources.map(x=>x.late))};
}
function assess({title,rows,pending},t){
 rows.sort((a,b)=>a.date.localeCompare(b.date));
 const n=rows.length,matched=rows.filter(x=>x.plan);
 const dates=rows.map(x=>x.plan?.date||x.date).sort();
 const gaps=dates.slice(1).map((d,i)=>F.days(dates[i],d));
 const declared=[...rows,...pending].sort((a,b)=>b.date.localeCompare(a.date)).find(x=>x.frequency&&x.frequency!=='auto')?.frequency;
 const interval=intervals[declared]||Math.round(med(gaps));
 const span=n?F.days(rows[0].date,rows.at(-1).date):0;
 const shifts=matched.map(x=>F.days(x.plan.date,x.date));
 const late=shifts.filter(d=>d>0).length;
 const unpaid=pending.filter(p=>p.date<t);
 const behind=unpaid.filter(p=>F.days(p.date,t)>3).length;
 const deviations=matched.map(x=>x.amount-x.plan.amount);
 // Compare against the matched amount, or a typical instalment in the same half-month.
 const twice=declared==='twice'||(!declared&&interval>=12&&interval<=18);
 const slot=x=>twice&&F.parse(x.plan?.date||x.date).getDate()>15?1:0;
 const typical=[0,1].map(i=>med(rows.filter(x=>slot(x)===i).map(x=>x.amount)));
 const short=rows.filter(x=>x.amount<.8*(x.plan?.amount||typical[slot(x)])).length;
 const delayed=shifts.filter(x=>x>3).length+behind;
 const irregular=gaps.filter(d=>Math.abs(d-interval)>Math.max(3,interval*.2)).length;
 const missing=Boolean(n&&interval&&F.days(rows.at(-1).date,t)>interval*2+5&&!pending.some(x=>x.date>=t));
 const reasons=[];
 if(delayed>=2&&delayed*3>matched.length+unpaid.length)reasons.push('частые задержки больше трёх дней');
 if(n>=3&&short>=2&&short*3>n)reasons.push('повторяющиеся недоплаты свыше 20%');
 if(irregular>=2&&irregular*2>=gaps.length)reasons.push('неровные интервалы');
 if(missing&&n>=3)reasons.push('длительный перерыв в поступлениях');
 const confirmed=n>=3&&interval&&span>=Math.max(10,interval*2-5)&&!behind;
 const status=reasons.length?'unstable':confirmed?'stable':n&&(declared||n>=2)?'preliminary':'unknown';
 return {title,status,count:n,span,declared,interval,late,pending:unpaid.length,matched:matched.length,
  shift:mean(shifts),difference:mean(deviations),short,irregular,reasons};
}
const api={types,frequencies,statuses,profile,type,valid};
if(typeof module!=='undefined')module.exports=api;else root.BalansIncome=api;
})(globalThis);
