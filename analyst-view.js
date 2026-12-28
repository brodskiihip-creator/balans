'use strict';
const analystDate=d=>d?date(d)+' '+F.parse(d).getFullYear():'Нет оценки';
const analystTabs=[
 ['assistant','Сегодня'],['weekReport','Неделя'],['monthReport','Месяц'],
 ['predictions','Прогнозы'],['scenarios','Сценарии'],['history','История']
];
function analystNav(){
 return `<div class="analyst-tabs">${analystTabs.map(([key,label])=>key===tab?
  `<span aria-current="page">${label}</span>`:jump(key,label,'','plain')).join('')}</div>`;
}
function eveningAnalysis(q,r,settled){
 const a=M.analyst.period(s,r.date,r.date),b=r.basis;
 const categories=M.analyst.daily(s,{...q,date:r.date}).groups;
 const top=categories[0],change=a.change;
 return `<p>${tab==='assistant'?(r.overspend?'Сверх плана '+rub(r.overspend):'Осталось от плана '+rub(r.savings))+'. ':''}
 ${top?`Больше всего из дневного бюджета ушло на «${esc(top.category)}» — ${rub(top.amount)}.`:'Расходов из дневного бюджета нет.'}
 ${a.once?'Разовые покупки составили '+rub(a.once)+'.':''}</p>
 ${tab==='review'?moneyLine('Изменение общего остатка',change):''}
 ${moneyLine('Обязательные расходы',a.mandatory)}
 ${settled?'':`<details><summary>Почему такое распределение</summary>${allocationReason(q,r)}
 ${moneyLine('Уже внесено по плану сегодня',b.already)}

 <small>План и распределение используют одни и те же взносы. Суммы можно изменить до подтверждения.</small></details>`}
 ${tab==='review'&&r.date===q.date?moneyLine('Завтра, если больше не тратить',r.tomorrowBudget):''}`;
}
function sourceReport(q){
 const h=q.history.sources;
 return `<details class="card"><summary>Регулярные доходы · ${Income.statuses[h.status].toLocaleLowerCase('ru')}</summary>
 <p>Оценка за последние 365 дней. Будущие поступления не увеличивают баланс. Нерегулярные, разовые и заёмные средства в оценку не входят.</p>
 ${h.sources.map(x=>`<div class="listitem"><b>${esc(x.title)} · ${Income.statuses[x.status]}</b>
 <p>${x.declared?Income.frequencies[x.declared]:x.interval?'Интервал по истории около '+x.interval+' дн.':'Интервал пока неизвестен'}. Получено выплат — ${x.count}, между первой и последней — ${x.span} дн.</p>
 ${x.matched?`<p>Позже срока — ${x.late} из ${x.matched}. Средний сдвиг — ${x.shift>0?'+':''}${x.shift} дн. Разница с ожидаемой суммой в среднем — ${signedMoney(x.difference)}.</p>`:'<p>Сопоставленных плановых дат пока нет.</p>'}
 ${x.pending?`<p>Ожидают подтверждения после срока — ${x.pending}.</p>`:''}
 <small>${x.reasons.length?x.reasons.join(' · '):x.status==='stable'?'Сопоставлены минимум три выплаты за два цикла.':'Для подтверждения нужны минимум три выплаты за два цикла. Короткая история сама по себе не означает риск.'}</small></div>`).join('')||'<p>Укажите источник и периодичность в форме дохода или в календаре.</p>'}
 <small>Задержкой в статистике считается любое опоздание. В оценке устойчивости учитываются повторные задержки более трёх дней, недоплаты свыше 20% и перерывы в графике.</small>
 ${jump('calendar','К поступлениям','','text-action')}</details>`;
}
function reserveDetails(g,compact=false){
 const coverage=g.coverage==null?'Пока нет оценки обычных трат.':`Покрытие — ${g.coverage.toLocaleString('ru-RU',{maximumFractionDigits:2})} дн. при ${rub(g.base)} в день.`;
 return `${compact?'':moneyLine('В резерве',g.current)}${moneyLine(g.manual?'Ваш ориентир':'Рекомендуемый резерв',g.target)}
 ${moneyLine('Не хватает до ориентира',g.need)}
 <p>${coverage}</p>
 <small>${g.manual?'Используется сумма из настроек. При значении 0 ориентир рассчитывается автоматически.':
 g.base?`Базовый запас — 7 дней. ${g.factors.map(([reason,n])=>reason+' '+(n>0?'+':'')+n+' дн.').join(' ')} ${g.factors.length?'Итого '+g.duration+' дн., максимум 14.':'Поправок на риск нет.'} Ориентир меняется вместе с обычными расходами.`:
 'Укажите обычные траты в настройках или накопите историю. Без оценки автоматические взносы в резерв не предлагаются.'}</small>`;
}
function progressWeek(w){
 return w.target?`<p>За неделю выполнено ${w.percent}% · ${rub(w.funded)} из ${rub(w.target)}. Осталось ${rub(w.left)}.</p>`:
  '<p>Плановых взносов нет. Дополнительные накопления возможны при наличии свободных денег.</p>';
}
function fundingLabel(funding){
 return funding?`<p class="muted">Из взносов в подушку и цели по плану — ${rub(funding.planned)}, сверх плана — ${rub(funding.extra)}.</p>`:'';
}
function allocationReason(q,r){
 const b=r.basis,a=r.suggestion;
 const cap=Math.min(r.available,b.freeCapacity);
 const block=b.risk?`При текущем прогнозе не хватает до ${rub(Math.max(b.gap,b.habitualGap))}. Средства оставлены доступными.`:
 b.blockedDebt?'Сначала укажите дату возврата долга.':
 !r.available?'Нет доступной экономии.':!cap?'Свободные деньги уже входят в оперативный резерв.':
 !b.capacity?(!b.headroom?'В прогнозе нет запаса сверх плановых расходов.':'Вся доступная сумма направлена в резерв.'):'';
 const rate=Math.floor(r.available*b.percent/100);
 const reserveWhy=!b.guide.target?'Без оценки расходов автоматический ориентир не задан.':
 !b.need?'Ориентир уже достигнут.':a.reserve===b.need?'Ограничение — остаток до ориентира.':
 a.reserve===cap?'Ограничение — доступные средства вне резерва.':'Доля рассчитана по нагрузке на бюджет и регулярности доходов.';
 function itemReason(x){
  const planned=Math.min(x.amount,x.left);
  const reason=!x.cap?'Цель уже достигнута.':block||
   (x.amount===x.cap?'Это вся сумма до достижения цели.':
    !x.amount?(x.cushion&&b.supplement?'Доля подушки после округления меньше копейки.':
     `Доступные ${rub(b.capacity)} распределены между плановыми взносами, подушкой и предыдущими целями.`):
    x.cushion?`План дня — ${rub(x.instalment)}. Уже есть ${rub(b.cushionBalance)} при ориентире ${rub(b.reference)}. Доля подушки — ${b.cushionPercent}% от ${rub(b.supplement)}. Остаток после выполнения личных целей может дополнить подушку.`:
    `Приоритет ${x.priority} из 3, где 1 — высший. На план дня выделено ${rub(x.instalment)} из ${rub(x.request)}. После всех плановых взносов, подушки и предыдущих целей осталось ${rub(x.beforeExtra)}.`);
  return `<div class="listitem"><b>${esc(x.title)} · ${rub(x.amount)}</b><p>${reason}</p>
  ${x.amount?`<small>План — ${rub(planned)} · сверх плана — ${rub(x.amount-planned)}</small>`:''}</div>`;
 }
 return `<p>${b.next?`До поступления ${rub(b.next.amount)} — ${b.horizon} дн. (${date(b.next.date)}).`:'На ближайшие 30 дней поступлений в прогнозе нет.'}
 ${b.gross?`Обязательные платежи — ${rub(b.gross)}, из них не зарезервировано ${rub(b.due)}.`:'На этом отрезке обязательных платежей нет.'}</p>
 ${moneyLine('Обычные траты на этот период',b.everyday)}
 <p>Платежи и траты занимают ${Math.round(100*b.pressure)}% свободных денег${b.pressure===1?' или больше':''}. Доход · ${Income.statuses[q.history.sources.status].toLocaleLowerCase('ru')}.</p>
 ${reserveDetails(b.guide)}
 <p>В резерв — ${rub(a.reserve)}. Расчётная доля ${b.percent}% от ${rub(r.available)} даёт ${rub(rate)}. ${reserveWhy}</p>
 ${moneyLine('Из экономии вне резерва',cap-a.reserve)}
 ${moneyLine('Предел с учётом будущих трат',b.headroom)}
 ${moneyLine('Можно отложить по прогнозу',b.capacity)}
 ${progressWeek(b.week)}
 ${moneyLine('Остаток взноса на сегодня',b.plan)}
 ${moneyLine('После взносов по плану дня',b.supplement)}
 ${b.items.map(itemReason).join('')}
 ${b.items.length===1?'<p>Личных целей нет. Добавьте цель для отдельного взноса.</p>':''}
 <p>На будущие расходы — ${rub(a.future)}. Из ${rub(r.available)} вычтены резерв ${rub(a.reserve)} и накопления ${rub(b.funding.planned+b.funding.extra)}.
 ${b.funding.extra?'Дополнительная сумма укладывается в прогноз на 30 дней без нехватки на обязательства.':''}</p>`;
}
function recentImpact(q){
 const x=s.tx.filter(x=>x.date===q.date&&x.kind==='expense'&&!x.billId&&!x.loanId).sort(byNewest)[0];
 if(!x)return '';
 const before=M.dashboard({...s,tx:s.tx.filter(y=>y!==x)},q.date);
 return `<details class="card"><summary>Последняя покупка · ${rub(x.amount)}</summary>
 <p>${esc(x.title)}. Разница с расчётом без этой покупки при остальных равных условиях.</p>
 ${moneyLine('Доступно сегодня · изменение',q.daily-before.daily)}
 ${moneyLine('Бюджет завтра · изменение',q.forecast.tomorrowBudget-before.forecast.tomorrowBudget)}
 ${moneyLine('Взносы на неделе · изменение',q.goalPlan-before.goalPlan)}
 ${q.goals.filter(g=>g.target).map(g=>{
  const prev=before.goals.find(y=>y.id===g.id);
  return `<p>${esc(g.title)} · ${analystDate(prev.projected)} → ${analystDate(g.projected)}</p>`;
 }).join('')}</details>`;
}
function assistant(q){
 const A=M.analyst,t=q.date,h=q.history,p=q.forecast,r=M.summary(s,t,t,q);
 const d=A.daily(s,q),pace=A.pace(s,q),issues=A.issues(s,q),plan=A.weekPlan(s,q);
 const title=stage()===20?'Вечерний отчёт':stage()===13?'Темп расходов':stage()===7?'Утренний план':'План на сегодня';
 const old=d.old;
 const previous=old&&old.state!==q.state.label;
 const transition=previous?(p.gap!==old.gap?'Нехватка по обязательствам изменилась на '+signedMoney(p.gap-old.gap)+'.':
  p.habitualGap?'При прежнем темпе не хватит '+rub(p.habitualGap)+'.':'Сейчас доступно '+rub(q.daily)+', в резерве '+rub(q.reserve)+'.'):'';
 return `<h2>Финансовый аналитик</h2>${analystNav()}${tip(q)}
 <section class="card"><h3>${title} · ${date(t)}</h3>
 ${previous?`<p>${esc(old.state)} → ${esc(q.state.label)}. ${transition}</p>`:''}
 <p>${esc(q.state.reason)}</p>
 ${moneyLine('Безопасный план на день',q.limit)}
 ${moneyLine('Комфортный ориентир',d.comfort.budget)}
 ${moneyLine('Потрачено из плана',q.todayBudgetSpent)}
 ${moneyLine('Осталось по ориентиру',d.comfort.left)}
 ${moneyLine('Можно потратить сегодня',q.daily)}
 <small>Ориентир учитывает план целей и привычные траты. Оставляем минимум 5% лимита на непредвиденные покупки. Без оценки трат ориентир — до 85%.</small>
 ${h.samples||p.habitualToday?moneyLine('Ожидаемые расходы за день',p.habitualToday):'<p>Пока нет оценки обычных трат.</p>'}
 ${h.preliminary?`<p class="muted">Предварительно. Дней с обычными покупками за 90 дней — ${h.samples}. ${s.settings.weeklyLiving!=null||M.data(s).limit!=null?'Используется оценка из настроек.':''}</p>`:''}
 ${moneyLine('Изменение остатка',d.change)}
 ${moneyLine('На завтра без новых трат',p.tomorrowBudget)}
 ${moneyLine('Осталось внести по плану сегодня',plan.total)}
 ${stage()===20?eveningAnalysis(q,r,r.old?.status==='accepted'&&!r.requiresCorrection):''}
 ${jump('review',r.requiresCorrection?'Пересмотреть итоги':'Итоги дня',t,'primary full')}
 ${jump('plan','Недельный план','','full')}</section>
 <section class="card"><h3>До конца дня</h3>
 ${pace.timed||p.habitualToday?moneyLine('Оценка расходов за день',pace.end):''}
 <p>${pace.timed?`В ${pace.chance}% случаев траты после этого времени привели бы к превышению сегодняшнего лимита. Учтено дней с покупками — ${pace.samples}.`:
 'Недостаточно дней с известным временем покупок для оценки вероятности. Используем дневной ориентир.'}</p>
 ${pace.excess?`<p class="warn">Возможен перерасход ${rub(pace.excess)}. Отложите необязательные покупки.</p>`:''}
 ${d.groups.map(x=>moneyLine(x.category,x.amount)).join('')}</section>
 ${sourceReport(q)}
 ${recentImpact(q)}
 <section class="card"><h3>Платежи и риски</h3>
 ${q.bills.slice(0,3).map(x=>moneyLine(date(x.due)+' · '+x.title,x.amount)).join('')||'<p>В календаре нет предстоящих платежей. Проверьте обязательства.</p>'}
 ${p.nextSalary?moneyLine('Ожидается '+date(p.nextSalary.date),p.nextSalary.amount):'<p>В прогнозе нет будущих доходов.</p>'}
 ${moneyLine('Не хватает на обязательства',p.gap)}${moneyLine('Нехватка при привычных тратах',p.habitualGap)}
 ${jump('calendar','Проверить календарь','','full')}</section>
 ${issues.length?`<section class="card"><h3>Проверить данные</h3>${issues.map(x=>`<div class="listitem">${esc(x.message)} · ${rub(x.amount)} ${jump(x.screen,'Проверить',x.key,'text-action')}</div>`).join('')}</section>`:''}
 ${unusualExpenses()}
 <section class="card menu">${linkRow('analytics','Аналитика по операциям','analytics')}${linkRow('history','История рекомендаций','review')}</section>
 <small>План обновляется в 07:00, 13:00 и 20:00 по времени устройства или при открытии. Пропущенные периоды доступны по записям. Задним числом прогнозы не создаются.</small>`;
}
function reportView(q,month){
 // Full calendar periods by default. Previous comparisons use equal numbers of days.
 const t=q.date,edge=month?t.slice(0,8)+'01':F.week(t);
 const back=d=>month?F.add(d,-1).slice(0,8)+'01':F.add(d,-7);
 const from=selection||back(edge),end=month?F.add(F.nextMonth(from,1),-1):F.add(from,6);
 const to=end<t?end:t;
 const {current:a,prior:b,comparable,changes,flex}=M.analyst.comparison(s,from,to);
 const next=F.add(end,1);
 const growth=flex.find(x=>x.amount>0);
 const target=a.n?Math.ceil(a.excess/a.n):0;
 const plan=Math.min(q.daily,M.analyst.comfort(q).left);
 const title=month?'Месяц':'Неделя';
 const strategy=q.forecast.gap?`Сначала закройте прогнозируемую нехватку ${rub(q.forecast.gap)}. Сверьте платежи до ${date(q.forecast.firstGap)}.`:
  a.over?`В ${a.over} дн. траты превысили лимит на ${rub(a.excess)} суммарно. Сократите средний расход на ${rub(target)} в день.`:
  comparable&&growth?`Верните «${esc(growth.category)}» к темпу прошлого периода. Возможная экономия за ${a.n} дн. — ${rub(growth.amount)}.`:
  `На сегодня придерживайтесь ориентира ${rub(plan)}. При каждом новом платеже сверяйте прогноз.`;
 return `<h2>${title}</h2>${analystNav()}
 <div class="heading">${jump(tab,'‹',back(from))}<b>${date(from)} — ${analystDate(to)}</b>${next<=t?jump(tab,'›',next):'<span></span>'}</div>
 <section class="card"><h3>Изменение остатка · ${signedMoney(a.change)}</h3>
 <small>${a.covered?'По операциям за '+a.n+' дн.':'История неполная. Итоги только по внесённым операциям.'} ${to===t?'Сегодняшний день не завершён.':''}</small>
 ${moneyLine('Полученные доходы',a.income)}${a.loans?moneyLine('Полученные займы',a.loans):''}
 ${moneyLine('Все расходы',a.expense)}${moneyLine('Обязательные',a.mandatory)}
 ${moneyLine('Повседневные',a.ordinary)}${moneyLine('Отмечены разовыми',a.once)}
 ${moneyLine('Изменение накоплений',a.savings)}
 <small>Взносы и высвобождения учтены отдельно от доходов и расходов. Начальная подушка не считается взносом.</small>
 ${a.counted?`<p>Без превышения лимита — ${a.without} из ${a.counted} дней с записанным планом. Сверх плана — ${rub(a.excess)}.</p>`:'<p>Нет сохранённых дневных планов за период.</p>'}
 ${a.receipt?moneyLine('Крупнейшее поступление · '+a.receipt.title,a.receipt.amount):''}
 ${a.biggest?moneyLine('Крупнейший расход · '+a.biggest.title,a.biggest.amount):''}</section>
 <section class="card"><h3>Категории расходов</h3>
 ${comparable?`<small>Изменения к ${date(b.from)} — ${date(b.to)} за те же ${a.n} дн.</small>
 ${moneyLine('Изменение повседневных трат',a.ordinary-b.ordinary)}${moneyLine('Изменение темпа накоплений',a.savings-b.savings)}`:'<small>Для сравнения нужен полный предыдущий отрезок той же длины.</small>'}
 ${a.categories.map(x=>moneyLine(x.category+(comparable?' · '+signedMoney(changes.find(y=>y.category===x.category).amount):''),x.amount)).join('')}
 ${comparable?changes.filter(x=>!a.categories.some(y=>y.category===x.category)).map(x=>moneyLine(x.category+' · '+signedMoney(x.amount),0)).join(''):''}</section>
 <section class="card"><h3>${month?'Устойчивость и тенденции':'План на следующую неделю'}</h3>
 ${month?`<p>Сейчас · ${q.state.label}. ${esc(q.state.reason)}</p>${q.history.days>=60?moneyLine('Доходы минус расходы за 30 дней',q.history.net[0])+moneyLine('Предыдущие 30 дней',q.history.net[1])+'<small>Полученные займы исключены.</small>':'<p>Для оценки тенденции нужно 60 дней наблюдений.</p>'}`:''}
 <p>${a.savings>0?'Удалось увеличить накопления на '+rub(a.savings)+'. ':a.without?'План соблюдён в '+a.without+' дн. ':''}${strategy}</p>
 ${jump('forecast','Проверить прогноз','','full')}</section>`;
}
function predictions(q){
 const h=q.history,score=h.score,{periods,repeat,payday}=M.analyst.behavior(s,q.date);
 return `<h2>Прогнозы</h2>${analystNav()}
 <section class="card"><h3>Повседневные расходы</h3>
 ${moneyLine('Завтра',q.forecast.expectedTomorrow)}${moneyLine('Следующая неделя',h.weekly)}
 <small>${h.preliminary?'Оценка предварительная. ':''}Если нет истории или настройки, ноль означает отсутствие оценки. Крупные выбросы и разовые покупки исключаются только из прогноза привычек.</small>
 ${jump('forecast','Движение денег на 30 дней','','full')}</section>
 <section class="card"><h3>Завершённые дни</h3>
 ${periods.map(({n,report})=>{
  if(!report)return `<p>${n} дн. · нет истории</p>`;
  const {current:a,prior:b,comparable}=report;
  return `<details><summary>${n} дн. · ${a.n<n?'доступно '+a.n+' дн.':rub(a.ordinary)}</summary>
  <small>${date(a.from)} — ${date(a.to)}. Дни без записей считаются нулевыми. Выводы зависят от полноты учёта.</small>
  ${moneyLine('В среднем за день',a.mean)}${moneyLine('Медиана',a.median)}
  ${moneyLine('Будни',a.weekday)}${moneyLine('Выходные',a.weekend)}
  ${moneyLine('Разовые расходы',a.once)}${moneyLine('Обязательные расходы',a.mandatory)}
  ${moneyLine('Изменение накоплений',a.savings)}
  ${comparable?moneyLine('Изменение средней траты',a.mean-b.mean):''}
  <p>Дней без обычных покупок — ${a.zero}. ${a.counted?'Сверх плана — '+a.over+' из '+a.counted+' дней с лимитом.':'Нет сохранённых лимитов.'}</p>
  ${a.flex.slice(0,5).map(x=>moneyLine(x.category,x.amount)).join('')}</details>`;
 }).join('')}</section>
 <section class="card"><h3>Повторяющиеся покупки</h3>
 ${repeat.slice(0,8).map(x=>moneyLine(x.title+' · '+x.count+' раз'+(x.interval?' · примерно каждые '+x.interval+' дн.':''),x.amount)).join('')||'<p>Пока нет покупок с одним названием в три разных дня.</p>'}
 <h4>После регулярных поступлений</h4>
 ${payday?moneyLine('В день поступления и два дня после, в среднем',payday.after)+moneyLine('В остальные дни',payday.other)+`<small>Учтено дат фактического получения — ${payday.samples}. Связь не означает причину.</small>`:'<p>Мало данных. Нужны три подтверждённые даты регулярных поступлений и сопоставимые дни.</p>'}
 </section>
 <section class="card"><h3>Точность прогнозов</h3>
 ${score.count?`<p>Сравнений с фактом — ${score.count}. ${score.count<7?'Выводы предварительные.':'Прогноз учитывает медианную ошибку последних сравнений с поправкой до 20%.'}</p>
 ${moneyLine('Средняя абсолютная ошибка',score.error)}
 ${moneyLine(score.bias>0?'Среднее завышение':score.bias<0?'Среднее занижение':'Среднее смещение',Math.abs(score.bias))}
 ${score.categories.map(x=>moneyLine(x.category+' · ошибка за '+x.count+' дн.',x.error)).join('')}
 <small>Исходный прогноз на завтра сравнивается с фактическими обычными расходами в дни с записями. Исправление операции меняет факт.</small>`:'<p>Нужны завершённые дни с сохранённым прогнозом накануне.</p>'}
 </section>`;
}
function goalDetails(q,g){
 const a=M.analyst.goal(q,g);
 return `<section class="card"><h3>Темп накопления · ${esc(g.title)}</h3>
 ${g.target?moneyLine('Осталось до цели',a.remaining):''}
 ${a.age>=7?moneyLine('В среднем за день с первого взноса',a.speed):'<p>Для оценки скорости нужна хотя бы неделя с первого взноса.</p>'}
 ${a.actualDate?`<p>При фактическом темпе · ${analystDate(a.actualDate)}</p>`:''}
 ${a.need!=null?moneyLine('Нужно в день до срока',a.need)+moneyLine('Нужно за ближайшую неделю',a.week)+
 moneyLine(a.deviation>=0?'Опережение с первого взноса':'Отставание с первого взноса',Math.abs(a.deviation)):''}
 ${a.impossible?'<p class="warn">Срок недостижим даже без новых покупок при известных поступлениях и обязательствах. Перенесите срок или добавьте доход.</p>':
 a.outside?'<p>Срок за пределами 30 дней. Даты условны, будущие доходы и платежи нужно уточнять.</p>':''}
 ${g.target&&!a.remaining?'':goalRates(a)}
 </section>`;
}
function goalRates(a){
 return `<small>Расчёт для одной цели с сохранением резерва. Комфортный темп сохраняет привычные траты. Ускоренный — теоретический максимум. Даты после 30 дней условны.</small>
 ${a.rates.map((item,i)=>`<div class="listitem"><b>${['Комфортный','Сбалансированный','Ускоренный'][i]} · ${rub(item.amount)} в день</b>
 <p>Бюджет на день ${rub(item.budget)}${item.eta?' · цель к '+analystDate(item.eta):item.amount?'':' · нет свободного взноса'}</p></div>`).join('')}`;
}
function scenarios(q){
 return `<h2>Финансовые сценарии</h2>${analystNav()}
 <form id="scenario-form" class="card">
 ${select('type','Что проверить',[
 ['buy','Разовая покупка'],['cut','Тратить меньше каждый день'],['delay','Задержка поступления'],
 ['income','Дополнительный доход'],['bridge','Сколько можно до дохода'],['goal','Срок достижения цели']],'buy')}
 <div id="scenario-input">${scenarioInput('buy',q)}</div>
 <small>Только расчёт по текущему прогнозу до ${date(q.forecast.through)}. Данные не изменятся.</small>
 <button type="submit" class="primary full">Рассчитать</button></form>
 <div id="simulation" role="status"></div>`;
}
function scenarioInput(type,q){
 if(type==='delay')return inp('delay','Задержка в днях',3,'number','min="1" max="365" required');
 if(type==='goal'){
  const opts=M.analyst.targets(q).map((x,i)=>[i,x.title]);
  return opts.length?select('goal','Цель',opts,opts[0][0]):'<p>Нужна незавершённая цель с суммой.</p>';
 }
 if(type==='bridge')return '';
 return amt('amount',type==='cut'?'Сократить расходы в день, ₽':'Сумма, ₽')+
 (type==='cut'?'':inp('date','Дата',q.date,'date',`required min="${q.date}" max="${q.forecast.through}"`));
}
function scenarioFields(form){
 form.querySelector('#scenario-input').innerHTML=scenarioInput(form.elements.type.value,M.dashboard(s));
}
function simulate(v){
 const q=M.dashboard(s);
 const {base,after,bridge,goals}=M.analyst.scenario(s,q,{type:v.type,date:v.date,value:v.amount!==undefined?positive(v.amount):Number(v.delay)});
 if(v.type==='goal'){
  const g=M.analyst.targets(q)[v.goal];
  if(!g)throw Error('Выберите незавершённую цель.');
  return goalDetails(q,g);
 }
 const comparison=(title,key)=>`<div class="listitem"><small>${title}</small><p>${rub(base[key])} → <b>${rub(after[key])}</b></p></div>`;
 return `<section class="card"><h3>${after.gap?'Не хватит на обязательства':after.risk?'Нужно сократить траты':'Известные платежи покрыты'}</h3>
 ${v.type==='bridge'?moneyLine('По безопасному плану до '+date(after.next),bridge)+moneyLine('Потолок разовой покупки сегодня',base.available):''}
 ${v.type==='delay'?`<p>Ближайший доход в сценарии · ${analystDate(after.next)}</p>`:''}
 ${v.type==='cut'?moneyLine('Можно сэкономить за период',base.ordinary-after.ordinary):''}
 ${after.first?`<p class="warn">Первая нехватка · ${date(after.first)}</p>`:''}
 <small>Сейчас → в сценарии. Остаток к концу периода учитывает ожидаемые поступления и обычные траты.</small>
 ${comparison('Общий остаток к '+date(q.forecast.through),'balance')}
 ${comparison('Доступно по дневному плану сегодня','limit')}
 ${comparison('Нехватка на обязательства','gap')}
 ${comparison('Нехватка с привычными тратами','risk')}
 ${comparison('Возможно дополнительно отложить сейчас','room')}
 <small>Расчёт предполагает привычные траты и сохранение резерва до конца прогноза. Фактические накопления не меняются.</small>
 ${goals.map(x=>`<div class="listitem"><b>${esc(x.title)} · сбалансированный темп</b>
 <p>${analystDate(x.before.rates[1].eta)} → ${analystDate(x.after.rates[1].eta)}</p>
 <small>${rub(x.before.rates[1].amount)} → ${rub(x.after.rates[1].amount)} в день. Срок условный.</small></div>`).join('')}
 </section>`;
}
function recommendationHistory(q){
 const plans=(M.data(s).plans||[]).slice().reverse();
 const accepted=new Map(M.data(s).reviews.filter(x=>x.status==='accepted').map(x=>[x.date,x]));
 const actual=new Map();
 for(const x of s.tx)if(x.kind==='expense'&&!x.billId&&!x.loanId)actual.set(x.date,(actual.get(x.date)||0)+x.amount);
 return `${analystNav()}<section class="card"><h3>Сохранённые рекомендации</h3>
 ${plans.map(x=>{
  const r=accepted.get(x.date),spent=actual.get(x.date)||0;
  const proposal=r?.proposed;
  const acceptedAsPlanned=proposal&&r.reserve===proposal.reserve&&r.future===proposal.future&&
   (r.cushion||0)===proposal.cushion&&r.goals.length===proposal.goals.length&&r.goals.every(g=>proposal.goals.some(y=>y.id===g.id&&y.amount===g.amount));
  return `<details><summary>${analystDate(x.date)} · ${x.hour}:00 · ${esc(x.state)}</summary>
  <p>${esc(x.title)}. ${esc(x.reason)} ${esc(x.action)}.</p>
  ${moneyLine('Лимит на момент оценки',x.limit)}${moneyLine('Ориентир',x.comfort)}${moneyLine('Прогноз обычных трат',x.predicted)}
  ${moneyLine('Факт по дневному бюджету',spent)}${moneyLine('Разница с лимитом',x.limit-spent)}
  ${x.hour===20?moneyLine('Предлагалось в резерв',x.reserve)+moneyLine('В подушку и цели',x.cushion+x.goals)+moneyLine('На будущие расходы',x.future):''}
  ${proposal?`<p>${acceptedAsPlanned?'Рекомендация принята':'Суммы изменены при подтверждении'}. На будущие расходы оставлено ${rub(r.future)}.</p>`:''}
  ${fundingLabel(r?.funding)}
 ${r?moneyLine('Подтверждено в резерв',r.reserve)+moneyLine('Подтверждено в накопления',(r.cushion||0)+F.sum(r.goals.map(g=>g.amount))):'<small>Распределение не подтверждено.</small>'}</details>`;
 }).join('')||'<small>Первая оценка появится при открытии после 07:00.</small>'}</section>`;
}
