const assert=require('node:assert/strict'),F=require('./finance.js');let n=0;function test(name,fn){fn();n++;console.log('OK '+name)};const fresh=()=>{let s=F.empty();s.settings.opening=6000000;return s};const rent=()=>({id:'rent',title:'Аренда',amount:2500000,due:'2026-12-16',anchor:16,monthly:true,split:true,reserved:0,paid:false});
test('1–15: половина аренды',()=>{let s=fresh();s.bills=[rent()];let q=F.snapshot(s,'2026-12-01');assert.equal(q.billReserve,1250000);assert.equal(q.days,15);assert.equal(q.daily,316666)});
test('16–31: полный резерв',()=>{let s=fresh();s.bills=[rent()];let q=F.snapshot(s,'2026-12-16');assert.equal(q.billReserve,2500000);assert.equal(q.days,16)});
test('Подтверждённый резерв не списывается дважды',()=>{let s=fresh();s.bills=[{...rent(),reserved:1250000}];assert.equal(F.snapshot(s,'2026-12-01').free,4750000)});
test('Оплата не вычитается дважды',()=>{let s=fresh();s.bills=[{...rent(),paid:true,reserved:0}];s.tx=[{kind:'expense',amount:2500000,date:'2026-12-16'}];let q=F.snapshot(s,'2026-12-16');assert.equal(q.balance,3500000);assert.equal(q.free,3500000)});
test('Остаток переносится',()=>{let s=fresh();s.tx=[{kind:'expense',amount:1000000,date:'2026-12-15'},{kind:'income',amount:6000000,date:'2026-12-16'}];assert.equal(F.snapshot(s,'2026-12-16').balance,11000000)});
test('Последний день февраля високосного года',()=>{assert.equal(F.end('2028-02-16'),'2028-02-29');assert.equal(F.end('2027-02-16'),'2027-02-28')});
test('Платёж 31 числа восстанавливает дату после февраля',()=>{assert.equal(F.nextMonth('2027-01-31',31),'2027-02-28');assert.equal(F.nextMonth('2027-02-28',31),'2027-03-31')});
test('Пополнение цели не уменьшает свободные деньги дважды',()=>{let s=fresh();let g={id:'g',saved:0,target:500000,weekly:100000,priority:1,history:[]};s.goals=[g];let before=F.snapshot(s,'2026-12-02');g.saved=100000;g.history=[{date:'2026-12-02',amount:100000}];let after=F.snapshot(s,'2026-12-02');assert.equal(before.free,after.free);assert.equal(after.balance,6000000)});
test('Приоритет целей и защитный остаток',()=>{let s=fresh();s.settings.opening=150000;s.settings.safety=50000;s.goals=[{id:'low',saved:0,target:0,weekly:100000,priority:3,history:[]},{id:'high',saved:0,target:0,weekly:100000,priority:1,history:[]}];let q=F.snapshot(s,'2026-12-02');assert.equal(q.goals[0].id,'high');assert.equal(q.goals[0].allocation,100000);assert.equal(q.goals[1].allocation,0)});
test('Дефицит и нулевой дневной бюджет',()=>{let s=F.empty();s.bills=[rent()];let q=F.snapshot(s,'2026-12-01');assert.equal(q.shortage,1250000);assert.equal(q.daily,0)});
test('Будущие доходы не увеличивают текущий остаток',()=>{let s=fresh();s.tx=[{kind:'income',date:'2026-12-16',amount:1000000}];assert.equal(F.snapshot(s,'2026-12-02').balance,6000000)});
test('Прогноз по завершённым неделям',()=>{let s=fresh();s.tx=[{kind:'expense',category:'Продукты',amount:1250000,date:'2026-11-25'},{kind:'expense',category:'Продукты',amount:750000,date:'2026-11-18'}];assert.equal(F.forecast(s,'2026-12-02')[0].estimate,1000000)});
test('Прогноз повседневных расходов исключает разовые покупки и обязательные платежи',()=>{
 const s=fresh();
 s.tx=[
  {id:'groceries',kind:'expense',category:'Продукты',amount:120000,date:'2026-11-25'},
  {id:'one-off',kind:'expense',category:'Продукты',amount:500000,date:'2026-11-25'},
  {id:'calendar-bill',kind:'expense',category:'Жильё',billId:'rent',amount:2500000,date:'2026-11-25'},
  {id:'manual-bill',kind:'expense',category:'Обязательные платежи',amount:90000,date:'2026-11-25'},
 ];
 s.feedback['one-off']='разовый';
 assert.deepEqual(F.forecast(s,'2026-12-02'),[{category:'Продукты',last:120000,estimate:120000,confidence:'низкая'}]);
});
test('Разовые расходы исключаются из типичной суммы',()=>{let s=fresh();s.tx=[10000,11000,12000,500000].map((amount,i)=>({id:String(i),kind:'expense',category:'Продукты',amount}));s.feedback['3']='разовый';assert.equal(F.unusual(s,{id:'x',kind:'expense',category:'Продукты',amount:200000}),true)});
const goal=(id,weekly,priority=1)=>({id,title:id,saved:0,target:0,weekly,priority,history:[]});
test('В понедельник недельный план делится на семь',()=>{let s=fresh();s.goals=[goal('g',700000)];assert.equal(F.evening(s,'2026-11-30').total,100000)});
test('Пропущенные дни перераспределяются',()=>{let s=fresh();s.goals=[goal('g',700000)];assert.equal(F.evening(s,'2026-12-02').total,140000)});
test('После подтверждения нет повторного предложения',()=>{let s=fresh();let g=goal('g',700000);s.goals=[g];let d='2026-12-02',a=F.evening(s,d).total;g.saved+=a;g.history.push({date:d,amount:a});assert.equal(F.evening(s,d).total,0)});
test('Частичный перевод уменьшает сумму на сегодня',()=>{let s=fresh();let g=goal('g',700000);s.goals=[g];g.saved=50000;g.history=[{date:'2026-11-30',amount:50000}];assert.equal(F.evening(s,'2026-11-30').total,50000)});
test('Приоритет и резервы ограничивают перевод',()=>{let s=F.empty();s.settings.opening=200000;s.settings.safety=100000;s.goals=[goal('low',700000,3),goal('high',700000,1)];let e=F.evening(s,'2026-11-30');assert.equal(e.goals[0].id,'high');assert.equal(e.goals[1].recommended,0);assert.equal(e.total,14286)});
test('В воскресенье весь доступный остаток плана',()=>{let s=fresh();s.goals=[goal('g',700000)];assert.equal(F.evening(s,'2026-12-06').total,700000)});
test('Цель с лимитом не переполняется',()=>{let s=fresh();let g=goal('g',700000);g.target=100;g.saved=99;s.goals=[g];assert.equal(F.evening(s,'2026-12-06').total,1)});
console.log(n+' проверок пройдено');
const auto=(id,mode,extra={})=>({...goal(id,0),mode,...extra});
test('Без истории и настройки автоматический перевод не предлагается',()=>{let s=fresh();s.goals=[auto('g','fast',{target:10000000})];let q=F.snapshot(s,'2026-12-01');assert.equal(q.goalPlan,0);assert.equal(q.living.weekly,null)});
test('Недельная сумма к дате рассчитывается без ручного ввода',()=>{let s=fresh();s.settings.weeklyLiving=0;s.goals=[auto('g','deadline',{target:2800000,deadline:'2026-12-27'})];let q=F.snapshot(s,'2026-11-30');assert.equal(q.goals[0].weekly,700000);assert.equal(q.goals[0].allocation,700000)});
test('Автоматический план защищает деньги до зарплаты',()=>{let s=fresh();s.settings.weeklyLiving=1400000;s.settings.safety=500000;s.bills=[rent()];s.goals=[auto('g','fast',{target:10000000})];let q=F.snapshot(s,'2026-12-01');assert.equal(q.livingNeed,3000000);assert.ok(q.goalPlan>0);assert.ok(q.free>=q.livingNeed)});
test('При нехватке на жизнь не выделяются деньги на цели',()=>{let s=fresh();s.settings.opening=100000;s.settings.weeklyLiving=1400000;s.goals=[auto('g','open')];assert.equal(F.snapshot(s,'2026-12-01').goalPlan,0)});
test('Высокий приоритет получает средства раньше низкого',()=>{let s=fresh();s.settings.weeklyLiving=0;s.goals=[auto('low','open',{priority:3}),auto('high','open')];let q=F.snapshot(s,'2026-12-01');assert.ok(q.goals[0].allocation>0);assert.equal(q.goals[1].allocation,0)});
test('Равноприоритетные гибкие цели делят бюджет без превышения цели',()=>{let s=fresh();s.settings.weeklyLiving=0;s.goals=[auto('small','fast',{target:10}),auto('big','open')];let q=F.snapshot(s,'2026-12-01');assert.equal(q.goals[0].allocation,10);assert.ok(q.goals[1].allocation>10);assert.ok(q.goalPlan<=q.balance)});
test('После подтверждения автоматического перевода сумма на сегодня равна нулю',()=>{let s=fresh();s.settings.weeklyLiving=700000;let g=auto('g','open');s.goals=[g];let d='2026-12-02',a=F.evening(s,d).total;assert.ok(a>0);g.saved+=a;g.history.push({date:d,amount:a});assert.equal(F.evening(s,d).total,0)});
test('История расходов двух завершённых недель используется автоматически',()=>{let s=fresh();s.tx=[{id:'a',kind:'expense',category:'Продукты',amount:700000,date:'2026-11-16'},{id:'b',kind:'expense',category:'Продукты',amount:1400000,date:'2026-11-23'},{id:'c',kind:'expense',category:'Обязательные платежи',amount:500000,date:'2026-11-24'}];let h=F.livingEstimate(s,'2026-12-02');assert.equal(h.weekly,1050000);assert.equal(h.weeks,2)});
test('Неполная первая неделя не считается надёжной историей',()=>{let s=fresh();s.tx=[{kind:'expense',amount:100000,date:'2026-11-25'}];assert.equal(F.livingEstimate(s,'2026-12-02').weekly,null)});
test('При недостижимой дате выводится предупреждение',()=>{let s=fresh();s.settings.weeklyLiving=0;s.goals=[auto('g','deadline',{target:999999999,deadline:'2026-12-03'})];assert.equal(F.snapshot(s,'2026-12-02').goals[0].atRisk,true)});
test('Цель со сроком сегодня не делит перевод на оставшиеся дни недели',()=>{let s=fresh();s.settings.weeklyLiving=0;s.goals=[auto('g','deadline',{target:100000,deadline:'2026-12-02'})];assert.equal(F.evening(s,'2026-12-02').total,100000)});
test('Резерв расходов уменьшается с учётом уже записанных трат сегодня',()=>{let s=fresh();s.settings.weeklyLiving=700000;s.tx=[{kind:'expense',amount:40000,date:'2026-12-02',category:'Продукты'}];let q=F.snapshot(s,'2026-12-02');assert.equal(q.livingNeed,1360000)});
test('Остаток на сегодня уменьшается на весь расход и обновляется при правке и удалении',()=>{
 const s=fresh(), date='2026-12-01';
 assert.equal(F.snapshot(s,date).daily,400000);
 s.tx.push({kind:'expense',category:'Продукты',amount:65010,date});
 assert.equal(F.snapshot(s,date).daily,334990);
 s.tx[0].amount=125000;
 assert.equal(F.snapshot(s,date).daily,275000);
 s.tx.pop();
 assert.equal(F.snapshot(s,date).daily,400000);
});
test('Перерасход обнуляет остаток на сегодня, а завтра бюджет считается заново',()=>{
 const s=fresh();
 s.tx.push({kind:'expense',category:'Продукты',amount:500000,date:'2026-12-01'});
 assert.equal(F.snapshot(s,'2026-12-01').daily,0);
 assert.equal(F.snapshot(s,'2026-12-02').daily,392857);
});
test('Из дневного бюджета списывается только непокрытая часть платежа из календаря',()=>{
 const date='2026-12-01';
 for(const reserved of [0,22500,30000]){
  const s=fresh();
  const bill={...rent(),amount:30000,reserved};
  s.bills=[bill];
  const before=F.snapshot(s,date);
  bill.paid=true;
  bill.reserved=0;
  s.tx.push({kind:'expense',amount:bill.amount,billId:bill.id,oldReserve:reserved,date});
  const after=F.snapshot(s,date);
  assert.equal(after.daily,before.daily-(bill.amount-Math.max(reserved,15000)));
  assert.equal(after.todaySpent,bill.amount);
 }
});
test('Автоматический перерасчёт накоплений не возвращает потраченную сумму в дневной лимит',()=>{
 const s=fresh(), date='2026-12-01';
 s.settings.weeklyLiving=0;
 s.goals=[auto('g','open')];
 const before=F.snapshot(s,date);
 s.tx.push({kind:'expense',category:'Продукты',amount:10000,date});
 const after=F.snapshot(s,date);
 assert.ok(after.goalPlan<before.goalPlan);
 assert.equal(after.daily,before.daily-10000);
});
test('Пакетная проверка необычных покупок совпадает с проверкой каждой записи',()=>{
 const s=fresh();
 for(let i=0;i<80;i++){
  const id='id'+i;
  s.tx.push({id,category:i%2?'Продукты':'Транспорт',kind:i%13?'expense':'income',
   billId:i%7?null:'bill',amount:[5000,350000,5000,120000,1000][i%5]});
  if(i%11===0)s.feedback[id]='разовый';
  if(i%9===1)s.feedback[id]='обычный';
  assert.deepEqual(F.unusualExpenses(s),s.tx.filter(x=>x.kind==='expense'&&!x.billId&&F.unusual(s,x)));
 }
});
console.log('Всего '+n+' проверок пройдено');
