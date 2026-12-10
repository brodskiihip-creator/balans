'use strict';

function moneyLine(label,amount){
 return `<div class="listitem line"><small>${esc(label)}</small><b>${rub(amount)}</b></div>`;
}
function signedMoney(n){return n>0?`+${rub(n)}`:rub(n);}
function managerStatus(q){
 const {state,forecast}=q;
 const advice=state.id==='risk'?'Оперативный резерв остаётся доступен для ближайших расходов и платежей.':
  state.id==='wellbeing'?'Часть экономии можно распределить между резервом, подушкой и целями.':'';
 return `<section class="card state ${state.color}"><div class="line"><h3>${esc(state.label)}</h3>${btn('tab','Прогноз','small','assistant')}</div>
 <p>${esc(state.reason)}</p>${advice?`<p>${esc(advice)}</p>`:''}
 ${forecast.nextSalary?moneyLine(`Остаток до зарплаты · ${date(forecast.nextSalary.date)}`,forecast.beforeSalary):'<small>Добавьте ближайшую зарплату в календаре, чтобы увидеть прогноз до неё.</small>'}
 ${q.nextBill?moneyLine(`${q.nextBill.title} · ${date(q.nextBill.due)}`,q.nextBill.amount):''}</section>`;
}
function operatingReserveCard(q){
 return `<div class="card"><small>Оперативный резерв</small><b class="metric">${rub(q.reserve)}</b>
 <small>${q.reserveTarget?`Цель ${rub(q.reserveTarget)} · `:''}В составе свободных денег</small>
 ${q.reserve?`<div class="row">${btn('reserveUse','Использовать')}${btn('reserveRelease','Высвободить')}</div>`:''}</div>`;
}
function dailyCards(q){
 return `${metric('Безопасный дневной бюджет',q.limit,'Фиксируется на день')}
 ${metric('Можно потратить сегодня',q.daily,'Остаток безопасного бюджета')}
 ${metric('Максимально доступная сумма',q.maximum,'Разовый предел с учётом обязательств')}
 ${metric('Привычный расход',q.forecast.habitualToday,q.history.preliminary?'Предварительная оценка':'По истории расходов')}`;
}
function pendingReviewDates(q){
 const m=M.data(s);
 const accepted=new Set(m.reviews.filter(x=>x.status==='accepted').map(x=>x.date));
 return [...new Set(m.journal.map(x=>x.date).concat(m.reviews.map(x=>x.date)))]
  .filter(day=>day<q.date&&!accepted.has(day)).sort().reverse();
}
function reviewCard(q){
 const prior=pendingReviewDates(q)[0];
 const current=M.data(s).reviews.some(x=>x.date===q.date);
 const day=new Date().getHours()>=20||current?q.date:prior;
 if(!day)return '';
 const r=M.summary(s,day,q.date,q);
 const accepted=r.old?.status==='accepted';
 if(r.old?.status==='deferred'&&day===q.date){
  return `<section class="card"><div class="line"><h3>Итоги дня · ${date(day)}</h3>${btn('reviewEdit','Продолжить','small',day)}</div><small>Решение отложено</small></section>`;
 }
 const amounts=accepted&&!r.requiresCorrection?M.allocationView(s,r.old):r.suggestion;
 const goals=F.sum(amounts.goals.map(x=>x.amount));
 const apply=(!accepted||r.requiresCorrection)&&btn('reviewAccept','Принять рекомендацию','primary small',day);
 return `<section class="card"><div class="line"><h3>Итоги дня · ${date(day)}</h3><span class="state-text ${r.state.color}">${esc(r.state.label)}</span></div>
 ${moneyLine('Безопасный дневной бюджет',r.limit)}${moneyLine('Фактические расходы',r.totalSpent)}
 ${r.totalSpent===r.spent?'':moneyLine('Из дневного лимита',r.spent)}
 ${moneyLine(r.overspend?'Перерасход':'Экономия',r.overspend||r.savings)}
 ${r.available<r.savings?moneyLine('Доступно для распределения',r.available):''}
 ${moneyLine('Прогноз на завтра',r.tomorrowBudget)}${moneyLine(accepted?'Изменение займа после подтверждения':'Изменение оценки займа за день',r.loanChange)}
 ${r.requiresCorrection?'<p class="warn">Операции или бюджет изменились. Можно скорректировать уже учтённое распределение.</p>':''}
 <h4>${accepted&&!r.requiresCorrection?'Подтверждённое распределение':'Рекомендуемое распределение'}</h4>
 ${moneyLine('На будущие расходы',amounts.future)}
 ${moneyLine('В оперативный резерв',amounts.reserve)}${moneyLine('В финансовую подушку',amounts.cushion??0)}${moneyLine('На цели',goals)}
 <div class="row">${apply||''}${btn('reviewEdit','Изменить распределение','small',day)}
 ${accepted?btn('reviewUndo','Отменить распределение','small',day):btn('reviewDefer','Отложить решение','small',day)}</div>
 ${prior&&day!==prior?btn('reviewEdit',`Подвести итоги за ${date(prior)}`,'small',prior):''}</section>`;
}
function projectionCard(q){
 const p=q.forecast;
 return `<section class="card"><div class="line"><h3>Прогноз баланса на 30 дней</h3><small>До ${date(p.through)}</small></div>
 ${p.gap?`<p class="warn">Нехватка по обязательствам с ${date(p.firstGap)}, даже если повседневные расходы составят 0 ₽.</p>
 ${moneyLine('Минимально необходимая сумма для покрытия',p.minimumLoan)}
 <p>Ориентир возврата ${p.returnDate?`· ${date(p.returnDate)}`:'пока за пределами прогноза'}</p>`:'<p>При безопасном бюджете кассового разрыва не ожидается.</p>'}
 ${p.habitualGap>p.gap?`<p class="warn">При привычных тратах нехватка достигает ${rub(p.habitualGap)}. Первый разрыв в этом сценарии — ${date(p.habitualFirstGap)}.</p>`:''}
 ${p.overdue.length?`<p class="warn">Уточните даты неполученных зарплат · ${p.overdue.map(x=>esc(x.title)).join(', ')}.</p>`:''}
 ${p.undatedDebts.length?`<p class="warn">Без даты возврата ${rub(F.sum(p.undatedDebts.map(x=>x.remaining)))} долга. Добавьте сроки, чтобы учесть их в прогнозе.</p>`:''}
 <details><summary>Остаток по дням при безопасном бюджете</summary><div class="forecast-list">
 ${p.rows.map(x=>`<div class="listitem line"><div><b>${date(x.date)}</b><br><small>${x.income?`Поступления ${rub(x.income)} · `:''}Расходы ${rub(x.mandatory+x.spending)}</small></div><b class="${x.balance<0?'negative':''}">${rub(x.balance)}</b></div>`).join('')}</div></details>
 <small>Поступления и платежи учитываются на конец указанного дня. Прогноз защищает уже отложенные суммы.</small></section>`;
}
function salaryCard(q){
 const confirmed=new Map(s.tx.filter(x=>x.salaryId).map(x=>[x.salaryId,x]));
 const items=M.data(s).salaries.slice().sort((a,b)=>a.date.localeCompare(b.date));
 const pending=items.filter(x=>!confirmed.has(x.id));
 const received=items.filter(x=>confirmed.has(x.id)).slice().reverse();
 function row(p){
  const actual=confirmed.get(p.id);
  return `<div class="listitem"><div class="line"><b>${esc(p.title)}</b><b>${rub(actual?.amount??p.amount)}</b></div>
  <small>${actual?`Получено ${date(actual.date)}`:`Ожидается ${date(p.date)}${p.date<q.date?' · уточните дату':''}`}</small>
  ${actual?'':`<div class="row">${btn('salaryReceive','Записать поступление','primary small',p.id)}${btn('salaryEdit','Изменить','small',p.id)}${btn('salaryDelete','Удалить','small',p.id)}</div>`}</div>`;
 }
 return `<section class="card"><div class="heading"><h3>Зарплаты</h3>${btn('salaryAdd','＋ Запланировать')}</div>
 ${pending.map(row).join('')||'<small>Нет запланированных зарплат.</small>'}
 ${received.length?`<details><summary>Полученные зарплаты</summary>${received.map(row).join('')}</details>`:''}</section>`;
}
function debtCard(q){
 const debts=M.debts(s,q.date);
 function row(loan){
  return `<div class="listitem"><div class="line"><b>${esc(loan.title)}</b><b>${rub(loan.remaining)}</b></div>
  <small>Получено ${date(loan.received)} · ${rub(loan.amount)}${loan.due?` · Вернуть до ${date(loan.due)}`:''}</small>
  ${loan.remaining?`<div class="row">${btn('loanRepay','Записать возврат','primary small',loan.id)}${btn('loanDue','Изменить срок','small',loan.id)}</div>`:'<small> · Погашен</small>'}</div>`;
 }
 return `<section class="card"><div class="heading"><h3>Займы</h3>${btn('loanAdd','＋ Записать заём')}</div>
 ${debts.map(row).join('')||'<small>Нет полученных займов.</small>'}</section>`;
}
function insights(q){
 const a=M.analytics(s,q.date);
 const period=(name,x)=>`<section class="card"><h3>${name}</h3>${moneyLine('Экономия',x.savings)}
 ${moneyLine('Средний дневной бюджет',x.avgLimit)}${moneyLine('Средние фактические расходы',x.avgSpent)}
 <p>${x.withoutOverspend} из ${x.days} учтённых дней без перерасхода. Дней с экономией — ${x.savedDays}, с перерасходом — ${x.overspent}.</p></section>`;
 const history=M.data(s).reviews.filter(x=>x.status==='accepted').slice().reverse();
 return `<h2>Аналитика</h2>${period('За неделю',a.week)}${period('За месяц',a.month)}
 <section class="card"><h3>Привычки и прогноз на следующую неделю</h3>
 ${moneyLine('Повседневные траты в среднем за день',a.habits.daily)}${moneyLine('В будни',a.habits.weekday)}${moneyLine('В выходные',a.habits.weekend)}
 ${moneyLine('Повседневные траты в среднем за неделю',a.habits.averageWeekly)}${moneyLine('Прогноз на следующую неделю',a.habits.weekly)}${a.habits.preliminary?'<small>Прогноз предварительный. Уточняется по истории завершённых дней.</small>':''}
 <details><summary>Расходы по категориям</summary>${a.habits.categories.map(x=>moneyLine(x.category,x.amount)).join('')||'<small>Данных пока мало.</small>'}</details>
 <p>Регулярные платежи — ${a.recurring}. Нетипичные операции — ${a.unusual}. Выполнено ${a.completedGoals} из ${a.goalCount} целей.</p></section>
 <section class="card"><h3>Резерв и цели</h3>${moneyLine('Оперативный резерв',q.reserve)}${moneyLine('Цель оперативного резерва',q.reserveTarget)}
 ${moneyLine('Финансовая подушка',q.cushion)}${moneyLine('Направлено на цели из экономии',a.funded)}
 ${moneyLine('Расчётная нехватка сейчас',q.forecast.gap)}<p>Изменение оценки займа за день ${signedMoney(q.loanChange)}</p>
 <details><summary>История резерва и кассового разрыва</summary>
 ${a.trend.slice().reverse().map(x=>`<div class="listitem"><b>${date(x.date)}</b><p>Резерв ${rub(x.reserve)} · Нехватка ${rub(x.gap)}</p></div>`).join('')||'<small>История появится после завершённых дней.</small>'}</details></section>
 <section class="card"><h3>Точность прогноза расходов</h3>${a.error===null?'<p>Нужны завершённые дни с сохранёнными прогнозами.</p>':`<p>Среднее отклонение ${rub(a.error)} по ${a.predictions} сравнениям прогнозов с фактом.</p>`}</section>
 <section class="card"><div class="line"><h3>Распределение экономии</h3>${btn('reviewEdit','Итоги сегодня','small',q.date)}</div>
 ${pendingReviewDates(q).slice(0,14).map(d=>`<div class="listitem line"><small>${date(d)}</small>${btn('reviewEdit','Подвести итоги','small',d)}</div>`).join('')}
 ${history.map(x=>{const r=M.summary(s,x.date,q.date,q);return `<div class="listitem"><div class="line"><b>${date(x.date)}</b><b>${rub(M.reviewTotal(x))}</b></div>
 ${r.requiresCorrection?'<p class="warn">Есть изменения для корректировки.</p>':''}<div class="row">${btn('reviewEdit','Изменить','small',x.date)}${btn('reviewUndo','Отменить','small',x.date)}</div></div>`}).join('')||'<small>Распределения появятся после подтверждения вечерних итогов.</small>'}</section>`;
}

function updateManager(patch){s={...s,manager:{...M.data(s),...patch}};}
function optionalAmount(fields,key){return fields[key].trim()===''?null:nonnegative(fields[key]);}
function managerSettings(q){
 const m=M.data(s);
 return inp('dailyLimit','Оценка привычных трат в день, ₽ (необязательно)',m.limit===null?'':val(m.limit),'number','min="0" step="0.01" inputmode="decimal"')+
  `<small>Оперативный резерв сейчас ${rub(q.reserve)}. Финансовая подушка сейчас ${rub(q.cushion)}.</small>`+
  amt('reserveMin','Цель оперативного резерва, ₽',m.reserveMin)+
  inp('cushionTarget','Цель финансовой подушки, ₽ (необязательно)',m.cushionTarget==null?'':val(m.cushionTarget),'number','min="0" step="0.01" inputmode="decimal"');
}
function planSalary(old){
 form(old?'Изменить план зарплаты':'Запланировать зарплату',
  inp('title','Название',old?.title??'Зарплата','text','required maxlength="100"')+
  amt('amount','Ожидаемая сумма, ₽',old?.amount??'')+
  inp('date','Ожидаемая дата',old?.date??today(),'date','required'),v=>{
   if(!v.title.trim()||!v.date)throw Error('Укажите название и дату.');
   const plan={id:old?.id??id(),title:v.title.trim(),amount:positive(v.amount),date:v.date};
   updateManager({salaries:M.data(s).salaries.filter(x=>x.id!==plan.id).concat(plan)});
  });
}
function postSalary(plan){
 const candidates=s.tx.filter(x=>x.kind==='income'&&!x.salaryId&&!x.loanId).slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,30);
 form('Записать полученную зарплату',
  select('linked','Связь с операцией',[[ '', 'Записать новый доход'],...candidates.map(x=>[x.id,`${x.title} · ${date(x.date)} · ${rub(x.amount)}`])],'')+
  amt('amount','Фактическая сумма, ₽',plan.amount)+inp('date','Фактическая дата',today(),'date',`required max="${today()}"`),v=>{
   if(s.tx.some(x=>x.salaryId===plan.id))throw Error('Эта зарплата уже учтена.');
   const linked=candidates.find(x=>x.id===v.linked);
   if(linked){linked.salaryId=plan.id;return;}
   if(!v.date||v.date>today())throw Error('Укажите дату фактического поступления.');
   s.tx.push({id:id(),date:v.date,amount:positive(v.amount),kind:'income',title:plan.title,category:'Доход',note:'Полученная зарплата',created:Date.now(),salaryId:plan.id});
  });
}
function addLoan(){
 form('Записать полученный заём',inp('title','Название','Заём','text','required maxlength="100"')+amt('amount','Получено, ₽')+
  inp('date','Дата поступления',today(),'date',`required max="${today()}"`)+inp('due','Вернуть до (необязательно)','','date'),v=>{
   if(!v.title.trim()||!v.date||v.date>today()||(v.due&&v.due<v.date))throw Error('Проверьте даты и название.');
   const amount=positive(v.amount),loan={id:id(),title:v.title.trim(),due:v.due};
   updateManager({loans:M.data(s).loans.concat(loan)});
   s.tx.push({id:id(),date:v.date,amount,kind:'income',title:loan.title,category:'Доход',note:'Полученный заём',created:Date.now(),loanId:loan.id});
  });
}
function repayLoan(loan){
 form('Записать возврат займа',amt('amount','Возвращено, ₽',loan.remaining),v=>{
  const amount=positive(v.amount);
  if(amount>loan.remaining)throw Error('Сумма превышает остаток долга.');
  const held=M.dashboard(s).bills.find(x=>x.debt&&x.id===loan.id)?.target??0;
  s.tx.push({id:id(),date:today(),amount,kind:'expense',title:`Возврат · ${loan.title}`,category:'Обязательные платежи',note:'Возврат займа',created:Date.now(),loanId:loan.id,oldReserve:Math.min(held,amount)});
 });
}
function changeLoanDate(loan){
 form('Срок возврата займа',inp('due','Вернуть до (необязательно)',loan.due,'date'),v=>{
  if(v.due&&v.due<loan.received)throw Error('Срок возврата должен быть после поступления.');
  updateManager({loans:M.data(s).loans.map(x=>x.id===loan.id?{...x,due:v.due}:x)});
 });
}
function editReview(day){
 const r=M.summary(s,day);
 const initial=r.old?.status==='accepted'&&!r.requiresCorrection?M.allocationView(s,r.old):r.suggestion;
 const goals=M.personalGoals(M.release(s,day));
 const fields=goals.map((goal,i)=>amt(`goal${i}`,`Цель · ${goal.title}, ₽`,initial.goals.find(x=>x.id===goal.id)?.amount??0)).join('');
 form(`Распределение · ${date(day)}`,`<p>Доступно для распределения ${rub(r.available)}. В подушку и цели можно отложить до ${rub(r.lockable)}.</p>`+
  amt('future','Оставить на будущие расходы, ₽',initial.future)+amt('reserve','В оперативный резерв, ₽',initial.reserve)+
  amt('cushion','В финансовую подушку, ₽',initial.cushion??0)+fields+
  '<small>Сохранение подтверждает выбранное распределение в учёте. Переводы в банке выполняются вручную.</small>',v=>{
   s=M.setReview(s,day,{future:nonnegative(v.future),reserve:nonnegative(v.reserve),cushion:nonnegative(v.cushion),
    goals:goals.map((goal,i)=>({id:goal.id,amount:nonnegative(v[`goal${i}`])}))});
  });
}
function manageAction(action,key){
 if(!/^(salary|loan|review)/.test(action)&&action!=='reserveUse'&&action!=='reserveRelease')return false;
 const m=M.data(s);
 const loan=M.debts(s).find(x=>x.id===key);
 const salary=m.salaries.find(x=>x.id===key);
 try{
  switch(action){
   case 'reserveUse': txForm(null,'expense',true);break;
   case 'reserveRelease':
    form('Высвободить оперативный резерв',amt('amount','Сумма, ₽',M.dashboard(s).reserve)+
     '<small>Сумма перестанет учитываться в оперативном резерве. Общий и свободный остатки сохранятся.</small>',v=>{
      s=M.releaseReserve(s,positive(v.amount),today(),id());
     });
    break;
   case 'salaryAdd': planSalary(null); break;
   case 'salaryEdit': if(salary)planSalary(salary); break;
   case 'salaryReceive': if(salary)postSalary(salary); break;
   case 'salaryDelete':
    if(salary&&!s.tx.some(x=>x.salaryId===key)&&confirm('Удалить запланированную зарплату?')){updateManager({salaries:m.salaries.filter(x=>x.id!==key)});changed();}
    break;
   case 'loanAdd': addLoan(); break;
   case 'loanRepay': if(loan?.remaining)repayLoan(loan); break;
   case 'loanDue': if(loan)changeLoanDate(loan); break;
   case 'reviewEdit': editReview(key); break;
   case 'reviewAccept': {
    const r=M.summary(s,key);
    if(r.old?.status==='accepted'&&!r.requiresCorrection)break;
    if(confirm(`Учесть распределение ${rub(r.available)} за ${date(key)}?`)){s=M.setReview(s,key,r.suggestion);changed();}
    break;
   }
   case 'reviewDefer': s=M.deferReview(s,key);changed();break;
   case 'reviewUndo':
    if(confirm('Отменить распределение в учёте? Оставшиеся суммы вернутся в свободный остаток.')){s=M.release(s,key);changed();}
    break;
   default:return false;
  }
 }catch(error){alert(error.message);}
 return true;
}
