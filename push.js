'use strict';
(() => {
  // Set after deploying the private notification worker. Disabled when blank.
  const worker = '';
  let ready, notice = '', busy = false;
  const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
  const keyBytes = key => Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  const configKey = 'balans-push-v1';
  const load = () => { try { return JSON.parse(localStorage.getItem(configKey)); } catch { return null; } };
  const store = data => localStorage.setItem(configKey,JSON.stringify(data));
  const say = text => { notice = text; const el = document.querySelector('#push-status'); if(el) el.textContent = text; };
  const api = async (path, body) => {
    const response = await fetch(worker + path, {
      method: body ? 'POST' : 'GET',
      ...(body ? {headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)} : {}),
      credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'
    });
    if (!response.ok) throw Error(response.status === 403 ? 'Проверьте код подключения.' : 'Не удалось связаться с сервисом уведомлений.');
    return response.json();
  };
  function paint() {
    const el = document.querySelector('#balans-push');
    if (!el) return;
    el.hidden = !worker;
    if (!worker) return;
    const state = load(), has = state?.enabled === true;
    el.innerHTML = '<h3>Уведомление о копилках в 20:00</h3><small>Сумма считается на телефоне. Сервис получает только подписку и часовой пояс.</small>'
      + (has ? '<div class="row"><button class="small" data-push="test">Проверить</button><button class="small" data-push="off">Выключить</button></div>' :
        '<label>Код подключения<input id="push-code" type="password" autocomplete="off"></label><button class="small" data-push="on">Включить</button>')
      + '<small id="push-status" role="status"></small>';
    el.querySelectorAll('button').forEach(x=>x.disabled=!ready||busy);
    say(notice || (has ? 'Уведомления включены.' : 'Откройте «Баланс» со значка на главном экране iPhone.'));
  }
  async function refreshZone() {
    const state = load();
    if (!ready || busy || !state?.enabled || state.zone === timezone()) return;
    try {
      const zone = timezone();
      await api('/zone',{token:state.token,zone});
      if (load()?.enabled && load()?.token === state.token) store({...state,zone});
    } catch {}
  }
  async function handle(button) {
    if (!ready || busy) return;
    busy = true;
    button.closest('section').querySelectorAll('button').forEach(x=>x.disabled=true);
    let added;
    try {
      const state = load();
      if (button.dataset.push==='on') {
        const code = document.querySelector('#push-code')?.value.trim();
        if (!code) throw Error('Введите код подключения.');
        const zone = timezone(), token = state?.token || crypto.randomUUID();
        // Call subscribe before awaiting any network or other operation.
        added = await ready.reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:ready.key});
        store({token,zone,enabled:false});
        await api('/subscribe',{code,token,zone,subscription:added.toJSON()});
        store({token,zone,enabled:true});
        say('Готово. Нажмите «Проверить», чтобы получить пробное уведомление.');
      } else if (button.dataset.push==='test' && state?.enabled) {
        await api('/test',{token:state.token});
        say('Пробное уведомление отправлено.');
      } else if (button.dataset.push==='off' && state?.enabled) {
        const sub = await ready.reg.pushManager.getSubscription();
        if (sub) {
          const disabled = await sub.unsubscribe();
          if (!disabled && await ready.reg.pushManager.getSubscription()) throw Error('Не удалось выключить уведомления. Попробуйте снова.');
        }
        store({...state,enabled:false});
        try { await api('/off',{token:state.token}); } catch {}
        say('Уведомления выключены на этом устройстве.');
      }
    } catch (error) {
      if (added && !load()?.enabled) { try { await added.unsubscribe(); } catch {} }
      say(error.name==='NotAllowedError' ? 'iPhone не разрешил уведомления. Проверьте настройки и откройте приложение со значка.' : error.message);
    } finally { busy=false; paint(); }
  }
  document.addEventListener('click',event=>{ const button=event.target.closest('[data-push]'); if (button) handle(button); });
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden) refreshZone(); });
  window.BalansPush = {paint};
  if (!worker) return;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {say('На iPhone добавьте сайт на экран «Домой» и откройте его со значка.');return;}
  Promise.all([navigator.serviceWorker.ready,api('/config')]).then(([reg,config])=>{
    ready={reg,key:keyBytes(config.publicKey)};paint();refreshZone();
  }).catch(()=>say('Сервис уведомлений пока не подключён.'));
})();
