'use strict';
// =====================================================================
// Мета «Галерея»: ожившие картины по 4 на страницу, интерьеры, доход до 8 часов;
// мем дня, недельный альбом, золотые и неоновые версии, ролик «Поделиться».
// Подключается до game.js; игра вызывает window.Meta(api) и пользуется возвращёнными хуками.
// Картины: js/memes_pack.js, js/specials_pack.js.
// =====================================================================
Object.assign(I18N.ru, {
  museum: 'Галерея', rewards: 'Награды', rFree: 'Бесплатно', rTomorrow: 'Завтра', rPhoto: 'Из фото', toMuseum: 'В галерею', share: 'Поделиться', memeDay: 'Мем дня', memeWeek: 'Неделя',
  hallDay: 'Мемы дня', collect: 'Собрать', perHour: '{n} ● в час', mFull: 'Касса полна!', mFillsIn: 'полна через {t}',
  mEmpty: 'Раскрась картину — и галерея начнёт приносить монеты', albumsT: 'Альбомы', notYet: 'Дойди до этого уровня',
  decor: 'Интерьер', decorText: 'Каждый новый интерьер: +10% дохода', choose: 'Выбрать',
  room_attic: 'Мансарда', room_greenhouse: 'Оранжерея', room_seaside: 'У моря', room_winter: 'Зимний дом',
  awayTitle: 'Пока тебя не было', awayText: 'Галерея заработала:',
  dayText: 'Только сегодня! Осталось {t}', dayDone: 'Мем уже в галерее! Новый через {t}', dayPlay: 'Раскрасить · +60 ●', dayMissed: 'Пропустишь — уйдёт',
  weekText: 'Собери 7 картин до конца недели и получи эксклюзив', weekLeft: 'Осталось {t}', weekDone: 'Эксклюзив получен!', weekPrize: 'Эксклюзив: {a}!',
  gold: 'Золотая версия!', neon: 'Неоновая версия!', goldHint: 'Пройди ещё раз без бустеров — станет неоновой',
  shareMake: 'Снимаю ролик…', shareSend: 'Отправить', shareSave: 'Скачать', shareFail: 'Не получилось сохранить файл здесь', close2: 'Закрыть',
  h: 'ч', m: 'мин', d: 'д', scream: 'ААААА!', popw: 'ПОП!',
});
Object.assign(I18N.en, {
  museum: 'Gallery', rewards: 'Rewards', rFree: 'Free', rTomorrow: 'Tomorrow', rPhoto: 'From photo', toMuseum: 'To gallery', share: 'Share', memeDay: 'Daily meme', memeWeek: 'Week',
  hallDay: 'Daily Memes', collect: 'Collect', perHour: '{n} ● per hour', mFull: 'Cash box is full!', mFillsIn: 'full in {t}',
  mEmpty: 'Paint a picture and the gallery will earn coins', albumsT: 'Albums', notYet: 'Reach this level first',
  decor: 'Interior', decorText: 'Each new interior: +10% income', choose: 'Select',
  room_attic: 'Attic', room_greenhouse: 'Greenhouse', room_seaside: 'Seaside', room_winter: 'Winter House',
  awayTitle: 'While you were away', awayText: 'The gallery earned:',
  dayText: 'Today only! {t} left', dayDone: 'Already in the gallery! New one in {t}', dayPlay: 'Paint · +60 ●', dayMissed: 'Miss it and it is gone',
  weekText: 'Paint all 7 before the week ends to get an exclusive', weekLeft: '{t} left', weekDone: 'Exclusive unlocked!', weekPrize: 'Exclusive: {a}!',
  gold: 'Golden version!', neon: 'Neon version!', goldHint: 'Win again without boosters to make it neon',
  shareMake: 'Recording…', shareSend: 'Send', shareSave: 'Download', shareFail: 'Could not save the file here', close2: 'Close',
  h: 'h', m: 'min', d: 'd', scream: 'AAAAAH!', popw: 'POP!',
});

window.Meta = api => {
  const { $, overlay, hideOverlay, sfx, persist, uiToast } = api;
  const HOUR = 3600e3, CAP_H = 8, DAY = 864e5;
  const PER_PAGE = 4;
  // интерьеры галереи: id файла фона, ключ в js/assets.js, цена
  const ROOMS = [['greenhouse', 'bg_t2', 0], ['attic', 'bg_t1', 300], ['seaside', 'bg_t3', 600], ['winter', 'bg_t4', 900]];
  const RARE_K = { gold: 2, neon: 3 };
  const SP = window.SPECIALS || { daily: [], weeks: [] };
  const coinHtml = s => s.replace(/●/g, '<img class="coin-i" src="assets/ui/icon_coin.png?v=2" alt="●">');

  // ---------- сохранение ----------
  function data() {
    const s = api.save, now = Date.now();
    if (!s.museum) s.museum = { bank: 0, t0: now, last: now, hung: {} };
    const m = s.museum;
    if (!m.rooms) {   // залы и пиксельный декор убраны — возвращаем потраченные монеты
      const HP = [0, 150, 250, 350, 500, 650, 800, 1000, 1200, 1500, 2000], DP = { plant: 60, lamp: 90, bench: 120, carpet: 160, statue: 250, fountain: 400 };
      for (const id in m.halls || {}) { const i = ALBUMS.findIndex(a => a.id === id); if (i > 0) s.coins += HP[i] ?? 2000; }
      for (const h in m.decor || {}) for (const id in m.decor[h]) s.coins += DP[id] || 0;
      delete m.halls; delete m.decor; m.rooms = { greenhouse: 1 }; m.room = 'greenhouse';
    }
    m.rooms.greenhouse = 1;
    if (!s.rare) s.rare = {};
    if (!s.special) s.special = {};
    return s;
  }
  const dayNo = () => Math.floor(Date.now() / DAY);
  const weekNo = () => Math.floor((dayNo() + 3) / 7);           // неделя с понедельника (1 января 1970 — четверг)
  const weekDay = () => (dayNo() + 3) % 7;
  const today = () => SP.daily[dayNo() % SP.daily.length];
  const theme = () => SP.weeks[weekNo() % SP.weeks.length];
  function week() {
    const s = data();
    if (!s.week || s.week.n !== weekNo()) s.week = { n: weekNo(), done: {} };
    return s.week;
  }
  function span(ms) {
    const m = Math.max(1, Math.ceil(ms / 60e3)), h = Math.floor(m / 60), d = Math.floor(h / 24);
    return d ? `${d} ${T('d')} ${h % 24} ${T('h')}` : h ? `${h} ${T('h')} ${m % 60} ${T('m')}` : `${m} ${T('m')}`;
  }
  const toMidnight = () => (dayNo() + 1) * DAY - Date.now();
  const toWeekEnd = () => (dayNo() + 7 - weekDay()) * DAY - Date.now();

  // ---------- альбомы и страницы ----------
  // Страница — до 4 картин одного альбома. Подарочные картины появляются, когда раскрашены.
  function albums() {
    const s = data(), out = [];
    ALBUMS.forEach((al, i) => {
      out.push({ id: al.id, name: al.name[LANG] || al.name.en, arts: LEVELS.filter(a => a.album === al.id) });
      if (i) return;
      const day = SP.daily.filter(a => s.special[a.id]);
      if (day.length) out.push({ id: 'day', name: T('hallDay'), arts: day });
      SP.weeks.forEach(w => { const arts = w.arts.concat(w.prize).filter(a => s.special[a.id]); if (arts.length) out.push({ id: 'week_' + w.id, name: w.name[LANG] || w.name.en, arts }); });
    });
    return out;
  }
  function makePages() {
    const out = [];
    albums().forEach(al => { const n = Math.ceil(al.arts.length / PER_PAGE); for (let k = 0; k < n; k++) out.push({ al, k, n, arts: al.arts.slice(k * PER_PAGE, (k + 1) * PER_PAGE) }); });
    return out;
  }
  const has = a => !!(data().done[a.id] || data().special[a.id]);
  // доход: база + полмонеты в час за картину (золотая ×2, неоновая ×3), +10% за каждый купленный интерьер
  function rate() {
    const s = data(), arts = LEVELS.concat(...SP.weeks.map(w => w.arts.concat(w.prize)), SP.daily).filter(has);
    if (!arts.length) return 0;
    return (5 + arts.reduce((n, a) => n + 0.5 * (RARE_K[s.rare[a.id]] || 1), 0)) * (1 + (Object.keys(s.museum.rooms).length - 1) * 0.1);
  }
  // касса: копится не дольше 8 часов с последнего сбора; перед любой сменой дохода — settle()
  function settle() {
    const m = data().museum, now = Date.now();
    if (now < m.last) { m.last = m.t0 = now; return; }          // часы перевели назад
    const to = Math.min(now, m.t0 + CAP_H * HOUR);
    if (to > m.last) m.bank += rate() * (to - m.last) / HOUR;
    m.last = now;
  }
  function cash() { settle(); return Math.floor(data().museum.bank); }
  function collect() {
    const n = cash(), m = data().museum;
    if (n < 1) return 0;
    data().coins += n; m.bank -= n; m.t0 = m.last = Date.now(); persist();
    return n;
  }

  // ---------- картинки ----------
  const pics = {};
  function pic(a) {
    if (pics[a.id]) return pics[a.id];
    const h = a.rows.length, w = Math.max(...a.rows.map(r => r.length)), n = Math.max(w, h);
    const c = document.createElement('canvas'); c.width = c.height = n;
    const x = c.getContext('2d'), ox = (n - w) >> 1, oy = (n - h) >> 1;
    x.fillStyle = '#fbf6ea'; x.fillRect(0, 0, n, n);
    a.rows.forEach((r, j) => [...r].forEach((ch, i) => { if (a.palette[ch]) { x.fillStyle = a.palette[ch]; x.fillRect(ox + i, oy + j, 1, 1); } }));
    return pics[a.id] = c;
  }
  const K = '#1a1236';

  // ---------- экран галереи ----------
  const el = document.createElement('div');
  el.id = 'museum'; el.className = 'screen hidden';
  api.stage.insertBefore(el, $('overlay'));
  const FR = {}; for (const [k, f] of [['wood', 'win_frame2'], ['gold', 'win_frame']]) { FR[k] = new Image(); FR[k].src = `assets/ui/${f}.png`; }
  const neonC = document.createElement('canvas'); neonC.width = neonC.height = 256;
  let cv = null, x = null, vw = 0, vh = 0, raf = 0, prev = 0, now = 0;
  let pages = [], page = 0, pos = 0, seen = -1, drag = null, box = { t: 0, b: 0 };
  let parts = [], floats = [], taps = {}, bubble = null, frames = [], hangT = {};

  function open(id) {
    pages = makePages();
    let i = id ? pages.findIndex(p => p.al.id === id || p.arts.some(a => a.id === id)) : -1;
    // без адреса — туда, где висит новая картина, иначе на прошлую страницу
    if (i < 0 && !id) i = pages.findIndex(p => p.arts.some(a => has(a) && !data().museum.hung[a.id]));
    page = i >= 0 ? i : Math.min(page, pages.length - 1); pos = page; seen = -1;
    build();
  }
  function go(d) {
    const n = Math.max(0, Math.min(pages.length - 1, page + d));
    if (n !== page) sfx('tap');
    page = n; bubble = null; head();
  }
  function build() {
    el.innerHTML = coinHtml(`<canvas id="uCv"></canvas>
      <div class="ghead"><button class="icon img" id="uBack" aria-label="${T('toMenu')}"><img src="assets/ui/icon_back.png" alt=""></button>
        <button class="uname" id="uName"></button><span class="coins">● <span id="uCoins"></span></span></div>
      <div class="gsub" id="uSub"></div><div class="uspace"></div>
      <div class="ufoot"><button class="icon" id="uPrev" aria-label="◀">◀</button><button class="btn play" id="uCollect"></button>
        <button class="btn pink small" id="uDecor">${T('decor')}</button><button class="icon" id="uNext" aria-label="▶">▶</button></div>`);
    cv = $('uCv'); x = cv.getContext('2d');
    parts = []; floats = []; bubble = null; taps = {}; hangT = {}; drag = null;
    api.bind('uBack', () => api.show('menu'));
    api.bind('uPrev', () => go(-1));
    api.bind('uNext', () => go(1));
    api.bind('uDecor', showRooms);
    api.bind('uName', showAlbums);
    api.bind('uCollect', () => {
      const got = collect();
      if (!got) return;
      sfx('coin'); refresh();
      for (let i = 0; i < Math.min(24, 6 + got); i++) parts.push({ x: vw / 2 + (Math.random() - 0.5) * 60, y: box.b, vx: (Math.random() - 0.5) * 260, vy: -260 - Math.random() * 300, t: 0, life: 1.1 });
      floats.push({ s: '+' + got, x: vw / 2, y: box.b - 20, t: 0, c: '#ffd23f', z: 34 });
    });
    cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, d: 0, p: pos }; try { cv.setPointerCapture(e.pointerId); } catch (q) {} });
    cv.addEventListener('pointermove', e => { if (!drag) return; drag.d = e.clientX - drag.x; if (Math.abs(drag.d) > 8) { drag.on = true; bubble = null; } });
    const up = e => {
      if (!drag) return;
      const q = drag; drag = null;
      if (!q.on) { if (e.type === 'pointerup') tap(e); return; }
      if (Math.abs(q.d) > cv.clientWidth * 0.12) go(q.d < 0 ? 1 : -1);
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    let wheelT = 0;
    cv.addEventListener('wheel', e => { e.preventDefault(); if (now - wheelT < 0.3) return; wheelT = now; go((e.deltaY || e.deltaX) > 0 ? 1 : -1); }, { passive: false });
    head(); refresh();
  }
  window.addEventListener('keydown', e => {
    if (el.classList.contains('hidden') || !$('overlay').classList.contains('hidden')) return;
    if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1);
  });
  function head() {
    const p = pages[page]; if (!p || !$('uName')) return;
    $('uName').innerHTML = `${p.al.name} <small>${p.al.arts.filter(has).length}/${p.al.arts.length} ▾</small>`;
    $('uPrev').disabled = page === 0; $('uNext').disabled = page === pages.length - 1;
  }
  function refresh() {
    if (!$('uCollect')) return;
    const n = cash(), r = rate(), m = data().museum, left = m.t0 + CAP_H * HOUR - Date.now();
    $('uCoins').textContent = data().coins;
    $('uSub').innerHTML = r ? coinHtml(`${T('perHour', { n: Math.round(r) })} · ${left > 0 ? T('mFillsIn', { t: span(left) }) : T('mFull')}`) : T('mEmpty');
    const b = $('uCollect');
    if (b.dataset.n !== String(n)) { b.dataset.n = n; b.innerHTML = coinHtml(`${T('collect')} ${n} ●`); b.disabled = n < 1; }
  }
  function showAlbums() {
    overlay(`<h2>${T('albumsT')}</h2><div class="ualb">${albums().map(al => `<button data-al="${al.id}"><b>${al.name}</b><span>${al.arts.filter(has).length}/${al.arts.length}</span></button>`).join('')}</div>
      <button class="btn" id="uClose">${T('close')}</button>`, 'narrow');
    $('card').querySelectorAll('[data-al]').forEach(b => b.onclick = () => { hideOverlay(); sfx('tap'); page = pages.findIndex(p => p.al.id === b.dataset.al); pos = page; head(); });
    api.bind('uClose', hideOverlay);
  }
  function showRooms() {
    const m = data().museum;
    overlay(`<h2>${T('decor')}</h2><p>${T('decorText')}</p><div class="urooms">${ROOMS.map(([id, , p]) =>
      `<div class="uroom ${m.room === id ? 'on' : ''}"><img src="assets/bg/bg_${id}_desktop.jpg?v=2" alt=""><b>${T('room_' + id)}</b>${m.room === id ? `<span class="tdone">✓</span>`
        : m.rooms[id] ? `<button class="btn blue small" data-set="${id}">${T('choose')}</button>` : `<button class="btn gold small" data-buy="${id}" ${data().coins < p ? 'disabled' : ''}>${p} ●</button>`}</div>`).join('')}</div>
      <button class="btn" id="uClose">${T('close')}</button>`, 'narrow');
    const set = id => { m.room = id; persist(); showRooms(); refresh(); };
    $('card').querySelectorAll('[data-set]').forEach(b => b.onclick = () => { sfx('tap'); set(b.dataset.set); });
    $('card').querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
      const [id, , p] = ROOMS.find(r => r[0] === b.dataset.buy);
      if (data().coins < p) return;
      settle(); data().coins -= p; m.rooms[id] = 1; sfx('coin'); set(id);
    });
    api.bind('uClose', hideOverlay);
  }

  // ---------- отрисовка ----------
  function layout() {
    const r = el.getBoundingClientRect(), sp = el.querySelector('.uspace').getBoundingClientRect(), k = el.clientHeight / (r.height || 1);
    const w = el.clientWidth, h = el.clientHeight, d = Math.min(window.devicePixelRatio || 1, 2);
    if (w !== vw || h !== vh || cv.width !== Math.round(w * d)) { vw = w; vh = h; cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    x.setTransform(d, 0, 0, d, 0, 0);
    box = { t: (sp.top - r.top) * k, b: (sp.bottom - r.top) * k };
  }
  // места картин на странице: портрет 2×2, широкий экран — четыре в ряд
  function places(n) {
    const H = box.b - box.t, row = vw > H * 1.7, cols = row ? 4 : 2, rows = row ? 1 : 2;
    const cw = Math.min(vw * (row ? 0.96 : 0.94) / cols, H * (row ? 0.8 : 0.62)), ch = (H - 26) / rows, f = Math.min(cw * 0.88, ch * 0.66);
    const step = Math.min(ch, f * 1.62), y0 = box.t + (H - 26) / 2 - step * (rows - 1) / 2;
    return Array.from({ length: n }, (_, i) => {
      const line = Math.floor(i / cols), inLine = Math.min(cols, n - line * cols);
      return { f, x: vw / 2 + (i % cols - (inLine - 1) / 2) * cw, y: y0 + line * step + f * 0.02 };
    });
  }
  function eyesOf(a, X, Y, c, lx, ly, blink) {
    if (!a.eyes) return;
    for (const [ex, ey, w, h, x0, x1, y0, y1] of a.eyes.list) {
      x.fillStyle = a.eyes.fill; x.fillRect(X + ex * c - 0.3, Y + ey * c - 0.3, w * c + 0.6, h * c + 0.6);
      const qx = x0 + (x1 - x0) * (lx + 1) / 2, qy = y0 + (y1 - y0) * (ly + 1) / 2, ph = h * c * (1 - blink * 0.9);
      x.fillStyle = a.eyes.pupil; x.fillRect(X + qx * c, Y + (qy + h / 2) * c - ph / 2, w * c, ph);
    }
  }
  function neonFrame() {
    const q = neonC.getContext('2d'), im = FR.gold;
    if (!im.complete || !im.naturalWidth) return im;
    q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, 256, 256); q.drawImage(im, 0, 0, 256, 256);
    const g = q.createLinearGradient(0, 0, 256, 256), h = now * 70;
    [0, 0.33, 0.66, 1].forEach((p, i) => g.addColorStop(p, `hsl(${(h + i * 110) % 360},100%,60%)`));
    q.globalCompositeOperation = 'hue'; q.fillStyle = g; q.fillRect(0, 0, 256, 256);
    q.globalCompositeOperation = 'destination-in'; q.drawImage(im, 0, 0, 256, 256);
    return neonC;
  }
  function drawFrame(q) {
    const { a, f } = q, i = q.i, rare = data().rare[a.id], hang = hangT[a.id], got = has(a) && !(hang > now);
    const age = hang !== undefined ? now - hang : 9, tp = taps[a.id] !== undefined ? now - taps[a.id] : 9;
    if (age >= 0 && age < 0.06 && hang) { sfx('done'); hangT[a.id] = now - 0.07; for (let k = 0; k < 14; k++) parts.push({ c: Object.values(a.palette)[k % Object.keys(a.palette).length], x: q.x, y: q.y, vx: (Math.random() - 0.5) * f * 3, vy: -Math.random() * f * 2, t: 0, life: 1 }); }
    let rot = Math.sin(now * 0.8 + i * 1.7) * 0.007, sc = 1, dx = 0;
    if (age >= 0 && age < 1.6) { rot += Math.sin(age * 9) * Math.exp(-age * 2.6) * 0.12; sc += Math.exp(-age * 7) * 0.25; }
    if (tp < 1.4) {
      const e = Math.exp(-tp * 3);
      if (a.id === 'm_goat') dx = Math.sin(tp * 90) * 5 * e; else if (a.id === 'm_popcat') sc += e * 0.2 * Math.abs(Math.sin(tp * 14)); else rot += e * 0.1 * Math.sin(tp * 11);
    }
    if (a.id === 'm_vibe' && got) rot += Math.sin(now * 5) * 0.025;
    // тёплое пятно света на стене
    const L = x.createRadialGradient(q.x, q.y - f * 0.15, f * 0.2, q.x, q.y, f * 0.95);
    L.addColorStop(0, `rgba(255,226,160,${got ? 0.42 : 0.14})`); L.addColorStop(1, 'rgba(255,226,160,0)');
    x.fillStyle = L; x.fillRect(q.x - f, q.y - f, f * 2, f * 2);
    // картина висит на гвозде и качается вокруг него
    const nail = f * 0.66;
    x.save(); x.translate(q.x + dx, q.y - nail); x.rotate(rot); x.lineCap = 'round'; x.lineJoin = 'round';
    for (const [c, w] of [[K, f * 0.026], ['#e8c98a', f * 0.012]]) { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.moveTo(-f * 0.28, nail - f * 0.47); x.lineTo(0, 0); x.lineTo(f * 0.28, nail - f * 0.47); x.stroke(); }
    x.fillStyle = K; x.beginPath(); x.arc(0, 0, f * 0.032, 0, 7); x.fill(); x.fillStyle = '#ffd76a'; x.beginPath(); x.arc(0, 0, f * 0.021, 0, 7); x.fill();
    x.translate(0, nail); x.scale(sc, sc);
    x.save(); x.shadowColor = rare === 'neon' && got ? `hsl(${now * 70 % 360},100%,60%)` : 'rgba(12,4,24,.6)'; x.shadowBlur = f * (rare === 'neon' && got ? 0.16 : 0.09); x.shadowOffsetY = rare === 'neon' && got ? 0 : f * 0.05;
    x.fillStyle = '#5a3216'; x.fillRect(-f * 0.46, -f * 0.46, f * 0.92, f * 0.92); x.restore();
    const inn = f * (rare && got ? 0.77 : 0.8), im = pic(a);
    x.fillStyle = '#efe4cd'; x.fillRect(-inn / 2, -inn / 2, inn, inn);
    x.save(); x.beginPath(); x.rect(-inn / 2, -inn / 2, inn, inn); x.clip(); x.imageSmoothingEnabled = false;
    if (!got) { x.globalAlpha = 0.17; x.drawImage(im, -inn / 2, -inn / 2, inn, inn); x.globalAlpha = 1; }   // ещё не раскрашена — бледный набросок
    else {
      const S = inn * 1.04, bob = Math.sin(now * 1.8 + i * 1.3) * inn * 0.012, c = S / im.width, bl = (now + i * 0.77) % 3.7, blink = bl < 0.15 ? Math.sin(bl / 0.15 * Math.PI) : 0;
      x.drawImage(im, -S / 2, -S / 2 + bob, S, S);
      eyesOf(a, -S / 2, -S / 2 + bob, c, tp < 1.2 ? 0 : Math.sin(now * 0.6 + i), tp < 1.2 ? 0 : 0.5, blink);
      if (a.id === 'm_hamster') for (let k = 0; k < 2; k++) {                                      // хомяк плачет
        const t = (now * 0.8 + k * 0.5) % 1;
        x.fillStyle = '#8fe4ff'; x.globalAlpha = 1 - t * 0.5; x.fillRect((k ? 17.5 : 5.5) * c - S / 2, -S / 2 + (15 + t * 9) * c, c * 1.4, c * 2); x.globalAlpha = 1;
      }
      if (a.id === 'm_fine') { x.fillStyle = `rgba(255,120,20,${0.14 + 0.12 * Math.sin(now * 11)})`; x.fillRect(-inn / 2, -inn / 2, inn, inn); }
      if (a.id === 'm_brain') { x.fillStyle = `rgba(255,150,220,${0.16 + 0.16 * Math.sin(now * 3)})`; x.fillRect(-inn / 2, -inn / 2, inn, inn * 0.5); }
      if (rare) {
        const p = ((now * 0.3 + i * 0.13) % 1) * 3 - 1, g = x.createLinearGradient(inn * (p - 0.5), 0, inn * (p - 0.2), inn * 0.3);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.fillRect(-inn / 2, -inn / 2, inn, inn);
      }
      const sh = x.createLinearGradient(0, -inn / 2, 0, -inn / 2 + inn * 0.12); sh.addColorStop(0, 'rgba(20,8,30,.35)'); sh.addColorStop(1, 'rgba(20,8,30,0)');
      x.fillStyle = sh; x.fillRect(-inn / 2, -inn / 2, inn, inn * 0.12);                          // тень рамы на холсте
    }
    x.restore();
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    const fr = !got ? FR.wood : rare === 'neon' ? neonFrame() : rare === 'gold' ? FR.gold : FR.wood;
    if (fr === neonC || (fr.complete && fr.naturalWidth)) x.drawImage(fr, -f / 2, -f / 2, f, f);
    if (got) {                                                   // зелёная кнопка «переиграть»
      const X = f * 0.4, Y = f * 0.4, r = Math.max(13, f * 0.095);
      x.fillStyle = K; x.beginPath(); x.arc(X, Y + 1.5, r + 2.5, 0, 7); x.fill(); x.fillStyle = '#2fc46c'; x.beginPath(); x.arc(X, Y, r, 0, 7); x.fill();
      x.strokeStyle = '#fff'; x.lineWidth = r * 0.24; x.beginPath(); x.arc(X, Y, r * 0.48, -0.6, 4.3); x.stroke();
      x.fillStyle = '#fff'; x.beginPath(); x.moveTo(X + r * 0.75, Y - r * 0.55); x.lineTo(X + r * 0.6, Y + r * 0.12); x.lineTo(X + r * 0.08, Y - r * 0.3); x.fill();
    }
    x.restore();
    // табличка с названием
    const li = LEVELS.indexOf(a), s = got ? artName(a) : T('level', { n: li + 1 }), ph = Math.max(20, f * 0.135);
    let z = ph * 0.58; x.font = `800 ${z}px Rubik, sans-serif`;
    const mw = f * 1.0; let tw = x.measureText(s).width; if (tw > mw - ph) { z *= (mw - ph) / tw; tw = mw - ph; }
    const pw = tw + ph, py = q.y + f * 0.585;
    x.fillStyle = K; round(x, q.x - pw / 2 - 2, py - 2, pw + 4, ph + 5, ph * 0.32); x.fill();
    const pg = x.createLinearGradient(0, py, 0, py + ph); if (got) { pg.addColorStop(0, '#ffe9a8'); pg.addColorStop(1, '#e0a63c'); } else { pg.addColorStop(0, '#8d82b8'); pg.addColorStop(1, '#665b92'); }
    x.fillStyle = pg; round(x, q.x - pw / 2, py, pw, ph, ph * 0.26); x.fill();
    x.fillStyle = got ? '#4a2408' : '#fff'; x.font = `800 ${z}px Rubik, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s, q.x, py + ph * 0.54);
  }
  function draw(dt) {
    layout();
    const target = drag && drag.on ? Math.max(-0.25, Math.min(pages.length - 0.75, drag.p - drag.d / vw)) : page;
    if (Math.abs(target - pos) > 1.5) pos = target + Math.sign(pos - target);
    pos += (target - pos) * (1 - Math.exp(-dt * (drag && drag.on ? 40 : 11)));
    if (!drag && Math.abs(page - pos) < 0.02) {
      pos = page;
      if (seen !== page) {                                       // страница открылась: новые картины вешаются по одной
        seen = page; let k = 0; const m = data().museum;
        pages[page].arts.forEach(a => { if (has(a) && !m.hung[a.id]) { m.hung[a.id] = 1; hangT[a.id] = now + 0.25 + k++ * 0.35; } });
        if (k) persist();
      }
    } else seen = -1;
    // комната: рисованный фон во весь экран, чуть отстаёт от картин при листании
    const land = vw > vh * 1.1, key = (ROOMS.find(r => r[0] === data().museum.room) || ROOMS[0])[1], bg = api.ART.img(key + (land ? '_wide' : '')) || api.ART.img(key);
    x.fillStyle = '#2a2050'; x.fillRect(0, 0, vw, vh);
    if (bg) { const s = Math.max(vw * 1.06 / bg.width, vh / bg.height), w = bg.width * s, h = bg.height * s, sh = Math.sin(pos * 0.9) * Math.min(vw * 0.03, (w - vw) / 2); x.imageSmoothingEnabled = true; x.drawImage(bg, (vw - w) / 2 - sh, (vh - h) / 2, w, h); }
    for (const [y0, y1] of [[0, box.t + 20], [vh, box.b - 24]]) { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, 'rgba(16,8,36,.82)'); g.addColorStop(1, 'rgba(16,8,36,0)'); x.fillStyle = g; x.fillRect(0, Math.min(y0, y1), vw, Math.abs(y1 - y0)); }
    for (let k = 0; k < 14; k++) {                                // пылинки в свете
      const u = (k * 0.618 + now * 0.008 * (1 + k % 3)) % 1, v = (k * 0.37 + Math.sin(now * 0.2 + k) * 0.04 + 1) % 1;
      x.fillStyle = `rgba(255,240,200,${0.12 + 0.12 * Math.sin(now + k * 2)})`; x.beginPath(); x.arc(u * vw, box.t + v * (box.b - box.t), 1.5 + k % 3, 0, 7); x.fill();
    }
    frames = [];
    for (let p = Math.floor(pos); p <= Math.ceil(pos); p++) {
      const pg = pages[p]; if (!pg) continue;
      places(pg.arts.length).forEach((q, i) => { q.a = pg.arts[i]; q.i = i + p * PER_PAGE; q.x += (p - pos) * vw; frames.push(q); });
    }
    frames.forEach(drawFrame);
    const cur = pages[page];
    for (let k = 0; k < cur.n; k++) { const on = k === cur.k, X = vw / 2 + (k - (cur.n - 1) / 2) * 20, Y = box.b - 10; x.fillStyle = K; x.beginPath(); x.arc(X, Y, on ? 7.5 : 6, 0, 7); x.fill(); x.fillStyle = on ? '#ffd23f' : 'rgba(255,255,255,.55)'; x.beginPath(); x.arc(X, Y, on ? 5.5 : 4, 0, 7); x.fill(); }
    const coin = api.ART.img('coin');
    parts = parts.filter(p => (p.t += dt) < p.life);
    for (const p of parts) {
      p.vy += 700 * dt; p.x += p.vx * dt; p.y += p.vy * dt; x.globalAlpha = Math.min(1, (p.life - p.t) * 3);
      if (p.c) { x.fillStyle = p.c; x.beginPath(); x.arc(p.x, p.y, 5, 0, 7); x.fill(); } else if (coin) x.drawImage(coin, p.x - 11, p.y - 11, 22, 22);
    }
    x.globalAlpha = 1;
    floats = floats.filter(p => (p.t += dt) < 1.2);
    for (const p of floats) label(p.s, p.x, p.y - p.t * 50, p.z, p.c, Math.min(1, (1.2 - p.t) * 3));
    if (bubble) {
      const t = now - bubble.t;
      if (t > 2.6) bubble = null;
      else {
        const k = Math.min(1, t * 7), fs = Math.max(13, Math.min(18, vw * 0.042));
        x.font = `800 ${fs}px Rubik, sans-serif`;
        const L = wrap(x, bubble.s, vw * 0.6), w = Math.max(...L.map(l => x.measureText(l).width)) + 26, h = L.length * fs * 1.25 + 16;
        const X = Math.max(w / 2 + 6, Math.min(vw - w / 2 - 6, bubble.x)), Y = Math.max(h + 8, bubble.y);
        x.save(); x.translate(X, Y); x.scale(k, k);
        x.fillStyle = K; round(x, -w / 2 - 3, -h - 3, w + 6, h + 6, 13); x.fill();
        x.fillStyle = '#fff'; round(x, -w / 2, -h, w, h, 10); x.fill();
        x.fillStyle = K; x.textAlign = 'center'; x.textBaseline = 'middle';
        L.forEach((l, i) => x.fillText(l, 0, -h + 8 + fs * 1.25 * (i + 0.5)));
        x.restore();
      }
    }
  }
  function label(s, X, Y, z, c, al = 1) {
    x.globalAlpha = al; x.font = `900 ${z}px Rubik, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    x.lineWidth = z * 0.28; x.strokeStyle = K; x.strokeText(s, X, Y); x.fillStyle = c; x.fillText(s, X, Y); x.globalAlpha = 1;
  }
  function round(q, X, Y, w, h, r) { q.beginPath(); q.moveTo(X + r, Y); q.arcTo(X + w, Y, X + w, Y + h, r); q.arcTo(X + w, Y + h, X, Y + h, r); q.arcTo(X, Y + h, X, Y, r); q.arcTo(X, Y, X + w, Y, r); q.closePath(); }
  function wrap(q, s, w) {
    const out = []; let cur = '';
    for (const p of s.split(' ')) { const t = cur ? cur + ' ' + p : p; if (cur && q.measureText(t).width > w) { out.push(cur); cur = p; } else cur = t; }
    out.push(cur); return out;
  }
  function tap(e) {
    const r = cv.getBoundingClientRect(), X = (e.clientX - r.left) * vw / r.width, Y = (e.clientY - r.top) * vh / r.height;
    const q = frames.find(f => Math.abs(X - f.x) < f.f / 2 && Y > f.y - f.f / 2 && Y < f.y + f.f * 0.75);
    if (!q) return;
    const a = q.a;
    if (has(a) && Math.hypot(X - q.x - q.f * 0.4, Y - q.y - q.f * 0.4) < Math.max(22, q.f * 0.13)) {
      sfx('tap'); const i = LEVELS.indexOf(a);
      if (i >= 0) api.playLevel(i, true); else play(a, SP.daily.includes(a) ? 'day' : 'week');
      return;
    }
    taps[a.id] = now;
    if (!has(a)) { sfx('tap'); const i = LEVELS.indexOf(a); if (i >= 0 && i <= data().level) api.playLevel(i); else bubble = { s: T('notYet'), x: q.x, y: q.y - q.f * 0.3, t: now }; return; }
    const s = a.id === 'm_goat' ? T('scream') : a.id === 'm_popcat' ? T('popw') : a.cap ? (a.cap[LANG] || a.cap.en) : artName(a);
    bubble = { s, x: q.x, y: q.y - q.f * 0.36, t: now };
    sfx(a.id === 'm_goat' ? 'scream' : a.id === 'm_popcat' ? 'poof' : 'praise', 1);
  }
  let tick = 0;
  function loop(t) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (t - prev) / 1000 || 0); prev = t; now += dt;
    if (document.hidden || !cv || !cv.isConnected) return;
    draw(dt);
    if ((tick += dt) > 1) { tick = 0; refresh(); }
  }

  // ---------- мем дня и неделя ----------
  const P = lvl => ({ diff: lvl, hard: false, boss: false, lock: false, hidden: false, slots: 4, ice: 0, tutorial: false, intro: null });
  function play(a, kind, shift = 0) {
    hideOverlay();
    api.startLevel(a, P(kind === 'day' ? 3 : 2.5), { special: kind, title: kind === 'day' ? T('memeDay') : (theme().name[LANG] || theme().name.en), seed: 101 + dayNo() + shift });
  }
  function showDay() {
    const a = today(), done = data().dayDone === dayNo();
    overlay(`<h2 class="ribbon violet">${T('memeDay')}</h2><canvas id="dTh" class="thumb big"></canvas>
      <div class="artname">${artName(a)}</div><p>${T(done ? 'dayDone' : 'dayText', { t: span(toMidnight()) })}${done ? '' : '<br>' + T('dayMissed')}</p>
      ${done ? `<button class="btn blue" id="dMus">${T('toMuseum')}</button>` : `<button class="btn play" id="dGo">${T('dayPlay')}</button>`}<button class="btn ghost small" id="dNo">${T('close')}</button>`, 'narrow');
    api.drawThumb($('dTh'), a, done);
    api.bind('dGo', () => play(a, 'day')); api.bind('dNo', hideOverlay);
    api.bind('dMus', () => { hideOverlay(); api.show('museum', 'day'); });
  }
  function showWeek() {
    const w = theme(), W = week(), wd = weekDay(), all = w.arts.every(a => W.done[a.id]);
    overlay(`<h2 class="ribbon violet">${w.name[LANG] || w.name.en}</h2><p>${all ? T('weekDone') : T('weekText')}<br>${T('weekLeft', { t: span(toWeekEnd()) })}</p>
      <div class="uweek">${w.arts.map((a, i) => `<button class="uday ${W.done[a.id] ? 'ok' : i > wd ? 'no' : ''}" data-i="${i}" ${i > wd ? 'disabled' : ''}><canvas data-w="${i}"></canvas><b>${W.done[a.id] ? '✓' : i > wd ? '+' + (i - wd) + ' ' + T('d') : '▶'}</b></button>`).join('')}
        <div class="uday prize ${all ? 'ok' : 'no'}"><canvas data-w="7"></canvas><b>★</b></div></div>
      <button class="btn ghost small" id="wNo">${T('close')}</button>`, 'narrow');
    $('card').querySelectorAll('canvas[data-w]').forEach(c => { const i = +c.dataset.w; api.drawThumb(c, i === 7 ? w.prize : w.arts[i], i === 7 ? true : !!W.done[w.arts[i].id]); });
    $('card').querySelectorAll('.uday[data-i]').forEach(b => b.onclick = () => play(w.arts[+b.dataset.i], 'week'));
    api.bind('wNo', hideOverlay);
  }

  // ---------- победа: редкие версии, подарочные картины ----------
  // Вызывается до записи победы. Возвращает прибавку к награде и строку для окна победы.
  function onWin(G) {
    const o = G.opts, a = G.art, s = data();
    if (o.custom) return { bonus: 0, line: '' };
    settle();
    let bonus = 0, line = '';
    if (G.used === 0) {
      const was = s.rare[a.id];
      if (!was) { s.rare[a.id] = 'gold'; line = `<small class="rare gold">★ ${T('gold')}</small><small class="memecap">${T('goldHint')}</small>`; }
      else if (was === 'gold') { s.rare[a.id] = 'neon'; line = `<small class="rare neon">★ ${T('neon')}</small>`; }
    }
    if (o.special) {
      s.special[a.id] = s.special[a.id] || Date.now();
      if (o.special === 'day' && today().id === a.id && s.dayDone !== dayNo()) { s.dayDone = dayNo(); bonus += 60; }
      const w = theme(), W = week();
      if (o.special === 'week' && w.arts.some(q => q.id === a.id) && !W.done[a.id]) {
        W.done[a.id] = 1; bonus += 30;
        if (w.arts.every(q => W.done[q.id])) { s.special[w.prize.id] = s.special[w.prize.id] || Date.now(); bonus += 200; line = `<small class="rare neon">★ ${T('weekPrize', { a: artName(w.prize) })}</small>`; }
      }
    }
    return { bonus, line };
  }
  const hallOf = G => G.art.id;       // галерея откроется на странице с этой картиной

  // ---------- ролик «Поделиться» ----------
  // Картина закрашивается в том же порядке, что у игрока, потом пружинит с подписью-шуткой.
  function drawClip(q, a, order, t) {
    const w = 720, h = 900, n = Math.max(a.rows.length, a.rows[0].length), c = Math.floor(560 / n), S = c * n, X = (w - S) / 2, Y = 170;
    const g = q.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5b3fc0'); g.addColorStop(1, '#241a55'); q.fillStyle = g; q.fillRect(0, 0, w, h);
    q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round';
    const txt = (s, y, z, col, mw) => { q.font = `900 ${z}px Rubik, sans-serif`; wrap(q, s, mw || 650).forEach((l, i) => { q.lineWidth = z * 0.26; q.strokeStyle = K; q.strokeText(l, w / 2, y + i * z * 1.15); q.fillStyle = col; q.fillText(l, w / 2, y + i * z * 1.15); }); };
    const p = Math.min(1, t / 3.8), e = Math.max(0, t - 3.9), k = e > 0 ? Math.sin(e * 13) * Math.exp(-e * 3) * 0.08 : 0;
    q.save(); q.translate(w / 2, Y + S); q.scale(1 + k, 1 - k); q.translate(-w / 2, -Y - S);
    q.fillStyle = K; q.fillRect(X - 26, Y - 26, S + 52, S + 52); q.fillStyle = '#c98546'; q.fillRect(X - 21, Y - 21, S + 42, S + 42); q.fillStyle = K; q.fillRect(X - 5, Y - 5, S + 10, S + 10);
    q.fillStyle = '#f7f1e3'; q.fillRect(X, Y, S, S);
    a.rows.forEach((r, j) => [...r].forEach((ch, i) => { if (!a.palette[ch]) return; q.globalAlpha = 0.22; q.fillStyle = a.palette[ch]; q.fillRect(X + i * c, Y + j * c, c, c); }));
    q.globalAlpha = 1;
    const m = Math.floor(order.length * (p * p * (3 - 2 * p)));
    for (let i = 0; i < m; i++) { const [r, cc] = order[i], f = Math.max(0, 1 - (m - i) / 14) * (p < 1 ? 1 : 0), z = c * (1 + f * 0.7); q.fillStyle = a.palette[a.rows[r][cc]]; q.fillRect(X + cc * c + (c - z) / 2, Y + r * c + (c - z) / 2, z + 0.3, z + 0.3); if (f) { q.fillStyle = `rgba(255,255,255,${f * 0.6})`; q.fillRect(X + cc * c, Y + r * c, c, c); } }
    q.restore();
    txt(artName(a), 80, 46, '#ffd23f');
    if (e > 0) { q.globalAlpha = Math.min(1, e * 4); txt(a.cap ? (a.cap[LANG] || a.cap.en) : T('title1') + ' ' + T('title2'), 795, 34, '#ffffff'); q.globalAlpha = 1; }
    if (a.cap) txt(T('title1') + ' ' + T('title2'), 878, 22, '#b9a8ff');
  }
  async function share(a, order) {
    if (!order.length) a.rows.forEach((r, j) => [...r].forEach((ch, i) => { if (a.palette[ch]) order.push([j, i]); }));
    const lay = document.createElement('div'); lay.className = 'ushare';
    lay.innerHTML = `<canvas width="720" height="900"></canvas><p>${T('shareMake')}</p><div class="row"></div>`;
    api.stage.appendChild(lay);
    const c = lay.querySelector('canvas'), q = c.getContext('2d'), row = lay.querySelector('.row'), DUR = 6;
    let alive = true, url = null;
    const btn = (s, cls, f) => { const b = document.createElement('button'); b.className = 'btn small ' + cls; b.textContent = s; b.onclick = f; row.appendChild(b); return b; };
    const close = () => { alive = false; if (url) URL.revokeObjectURL(url); lay.remove(); };
    btn(T('close2'), 'ghost', close);
    let rec = null, type = '', chunks = [];
    try {
      type = window.MediaRecorder && c.captureStream ? ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '' : '';
      if (type) { drawClip(q, a, order, 0); rec = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 4e6 }); rec.ondataavailable = e => e.data.size && chunks.push(e.data); rec.start(); }
    } catch (e) { rec = null; }
    await new Promise(res => { const t0 = performance.now(); const step = n => { if (!alive) return res(); const t = Math.max(0, n - t0) / 1000; drawClip(q, a, order, t); t < DUR ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); });
    let blob = null;
    if (rec) { try { await new Promise(res => { rec.onstop = res; rec.stop(); }); blob = new Blob(chunks, { type: type.split(';')[0] }); } catch (e) {} }
    if (!alive) return;
    if (!blob || !blob.size) { blob = await new Promise(res => c.toBlob(res, 'image/png')); type = 'image/png'; }   // без записи видео — картинка
    const file = new File([blob], `paint-drops-${a.id}.${type.includes('mp4') ? 'mp4' : type.includes('webm') ? 'webm' : 'png'}`, { type: blob.type });
    url = URL.createObjectURL(blob);
    if (blob.type.startsWith('video')) { const v = document.createElement('video'); Object.assign(v, { src: url, loop: true, muted: true, autoplay: true, playsInline: true }); c.replaceWith(v); }
    lay.querySelector('p').textContent = a.cap ? (a.cap[LANG] || a.cap.en) : artName(a);
    row.innerHTML = '';
    let can = false; try { can = !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch (e) {}
    if (can) btn(T('shareSend'), 'play', () => navigator.share({ files: [file], title: artName(a) }).catch(e => { if (e.name !== 'AbortError') uiToast(T('shareFail')); }));
    btn(T('shareSave'), 'blue', () => { try { const l = document.createElement('a'); l.href = url; l.download = file.name; l.click(); } catch (e) { uiToast(T('shareFail')); } });
    btn(T('close2'), 'ghost', close);
    lay.dataset.ready = blob.type + ' ' + blob.size;
    api.SDK.event('share', { art: a.id });
  }

  // ---------- сведения для окна «Награды» ----------
  const dayReady = () => (data().dayDone === dayNo() ? 0 : 1);
  const weekLeft = () => { const W = week(); return theme().arts.filter((a, i) => i <= weekDay() && !W.done[a.id]).length; };
  const dayInfo = () => ({ art: today(), ready: dayReady(), left: span(toMidnight()) });
  const weekInfo = () => ({ art: theme().prize, left: weekLeft(), done: Object.keys(week().done).length });
  function onShow(name, hall) {
    el.classList.toggle('hidden', name !== 'museum');
    cancelAnimationFrame(raf);
    if (name !== 'museum') { el.innerHTML = ''; cv = null; return; }
    const away = Date.now() - data().museum.last > HOUR;
    open(hall);
    prev = performance.now(); raf = requestAnimationFrame(loop);
    const n = cash();
    if (away && n > 0) {
      overlay(`<h2 class="ribbon violet">${T('awayTitle')}</h2><p>${T('awayText')}</p><div class="reward">+${n} ●</div><button class="btn play" id="aOk">${T('collect')}</button>`, 'narrow');
      api.bind('aOk', () => { hideOverlay(); $('uCollect').click(); });
    }
  }
  // сброс прогресса: картины снимаются со стен, залы, декор и подарочные картины остаются
  function reset() { settle(); data().museum.hung = {}; data().rare = {}; }
  return { reset, play, onWin, onShow, dayReady, weekLeft, dayInfo, weekInfo, share, hallOf, showDay, showWeek, rate, cash, albums, rareOf: a => data().rare[a.id] || '' };
};
