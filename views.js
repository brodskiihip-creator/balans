'use strict';

// Routes and selection live only in memory. Backups contain no presentation state.
const nav=[['home','Главная'],['tx','Операции'],['goals','Цели'],['more','Ещё']];
const paths={
 external:'M5 19 19 5M5 5h14v14',
 guide:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 0 1 6 0c0 2.5-3 2-3 5m0 3v.2',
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
 return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
const screens=()=>({
 home,tx:transactions,goals,more,guide,calendar,assistant,weekReport:q=>reportView(q,false),monthReport:q=>reportView(q,true),predictions,scenarios,analytics:insights,history:reviewHistory,settings,backup,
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
 if(action==='moreRows'){
  const start=visibleRows;
  visibleRows+=batchSize;
  el.insertAdjacentHTML('beforebegin',records(start));
  el.remove();
  return true;
 }
 if(action!=='tab'&&action!=='open')return false;
 if(key==='tx'&&action==='open'){filter='all';search='';visibleRows=batchSize;}
 if(action==='tab')trail.length=0;
 else if(key!==tab)trail.push({tab,selection,y:window.scrollY});
 tab=key;selection=el.dataset.key||'';
 if(tab==='calendar'){selected=selection||today();month=selected.slice(0,7);}
 render();window.scrollTo(0,0);
 return true;
}
function render(q=M.dashboard(s)){
 theme();
 const active=nav.some(([k])=>k===tab)?tab:
  ['goal','reserve','cushion','plan'].includes(tab)?'goals':['balance','budget'].includes(tab)?'home':'more';
 const heading=trail.length?`<button class="back" data-act="back">${icon('back')}Назад</button>`:
  '<h1>баланс</h1>';
 const bar=nav.map(([key,title])=>`<button data-act="tab" data-id="${key}" ${key===active?'class="active" aria-current="page"':''}>${icon(key)}${title}</button>`).join('');
 const shortcut=(screen,title)=>`<button class="plain" data-act="open" data-id="${screen}" title="${title}" aria-label="${title}">${icon(screen)}</button>`;
 const stamp=F.parse(q.date).toLocaleDateString('ru-RU',{day:'numeric',month:'long'});
 app.innerHTML=`<header>${heading}
 <nav aria-label="Основные разделы">${bar}</nav>
 <div class="tools"><button class="plain date-link" data-act="open" data-id="calendar" data-key="${q.date}" aria-label="Календарь платежей, ${stamp}">${icon('calendar')}${stamp}</button>
 ${shortcut('guide','Как пользоваться')}${shortcut('settings','Настройки')}</div></header>
 <div id="status" role="status" ${showStorageStatus()?'':'hidden'}>${esc(storage)}</div>
 <main class="screen-${tab}">${screens()[tab](q)}</main>`;
 window.BalansPush?.paint();
}
function guide(q){
 const topics=[
  ['Начать учёт','settings','Настройки',[
   'Укажите свободные деньги и подушку на начало учёта. Резерв входит в свободные деньги.',
   'Проверьте общий остаток и сохраните настройки. Доходы из истории повторно добавлять не нужно.']],
  ['Записать покупку или доход','tx','Операции',[
   'Нажмите «Добавить» и выберите расход или доход.',
   'Введите сумму. Для покупки укажите категорию. Дата, название и комментарий находятся в «Дополнительно».',
   'Для дохода укажите тип. Если вы уже внесли его в календарь, выберите ожидаемое поступление. При регулярной оплате указывайте одно и то же название источника.',
   'Сохраните операцию. Для исправления нажмите на запись в истории.']],
  ['Запланировать платёж или доход','calendar','Календарь',[
   'Выберите день в календаре и нажмите «Платёж» или «Доход».',
   'Укажите сумму и сохраните событие. Плановый доход входит только в прогноз. Заём учитывается после получения.',
   'После получения денег нажмите «Записать поступление». Если доход уже в истории, выберите его в поле «Связь с операцией».']],
  ['Проверить бюджет на сегодня','budget','Дневной бюджет',[
   'Посмотрите план на день. Он учитывает остаток и календарь ближайших 30 дней.',
   'Сверьте расходы и распределённые средства. Если доступно 0 ₽, откройте предложенный раздел для проверки.']],
  ['Использовать резерв','reserve','Оперативный резерв',[
   'Чтобы отложить деньги, при подведении итогов направьте часть экономии в резерв.',
   'Нажмите «Использовать», чтобы записать покупку один раз. «Высвободить» снимает отметку резерва без расхода.']],
  ['Пополнить цель','goals','Цели',[
   'Создайте цель и выберите способ накопления.',
   'Откройте цель, нажмите «Пополнить» и укажите фактическую сумму. Перевод в банке выполняется отдельно.']],
  ['Подвести итоги дня','review','Итоги дня',[
   'В 20:00 сверьте план и траты. Примите рекомендацию, измените суммы или отложите решение.',
   'Если вы что-то купили позже, заново проверьте итоги. Подтверждение заменит прежнее распределение.']],
  ['Перенести данные','backup','Резервное копирование',[
   'Скачайте копию перед сменой телефона или очисткой данных сайта. Храните файл в надёжном месте.',
   'На новом устройстве выберите файл и подтвердите замену данных. Для обычного обновления импорт не нужен.']]
 ];
 return `<h2>Как пользоваться</h2><section class="card">${topics.map(([title,screen,action,steps])=>`
 <details class="topic"><summary>${title}</summary><ol>${steps.map(step=>`<li>${esc(step)}</li>`).join('')}</ol>
 ${jump(screen,action,screen==='review'?q.date:'','text-action')}</details>`).join('')}</section>`;
}
function more(){
 return `<h2>Ещё</h2><section class="card menu">
 ${linkRow('calendar','Календарь платежей','calendar','','Платежи и доходы')}
 ${linkRow('analytics','Аналитика')}
 ${linkRow('assistant','Финансовый аналитик','assistant','', 'План дня, отчёты и сценарии')}
 ${linkRow('forecast','Прогноз бюджета')}
 ${linkRow('purchase','Оценка покупки')}
 ${linkRow('loans','Займы')}</section>
 <section class="card menu">${linkRow('guide','Как пользоваться')}${linkRow('settings','Настройки')}${linkRow('backup','Резервное копирование','archive')}</section>`;
}
function nextEvent(q){
 const payment=q.nextBill,pay=M.salaries(s,q.date)[0];
 const income=pay&&(!payment||pay.date<payment.due);
 const event=income?pay:payment;
 const day=income?pay.date:payment?.due||q.date;
 const when=day===q.date?'Сегодня':day===F.add(q.date,1)?'Завтра':(day<q.date?'Просрочено · ':'')+date(day);
 const label=income?'Поступление':payment?.debt?'Возврат займа':'Платёж';
 const confirmAction=income?'salaryReceive':payment?.debt?'loanRepay':'pay';
 return `<section class="event">
 <button class="brief" data-act="open" data-id="calendar" data-key="${day}">
 <span class="caption">Ближайшее событие ${icon('external')}</span>
 ${event?`<span class="line"><span>${esc(event.title)}</span><b>${income?'+':'−'}${rub(event.amount)}</b></span><small>${when} · ${label}</small>`:'<span>Нет событий</span><small>Запланировать платёж или доход</small>'}
 </button>
 ${event&&day<=q.date?btn(confirmAction,income?'Записать поступление':payment.debt?'Записать возврат':'Записать оплату','text-action',event.id):''}</section>`;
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
  return ['Впереди нехватка средств',`С ${date(p.firstGap)} возникнет разрыв до ${rub(p.gap)}. Проверьте сроки и суммы.`,'К прогнозу','forecast'];
 if(q.goalSaved>0&&q.balance-q.cushion<=q.goalSaved)
  return ['Нет свободных денег','Остаток защищён в накоплениях. Проверьте суммы в целях.','К целям','goals'];
 const payment=q.bills.find(b=>b.reserved>0||b.due<=p.through);
 if(payment&&(q.balance>q.cushion+q.goalSaved||p.gap))
  return ['Деньги нужны на платежи',`Проверьте платёж ${rub(payment.amount)} за ${date(payment.due)} и резерв.`,'Календарь','calendar',payment.due];
 if(q.cushion>0&&q.balance===q.cushion)
  return ['Нет свободных денег','Весь остаток находится в финансовой подушке.','К подушке','cushion'];
 if(q.free>0)return ['Недостаточно свободных денег','При распределении на весь период выходит меньше копейки в день.','К прогнозу','forecast'];
 if(p.nextSalary)return ['Нет свободных денег',`Доход ${rub(p.nextSalary.amount)} пока в плане. Отметьте её, когда деньги поступят.`,'Календарь','calendar',p.nextSalary.date];
 return ['Нет свободных денег','Свободно 0 ₽. Проверьте остаток и фактические поступления.','Настройки','settings'];
}
function advice(q,r){
 const p=q.forecast;
 if(r.requiresCorrection)return ['Проверьте итоги дня',`Уже распределено ${rub(r.oldTotal)}. Остаток плана теперь ${rub(r.savings)}.`,'Сверить суммы','review',q.date];
 if(!q.daily)return zeroBudgetAdvice(q,r);
 if(!r.old&&stage()===20)return ['Подведите итоги дня',`Расходы по плану ${rub(r.spent)}. К распределению ${rub(r.available)}.`,'Итоги дня','review',q.date];
 if(r.old?.status==='deferred')return ['Вернитесь к итогам дня',`Вы отложили решение о распределении ${rub(r.available)}.`,'Продолжить','review',q.date];
 if(p.overdue.length)return ['Уточните дату поступления',`Поступление ${rub(p.overdue[0].amount)} за ${date(p.overdue[0].date)} пока не подтверждено.`,'В календарь','calendar',p.overdue[0].date];
 if(p.undatedDebts.length)return ['Укажите срок возврата',`Долг ${rub(p.undatedDebts[0].remaining)} без даты не попадает в прогноз.`,'К займам','loans'];
 const c=M.analyst.comfort(q),pace=M.analyst.pace(s,q);
 if(p.habitualGap)return [`Ограничьте траты до ${rub(c.left)}`,`При привычном темпе к ${date(p.habitualFirstGap)} возникнет нехватка. Максимальная сумма разрыва ${rub(p.habitualGap)}.`,'Проверить прогноз','forecast'];
 if(pace.timed&&pace.chance>=50&&pace.excess>0)return ['Замедлите траты',`При прежнем темпе перерасход составит около ${rub(pace.excess)}. Осталось ${rub(q.daily)}.`,'Проверить покупки','tx'];
 if(q.todayBudgetSpent>c.budget)return ['Комфортный план превышен',`Сверх ориентира ${rub(q.todayBudgetSpent-c.budget)}. Перенесите необязательные покупки на завтра.`,'Проверить расходы','tx'];
 const plan=M.analyst.weekPlan(s,q);
 if(plan.total)return [`Ориентир до вечера ${rub(c.left)}`,`При таком темпе можно внести ${rub(plan.total)} по плану недели.`,'К плану','plan'];
 return [`Ориентир до вечера ${rub(c.left)}`,`До безопасного лимита осталось ${rub(q.daily)}. ${q.history.preliminary?'Оценка привычек пока предварительная.':'Ориентир учитывает привычки и цели.'}`,'Проверить бюджет','budget'];
}
function tip(q,r=M.summary(s,q.date,q.date,q)){
 const [title,reason,action,screen,key]=advice(q,r);
 const home=tab==='home';
 const body=`<span class="tip-title caption">${esc(q.state.label)} ${icon('assistant')}</span>
 <strong>${esc(title)}</strong><span class="muted">${esc(reason)}</span>`;
 return `<section class="card tip ${q.state.color}">${home?`<button class="brief analyst-open" data-act="open" data-id="assistant" aria-label="Подробнее · Финансовый аналитик">${body}</button>`:body}
 ${jump(screen,action,key,'text-action')}</section>`;
}
function addButton(){
 return `<button class="primary full add-op" data-act="addExpense">${icon('plus')}Добавить операцию</button>`;
}
function home(q){
 const card=(screen,title,amount,key='')=>`<button class="scene" data-act="open" data-id="${screen}" data-key="${key}">
 <span class="caption">${title}</span><strong>${rub(amount)}</strong>${icon('external')}</button>`;
 const e=M.analyst.weekPlan(s,q);
 const report=M.summary(s,q.date,q.date,q);
 const extra=report.old?.status==='accepted'?0:report.basis.funding.extra;
 const latest=s.tx.slice().sort(byNewest).slice(0,4);
 return `<section class="hero">
 <button class="total" data-act="open" data-id="balance">
 <span class="caption">Общий остаток ${icon('external')}</span><strong>${rub(q.balance)}</strong>
 </button>
 ${addButton()}
 <div class="scenes">
 ${card('budget','Бюджет на сегодня',q.daily)}
 ${card('reserve','Оперативный резерв',q.reserve)}
 ${card('goals','Всего накоплено',q.cushion+q.goalSaved,'total')}
 </div></section>
 <div class="overview">
 ${nextEvent(q)}
 <section><button class="brief" data-act="open" data-id="plan">
 <span class="caption">Отложить сегодня ${icon('external')}</span><strong>${rub(e.total||extra)}</strong>
 <small>${e.total?'По недельному плану':extra?'Сверх плана при закрытии дня':q.goals.length?'По плану на сегодня всё':'Настроить план накоплений'}</small></button></section>
 ${tip(q,report)}
 </div>
 ${latest.length?`<section class="recent"><div class="heading"><h2>Последние операции</h2>${jump('tx','Все операции','','text-action')}</div>
 ${latest.map(x=>rowTx(x)).join('')}</section>`:''}`;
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

const byNewest=(a,b)=>b.date.localeCompare(a.date)||b.created-a.created;
function rowTx(x,grouped=false){
 const info=[grouped?'':date(x.date),x.kind==='income'?Income.types[Income.type(x,x.salaryId?M.data(s).salaries.find(p=>p.id===x.salaryId):null)]:x.title!==x.category?x.category:'',x.reserveUsed?'Из оперативного резерва':'',x.note].filter(Boolean).map(esc).join(' · ');
 return `<details class="record"><summary><span>${esc(x.title)}${info?`<small>${info}</small>`:''}</span>
 <b class="${x.kind==='income'?'positive':'negative'}">${x.kind==='income'?'+':'−'}${rub(x.amount)}</b>${icon('arrow')}</summary>
 <div class="row">${x.billId||x.loanId?'':btn('editTx','Изменить','small',x.id)}${btn('delTx','Удалить','small danger',x.id)}</div></details>`;
}
const batchSize=30;
let visibleRows=batchSize;
const searchable=value=>value.toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/\s+/gu,' ').trim();
const dayLabel=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric'});
function records(start=0){
 const query=searchable(search);
 const amount=/^[\d\s]+([.,]\d{1,2})?\s*₽?$/.test(query)?money(query.replace(/[\s₽]/gu,'')):null;
 const rows=s.tx.filter(x=>{
  if(filter!=='all'&&x.kind!==filter)return false;
  if(!query||x.amount===amount)return true;
  return searchable([x.title,x.category,x.note,x.date,x.date.split('-').reverse().join('.')].join(' ')).includes(query);
 }).sort(byNewest);
 if(!rows.length)return `<div class="empty">${s.tx.length?'Нет совпадений':'Пока нет операций'}</div>`;
 const items=rows.slice(start,visibleRows).map((x,index)=>{
  const i=start+index;
  const label=i&&x.date===rows[i-1].date?'':`<h3 class="day-label">${dayLabel.format(F.parse(x.date))}</h3>`;
  return label+rowTx(x,true);
 }).join('');
 const remaining=rows.length-visibleRows;
 return items+(remaining>0?btn('moreRows',`Показать ещё · ${remaining}`,'full'):'');
}
function unusualExpenses(){
 const items=F.unusualExpenses(s).filter(x=>!s.feedback[x.id]);
 if(!items.length)return '';
 return `<details class="card"><summary>Необычные расходы · ${items.length}</summary>${items.map(x=>`
 <div class="listitem"><b>${esc(x.title)} · ${rub(x.amount)}</b><p>Сумма выше обычной для этой категории. Это разовая покупка?</p>
 <div class="row">${btn('feedbackOnce','Разовая','small',x.id)}${btn('feedbackNormal','Обычная','small',x.id)}</div></div>`).join('')}</details>`;
}
function transactions(q){
 const tx=s.tx.filter(x=>x.date.startsWith(q.date.slice(0,7)));
 const expenses=tx.filter(x=>x.kind==='expense'),total=F.sum(expenses.map(x=>x.amount));
 const totals=new Map();
 for(const x of expenses)totals.set(x.category,(totals.get(x.category)||0)+x.amount);
 const groups=[...totals].sort((a,b)=>b[1]-a[1]);
 return `<div class="heading"><h2>Операции</h2>${btn('addExpense','＋ Добавить','primary small')}</div>
 <details class="card"><summary>За этот месяц</summary>
 ${moneyLine('Доходы',F.sum(tx.filter(x=>x.kind==='income').map(x=>x.amount)))}${moneyLine('Расходы',total)}
 ${groups.map(([c,n])=>`<div class="line"><small>${esc(c)}</small><b>${rub(n)}</b></div><div class="bar"><i style="width:${100*n/total}%"></i></div>`).join('')}</details>
 ${unusualExpenses()}<input type="search" id="search" aria-label="Поиск по операциям" placeholder="Название, категория, сумма или дата" value="${esc(search)}">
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
 const {personal,legacy}=splitGoals(q),e=M.analyst.weekPlan(s,q);
 const recommended=g=>e.goals.find(x=>x.id===g.id).recommended;
 const r=M.summary(s,q.date,q.date,q);
 const pending=r.old?.status!=='accepted'&&new Date().getHours()>=20;
 return `<div class="heading"><h2>Цели</h2>${btn('addGoal','＋ Цель','primary small')}</div>
 ${selection==='total'?`<section class="card"><h3>Всего накоплено · ${rub(q.cushion+q.goalSaved)}</h3>
 <small>Сумма финансовой подушки и личных целей. Оперативный резерв входит в свободные деньги.</small></section>`:''}
 <section class="card menu">${linkRow('plan','Отложить сегодня','savings',rub(e.total),'По недельному плану')}</section>
 ${goalRow('reserve','Оперативный резерв',q.reserve,q.reserveGuide.target,pending?r.suggestion.reserve:0)}
 ${goalRow('cushion','Финансовая подушка',q.cushion,q.cushionTarget,F.sum(legacy.map(recommended)))}
 <h2 class="section-title">Личные цели</h2>
 ${personal.map(g=>goalRow('goal',g.title,g.saved,g.target,recommended(g),g.id)).join('')||'<p class="muted">Добавьте первую личную цель.</p>'}
 ${jump('review','Распределение экономии',q.date,'full')}`;
}
function plan(q){
 const r=M.summary(s,q.date,q.date,q);
 const confirmed=r.old?.status==='accepted'&&!r.requiresCorrection;
 const e=M.analyst.weekPlan(s,q);
 const {personal,legacy}=splitGoals(q);
 const rows=personal.map(g=>e.goals.find(x=>x.id===g.id));
 if(legacy.length){
  const entries=e.goals.filter(x=>legacy.some(g=>g.id===x.id));
  rows.unshift({title:'Финансовая подушка',recommended:F.sum(entries.map(x=>x.recommended)),todayAdded:F.sum(entries.map(x=>x.todayAdded))});
 }
 return `<h2>Отложить сегодня</h2><section class="card"><b class="metric">${rub(e.total)}</b>
 <p>${confirmed?'Итоги уже подтверждены. Изменить взносы можно при пересмотре распределения.':e.total?'Остаток плана делится на дни взносов. Внесённые суммы учтены.':
 r.basis.funding.extra?'Плановый взнос на сегодня не нужен. Дополнительно можно направить '+rub(r.basis.funding.extra)+' из экономии при закрытии дня.':
 'Сейчас нет планового взноса. Подробный расчёт доступен в итогах дня.'}</p>
 ${rows.map(g=>moneyLine(g.title,g.recommended)).join('')||'<p class="muted">Добавьте цель для расчёта плана.</p>'}
 ${e.already?moneyLine('Сегодня уже внесено',e.already):''}
 ${e.total?btn('eveningConfirm','Подтвердить переводы','primary full')+'<small>Подтверждайте только выполненные переводы в банке.</small>':''}
 ${jump('goals','Все цели','','full')}</section>
 <section class="card"><h3>Недельный план</h3>${progressWeek(M.analyst.weeklyProgress(q))}
 ${moneyLine('Можно внести за неделю по плану',q.goalPlan)}
 ${confirmed?fundingLabel(r.old.funding):moneyLine('Сверх плана из экономии, если завершить день сейчас',r.basis.funding.extra)}
 ${jump('review',confirmed?'Посмотреть распределение':'Проверить распределение',q.date,'text-action')}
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
 const e=M.analyst.weekPlan(s,q).goals.find(x=>x.id===g.id);
 const fullDate=d=>date(d)+' '+F.parse(d).getFullYear();
 return `<h2>${esc(g.title)}</h2><section class="card">
 <small>${modeNames[g.mode]} · ${['Высокий','Средний','Низкий'][g.priority-1]} приоритет</small>
 <b class="metric">${rub(g.saved)}</b>${progress(g.saved,g.target)}
 ${g.cushionPart?'<p>Это отдельная часть подушки. Для общего прогноза учитываются все её части.</p>':''}
 ${g.target&&!g.cushionPart?`<p>${!g.remaining?'Цель достигнута!':g.projected?'При текущем темпе к '+fullDate(g.projected):'Пока нет надёжного прогноза'}</p>`:''}
 ${g.deadline?`<small>Желаемый срок · ${fullDate(g.deadline)}</small>`:''}
 ${g.atRisk&&!g.cushionPart?'<p class="warn">При текущем темпе можно не успеть к сроку.</p>':''}
 ${moneyLine('Отложить сегодня',e.recommended)}${moneyLine('Внесено сегодня',e.todayAdded)}
 ${moneyLine('Недельный план',g.weekly)}${moneyLine('Внесено за неделю',g.added)}${moneyLine('Доступно до конца недели',g.allocation)}
 ${g.want>g.allocation?`<p class="warn">До недельного плана не хватает ${rub(g.want-g.allocation)}.</p>`:''}
 <div class="row">${btn('topup','Пополнить','primary small',g.id)}${btn('withdraw','Вернуть','small',g.id)}${btn('editGoal','Изменить','small',g.id)}${btn('delGoal','Удалить','small danger',g.id)}</div>
 </section>${g.cushionPart?jump('cushion','Прогноз всей подушки','','full'):goalDetails(q,g)}${movements(s.goals.find(x=>x.id===g.id).history)}`;
}
function reserve(q){
 const m=M.data(s);
 const rows=m.reviews.filter(r=>r.status==='accepted'&&r.reserve).map(r=>({date:r.reserveDate||r.applied,created:r.reserveCreated,amount:r.reserve,label:'· Экономия'}))
 .concat((m.reserveReleases||[]).map(r=>({...r,amount:-r.amount,label:'· Высвобождение'})),
 s.tx.filter(x=>x.reserveUsed).map(x=>({...x,amount:-x.reserveUsed,label:'· '+x.title})));
 return `<h2>Оперативный резерв</h2><section class="card"><b class="metric">${rub(q.reserve)}</b>${progress(q.reserve,q.reserveGuide.target)}
 <p>Это часть свободных денег. Используйте её для покупки или высвободите всю сумму либо часть. Высвобождение не меняет общий остаток.</p>
 ${q.reserve?`<div class="row">${btn('reserveUse','Использовать','primary small')}${btn('reserveRelease','Высвободить')}</div>`:''}
 ${reserveDetails(q.reserveGuide,true)}
 ${jump('review','Распределение экономии',q.date,'full')}${jump('settings','Настроить цель','','full')}</section>${movements(rows)}`;
}
function cushion(q){
 const {legacy}=splitGoals(q);
 const rows=M.data(s).reviews.filter(r=>r.status==='accepted'&&r.cushion).map(r=>({date:r.applied,amount:r.cushion,label:'· Экономия'}));
 return `<h2>Финансовая подушка</h2><section class="card"><b class="metric">${rub(q.cushion)}</b>${progress(q.cushion,q.cushionTarget)}
 <p>Эта сумма защищена от повседневных расходов.</p>${moneyLine('На начало учёта',s.settings.safety)}
 ${legacy.map(g=>linkRow('goal','План взносов','goals',rub(g.saved),g.title,g.id)).join('')}
 ${jump('review','Распределение экономии',q.date,'full')}${jump('settings','Настроить цель','','full')}</section>
 ${q.cushionPlan?goalDetails(q,q.cushionPlan):''}${movements(rows.concat(legacy.flatMap(g=>g.history)))}`;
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
 ${eveningAnalysis(q,r,settled)}
 <h2>${settled?'Распределено':'Рекомендация'}</h2>
 ${moneyLine('В оперативный резерв',amounts.reserve)}
 ${amounts.cushion?moneyLine('В финансовую подушку',amounts.cushion):''}
 ${moneyLine('На личные цели',goals)}${moneyLine('На будущие расходы',amounts.future)}
 ${fundingLabel(settled?r.old.funding:r.basis.funding)}
 ${settled?'':btn('reviewAccept','Принять рекомендацию','primary full',day)}
 <div class="row">${btn('reviewEdit','Изменить','small',day)}
 ${accepted?btn('reviewUndo','Отменить распределение','small danger',day):btn('reviewDefer','Отложить','small',day)}</div></section>
 <details class="card"><summary>Подробный расчёт</summary>
 <p class="state-text ${r.state.color}">${esc(r.state.label)}</p><p>${esc(r.state.reason)}</p>
 ${amounts.goals.map(item=>moneyLine(s.goals.find(g=>g.id===item.id)?.title||'Удалённая цель',item.amount)).join('')}
 ${moneyLine('Прогноз на завтра',r.tomorrowBudget)}${moneyLine(accepted?'Изменение займа после подтверждения':'Изменение оценки займа за день',r.loanChange)}
 <p>Остаток считается от плана на день. Оплаты из календаря и возвраты займов учитываются отдельно. Оперативный резерв остаётся доступным.</p></details>`;
}
function forecast(q){
 const rows=F.forecast({...s,tx:s.tx.filter(x=>q.history.eligible.has(x.id))},q.date);
 const p=q.forecast;
 return `<h2>Прогноз бюджета</h2><section class="card">
 ${moneyLine('Прогноз на завтра',p.tomorrowBudget)}
 ${p.nextSalary?moneyLine('До поступления · '+date(p.nextSalary.date),p.beforeSalary):'<p class="muted">Для прогноза укажите дату поступления в календаре.</p>'}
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
