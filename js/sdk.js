'use strict';
// Обёртка над Playgama Bridge SDK v2 (https://wiki.playgama.com/playgama/bridge-sdk).
// Bridge сам работает на Playgama и партнёрских площадках (Яндекс, CrazyGames, GameDistribution и др.).
// Если Bridge не загрузился или запущен локально (платформа 'mock') — реклама показывается заглушкой,
// сохранения идут только в localStorage. Игра не ломается ни в одном из случаев.
//
// Требования площадки, которые закрывает этот файл:
//  - bridge.initialize() до любых вызовов, game_ready — только когда игрок уже может нажимать;
//  - язык из bridge.platform.language;
//  - звук и пауза: isAudioEnabled на старте + события PAUSE_STATE_CHANGED / AUDIO_STATE_CHANGED;
//  - интерститиал только в паузах, частоту контролирует Bridge (minimumDelayBetweenInterstitial в конфиге);
//  - награда за rewarded — только в состоянии 'rewarded'; кнопки rewarded прячем, если площадка их не поддерживает;
//  - сохранения через bridge.storage, одним ключом, с задержкой (без лишних записей).
window.SDK = (() => {
  const LEADERBOARD = 'paintings';
  const SAVE_KEY = 'save';
  const B = () => window.bridge;
  let ready = false, mock = true, adOpen = false, platformPaused = false, audioEnabled = true;
  let saveTimer = 0, lastRewardedAt = 0, pendingSave = null;
  // заглушка рекламы (и награда за неё) — только на машине разработчика. На площадке, которую Bridge
  // не узнал или где он не загрузился, рекламы и кнопок за неё просто нет: даром награду не раздаём.
  const DEV = /^(localhost|127\.0\.0\.1|)$/.test(location.hostname);
  let bannerWanted = false;
  let gpActive = false, gpAdPaused = false;
  const listeners = { pause: [], resume: [], audio: [] };
  const emit = (ev, v) => listeners[ev].forEach(f => { try { f(v); } catch (e) {} });

  // ---------- сообщения площадке ----------
  // Bridge переводит наши сообщения в вызовы Яндекса так (сверено по бандлу
  // platform-bridges/yandex.js, а не по памяти):
  //   game_ready                                     -> LoadingAPI.ready()
  //   level_started / level_resumed                  -> GameplayAPI.start()
  //   level_paused / level_completed / level_failed   -> GameplayAPI.stop()
  // Дедупликация обязательна: Яндекс ждёт чередования start/stop, а игра зовёт
  // levelComplete поверх уже остановленного геймплея.
  const GP_ON = { level_started: 1, level_resumed: 1 };
  const GP_OFF = { level_paused: 1, level_completed: 1, level_failed: 1 };
  function send(name) {
    if (GP_ON[name]) { if (gpActive) return; gpActive = true; }
    else if (GP_OFF[name]) { if (!gpActive) return; gpActive = false; }
    if (!ready) return;
    try { B().platform.sendMessage(name); } catch (e) {}
  }

  // Любой показ рекламы — пауза геймплея для площадки: ставим stop перед показом
  // и start после, даже если игра этого не сделала сама.
  function adStart() {
    if (adOpen) return;
    if (gpActive) { gpAdPaused = true; send('level_paused'); }
    flushSave();                      // показ может закончиться закрытием вкладки
    adOpen = true; emit('pause');
    applyBanner();                    // баннер и полноэкранная реклама одновременно не висят
  }
  function adEnd() {
    if (!adOpen) return;
    adOpen = false; emit('resume');
    applyBanner();
    if (gpAdPaused) { gpAdPaused = false; send('level_resumed'); }
  }

  function applyBanner() {
    if (!ready || mock) return;
    const a = B().advertisement;
    try {
      if (!a.isBannerSupported) return;
      if (bannerWanted && !adOpen) a.showBanner('bottom', 'menu_banner'); else a.hideBanner();
    } catch (e) {}
  }

  // отложенная запись сохранения: пишем сразу, если вкладку вот-вот закроют
  function flushSave() {
    clearTimeout(saveTimer); saveTimer = 0;
    const d = pendingSave; pendingSave = null;
    if (!d || !ready) return;
    try { B().storage.set([SAVE_KEY], [JSON.stringify(d)]).catch(() => {}); } catch (e) {}
  }
  try {
    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });
  } catch (e) {}

  // ---------- локальная заглушка рекламы ----------
  function fakeAd(kind, ms, done) {
    const stage = document.getElementById('stage');
    const el = document.createElement('div');
    el.className = 'ad';
    el.innerHTML = `<div>${T('adStub')}: ${kind}</div><div style="opacity:.55;font-size:.7em">${T('adStubNote')}</div>`;
    stage.appendChild(el);
    adStart();
    setTimeout(() => { el.remove(); adEnd(); done(); }, ms);
  }

  // один обработчик состояний на весь сеанс, колбэк текущего показа хранится тут
  let rewardedCb = null, interCb = null, interLoading = false, interId = 0;
  function wireAds() {
    const b = B();
    b.advertisement.on(b.EVENT_NAME.REWARDED_STATE_CHANGED, state => {
      const cb = rewardedCb;
      if (!cb) {                      // показ начался после нашего тайм-аута: паузу и звук всё равно держим
        if (state === 'opened') adStart();
        else if ((state === 'closed' || state === 'failed') && adOpen) { lastRewardedAt = Date.now(); adEnd(); }
        return;
      }
      if (state === 'loading') cb.started = true;
      else if (state === 'opened') { cb.started = cb.opened = true; adStart(); }
      else if (state === 'rewarded') cb.got = true;
      else if (state === 'closed' || state === 'failed') {
        rewardedCb = null;
        adEnd();
        if (cb.opened) lastRewardedAt = Date.now();   // и при досрочном закрытии: вторую рекламу подряд не показываем
        if (cb.got) { api.event('ad_rewarded_done', { place: cb.place }); cb.onReward(); }
        // onFail зовём и при досрочном закрытии: именно он разблокирует кнопку
        else cb.onFail(state === 'failed' || !cb.opened ? 'failed' : 'closed');
      }
    });
    b.advertisement.on(b.EVENT_NAME.INTERSTITIAL_STATE_CHANGED, state => {
      if (state === 'loading') interLoading = true;
      else if (state === 'opened') { interLoading = false; adStart(); api.event('ad_interstitial'); }
      else if (state === 'closed' || state === 'failed') {
        interLoading = false;
        adEnd();
        const cb = interCb; interCb = null; cb && cb();
      }
    });
  }

  const api = {
    get isLocal() { return mock; },
    get adOpen() { return adOpen; },
    get paused() { return platformPaused; },
    get audioEnabled() { return audioEnabled; },
    get platform() { return ready ? B().platform.id : 'none'; },
    // кнопки за рекламу показываем только там, где площадка умеет rewarded
    get rewardedSupported() { return ready && !mock ? !!B().advertisement.isRewardedSupported : DEV; },
    get leaderboardSupported() { return !mock && B().leaderboards && B().leaderboards.type !== 'not_available'; },
    on(ev, f) { listeners[ev].push(f); },

    init() {
      return new Promise(resolve => {
        const b = B();
        if (!b) return resolve();     // CDN недоступен — играем офлайн с заглушками
        const t = setTimeout(resolve, 6000);
        b.initialize().then(() => {
          ready = true;
          mock = b.platform.id === 'mock';
          try { setLang(b.platform.language); } catch (e) {}
          try { audioEnabled = b.platform.isAudioEnabled !== false; } catch (e) {}
          try {
            b.platform.on(b.EVENT_NAME.PAUSE_STATE_CHANGED, p => { platformPaused = !!p; if (p) flushSave(); emit(p ? 'pause' : 'resume'); });
            b.platform.on(b.EVENT_NAME.AUDIO_STATE_CHANGED, on => { audioEnabled = !!on; emit('audio', audioEnabled); });
          } catch (e) {}
          if (!mock) wireAds();
        }).catch(() => {}).then(() => { clearTimeout(t); resolve(); });
      });
    },
    // первый интерактивный кадр готов — загрузочного экрана уже нет
    ready() { send('game_ready'); },
    message(name) { send(name); },
    levelStart() { send('level_started'); },
    levelComplete() { send('level_completed'); },
    levelFail() { send('level_failed'); },
    levelPause() { send('level_paused'); },
    levelResume() { send('level_resumed'); },
    // старые имена из game.js: тот же start/stop геймплея
    gameplayStart() { send('level_started'); },
    gameplayStop() { send('level_paused'); },

    // ---------- реклама ----------
    // Интерститиал: вызываем в каждой естественной паузе, Bridge сам решает, пора ли показывать.
    // Сразу после досмотренного rewarded не показываем — игрок только что смотрел рекламу добровольно.
    interstitial(done, place = 'level_completed') {
      if (Date.now() - lastRewardedAt < 45000) return done();
      if (adOpen || rewardedCb) return done();      // реклама уже идёт — вторую не просим
      if (interCb) { interCb = done; return; }      // показ уже запрошен: ждём его, второго запроса нет
      if (!ready || (mock && !DEV)) return done();
      if (mock) return fakeAd('interstitial · ' + place, 700, done);
      const b = B();
      if (!b.advertisement.isInterstitialSupported) return done();
      interCb = done; interLoading = false;
      const id = ++interId;
      try { b.advertisement.showInterstitial(place); } catch (e) { interCb = null; done(); return; }
      // площадка молча пропустила показ (кулдаун) — состояние не придёт, не держим игрока;
      // если реклама грузится — ждём дольше, но не бесконечно
      const giveUp = () => { if (id === interId && interCb && !adOpen) { const cb = interCb; interCb = null; cb(); } };
      setTimeout(() => { if (!interLoading) giveUp(); }, 1200);
      setTimeout(giveUp, 8000);
    },
    rewarded(onReward, place = 'reward', onFail) {
      api.event('ad_rewarded_request', { place });
      if (adOpen || rewardedCb || interCb) { if (onFail) onFail('closed'); return; }   // одна реклама за раз
      if (!ready || mock) {
        if (!DEV) { if (onFail) onFail('failed'); else api.onAdFail(); return; }
        return fakeAd('rewarded · ' + place, 1000, () => { lastRewardedAt = Date.now(); api.event('ad_rewarded_done', { place }); onReward(); });
      }
      // Отказ (нет рекламы, ошибка, площадка промолчала) — игрок должен это увидеть, а не жать в пустоту.
      // reason: 'failed' — показа не было (нет рекламы, ошибка, площадка промолчала);
      //         'closed' — игрок закрыл досрочно и сам знает, что награды нет.
      const fail = reason => {
        api.event('ad_rewarded_fail', { place, reason });
        if (onFail) onFail(reason);
        else if (reason !== 'closed') api.onAdFail();
      };
      const cb = rewardedCb = { onReward, onFail: fail, place, got: false, started: false };
      try { B().advertisement.showRewarded(place); }
      catch (e) { rewardedCb = null; fail('failed'); return; }
      // площадка не ответила ни 'loading', ни 'opened' — освобождаем кнопку; грузится слишком долго — тоже
      const giveUp = need => () => { if (rewardedCb === cb && !adOpen && (!need || !cb.started)) { rewardedCb = null; fail('failed'); } };
      setTimeout(giveUp(true), 5000);
      setTimeout(giveUp(false), 20000);
    },
    // что показать, если реклама не досмотрена/недоступна (игра подставляет своё сообщение)
    onAdFail() {},
    // Sticky-баннер: только в меню, где он ничего не перекрывает. В игре — прячем.
    banner(show) { bannerWanted = !!show; applyBanner(); },

    // ---------- сохранения через Bridge Storage ----------
    loadCloud() {
      if (!ready) return Promise.resolve(null);
      return B().storage.get([SAVE_KEY]).then(d => {
        const v = d && d[0];
        if (!v) return null;
        return typeof v === 'string' ? JSON.parse(v) : v;
      }).catch(() => null);
    },
    saveCloud(data) {
      if (!ready) return;
      pendingSave = data;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(flushSave, 2000);
    },
    // запись без ожидания (игра может позвать перед уходом с экрана)
    flushSave() { flushSave(); },

    // ---------- лидерборд: число раскрашенных картин ----------
    setScore(n) {
      if (!api.leaderboardSupported) return;
      try { B().leaderboards.setScore(LEADERBOARD, n).catch(() => {}); } catch (e) {}
    },

    // ---------- аналитика (только локальный лог: внешнюю аналитику площадка запрещает) ----------
    event(name, params) {
      if (mock) try { console.debug('[event]', name, params || ''); } catch (e) {}
    },
  };
  return api;
})();
