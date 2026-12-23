'use strict';
// Звук из файлов assets/sfx/*.mp3 (их готовит tools/make_sounds.py).
// Звучание готовится заранее файлами (так решено в проекте; утверждение «Playgama требует
// записанный звук» нигде в документации площадки не подтверждено — см. docs/worklog/audio.md).
// Высота всплесков краски растёт с комбо — через playbackRate, без отдельных файлов.
// Здесь только слой воспроизведения: лимитер на шине эффектов, микро-фейды на
// каждом голосе, расстройка и панорама, планирование залпов (капли не глохнут,
// а разъезжаются на миллисекунды), фейды музыки.
// Звук выключается на время рекламы, при сворачивании вкладки и по команде площадки — см. duck().
window.Audio2 = (() => {
  const NAMES = ['tap', 'pour', 'launch', 'shot', 'splat', 'praise1', 'praise2', 'praise3', 'color', 'tick',
    'ice', 'done', 'boost', 'lose', 'win', 'poof', 'coin', 'brush'];
  const VOL = { shot: 0.32, splat: 0.5, tick: 0.3, tap: 0.6, pour: 0.7, brush: 0.42, music: 0.38 };
  // Переливание — «бульки» как в игре family-sort (её playPour): серия синусов с подъёмом высоты,
  // по три на каждую перелитую каплю, через 65 мс. Начало — когда струя пошла (0.2 от 1.45 с анимации).
  const GLUG = { start: 0.3, step: 0.065, peak: 0.42 };
  // Минимальное расстояние между двумя одинаковыми звуками: попавший в занятый
  // слот не выбрасывается, а сдвигается вперёд — обратная связь не теряется.
  const GAP = { shot: 0.035, splat: 0.045, tick: 0.05, poof: 0.04, pour: 0.05, tap: 0.02, coin: 0.03, brush: 0.12 };
  const MAXV = { shot: 4, splat: 4, tick: 2, poof: 2, brush: 2 };       // потолок живых голосов: залп из четырёх капель проходит целиком
  const WIDE = { shot: 1, splat: 1, tick: 1, poof: 1, brush: 1 };   // кому можно расстройку и панораму
  // Новые события игры без новых файлов: то же звучание другой высотой/громкостью.
  const ALIAS = {
    lid: ['tap', 0.78, 0.7],        // крышка банки откидывается
    roll: ['tick', 0.6, 0.25],      // капля покатилась по выемке рамы
    undo: ['pour', 1.15, 0.6],      // «Вернуть банку»
    empty: ['poof', 0.8, 0.75],     // цвет закончился
    album: ['win', 1.0, 0.9],       // альбом собран
  };

  let ctx = null, master = null, sfxBus = null, comp = null, musicBus = null, musicLp = null;
  let musicSrc = null, suspendT = 0, musicStopT = 0;
  let sfxOn = true, musicOn = true, ducked = false;
  const buf = {}, raw = {}, nextAt = {}, voices = {};
  let pops = [], spin = 0;

  // файлы скачиваем сразу, декодируем, когда появится AudioContext (после первого касания)
  const fetchAll = () => [...NAMES, 'music'].forEach(n => {
    raw[n] = fetch(`assets/sfx/${n}.mp3?v=1`).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  });
  fetchAll();
  function decode(n) {
    if (buf[n] !== undefined || !raw[n]) return;
    buf[n] = null;
    raw[n].then(ab => ab && ctx.decodeAudioData(ab.slice(0))).then(b => {
      buf[n] = b || null;
      if (n === 'music' && musicOn && !musicSrc) api.startMusic();
    }).catch(() => {});
  }

  function ensure() {
    if (ctx) return true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.connect(ctx.destination);

      // Лимитер: четыре капли в залпе складываются и уходят в клиппинг — отсюда треск.
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 6;
      comp.attack.value = 0.003; comp.release.value = 0.12;
      comp.connect(master);
      sfxBus = ctx.createGain(); sfxBus.gain.value = sfxOn ? 1 : 0; sfxBus.connect(comp);

      musicBus = ctx.createGain(); musicBus.gain.value = 0;
      musicLp = ctx.createBiquadFilter();                 // чуть мягче верх, чтобы не мешала думать
      musicLp.type = 'highshelf'; musicLp.frequency.value = 4000; musicLp.gain.value = -4;
      musicBus.connect(musicLp).connect(master);

      master.gain.value = ducked ? 0 : 1;
      [...NAMES, 'music'].forEach(decode);
      return true;
    } catch (e) { ctx = null; return false; }
  }

  function ramp(param, to, time) {
    const now = ctx.currentTime;
    try {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(to, now + time);
    } catch (e) { param.value = to; }
  }
  function applyGain() {
    if (!ctx) return;
    ramp(master.gain, ducked ? 0 : 1, ducked ? 0.12 : 0.25);
    ramp(sfxBus.gain, sfxOn ? 1 : 0, 0.05);
  }

  // Когда можно начать звук: сдвиг вперёд вместо выбрасывания. -1 — реальная каша.
  function slot(name) {
    const now = ctx.currentTime;
    pops = pops.filter(t => now - t < 0.1);
    if (pops.length > 8) return -1;                      // больше 8 попов за 100 мс — уже каша
    const live = (voices[name] = (voices[name] || []).filter(t => t > now)).length;
    if (live >= (MAXV[name] || 4)) return -1;
    const t = Math.max(now, nextAt[name] || 0);
    if (t - now > 0.16) return -1;                       // сдвиг больше 160 мс — звук уже не к месту
    nextAt[name] = t + (GAP[name] || 0.01);
    pops.push(t);
    return t;
  }

  function playBuf(name, rate = 1, vol = 1, at = 0) {
    const b = buf[name];
    if (!b || !ctx) return;
    const t0 = at || ctx.currentTime;
    const dur = b.duration / rate;
    const peak = Math.max(0.0001, vol * (VOL[name] || 0.8));
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = b; s.playbackRate.value = rate;
    // mp3 после декода почти никогда не начинается и не кончается нулём — отсюда щелчки
    const a = Math.min(0.004, dur * 0.2), r = Math.min(0.025, dur * 0.3);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + a);
    g.gain.setValueAtTime(peak, t0 + Math.max(a, dur - r));
    g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    let out = g;
    if (WIDE[name] && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = [-0.32, 0.26, -0.14, 0.34][spin & 3];  // залп разъезжается по стерео
      g.connect(p); out = p;
    }
    s.connect(g); out.connect(sfxBus);
    s.start(t0); try { s.stop(t0 + dur + 0.03); } catch (e) {}
    s.onended = () => { try { s.disconnect(); g.disconnect(); out.disconnect(); } catch (e) {} };
    (voices[name] = voices[name] || []).push(t0 + dur);
  }

  // крик козы в музее: пила с дрожью через два «гласных» фильтра, без файла
  function scream(t0) {
    const o = ctx.createOscillator(), v = ctx.createOscillator(), vg = ctx.createGain(), g = ctx.createGain(), D = 0.95;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(300, t0); o.frequency.linearRampToValueAtTime(520, t0 + 0.12); o.frequency.linearRampToValueAtTime(360, t0 + D);
    v.frequency.value = 17; vg.gain.value = 38; v.connect(vg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.3, t0 + 0.05); g.gain.setValueAtTime(0.3, t0 + D - 0.25); g.gain.linearRampToValueAtTime(0.0001, t0 + D);
    for (const [f, q] of [[950, 5], [1500, 6]]) { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; o.connect(b).connect(g); }
    g.connect(sfxBus); o.start(t0); v.start(t0); o.stop(t0 + D); v.stop(t0 + D);
    o.onended = () => { try { g.disconnect(); vg.disconnect(); } catch (e) {} };
  }
  function glug(units, at) {                            // play('glug', сколько капель перелито)
    const n = Math.max(3, Math.min(4, units || 1) * 3);
    const t0 = (at || ctx.currentTime) + GLUG.start;
    for (let i = 0; i < n; i++) {
      const t = t0 + i * GLUG.step;
      const o = ctx.createOscillator(), g = ctx.createGain();
      const f = 320 + i * 48 + Math.random() * 40;
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 1.45, t + 0.055);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(GLUG.peak, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
      o.connect(g).connect(sfxBus);
      o.start(t); o.stop(t + 0.08);
      o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (e) {} };
    }
    (voices.glug = voices.glug || []).push(t0 + n * GLUG.step);
  }

  function hush(src, time) {                             // музыка уходит фейдом, а не обрубком
    if (!src) return;
    try {
      src.g.gain.cancelScheduledValues(ctx.currentTime);
      src.g.gain.setValueAtTime(src.g.gain.value, ctx.currentTime);
      src.g.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + time);
    } catch (e) {}
    clearTimeout(musicStopT);
    musicStopT = setTimeout(() => { try { src.s.stop(); src.s.disconnect(); src.g.disconnect(); } catch (e) {} }, time * 1000 + 60);
  }

  const api = {
    unlock() {
      if (!ensure()) return;
      if (ctx.state === 'suspended' && !ducked) ctx.resume?.();
      applyGain();
      if (musicOn) api.startMusic();
    },
    play(name, arg) {
      if (!sfxOn || ducked) return;
      if (!ctx && !ensure()) return;                     // первое касание больше не молчит
      try {
        const al = ALIAS[name];
        const key = al ? al[0] : (name === 'splat' ? 'splat' : name === 'praise' ? 'praise' + Math.max(1, Math.min(3, arg || 1)) : name);
        const t = slot(key);
        if (t < 0) return;
        spin++;
        const det = WIDE[key] ? 0.96 + ((spin * 0.37) % 1) * 0.08 : 1;   // ±4% по высоте, без рандома-каши
        if (al) playBuf(al[0], al[1] * det, al[2], t);
        else if (name === 'glug') glug(arg, t);
        else if (name === 'scream') scream(t);
        else if (name === 'splat') playBuf('splat', 2 ** (Math.round(Math.min(arg || 0, 24) / 24 * 7) / 12) * det, 1, t);
        else playBuf(key, det, 1, t);
      } catch (e) {}
    },
    setSfx(v) { sfxOn = v; applyGain(); },
    setMusic(v) { musicOn = v; if (v) api.startMusic(); else api.stopMusic(); },
    startMusic() {
      if (!ensure() || musicSrc || !buf.music) return;
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = buf.music; s.loop = true;
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.2);
      s.connect(g).connect(musicBus);
      s.start();
      musicSrc = { s, g };
      ramp(musicBus.gain, VOL.music, 0.3);
    },
    stopMusic() { hush(musicSrc, 0.5); musicSrc = null; },
    duck(v) {
      ducked = v;
      if (!ctx) return;
      applyGain();
      clearTimeout(suspendT);
      if (v) suspendT = setTimeout(() => { if (ducked) ctx.suspend?.(); }, 200);
      else if (ctx.state === 'suspended') ctx.resume?.();
    },
    // Отладочный снимок: проверять звук можно только кодом, слуха здесь нет.
    state() {
      return {
        ctx: ctx ? ctx.state : 'none',
        sfxOn, musicOn, ducked,
        master: master ? +master.gain.value.toFixed(3) : null,
        sfxGain: sfxBus ? +sfxBus.gain.value.toFixed(3) : null,
        musicGain: musicBus ? +musicBus.gain.value.toFixed(3) : null,
        musicPlaying: !!musicSrc,
        loaded: [...NAMES, 'music'].filter(n => buf[n]).length,
        voices: Object.keys(voices).reduce((o, k) => {
          const n = voices[k].filter(t => t > (ctx ? ctx.currentTime : 0)).length;
          if (n) o[k] = n;
          return o;
        }, {}),
      };
    },
  };
  return api;
})();
