'use strict';
// Пикабу Игры: переходник PkbSDK → интерфейс Playgama Bridge, который ждёт js/sdk.js.
// Подключается ТОЛЬКО в сборке для Пикабу (tools/build_pikabu.py) вместо скрипта Bridge, перед js/sdk.js.
// Документация: https://games.pikabu.ru/sdk/docs/
//  - SDK работает только внутри страницы игры на Пикабу или в тестовом окружении Студии;
//    по прямой ссылке игра идёт без рекламы, сохранения остаются в браузере;
//  - облачные сохранения обязательны, лимит 200 КБ и 100 явных flush() за 5 минут — flush() зовём, только когда вкладку прячут;
//  - fullscreen площадка сама ограничивает до одного раза в 120 секунд (canShow);
//  - награду выдаём только при reward === true.
window.bridge = (() => {
  // площадка требует русский интерфейс по умолчанию; выбор игрока в настройках (save.lang) потом важнее
  if (!new URLSearchParams(location.search).get('lang')) setLang('ru');
  const EV = {
    REWARDED_STATE_CHANGED: 'rewarded', INTERSTITIAL_STATE_CHANGED: 'interstitial',
    PAUSE_STATE_CHANGED: 'pause', AUDIO_STATE_CHANGED: 'audio',
  };
  const subs = {};
  const on = (ev, f) => (subs[ev] = subs[ev] || []).push(f);
  const emit = (ev, v) => (subs[ev] || []).forEach(f => { try { f(v); } catch (e) { console.error(e); } });
  const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
  const WAIT = 5000;                         // дольше SDK не ждём: js/sdk.js сдаётся через 6 секунд
  let sdk = null, cloud = false, started = false, wantStart = false, reloading = false;
  const start = () => { if (sdk && wantStart && !started) { started = true; sdk.gameStarted(); } };

  function load() {
    return new Promise((yes, no) => {
      const s = document.createElement('script');
      s.src = 'https://games.pikabu.ru/sdk/sdk.js'; s.async = true;
      s.onload = () => window.PkbSDK ? window.PkbSDK.init().then(yes, no) : no(new Error('no PkbSDK'));
      s.onerror = () => no(new Error('sdk.js'));
      document.head.appendChild(s);
    });
  }

  // Облако главнее копии в браузере: игрок мог войти в аккаунт, где прогресс больше.
  // Исключение — сеанс, который не смог сохраниться в облако (метка UNSYNCED): тогда побеждает более новая запись.
  const UNSYNCED = 'pkb_unsynced';
  const mark = v => { try { v ? localStorage.setItem(UNSYNCED, '1') : localStorage.removeItem(UNSYNCED); } catch (e) {} };
  const marked = () => { try { return !!localStorage.getItem(UNSYNCED); } catch (e) { return false; } };
  function read(k) {
    const v = sdk.storage.get(k);
    if (v === undefined || v === null) return null;
    if (marked()) return v;
    try { const d = typeof v === 'string' ? JSON.parse(v) : v; d.ts = Date.now() + 1000; return JSON.stringify(d); } catch (e) { return v; }
  }

  const supported = kind => { try { return !!(sdk && sdk.ads[kind].isSupported); } catch (e) { return false; } };
  let busy = false;
  // состояния те же, что у Bridge: loading → opened → (rewarded) → closed, либо failed
  async function show(kind, ev) {
    if (busy || !sdk) return emit(ev, 'failed');
    busy = true;
    let opened = false;
    try {
      emit(ev, 'loading');
      if (!await within(sdk.ads[kind].canShow(), 3000)) { emit(ev, 'failed'); return; }
      opened = true;
      emit(ev, 'opened');                    // пауза и тишина до показа
      const r = await sdk.ads[kind].show();
      if (r && r.reward === true) emit(ev, 'rewarded');
      emit(ev, r && r.rendered ? 'closed' : 'failed');
    } catch (e) { emit(ev, 'failed'); }
    finally { busy = false; if (opened) try { window.focus(); } catch (e) {} }
  }

  return {
    EVENT_NAME: EV,
    // не отклоняется никогда: без SDK (прямая ссылка, блокировщик) игра идёт без рекламы
    initialize() {
      // SDK пришёл позже срока: реклама и gameStarted заработают, а облако в этом сеансе не трогаем,
      // чтобы не затереть прогресс, который игра не успела прочитать
      const p = load(); p.then(s => { sdk = s; start(); }, () => {});
      return within(p, WAIT).then(s => {
        sdk = s; cloud = true;
        try { sdk.on('storageSaveError', reason => { console.warn('[pikabu] сохранение:', reason); if (reloading) return; if (reason === 'REVISION_CONFLICT') { reloading = true; location.reload(); } else mark(true); }); } catch (e) {}
      }).catch(e => console.warn('[pikabu] SDK недоступен:', e && e.message));
    },
    platform: {
      id: 'pikabu', language: 'ru', isAudioEnabled: true, on,
      sendMessage(name) {
        if (name === 'game_ready') { wantStart = true; start(); }
      },
    },
    advertisement: {
      on,
      get isInterstitialSupported() { return supported('fullscreen'); },
      get isRewardedSupported() { return supported('rewarded'); },
      isBannerSupported: false,
      showInterstitial() { show('fullscreen', EV.INTERSTITIAL_STATE_CHANGED); },
      showRewarded() { show('rewarded', EV.REWARDED_STATE_CHANGED); },
      showBanner() {}, hideBanner() {},
    },
    storage: {
      get(keys) { return Promise.resolve(keys.map(k => cloud ? read(k) : null)); },
      set(keys, vals) {
        if (reloading) return Promise.resolve();
        if (!cloud) { mark(true); return Promise.resolve(); }
        keys.forEach((k, i) => sdk.storage.set(k, vals[i]));
        mark(false);
        // вкладку прячут или закрывают — просим записать сразу, в остальное время площадка пишет сама
        return document.hidden ? sdk.storage.flush() : Promise.resolve();
      },
    },
  };
})();
