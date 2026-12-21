'use strict';

// Routes and selection live only in memory. Backups contain no presentation state.
const nav=[['home','Главная'],['tx','Операции'],['goals','Цели'],['more','Ещё']];
const paths={
 home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
 tx:'M3 7h17l-4-4M21 17H4l4 4',
 goals:'M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 8-8m-4 0v4h4',
 more:'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v6H4zM14 15h6v6h-6z',
 arrow:'m9 6 6 6-6 6',back:'m15 6-6 6 6 6',plus:'M12 4v16M4 12h16',
 reserve:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM9 12l2 2 4-5',
 savings:'M3 7a9 4 0 1 0 18 0A9 4 0 1 0 3 7v10a9 4 0 0 0 18 0V7M3 12a9 4 0 0 0 18 0',
 calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4m8-4v4M8 15h2m4 0h2',
 assistant:'M10 4Q11 12 19 13 11 14 10 22 9 14 1 13 9 12 10 4ZM19 2v6m-3-3h6',
 analytics:'M4 20v-6m8 6V4m8 16V9',
 forecast:'M3 17 10 10l4 4 7-9m-6 0h6v6',
 purchase:'M5 8h14l2 13H3ZM9 10V6a3 3 0 0 1 6 0v4',
 loans:'M20 6H5a2 2 0 0 1 0-4h12v4M3 4v14q0 2 2 2h15V6m1 5h-5a2 2 0 0 0 0 4h5Z',
 settings:'M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
 archive:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 review:'M5 3h14v18H5zM9 8h6m-6 6 2 2 4-5'
};
function icon(name){
 return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
const screens=()=>({
 home,tx:transactions,goals,more,calendar,assistant,analytics:insights,history:reviewHistory,settings,backup,
 balance,budget,plan,reserve,cushion,goal,review,forecast,purchase,loans:q=>debtCard(q)
});
const trail=[];
let selection='';
function jump(screen,title,key='',cls='small'){
 return `<button class="${cls}" data-act="open" data-id="${screen}" data-key="${esc(key)}">${esc(title)}</button>`;
}
function linkRow(screen,title,symbol=screen,amount='',caption='',key=''){
 return `<button class="link-row" data-act="open" data-id="${screen}" data-key="${esc(key)}">
 <span class="badge">${icon(symbol)}</span><span class="description">${esc(title)}${caption?`<small>${esc(caption)}</small>`:''}</span>
 ${amount?`<b>${esc(amount)}</b>`:''}${icon('arrow')}</button>`;
}
function goBack(){
 const last=trail.pop();
 tab=last?.tab||'home';selection=last?.selection||'';
 render();window.scrollTo(0,last?.y||0);
}
function navigate(action,key,el){
 if(action==='back'){goBack();return true;}
 if(action!=='tab'&&action!=='open')return false;
 if(action==='tab')trail.length=0;
 else trail.push({tab,selection,y:window.scrollY});
 tab=key;selection=el.dataset.key||'';
 if(tab==='calendar'&&selection){selected=selection;month=selection.slice(0,7);}
 render();window.scrollTo(0,0);
 return true;
}
function render(q=M.dashboard(s)){
 theme();
 const active=nav.some(([k])=>k===tab)?tab:
  ['goal','reserve','cushion','plan'].includes(tab)?'goals':['balance','budget'].includes(tab)?'home':'more';
 const heading=trail.length?`<button class="back" data-act="back">${icon('back')}Назад</button>`:
  '<h1>Баланс<b>.</b></h1>';
 const bar=nav.map(([key,title])=>`<button data-act="tab" data-id="${key}" ${key===active?'class="active" aria-current="page"':''}>${icon(key)}${title}</button>`).join('');
 app.innerHTML=`<header>${heading}<small>${F.parse(q.date).toLocaleDateString('ru-RU',{weekday:'short',day:'numeric',month:'long'})}</small></header>
 <div id="status" role="status" ${showStorageStatus()?'':'hidden'}>${esc(storage)}</div>
 <main class="screen-${tab}">${screens()[tab](q)}</main><nav aria-label="Основные разделы">${bar}</nav>`;
 window.BalansPush?.paint();
}
function more(){
 return `<h2>Ещё</h2><section class="card menu">
 ${linkRow('calendar','Календарь платежей','calendar','','Платежи и зарплаты')}
 ${linkRow('analytics','Аналитика')}
 ${linkRow('assistant','Финансовый помощник')}
 ${linkRow('forecast','Прогноз бюджета')}
 ${linkRow('purchase','Оценка покупки')}
 ${linkRow('loans','Займы')}</section>
 <section class="card menu">${linkRow('settings','Настройки')}${linkRow('backup','Резервное копирование','archive')}</section>`;
}
function nextEvent(q){
 const payment=q.nextBill,pay=M.salaries(s,q.date)[0];
 const income=pay&&(!payment||pay.date<payment.due);
 const event=income?pay:payment;
 if(!event)return linkRow('calendar','Нет событий','calendar','','Запланировать платёж или зарплату');
 const day=income?pay.date:payment.due;
 const when=day===q.date?'Сегодня':day===F.add(q.date,1)?'Завтра':(day<q.date?'Просрочено · ':'')+date(day);
 return linkRow('calendar',event.title,'calendar',(income?'+':'−')+rub(event.amount),when+(income?' · Поступление':payment.debt?' · Возврат займа':' · Платёж'),day);
}
function zeroBudgetAdvice(q,r){
 const p=q.forecast;
 const warning=cushionWarning(q.balance,q.cushion);
 if(warning)return ['Проверьте суммы',warning,'Настройки','settings'];
 if(q.balance<0)return ['Остаток ниже нуля',`Расходы превышают имеющиеся деньги на ${rub(-q.balance)}.`,'К операциям','tx'];
 if(q.limit>0&&r.spent>=q.limit)
  return ['Бюджет на сегодня израсходован',`Из дневного бюджета потрачено ${rub(r.spent)}.`,'К операциям','tx'];
 if(q.limit>0&&r.oldTotal>0&&r.oldTotal>=r.savings&&r.old?.status==='accepted')
  return ['Деньги уже распределены',`В итогах дня учтено ${rub(r.oldTotal)}.`,'Итоги дня','review',q.date];
 if(p.firstGap&&p.firstGap>q.date)
  return ['Впереди нехватка средств',`С ${date(p.firstGap)} денег на платежи не хватит даже без новых трат.`,'К прогнозу','forecast'];
 if(q.goalSaved>0&&q.balance-q.cushion<=q.goalSaved)
  return ['Нет свободных денег','Остаток защищён в накоплениях. Проверьте суммы в целях.','К целям','goals'];
 const payment=q.bills.find(b=>b.reserved>0||b.due<=p.through);
 if(payment&&(q.balance>q.cushion+q.goalSaved||p.gap))
  return ['Деньги нужны на платежи',`Проверьте обязательства на ${date(payment.due)} и резерв платежей.`,'Календарь','calendar',payment.due];
 if(q.cushion>0&&q.balance===q.cushion)
  return ['Нет свободных денег','Весь остаток находится в финансовой подушке.','К подушке','cushion'];
 if(q.free>0)return ['Недостаточно свободных денег','При распределении на весь период выходит меньше копейки в день.','К прогнозу','forecast'];
 if(p.nextSalary)return ['Нет свободных денег','Зарплата пока в плане. Отметьте её, когда деньги поступят.','Календарь','calendar',p.nextSalary.date];
 return ['Нет свободных денег','Проверьте начальный остаток и фактические поступления.','Настройки','settings'];
}
function advice(q,r){
 const p=q.forecast;
 if(!q.daily)return zeroBudgetAdvice(q,r);
 if(r.requiresCorrection)return ['Проверьте итоги дня','После распределения изменились расходы или бюджет.','Сверить суммы','review',q.date];
 if(!r.old&&new Date().getHours()>=20)
  return ['Подведите итоги дня',r.overspend?'Расходы превысили дневной план.':'Проверьте расходы и распределение остатка.','Итоги дня','review',q.date];
 if(r.old?.status==='deferred')return ['Вернитесь к итогам дня','Вы отложили решение о распределении.','Продолжить','review',q.date];
 if(p.overdue.length)return ['Уточните дату зарплаты','Дата прошла, а доход ещё не отмечен.','В календарь','calendar',p.overdue[0].date];
 if(p.undatedDebts.length)return ['Укажите срок возврата','Без даты долг не попадёт в прогноз.','К займам','loans'];
 const prior=pendingReviewDates(q)[0];
 if(prior)return [`Подведите итоги за ${date(prior)}`,'За этот день осталось неподтверждённое решение.','Итоги дня','review',prior];
 if(p.habitualGap)return ['Ориентируйтесь на дневной бюджет','При привычных тратах денег на платежи может не хватить.','Открыть прогноз','forecast'];
 if(!M.salaries(s,q.date).length)return ['Добавьте дату зарплаты','Так прогноз учтёт ближайшее поступление.','В календарь','calendar'];
 if(F.evening(s,q.date,q).total)return ['Проверьте план накоплений','После обязательных платежей можно пополнить цели.','К плану','plan'];
 return ['Следуйте дневному плану','При таких расходах денег на обязательные платежи хватит.','Открыть прогноз','forecast'];
}
function tip(q){
 const r=M.summary(s,q.date,q.date,q);
 const [title,reason,action,screen,key]=advice(q,r);
 const evening=!q.daily&&screen!=='review'&&(r.requiresCorrection||(!r.old&&new Date().getHours()>=20));
 return `<section class="card tip ${q.state.color}"><div class="tip-title">${icon('assistant')}Помощник</div>
 <h3>${esc(title)}</h3><div class="muted">${esc(reason)}</div>${jump(screen,action,key,'text-action')}
 ${evening?jump('review',r.requiresCorrection?'Сверить итоги дня':'Подвести итоги дня',q.date,'small'):''}</section>`;
}
function addButton(){
 return `<button class="primary full add-op" data-act="addExpense">${icon('plus')}Добавить операцию</button>`;
}
function home(q){
 const cell=(screen,title,amount)=>`<button data-act="open" data-id="${screen}"><small>${title} ${icon('arrow')}</small><strong>${rub(amount)}</strong></button>`;
 return `<section class="hero">
 ${cell('balance','Общий остаток',q.balance)}
 <div class="hero-pair">${cell('budget','Бюджет на сегодня',q.daily)}${cell('plan','Отложить сегодня',F.evening(s,q.date,q).total)}</div></section>
 <section class="card menu">${linkRow('reserve','Оперативный резерв','reserve',rub(q.reserve))}
 ${linkRow('goals','Всего накоплено','savings',rub(q.cushion+q.goalSaved),'','total')}</section>
 <h2 class="section-title">Ближайшее событие</h2><section class="card menu">${nextEvent(q)}</section>
 ${tip(q)}<div class="dock">${addButton()}</div>`;
}
function balance(q){
 const warning=cushionWarning(q.balance,q.cushion);
 const tx=s.tx.filter(x=>x.date<=q.date);
 const total=kind=>F.sum(tx.filter(x=>x.kind===kind).map(x=>x.amount));
 return `<h2>Общий остаток</h2><section class="card"><b class="metric">${rub(q.balance)}</b>
 ${moneyLine('На начало учёта',s.settings.opening)}${moneyLine('Доходы',total('income'))}${moneyLine('Расходы',-total('expense'))}
 ${jump('tx','Все операции','','full')}</section>
 <h2>В составе остатка</h2><section class="card">
 ${warning?`<p class="warn">${esc(warning)}</p>${jump('settings','Проверить суммы')}`:''}
 ${moneyLine('Свободные деньги',q.free)}${moneyLine('Отложено на платежи',F.sum(q.bills.map(x=>x.reserved)))}
 ${moneyLine('Финансовая подушка',q.cushion)}${moneyLine('Личные цели',q.goalSaved)}
 <p class="muted">Оперативный резерв (${rub(q.reserve)}) входит в свободные деньги. Ожидаемые поступления учитываются только в прогнозе.</p>
 ${jump('forecast','Прогноз бюджета','','full')}</section>`;
}
function budget(q){
 const r=M.summary(s,q.date,q.date,q);
 const why=q.daily?null:zeroBudgetAdvice(q,r);
 return `<h2>Бюджет на сегодня</h2><section class="card"><b class="metric">${rub(q.daily)}</b>
 ${why?`<p><b>${esc(why[0])}</b></p><p>${esc(why[1])}</p>${['review','forecast'].includes(why[3])?'':jump(why[3],why[2],why[4])}`:'<p class="muted">Ориентир для оставшихся трат.</p>'}
 ${moneyLine('План на день',q.limit)}${moneyLine('Потрачено за день',q.todaySpent)}
 ${q.todaySpent!==q.todayBudgetSpent?moneyLine('Из дневного бюджета',q.todayBudgetSpent):''}
 ${r.oldTotal?moneyLine('Уже распределено',r.oldTotal):''}
 ${r.overspend?moneyLine('Сверх плана',r.overspend):''}
 <p>План рассчитан по прогнозу на 30 дней. При изменении доходов, накоплений и платежей он обновляется. Траты и распределение за сегодня вычитаются один раз.</p>
 <small>Платежи из календаря и возвраты займов уже учтены в прогнозе.</small>
 ${jump('review','Итоги дня',q.date,'full')}${jump('forecast','Прогноз бюджета','','full')}</section>`;
}

function rowTx(x){
 const info=[date(x.date),x.title!==x.category?x.category:'',x.reserveUsed?'Из оперативного резерва':'',x.note].filter(Boolean).map(esc).join(' · ');
 return `<details class="record"><summary><span>${esc(x.title)}<small>${info}</small></span>
 <b class="${x.kind==='income'?'positive':'negative'}">${x.kind==='income'?'+':'−'}${rub(x.amount)}</b>${icon('arrow')}</summary>
 <div class="row">${x.billId||x.loanId?'':btn('editTx','Изменить','small',x.id)}${btn('delTx','Удалить','small danger',x.id)}</div></details>`;
}
function records(){
 const rows=s.tx.filter(x=>(filter==='all'||x.kind===filter)&&[x.title,x.category,x.note].join(' ').toLowerCase().includes(search.toLowerCase()))
  .sort((a,b)=>b.date.localeCompare(a.date)||b.created-a.created);
 return rows.map(rowTx).join('')||`<div class="empty">${s.tx.length?'Нет совпадений':'Пока нет операций'}</div>`;
}
function unusualExpenses(){
 const items=s.tx.filter(x=>x.kind==='expense'&&!x.billId&&!s.feedback[x.id]&&F.unusual(s,x));
 if(!items.length)return '';
 return `<details class="card"><summary>Необычные расходы · ${items.length}</summary>${items.map(x=>`
 <div class="listitem"><b>${esc(x.title)} · ${rub(x.amount)}</b><p>Сумма выше обычной для этой категории. Это разовая покупка?</p>
 <div class="row">${btn('feedbackOnce','Разовая','small',x.id)}${btn('feedbackNormal','Обычная','small',x.id)}</div></div>`).join('')}</details>`;
}
function transactions(q){
 const tx=s.tx.filter(x=>x.date.startsWith(q.date.slice(0,7)));
 const expenses=tx.filter(x=>x.kind==='expense'),total=F.sum(expenses.map(x=>x.amount));
 const groups=[...new Set(expenses.map(x=>x.category))].map(c=>[c,F.sum(expenses.filter(x=>x.category===c).map(x=>x.amount))]).sort((a,b)=>b[1]-a[1]);
 return `<div class="heading"><h2>Операции</h2>${btn('addExpense','＋ Добавить','primary small')}</div>
 <details class="card"><summary>За этот месяц</summary>
 ${moneyLine('Доходы',F.sum(tx.filter(x=>x.kind==='income').map(x=>x.amount)))}${moneyLine('Расходы',total)}
 ${groups.map(([c,n])=>`<div class="line"><small>${esc(c)}</small><b>${rub(n)}</b></div><div class="bar"><i style="width:${100*n/total}%"></i></div>`).join('')}</details>
 ${unusualExpenses()}<input type="search" id="search" aria-label="Поиск по операциям" placeholder="Поиск по операциям" value="${esc(search)}">
 <div class="row filters">${[['all','Все'],['expense','Расходы'],['income','Доходы']].map(([k,t])=>btn('filter',t,k===filter?'primary small':'small',k)).join('')}</div>
 <section class="card" id="records">${records()}</section>${btn('csv','Выгрузить операции','full')}`;
}
function progress(saved,target){
 return target?`<small>из ${rub(target)}</small><progress aria-label="Прогресс накоплений" value="${Math.min(saved,target)}" max="${target}"></progress>`:'';
}
function goalRow(screen,title,saved,target,recommended,key=''){
 return `<button class="card goal-row" data-act="open" data-id="${screen}" data-key="${esc(key)}">
 <span class="line"><span>${esc(title)}</span>${icon('arrow')}</span><b class="metric">${rub(saved)}</b>
 ${progress(saved,target)}${recommended?`<small>${screen==='reserve'?'Из экономии за день':'Сегодня пополнить на'} ${rub(recommended)}</small>`:''}</button>`;
}
function splitGoals(q){
 const personal=M.personalGoals(q);
 const ids=new Set(personal.map(g=>g.id));
 return {personal,legacy:q.goals.filter(g=>!ids.has(g.id))};
}
function goals(q){
 const {personal,legacy}=splitGoals(q),e=F.evening(s,q.date,q);
 const recommended=g=>e.goals.find(x=>x.id===g.id).recommended;
 const r=M.summary(s,q.date,q.date,q);
 const pending=r.old?.status!=='accepted'&&new Date().getHours()>=20;
 return `<div class="heading"><h2>Цели</h2>${btn('addGoal','＋ Цель','primary small')}</div>
 ${selection==='total'?`<section class="card"><h3>Всего накоплено · ${rub(q.cushion+q.goalSaved)}</h3>
 <small>Сумма финансовой подушки и личных целей. Оперативный резерв входит в свободные деньги.</small></section>`:''}
 <section class="card menu">${linkRow('plan','Отложить сегодня','savings',rub(e.total),'По недельному плану')}</section>
 ${goalRow('reserve','Оперативный резерв',q.reserve,q.reserveTarget,pending?r.suggestion.reserve:0)}
 ${goalRow('cushion','Финансовая подушка',q.cushion,q.cushionTarget,F.sum(legacy.map(recommended)))}
 <h2 class="section-title">Личные цели</h2>
 ${personal.map(g=>goalRow('goal',g.title,g.saved,g.target,recommended(g),g.id)).join('')||'<p class="muted">Добавьте первую личную цель.</p>'}
 ${jump('review','Распределение экономии',q.date,'full')}`;
}
function plan(q){
 const e=F.evening(s,q.date,q);
 const {personal,legacy}=splitGoals(q);
 const rows=personal.map(g=>e.goals.find(x=>x.id===g.id));
 if(legacy.length){
  const entries=e.goals.filter(x=>legacy.some(g=>g.id===x.id));
  rows.unshift({title:'Финансовая подушка',recommended:F.sum(entries.map(x=>x.recommended)),todayAdded:F.sum(entries.map(x=>x.todayAdded))});
 }
 return `<h2>Отложить сегодня</h2><section class="card"><b class="metric">${rub(e.total)}</b>
 <p>Остаток плана до конца недели делится на дни взносов. Уже внесённые сегодня суммы учтены.</p>
 ${rows.map(g=>moneyLine(g.title,g.recommended)).join('')||'<p class="muted">Добавьте цель для расчёта плана.</p>'}
 ${e.already?moneyLine('Сегодня уже внесено',e.already):''}
 ${e.total?btn('eveningConfirm','Подтвердить переводы','primary full')+'<small>Подтверждайте только выполненные переводы в банке.</small>':''}
 ${jump('goals','Все цели','','full')}</section>
 <section class="card"><h3>Недельный план</h3>${moneyLine('Осталось внести за неделю',q.goalPlan)}
 ${q.living.weekly===null?'<p>Для автоматических взносов укажите обычные расходы за неделю или дождитесь истории завершённых недель.</p>':
 moneyLine('Обычные расходы за неделю',q.living.weekly)+moneyLine('На жизнь до конца периода',q.livingNeed)+
 `<p class="muted">Расходы определены по ${s.settings.weeklyLiving!=null?'настройке недели':M.data(s).limit!=null?'настройке дня':'истории завершённых недель ('+q.living.weeks+')'}.</p>`}
 ${q.goals.some(g=>g.want>g.allocation)?'<p class="warn">На все взносы не хватает средств. Сначала пополните цели с высоким приоритетом.</p>':''}
 ${jump('settings','Настроить расходы','','full')}</section>`;
}
function movements(rows){
 return `<h2>История пополнений</h2><section class="card">${rows.slice().reverse().sort((a,b)=>b.date.localeCompare(a.date)||(b.created||0)-(a.created||0))
 .map(h=>moneyLine([date(h.date),F.parse(h.date).getFullYear(),h.label].filter(Boolean).join(' '),h.amount)).join('')||'<small>Пока нет записей</small>'}</section>`;
}
function goal(q){
 const g=q.goals.find(x=>x.id===selection);
 if(!g)return goals(q);
 const modeNames={manual:'Ручной план',deadline:'К определённой дате',fast:'Как можно быстрее',open:'Бессрочная копилка'};
 const e=F.evening(s,q.date,q).goals.find(x=>x.id===g.id);
 const fullDate=d=>date(d)+' '+F.parse(d).getFullYear();
 return `<h2>${esc(g.title)}</h2><section class="card">
 <small>${modeNames[g.mode]} · ${['Высокий','Средний','Низкий'][g.priority-1]} приоритет</small>
 <b class="metric">${rub(g.saved)}</b>${progress(g.saved,g.target)}
 ${g.target?`<p>${!g.remaining?'Цель достигнута!':g.projected?'При текущем темпе к '+fullDate(g.projected):'Пока нет надёжного прогноза'}</p>`:''}
 ${g.deadline?`<small>Желаемый срок · ${fullDate(g.deadline)}</small>`:''}
 ${g.atRisk?'<p class="warn">При текущем темпе можно не успеть к сроку.</p>':''}
 ${moneyLine('Отложить сегодня',e.recommended)}${moneyLine('Внесено сегодня',e.todayAdded)}
 ${moneyLine('Недельный план',g.weekly)}${moneyLine('Внесено за неделю',g.added)}${moneyLine('Доступно до конца недели',g.allocation)}
 ${g.want>g.allocation?`<p class="warn">До недельного плана не хватает ${rub(g.want-g.allocation)}.</p>`:''}
 <div class="row">${btn('topup','Пополнить','primary small',g.id)}${btn('withdraw','Вернуть','small',g.id)}${btn('editGoal','Изменить','small',g.id)}${btn('delGoal','Удалить','small danger',g.id)}</div>
 </section>${movements(g.history)}`;
}
function reserve(q){
 const m=M.data(s);
 const rows=m.reviews.filter(r=>r.status==='accepted'&&r.reserve).map(r=>({date:r.reserveDate||r.applied,created:r.reserveCreated,amount:r.reserve,label:'· Экономия'}))
 .concat((m.reserveReleases||[]).map(r=>({...r,amount:-r.amount,label:'· Высвобождение'})),
 s.tx.filter(x=>x.reserveUsed).map(x=>({...x,amount:-x.reserveUsed,label:'· '+x.title})));
 return `<h2>Оперативный резерв</h2><section class="card"><b class="metric">${rub(q.reserve)}</b>${progress(q.reserve,q.reserveTarget)}
 <p>Это часть свободных денег. Используйте её для покупки или высвободите всю сумму либо часть. Высвобождение не меняет общий остаток.</p>
 ${q.reserve?`<div class="row">${btn('reserveUse','Использовать','primary small')}${btn('reserveRelease','Высвободить')}</div>`:''}
 ${jump('review','Распределение экономии',q.date,'full')}${jump('settings','Настроить цель','','full')}</section>${movements(rows)}`;
}
function cushion(q){
 const {legacy}=splitGoals(q);
 const rows=M.data(s).reviews.filter(r=>r.status==='accepted'&&r.cushion).map(r=>({date:r.applied,amount:r.cushion,label:'· Экономия'}));
 return `<h2>Финансовая подушка</h2><section class="card"><b class="metric">${rub(q.cushion)}</b>${progress(q.cushion,q.cushionTarget)}
 <p>Эта сумма защищена от повседневных расходов.</p>${moneyLine('На начало учёта',s.settings.safety)}
 ${legacy.map(g=>linkRow('goal','План взносов','goals',rub(g.saved),g.title,g.id)).join('')}
 ${jump('review','Распределение экономии',q.date,'full')}${jump('settings','Настроить цель','','full')}</section>
 ${movements(rows.concat(legacy.flatMap(g=>g.history)))}`;
}

function review(q){
 const day=selection||q.date,r=M.summary(s,day,q.date,q);
 const accepted=r.old?.status==='accepted',settled=accepted&&!r.requiresCorrection;
 const amounts=settled?M.allocationView(s,r.old):r.suggestion;
 const goals=F.sum(amounts.goals.map(x=>x.amount));
 return `<h2>Итоги дня · ${date(day)}</h2>
 <section class="card">
 ${!accepted&&day===q.date&&new Date().getHours()<20?'<small>Предварительный расчёт до 20:00</small>':''}
 ${r.requiresCorrection?'<p class="warn">Расходы или бюджет изменились. Новое распределение заменит предыдущее.</p>':''}
 ${moneyLine('План на день',r.limit)}${moneyLine('Потрачено за день',r.totalSpent)}
 ${r.totalSpent!==r.spent?moneyLine('Из дневного бюджета',r.spent):''}
 ${moneyLine(r.overspend?'Сверх плана':'Осталось',r.overspend||r.savings)}
 ${r.available<r.savings?moneyLine('Доступно для распределения',r.available):''}
 <h2>${settled?'Распределено':'Рекомендация'}</h2>
 ${moneyLine('В оперативный резерв',amounts.reserve)}
 ${amounts.cushion?moneyLine('В финансовую подушку',amounts.cushion):''}
 ${moneyLine('На личные цели',goals)}${moneyLine('На будущие расходы',amounts.future)}
 ${settled?'':btn('reviewAccept','Принять рекомендацию','primary full',day)}
 <div class="row">${btn('reviewEdit','Изменить','small',day)}
 ${accepted?btn('reviewUndo','Отменить распределение','small danger',day):btn('reviewDefer','Отложить','small',day)}</div></section>
 <details class="card"><summary>Подробный расчёт</summary>
 <p class="state-text ${r.state.color}">${esc(r.state.label)}</p><p>${esc(r.state.reason)}</p>
 ${amounts.goals.map(item=>moneyLine(s.goals.find(g=>g.id===item.id)?.title||'Удалённая цель',item.amount)).join('')}
 ${moneyLine('Прогноз на завтра',r.tomorrowBudget)}${moneyLine(accepted?'Изменение займа после подтверждения':'Изменение оценки займа за день',r.loanChange)}
 <p>Остаток считается от плана на день. Оплаты из календаря и возвраты займов учитываются отдельно. Оперативный резерв остаётся доступным.</p></details>`;
}
function assistant(q){
 return `<h2>Финансовый помощник</h2>${tip(q)}
 <details class="card"><summary>Подробный расчёт</summary><p class="state-text ${q.state.color}">${esc(q.state.label)}</p>
 <p>${esc(q.state.reason)}</p>${moneyLine('Бюджет на сегодня',q.daily)}${moneyLine('Прогноз на завтра',q.forecast.tomorrowBudget)}
 ${moneyLine('Нехватка на платежи',q.forecast.gap)}${moneyLine('На цели до конца недели',q.goalPlan)}
 ${jump('forecast','Прогноз бюджета','','full')}<small>Оценка строится на телефоне по истории операций и вашим ответам.</small></details>
 <section class="card menu">${linkRow('review','Итоги дня','review','','Сегодня · 20:00',q.date)}
 ${linkRow('plan','Недельный план','goals')}${linkRow('history','История рекомендаций','review')}</section>
 ${unusualExpenses()}`;
}
function forecast(q){
 const rows=F.forecast(s,q.date);
 const p=q.forecast;
 return `<h2>Прогноз бюджета</h2><section class="card">
 ${moneyLine('Прогноз на завтра',p.tomorrowBudget)}
 ${p.nextSalary?moneyLine('До зарплаты · '+date(p.nextSalary.date),p.beforeSalary):'<p class="muted">Для прогноза до зарплаты укажите дату поступления в календаре.</p>'}
 <details><summary>Как рассчитан бюджет</summary>
 ${moneyLine('План на день',q.limit)}${moneyLine('Бюджет на сегодня',q.daily)}${moneyLine('Максимум на одну покупку',q.maximum)}
 ${moneyLine('Привычный расход',p.habitualToday)}${moneyLine('Резерв платежей с учётом плана',q.billReserve)}
 ${moneyLine(`Потрачено с ${date(q.start)} по ${date(q.end)}`,q.spent)}
 <small>Дневной план рассчитан по минимальному доступному остатку с учётом сроков платежей и поступлений. ${q.history.preliminary?'Оценка привычных трат предварительная.':''}</small></details></section>
 ${projectionCard(q)}
 <details class="card"><summary>Прогноз расходов на неделю</summary>${rows.length?`
 <b class="metric">${rub(F.sum(rows.map(x=>x.estimate)))}</b>
 ${rows.map(r=>`<div class="listitem line"><div><b>${esc(r.category)}</b><br><small>Прошлая неделя · ${rub(r.last)} · Уверенность ${r.confidence}</small></div><b>${rub(r.estimate)}</b></div>`).join('')}
 <p class="muted">По одной или двум завершённым неделям без обязательных платежей и разовых покупок.</p>`:'<p>Нужны данные завершённой недели.</p>'}</details>
 ${jump('analytics','Аналитика','','full')}`;
}
function purchase(q){
 return `<h2>Оценка покупки</h2><form id="purchase-form" class="card">
 ${amt('amount','Сумма, ₽')}${inp('due','Дата покупки',q.date,'date',`required min="${q.date}" max="${q.forecast.through}"`)}
 <small>Проверим разовый платёж в прогнозе до ${date(q.forecast.through)}. Операция не сохранится.</small>
 <button class="primary full" type="submit">Проверить</button></form><div id="estimate" role="status"></div>`;
}
function estimatePurchase(fields){
 const q=M.dashboard(s);
 if(fields.due<q.date||fields.due>q.forecast.through)throw Error('Выберите дату в пределах прогноза.');
 // Reuse the calendar scenario on a copy. Never record the trial bill or observe a new limit.
 const bill={id:id(),amount:positive(fields.amount),due:fields.due,monthly:false,split:false,paid:false,reserved:0};
 const after=M.dashboard({...s,bills:[...s.bills,bill]},q.date).forecast;
 return `<section class="card"><h3>${after.gap?'Не хватит на платежи':after.habitualGap?'При привычных тратах денег не хватит':'По прогнозу денег хватит'}</h3>
 ${moneyLine('Нехватка до покупки',q.forecast.gap)}${moneyLine('Нехватка с покупкой',after.gap)}
 ${after.habitualGap>after.gap?moneyLine('При привычных тратах',after.habitualGap):''}
 ${moneyLine('Прогноз на завтра с покупкой',after.tomorrowBudget)}
 <small>На конец дня с учётом ожидаемых поступлений. Проверьте фактический остаток перед оплатой.</small></section>`;
}
