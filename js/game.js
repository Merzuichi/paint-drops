'use strict';
(() => {
// =====================================================================
// «Капли Красок»: сортируешь капли краски по банкам, одноцветную банку
// отправляешь на мольберт — капли едут вокруг холста и раскрашивают клетки
// своего цвета. Вернулась с краской — садится в лунку палитры. Лунок нет — проигрыш.
// =====================================================================
// Логическое поле: портрет 720×1280 или ландшафт 1280×720 (выбирается по пропорциям окна).
let W = 720, H = 1280, LAND = false;
const SPEED = 380, SPACING = 76, CAP = 4, BELT_CAP = 8, DROP_R = 24;
const RAIL_R = 28;          // радиус скругления лунки мольберта
// рама (assets/ui/easel_frame.png после tools/trim_frame.py — 240 px, планка 0..40):
// 2..5 обводка, 6..16 дерево, 17..26 выемка, 27..35 дерево, 36..40 обводка, дальше холст
const FRAME_S = 56, FRAME_D = 146.1, FRAME_K = 107 / 41;   // угол 9-slice крупнее, чтобы внутренние скругления рамы целиком попадали в угловой кусок
const FRAME_OUT = Math.round(21.5 * FRAME_K);      // от края рамы до середины выемки
const FRAME_PAD = 107 - FRAME_OUT;             // от середины выемки до края холста
const RAIL_W = Math.round(5 * FRAME_K);            // половина ширины выемки
const BELT_DROP = 0.8;                             // капли на мольберте (было 1.05 — крупноваты рядом с холстом)
const LID_OPEN = 0.32;      // сколько открывается крышка перед первой каплей
const DROP_GAP = 0.20;      // пауза между каплями одной банки (точно соответствует SPACING/SPEED)
const JAR_GAP = 0.18;       // пауза между банками (этапом по баночке)
const STEP = 52, TUBE_H = 240, JAR_DROP = 0.95;
// Раскладка. Портрет: всё в одной колонке. Ландшафт: мольберт слева, палитра/банки/бустеры справа
// (та же вертикальная стопка, что в портрете, сдвинутая вверх — привычный порядок сохраняется).
let TUBE_Y = 842, SLOT_Y = 714, COLX = 360, COLW = 680, BOARD_X = 360, BOARD_Y = 386, HINT_Y = 1254, TAKE_Y = 1232;
const FONT = "'Rubik', 'Segoe UI', Roboto, Arial, sans-serif";
const INK = '#1a1236', PAPER = '#f7f1e3', CANVAS = '#e4d9c2', RAW = '#d2c8b4';
const BOOSTERS = [
  { key: 'slot', x: 200, y: 1150, c: ['#6fd3ff', '#2a8fe0'] },
  { key: 'undo', x: 360, y: 1150, c: ['#ffe066', '#ffb11f'] },
  { key: 'bomb', x: 520, y: 1150, c: ['#ff8aa8', '#e0365f'] },
];
const B_NAME = { slot: 'bSlot', undo: 'bUndo', bomb: 'bBomb' };
// Размер поля под пропорции окна — без полос при любом экране.
// Базовая сетка: портрет 720×1280, ландшафт 1280×720. Если окно шире базы — поле расширяется,
// если выше — поле вытягивается по высоте; игровая часть остаётся по центру, фон заполняет остальное.
function fieldSize(land, asp) {
  if (land) return 720 * asp >= 1280
    ? { w: Math.round(Math.min(2400, 720 * asp)), h: 720 }
    : { w: 1280, h: Math.round(Math.min(1100, 1280 / asp)) };
  return 1280 * asp >= 720
    ? { w: Math.round(Math.min(1560, 1280 * asp)), h: 1280 }
    : { w: 720, h: Math.round(Math.min(1800, 720 / asp)) };
}
function applyLayout(land, aspect = 16 / 9) {
  LAND = land;
  const f = fieldSize(land, aspect);
  W = f.w; H = f.h;
  if (land) {
    const oy = Math.round((H - 720) / 2);              // лишняя высота — поровну сверху и снизу игрового блока
    const dy = -564 + oy;                              // стопка правой колонки поднимается целиком
    BOARD_X = Math.round(W / 2 - 280); BOARD_Y = 400 + oy; COLX = Math.round(W / 2 + 340); COLW = 580;
    SLOT_Y = 714 + dy; TUBE_Y = 842 + dy; HINT_Y = 1254 + dy; TAKE_Y = 1232 + dy;
    BOOSTERS.forEach((b, i) => { b.x = COLX + (i - 1) * 160; b.y = 1150 + dy; });
  } else {
    const oy = Math.round((H - 1280) / 2);
    BOARD_X = W / 2; BOARD_Y = 386 + oy; COLX = W / 2; COLW = 680;
    SLOT_Y = 746 + oy; TUBE_Y = 842 + oy; HINT_Y = 1254 + oy; TAKE_Y = 1232 + oy;   // палитра — с отступом от рамы
    BOOSTERS.forEach((b, i) => { b.x = W / 2 + (i - 1) * 160; b.y = 1150 + oy; });
  }
  stage.classList.toggle('land', land);
}
// ---------- монетизация ----------
const PRICE = { slot: 150, undo: 60, bomb: 120 };   // бустеры за монеты: монетам нужен сток, иначе ×N за рекламу ничего не стоит
const FREE_COINS = 60, FREE_COINS_PER_DAY = 5;      // «монеты за рекламу» в магазине
const WHEEL_ADS_PER_DAY = 5;                        // спины колеса за рекламу в день (бесплатный — 1)
const MULT = [2, 3, 5, 3, 2];                       // шкала множителя на экране победы
const ADS_FROM_WIN = 3;                             // первые 3 победы — без интерститиалов (удержание новичков)
const adsAllowed = () => save.stats.wins >= ADS_FROM_WIN;
// кнопка за рекламу: значок «реклама» + что получит игрок; если площадка не умеет rewarded — кнопки нет
const adBtn = (id, label, cls = 'play') => SDK.rewardedSupported
  ? `<button class="btn ${cls} adb" id="${id}"><img class="ad-i" src="assets/ui/icon_ad.png" alt="">${label}</button>` : '';
const bind = (id, f) => { const el = $(id); if (el) el.onclick = f; };
function daily(key) {           // счётчики «в день» в сохранении
  const d = todayStr();
  if (!save.perDay || save.perDay.date !== d) save.perDay = { date: d };
  return { get: () => save.perDay[key] || 0, inc: () => { save.perDay[key] = (save.perDay[key] || 0) + 1; } };
}

const $ = id => document.getElementById(id);
const stage = $('stage'), cv = $('cv');
let ctx = cv.getContext('2d');
let pxScale = 1;
const QS = new URLSearchParams(location.search);
const PIX_FLAT = QS.get('pix') !== '0';   // плоские клетки с тонкой сеткой — основной стиль картин (?pix=0 — старый)   // образец нового пиксель-арта: плоские клетки + картина-образец (js/assets.js)

function safeBox() {
  // env(safe-area-inset-*) задан паддингом body — вырезы и скругления экрана не съедают интерфейс
  const cs = getComputedStyle(document.body);
  const px = k => parseFloat(cs[k]) || 0;
  return { w: window.innerWidth - px('paddingLeft') - px('paddingRight'), h: window.innerHeight - px('paddingTop') - px('paddingBottom') };
}
let layoutReady = false;
function resize() {
  const box = safeBox();
  // окно на мгновение схлопнулось (смена ориентации, свёрнутая вкладка): пропорции выходят NaN,
  // раскладка становится нечисловой и кадр падает насовсем. Ждём следующего resize.
  if (!(box.w > 0) || !(box.h > 0)) return;
  const land = box.w / box.h > 1.2;                    // квадратные окна остаются в портрете
  const asp = box.w / box.h;
  const want = fieldSize(land, asp);
  if (!layoutReady || land !== LAND || want.w !== W || want.h !== H) {
    layoutReady = true;
    applyLayout(land, box.w / box.h);
    if (typeof G !== 'undefined' && G) relayoutLevel();
  }
  const s = Math.min(box.w / W, box.h / H) || 0.5;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  stage.style.width = W * s + 'px';
  stage.style.height = H * s + 'px';
  stage.style.setProperty('--s', s);
  cv.width = Math.max(1, Math.round(W * s * dpr));
  cv.height = Math.max(1, Math.round(H * s * dpr));
  pxScale = s * dpr;
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));

// ---------- сохранение ----------
const SAVE_KEY = 'paintdrops_v3';
const defaults = () => ({
  v: 3, level: 0, coins: 100, boosters: { slot: 2, undo: 3, bomb: 2 }, done: {}, daily: '',
  sound: true, music: true, lang: '', streak: { last: '', count: 0 }, tasks: { date: '', list: [] },
  stats: { wins: 0, painted: 0, salvos: 0 }, albums: {}, intros: {}, ts: 0,
});
let save = defaults();
function mergeSave(d) {
  const base = defaults();
  save = Object.assign(base, d);
  // v3: в начало добавлен альбом «Мемы» (15 уровней) — старый прогресс сдвигаем, чтобы игрок остался на своей картине
  if ((d.v || 2) < 3) { if (d.level > 0) save.level = d.level + 15; save.v = 3; }
  save.boosters = Object.assign(base.boosters, d.boosters);
  save.stats = Object.assign(defaults().stats, d.stats);
  save.streak = Object.assign(defaults().streak, d.streak);
  save.tasks = d.tasks && d.tasks.list ? d.tasks : defaults().tasks;
}
try {
  const d = JSON.parse(localStorage.getItem(SAVE_KEY) || localStorage.getItem('pixelsort_v1') || 'null');
  if (d) mergeSave(d);
} catch (e) {}
if (save.lang) setLang(save.lang);   // выбор игрока важнее языка браузера и SDK
let noSave = false;
function persist() {
  if (noSave) return;
  save.ts = Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {}
  SDK.saveCloud(save);
}

// ---------- звук и пауза ----------
const sfx = (n, a) => Audio2.play(n, a);
// вибро-отклик на телефонах (Android); выключается вместе со звуком
// до первого касания браузер запрещает вибрацию и пишет ошибку в консоль — не вызываем
const buzz = p => { try { const ua = navigator.userActivation; if (save.sound && navigator.vibrate && (!ua || ua.hasBeenActive)) navigator.vibrate(p); } catch (e) {} };
Audio2.setSfx(save.sound);
let paused = false;
function updatePause() {
  paused = document.hidden || SDK.adOpen || SDK.paused;
  Audio2.duck(paused || !SDK.audioEnabled);
}
document.addEventListener('visibilitychange', updatePause);
SDK.on('pause', updatePause);
SDK.on('resume', updatePause);
SDK.on('audio', updatePause);
window.addEventListener('pointerdown', () => { Audio2.unlock(); Audio2.setMusic(save.music); }, { once: true });

// ---------- утилиты ----------
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
// цвет #rrggbb или rgb(r,g,b) → число 0xRRGGBB (shade и mix возвращают rgb(), их можно сцеплять)
function colN(c) {
  if (c[0] === '#') return parseInt(c.slice(1), 16);
  const m = c.match(/\d+/g); return m ? (+m[0] << 16) | (+m[1] << 8) | +m[2] : 0;
}
const shadeCache = {};
function shade(hex, amt) {
  const k = hex + amt;
  if (shadeCache[k]) return shadeCache[k];
  const n = colN(hex);
  const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
  const ch = v => Math.round(v + (t - v) * p);
  return shadeCache[k] = `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}
const mixCache = {};
function mix(hex, hex2, p) {
  const k = hex + hex2 + p;
  if (mixCache[k]) return mixCache[k];
  const a = colN(hex), b = colN(hex2);
  const ch = (x, y) => Math.round(x + (y - x) * p);
  return mixCache[k] = `rgb(${ch(a >> 16, b >> 16)},${ch((a >> 8) & 255, (b >> 8) & 255)},${ch(a & 255, b & 255)})`;
}
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
const todayStr = () => new Date().toISOString().slice(0, 10);
const dayNum = () => Math.floor(Date.now() / 86400000);
const albumOf = art => ALBUMS.find(a => a.id === art.album);

// ---------- генерация уровня ----------
function parseArt(art) {
  const keys = Object.keys(art.palette);
  const colors = keys.map(k => art.palette[k]);
  const h = art.rows.length, w = Math.max(...art.rows.map(r => r.length));
  const grid = [];
  for (let r = 0; r < h; r++) {
    const row = [];
    for (let c = 0; c < w; c++) row.push(keys.indexOf(art.rows[r][c] || '.'));
    grid.push(row);
  }
  return { w, h, grid, colors };
}

function computeDepth(P) {
  const { w, h, grid } = P;
  const D = grid.map(r => r.map(() => -1));
  const q = [];
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    if (grid[r][c] < 0) continue;
    const edge = r === 0 || c === 0 || r === h - 1 || c === w - 1 ||
      grid[r - 1][c] < 0 || grid[r + 1][c] < 0 || grid[r][c - 1] < 0 || grid[r][c + 1] < 0;
    if (edge) { D[r][c] = 0; q.push([r, c]); }
  }
  for (let i = 0; i < q.length; i++) {
    const [r, c] = q[i];
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= h || nc >= w || grid[nr][nc] < 0 || D[nr][nc] >= 0) continue;
      D[nr][nc] = D[r][c] + 1;
      q.push([nr, nc]);
    }
  }
  return D;
}

// лишняя лунка палитры там, где цветов больше, чем она тянет
// сколько цветов видно с кромки картины: только их и можно красить прямо сейчас
function openColors(L) {
  const set = new Set(), { w, h, grid } = L;
  for (let c = 0; c < w; c++) {
    for (let r = h - 1; r >= 0; r--) if (grid[r][c] >= 0) { set.add(grid[r][c]); break; }
    for (let r = 0; r < h; r++) if (grid[r][c] >= 0) { set.add(grid[r][c]); break; }
  }
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) if (grid[r][c] >= 0) { set.add(grid[r][c]); break; }
    for (let c = w - 1; c >= 0; c--) if (grid[r][c] >= 0) { set.add(grid[r][c]); break; }
  }
  return set.size;
}
function extraWell(L, level, P) {
  const colors = L.colors.length;
  let n = (colors >= 6 || (level >= 69 && colors >= 5)) ? 1 : 0;
  if (colors >= 6 && (P.boss || P.lock)) n++;        // финал альбома и уровни с замком душат палитру сильнее всего
  if (colors >= 6 && P.slots < 4) n++;               // урезанная палитра сложного уровня + шесть красок — двойное наказание
  if (colors - openColors(L) >= 3) n++;              // картина закрытая: половина красок ждёт своей очереди
  if (L.totalCells >= RICH_CELLS) n++;   // насыщенная сцена на весь кадр
  return n;
}
// Насыщенные сцены (400…900 клеток, 6 красок): за один круг капля успевает мало и забивает палитру.
// Поэтому на них +1 лунка, а капля идёт на новый круг, пока на прошлом ей было что красить.
const RICH_CELLS = 380, EXTRA_LAPS = 6;

let UID = 1;
function buildLevel(art, P, seed) {
  const L = parseArt(art), R = rng(seed);
  const nC = L.colors.length, counts = Array(nC).fill(0), dsum = Array(nC).fill(0), cells = Array(nC).fill(0);
  const D = computeDepth(L);
  const ice = L.grid.map(r => r.map(() => 0));
  for (let r = 0; r < L.h; r++) for (let c = 0; c < L.w; c++) {
    const v = L.grid[r][c];
    if (v < 0) continue;
    counts[v]++; cells[v]++; dsum[v] += D[r][c];
    if (P.ice && D[r][c] >= 1 && R() < P.ice) { ice[r][c] = 1; counts[v]++; }   // лёд = лишний удар той же краской
  }
  const total = counts.reduce((a, b) => a + b, 0);
  const target = Math.round(Math.min(22, 7 + P.diff * 1.5));
  let chunk = Math.max(4, Math.ceil(total / target)), list;
  for (;;) {
    list = [];
    for (let i = 0; i < nC; i++) {
      if (!counts[i]) continue;
      const n = Math.max(1, Math.round(counts[i] / chunk));
      const b = Math.floor(counts[i] / n), rem = counts[i] % n;
      for (let k = 0; k < n; k++) list.push({ id: UID++, color: i, ammo: b + (k < rem ? 1 : 0), depth: dsum[i] / cells[i], state: 'tube' });
    }
    if (list.length <= 24) break;
    chunk++;
  }
  list.sort((a, b) => b.depth - a.depth || a.color - b.color);
  const swaps = Math.round(list.length * Math.min(1.6, 0.2 + P.diff * 0.18));
  for (let s = 0; s < swaps; s++) {
    const i = Math.floor(R() * list.length), j = Math.floor(R() * list.length);
    [list[i], list[j]] = [list[j], list[i]];
  }
  const nFull = Math.ceil(list.length / CAP);
  let tubes = [];
  for (let i = 0; i < nFull; i++) tubes.push([]);
  list.forEach((s, i) => tubes[i % nFull].push(s));
  for (let i = tubes.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [tubes[i], tubes[j]] = [tubes[j], tubes[i]]; }
  if (P.hidden) tubes.forEach(t => t.forEach((s, k) => { s.hidden = k < t.length - 1; }));
  // банка под замком: самая «глубокая», откроется после части раскрашенных клеток
  const locks = {};
  if (P.lock && tubes.length >= 3) {
    let best = 0, bd = -1;
    tubes.forEach((t, i) => { const d = t.reduce((a, s) => a + s.depth, 0) / t.length; if (d > bd) { bd = d; best = i; } });
    const lockedAmmo = tubes[best].reduce((a, s) => a + s.ammo, 0);
    const totalCells = cells.reduce((a, b) => a + b, 0);
    locks[best] = Math.max(8, Math.floor((totalCells - lockedAmmo) * 0.3));
  }
  tubes.push([], []);
  if (P.diff < 1.5 && !P.hard) tubes.push([]);   // плавный старт: на первых уровнях и передышках — третья запасная банка
  return { ...L, tubes, counts, ice, locks, totalCells: cells.reduce((a, b) => a + b, 0) };
}

// Картинка → арт. Готовый пиксель-арт переносится точно; фото и рисунки: клетка берёт главный цвет своего
// участка (а не среднее — от него каша), палитра подбирается в Oklab — так, как цвета различает глаз.
const PHOTO_SIDE = 40, PHOTO_COLORS = 8, PIXEL_MAX = 40;
const toLab = (r, g, b) => {
  const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  r = f(r); g = f(g); b = f(b);
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.026 * l + 0.7828 * m - 0.8087 * s];
};
const labD = (a, b) => (a[0] - b[0]) ** 2 + 1.6 * ((a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
function imgPixels(img, w, h) {
  let src = img, sw = img.width, sh = img.height;
  const step = (tw, th) => {
    const c = document.createElement('canvas'); c.width = tw; c.height = th;
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, tw, th);
    src = c; sw = tw; sh = th; return x;
  };
  while (sw > w * 2 && sh > h * 2) step(Math.ceil(sw / 2), Math.ceil(sh / 2));   // уменьшаем вдвое за шаг, иначе рябит
  return step(w, h).getImageData(0, 0, w, h).data;
}
// размер «пикселя» у увеличенного пиксель-арта: 1 — картинка и так мелкая, 0 — это не пиксель-арт
function pixelBlock(img) {
  const { width: W0, height: H0 } = img, M = Math.max(W0, H0);
  if (M <= PIXEL_MAX) return 1;
  if (M > 2400) return 0;
  const d = imgPixels(img, W0, H0);
  for (let s = Math.floor(Math.min(W0, H0) / 6); s >= 2; s--) {
    if (W0 % s || H0 % s || M / s > PIXEL_MAX) continue;
    let bad = 0, n = 0;
    const st = Math.max(1, Math.floor(s / 4)), lim = W0 * H0 / (st * st) * 0.02;
    for (let y = 0; y < H0 && bad <= lim; y += st) for (let x = 0; x < W0; x += st) {
      const i = (y * W0 + x) * 4, j = ((y - y % s + (s >> 1)) * W0 + x - x % s + (s >> 1)) * 4;
      n++;
      if (Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]) + Math.abs(d[i + 3] - d[j + 3]) > 48) bad++;
    }
    if (bad <= n * 0.02) return s;
  }
  return 0;
}
function imgToArt(img) {
  const M = Math.max(img.width, img.height), block = pixelBlock(img), S = block ? 1 : 8;   // S×S проб на клетку
  const sc = block ? 1 / block : PHOTO_SIDE / M;
  const w = Math.max(6, Math.round(img.width * sc)), h = Math.max(6, Math.round(img.height * sc)), n = w * h;
  let d;
  if (block > 1) {   // берём середину каждого блока без сглаживания
    const full = imgPixels(img, img.width, img.height);
    d = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) { const j = ((Math.floor(i / w) * block + (block >> 1)) * img.width + (i % w) * block + (block >> 1)) * 4; for (let k = 0; k < 4; k++) d[i * 4 + k] = full[j + k]; }
  } else d = imgPixels(img, w * S, h * S);
  const N = w * S * h * S, lab = new Array(N);
  let count = 0;
  for (let i = 0; i < N; i++) if (d[i * 4 + 3] >= 128) { lab[i] = toLab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); count++; }
  if (count < 10 * S * S) return null;
  if (!block) {        // блёклые и тёмные фото: растягиваем яркость и чуть поднимаем насыщенность
    const ls = lab.filter(Boolean).map(p => p[0]).sort((a, b) => a - b), lo = ls[Math.floor(ls.length * 0.01)], hi = ls[Math.floor(ls.length * 0.99)];
    const k = hi - lo > 0.15 ? Math.min(1.5, 0.86 / (hi - lo)) : 1, mid = (lo + hi) / 2, to = mid + (0.56 - mid) * 0.5;
    for (const p of lab) if (p) { p[0] = Math.max(0, Math.min(1, to + (p[0] - mid) * k)); p[1] *= 1.15; p[2] *= 1.15; }
  }
  // гистограмма цветов; корень из частоты — чтобы глаза и губы не проиграли большому фону
  const bins = new Map();
  for (const p of lab) if (p) {
    const key = Math.round(p[0] * 32) * 10000 + Math.round((p[1] + 0.5) * 50) * 100 + Math.round((p[2] + 0.5) * 50);
    const b = bins.get(key); if (b) { b[0] += p[0]; b[1] += p[1]; b[2] += p[2]; b[3]++; } else bins.set(key, [p[0], p[1], p[2], 1]);
  }
  const pts = [...bins.values()].filter(b => block || b[3] > count * 0.0004).map(b => ({ p: [b[0] / b[3], b[1] / b[3], b[2] / b[3]], w: Math.pow(b[3], 0.6) }));
  if (!pts.length) return null;
  const near = (p, C) => { let bi = 0, bd = Infinity; for (let j = 0; j < C.length; j++) { const v = labD(p, C[j]); if (v < bd) { bd = v; bi = j; } } return [bi, bd]; };
  let cent = [pts.reduce((a, b) => b.w > a.w ? b : a).p.slice()];
  while (cent.length < PHOTO_COLORS) {
    let best = null, bv = 0;
    for (const q of pts) { const dd = near(q.p, cent)[1], v = dd * Math.sqrt(q.w); if (dd > 0.0025 && v > bv) { bv = v; best = q; } }
    if (!best) break;
    cent.push(best.p.slice());
  }
  for (let it = 0; it < 20; it++) {
    const sum = cent.map(() => [0, 0, 0, 0]);
    for (const q of pts) { const s = sum[near(q.p, cent)[0]]; s[0] += q.p[0] * q.w; s[1] += q.p[1] * q.w; s[2] += q.p[2] * q.w; s[3] += q.w; }
    sum.forEach((s, j) => { if (s[3]) cent[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  // голосование внутри клетки; тонкий тёмный контур получает фору, иначе он пропадает
  const cell = new Array(n).fill(-1), K = cent.length;
  const meanL = pts.reduce((a, q) => a + q.p[0] * q.w, 0) / pts.reduce((a, q) => a + q.w, 0);
  const gain = cent.map(q => q[0] < meanL - 0.22 ? 1.5 : 1);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const v = new Array(K).fill(0); let on = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const p = lab[(r * S + y) * w * S + c * S + x]; if (p) { on++; v[near(p, cent)[0]]++; } }
    if (on * 2 < S * S) continue;
    let b = 0; for (let j = 1; j < K; j++) if (v[j] * gain[j] > v[b] * gain[b]) b = j;
    cell[r * w + c] = b;
  }
  const around = i => { const r = Math.floor(i / w), c = i % w, o = []; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if ((x || y) && r + y >= 0 && r + y < h && c + x >= 0 && c + x < w) o.push(cell[(r + y) * w + c + x]); return o; };
  if (!block) for (let pass = 0; pass < 2; pass++) {   // убираем одиночный шум; контрастные точки (глаза, блики) не трогаем
    const next = cell.slice();
    for (let i = 0; i < n; i++) {
      const v = cell[i]; if (v < 0) continue;
      const a = around(i), same = a.filter(q => q === v).length; if (same > 1) continue;
      const cnt = {}; a.forEach(q => { if (q >= 0) cnt[q] = (cnt[q] || 0) + 1; });
      const top = Object.keys(cnt).sort((x, y) => cnt[y] - cnt[x])[0];
      if (top !== undefined && cnt[top] >= 4 && labD(cent[v], cent[top]) < (same ? 0.015 : 0.05)) next[i] = +top;
    }
    next.forEach((v, i) => { cell[i] = v; });
  }
  // цвет из пары клеток — отдельная банка ради точки: отдаём его ближайшему
  for (let j = 0; j < K; j++) {
    const m = cell.filter(v => v === j).length; if (!m || m >= 3) continue;
    let b = -1, bd = Infinity; cent.forEach((q, i) => { if (i !== j && cell.includes(i)) { const v = labD(q, cent[j]); if (v < bd) { bd = v; b = i; } } });
    if (b >= 0) cell.forEach((v, i) => { if (v === j) cell[i] = b; });
  }
  const used = [...new Set(cell.filter(v => v >= 0))];
  if (!used.length) return null;
  const hex = q => {
    const l = (q[0] + 0.3963 * q[1] + 0.2158 * q[2]) ** 3, m = (q[0] - 0.1056 * q[1] - 0.0639 * q[2]) ** 3, s = (q[0] - 0.0895 * q[1] - 1.2915 * q[2]) ** 3;
    return '#' + [4.0767 * l - 3.3077 * m + 0.231 * s, -1.2685 * l + 2.6098 * m - 0.3413 * s, -0.0042 * l - 0.7034 * m + 1.7076 * s]
      .map(v => { v = Math.max(0, Math.min(1, v)); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'); }).join('');
  };
  const keys = 'abcdefgh', palette = {}, rows = [];
  used.forEach((v, j) => { palette[keys[j]] = hex(cent[v]); });
  for (let r = 0; r < h; r++) rows.push(cell.slice(r * w, r * w + w).map(v => v < 0 ? '.' : keys[used.indexOf(v)]).join(''));
  return { id: 'custom', name: { ru: 'Своя картинка', en: 'Your Picture' }, album: 'custom', palette, rows };
}

// ---------- состояние ----------
let G = null, screen = 'menu', winsThisSession = 0;

function startLevel(art, P, opts) {
  const L = buildLevel(art, P, opts.seed || 1);

  G = {
    art, P, opts, w: L.w, h: L.h, grid: L.grid, orig: L.grid.map(r => r.slice()), colors: L.colors,
    ice: L.ice, paintT: L.grid.map(r => r.map(() => 0)), locks: L.locks, painted: 0, totalCells: L.totalCells,
    tubes: L.tubes, remain: L.counts.slice(), left: L.counts.reduce((a, b) => a + b, 0),
    slots: Array(P.slots + extraWell(L, opts.level ?? 0, P)).fill(null), belt: [], queue: [], proj: [], parts: [], dep: new Set(),
    trails: [], pop: L.grid.map(r => r.map(() => 1)), flash: L.grid.map(r => r.map(() => 0)),
    lids: [], jars: [], pour: [], undoLaunch: null,
    history: [], sel: -1, bombMode: false, state: 'play', time: 0, used: 0, salvos: 0,
    toastT: 0, toastText: '', shake: 0, pending: null, endT: 0, started: Date.now(), acted: false,
    multiLap: L.totalCells >= RICH_CELLS || L.colors.length >= 6,   // капля идёт на новый круг, пока ей есть что красить
    slow: 1, slowT: 0, zoom: 0, look: { x: 0, y: 0, t: 0, wow: -9 }, rainbow: false,
    waves: [], fin: 0, lastCell: null,   // волны по готовым клеткам, время финала, последняя покрашенная клетка
    order: [], recovered: false,   // спасение за рекламу — не больше одного за попытку (правило площадки)
    combo: 0, comboT: 0, praised: 0, floats: [], rings: [], confetti: [], shine: -1,
    gridV: 0, idle: 0, taps: [], back: null, warnT: 0,   // версия сетки, простой без тапов, кольца от касаний, прогноз возврата
  };
  if (opts.boostSlot) G.slots.push(null);
  placeBoard();
  makePaintLayer();
  layoutTubes();
  hideOverlay();
  show('game');
  SDK.levelStart();
  SDK.event('level_start', { level: (opts.level ?? -1) + 1, art: art.id });
  if (P.tutorial && opts.level === 0 && !save.tutDone && !window.NO_TUT) tutStart();
  else if (P.intro && !save.intros[P.intro]) { toast(T(P.intro), 5); save.intros[P.intro] = 1; persist(); }
}
function placeBoard() {
  const box = 380, pad = FRAME_PAD;
  const cell = Math.floor(Math.min(box / G.w, box / G.h, 48));
  G.cell = cell;
  G.gx = Math.round(BOARD_X - cell * G.w / 2);
  G.gy = Math.round(BOARD_Y - cell * G.h / 2);
  G.path = { L: G.gx - pad, R: G.gx + cell * G.w + pad, T: G.gy - pad, B: G.gy + cell * G.h + pad };
  G.rail = buildRail(G.path, RAIL_R);
  G.perim = G.rail.len;
}
function layoutTubes() {
  G.tubeW = Math.min(88, COLW / G.tubes.length);
  G.tubeX0 = COLX - G.tubeW * G.tubes.length / 2;
}
// поворот экрана посреди уровня: всё переставляется, краска на раме едет вместе с мольбертом
function relayoutLevel() {
  const ox = G.gx, oy = G.gy;
  placeBoard();
  layoutTubes();
  G.tubes.forEach((t, i) => t.forEach((s, j) => { s.x = tubeCX(i); s.y = tubeSlotY(j); }));
  G.slots.forEach((s, j) => { if (s) { const q = slotPos(j); s.x = q.x; s.y = q.y; } });
  G.queue.forEach(s => { s.x = undefined; });
  for (const s of G.belt) { const q = pathPos(s.d); s.x = q.x; s.y = q.y; }
  const dx = G.gx - ox, dy = G.gy - oy;               // свежие мазки едут вместе с мольбертом
  for (const tr of (G.trails || []).concat(G.dryStrokes || [])) { for (const q of tr.pts) { q.x += dx; q.y += dy; } for (const q of tr.dots) { q.x += dx; q.y += dy; } }
  paintBake = null;                                   // засохшую краску перерисуем на новом месте
}
const levelArt = i => LEVELS[i % LEVELS.length];
function playLevel(i, noOffer) {
  const P = levelParams(i), opts = { level: i, seed: i * 7919 + 13 };
  // перед сложным уровнем и финалом альбома — добровольный буст за рекламу
  if (!noOffer && (P.hard || P.boss) && save.stats.wins >= 5 && SDK.rewardedSupported) return showPreBoost(i, P, opts);
  startLevel(levelArt(i), P, opts);
}
function showPreBoost(i, P, opts) {
  const art = levelArt(i);
  overlay(`<img class="lvbadge" src="assets/ui/${P.boss ? 'badge_boss' : 'badge_hard'}.png" alt="">
    <h2>${P.boss ? T('boss') : T('hard')}</h2><p>${T('preBoostText')}</p>
    ${adBtn('pbAd', T('preBoostAd'))}
    <button class="btn" id="pbGo">${T('preBoostNo')}</button>
    <button class="btn ghost small" id="pbBack">${T('toMenu')}</button>`);
  bind('pbAd', () => SDK.rewarded(() => startLevel(art, P, Object.assign({}, opts, { boostSlot: 1 })), 'preboost_slot'));
  bind('pbGo', () => startLevel(art, P, opts));
  bind('pbBack', () => { hideOverlay(); show('menu'); });
}

// ---------- геометрия ----------
const tubeCX = i => G.tubeX0 + i * G.tubeW + G.tubeW / 2;
const tubeSlotY = k => TUBE_Y + TUBE_H - 46 - k * STEP;
const slotStep = () => Math.min(G.tubeW || 78, (COLW - 92) / G.slots.length);   // 92 — деревянные концы доски: иначе 7–8 лунок вылезают за экран
function slotPos(j) { const n = G.slots.length; return { x: COLX + (j - (n - 1) / 2) * slotStep(), y: SLOT_Y }; }
// лунка мольберта: прямые участки + скруглённые углы, капля едет строго по ней
function buildRail(p, r) {
  const { L, R, T: Tp, B } = p;
  r = Math.max(4, Math.min(r, (R - L) / 2 - 1, (B - Tp) / 2 - 1));
  const segs = [];
  const line = (x1, y1, x2, y2, dir) => segs.push({ k: 'l', x1, y1, x2, y2, dir, len: Math.hypot(x2 - x1, y2 - y1) });
  const arc = (cx, cy, a0, dIn, dOut) => segs.push({ k: 'a', cx, cy, a0, r, dIn, dOut, len: Math.PI * r / 2 });
  line(L + r, B, R - r, B, 'up');
  arc(R - r, B - r, Math.PI / 2, 'up', 'left');
  line(R, B - r, R, Tp + r, 'left');
  arc(R - r, Tp + r, 0, 'left', 'down');
  line(R - r, Tp, L + r, Tp, 'down');
  arc(L + r, Tp + r, -Math.PI / 2, 'down', 'right');
  line(L, Tp + r, L, B - r, 'right');
  arc(L + r, B - r, Math.PI, 'right', 'up');
  let acc = 0;
  for (const sg of segs) { sg.s = acc; acc += sg.len; }
  return { segs, len: acc, r };
}
function pathPos(d) {
  const rail = G.rail, len = rail.len;
  d = ((d % len) + len) % len;
  for (const sg of rail.segs) {
    if (d > sg.s + sg.len) continue;
    const t = (d - sg.s) / sg.len;
    if (sg.k === 'l') return { x: sg.x1 + (sg.x2 - sg.x1) * t, y: sg.y1 + (sg.y2 - sg.y1) * t, dir: sg.dir };
    const a = sg.a0 - Math.PI / 2 * t;
    return { x: sg.cx + Math.cos(a) * sg.r, y: sg.cy + Math.sin(a) * sg.r, dir: t < 0.5 ? sg.dIn : sg.dOut };
  }
  const f = rail.segs[0];
  return { x: f.x1, y: f.y1, dir: f.dir };
}
// анимация банки: пружинка (amp·sin), крышка 0..1
function jarAnim(i) {
  if (!G.jars[i]) G.jars[i] = { amp: 0, p: 0 };
  return G.jars[i];
}
const jarWob = i => { const a = G.jars[i]; return a ? a.amp * Math.sin(a.p) : 0; };
const jarKick = (i, v) => { const a = jarAnim(i); a.amp = Math.max(a.amp, v); a.p = 0; };
const jarMouth = i => ({ x: tubeCX(i), y: TUBE_Y + 10 });
// клетки, до которых краска цвета v достанет прямо сейчас: передний край каждой строки и столбца
// результат кэшируется до следующего изменения сетки (G.gridV) — прогноз возврата зовёт это каждый кадр
function reachable(v) {
  const c0 = G.reach || (G.reach = { v: -1, m: new Map() });
  if (c0.v !== G.gridV) { c0.v = G.gridV; c0.m.clear(); }
  const hit = c0.m.get(v);
  if (hit) return hit;
  const set = reachCalc(v);
  c0.m.set(v, set);
  return set;
}
function reachCalc(v) {
  const { w, h, grid } = G, set = new Set();
  const look = (r, c) => { if (grid[r][c] < 0) return false; if (grid[r][c] === v) set.add(r * w + c); return true; };
  for (let c = 0; c < w; c++) {
    for (let r = h - 1; r >= 0; r--) if (look(r, c)) break;
    for (let r = 0; r < h; r++) if (look(r, c)) break;
  }
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) if (look(r, c)) break;
    for (let c = w - 1; c >= 0; c--) if (look(r, c)) break;
  }
  for (const k of [...set]) if (G.ice[Math.floor(k / w)][k % w] !== 1) floodFrom(Math.floor(k / w), k % w, v, set);
  return set;
}
// Заливка: от клетки (r0, c0) краска растекается во все стороны по своему цвету и по уже покрашенному,
// чужой цвет её останавливает, лёд принимает удар и дальше не пускает. Клетки — в порядке удаления (волной).
function floodFrom(r0, c0, v, out) {
  const { w, h, grid, ice } = G, seen = new Uint8Array(w * h), q = [r0 * w + c0], dist = [0], res = [];
  seen[q[0]] = 1;
  for (let i = 0; i < q.length; i++) {
    const r = Math.floor(q[i] / w), c = q[i] % w;
    if (grid[r][c] === v) { if (out) out.add(q[i]); res.push({ r, c, d: dist[i] }); if (i && ice[r][c] === 1) continue; }
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const a = r + dr, b = c + dc, k = a * w + b;
      if (a < 0 || b < 0 || a >= h || b >= w || seen[k] || (grid[a][b] >= 0 && grid[a][b] !== v)) continue;
      seen[k] = 1; q.push(k); dist.push(dist[i] + 1);
    }
  }
  return res;
}

// Прогноз возврата: какие капли из тех, что уже в пути, вернутся в палитру с краской.
// Модель та же, что у предпросмотра: за один круг капля достаёт до переднего края строк и столбцов
// (reachable). Капли стреляют в порядке движения, поэтому первые забирают клетки у последних.
// extra — банка, которую игрок только выбрал, но ещё не запустил: так предупреждение видно ДО запуска.
function forecastBack(extra) {
  const cap = {}, cols = [];
  const order = G.belt.length > 1 ? G.belt.slice().sort((a, b) => b.d - a.d) : G.belt.slice();
  for (const s of G.queue) order.push(s);
  if (extra) for (let k = extra.length - 1; k >= 0; k--) order.push(extra[k]);
  for (const s of order) {
    const v = s.color;
    if (cap[v] === undefined) cap[v] = reachable(v).size;
    if (cap[v] >= s.ammo) cap[v] -= s.ammo;
    else { cap[v] = 0; cols.push(v); }
  }
  return cols;
}
// состояние палитры на сейчас: сколько лунок свободно и сколько уже «забронировано» возвратом
function backState(extra) {
  const cols = forecastBack(extra);
  const free = G.slots.reduce((a, s) => a + (s ? 0 : 1), 0);
  return { cols, free, over: cols.length > free };
}

function frontTarget(p) {
  const { gx, gy, cell, w, h, grid } = G;
  if (p.dir === 'up' || p.dir === 'down') {
    const c = Math.floor((p.x - gx) / cell);
    if (c < 0 || c >= w) return null;
    if (p.dir === 'up') { for (let r = h - 1; r >= 0; r--) if (grid[r][c] >= 0) return { r, c }; }
    else { for (let r = 0; r < h; r++) if (grid[r][c] >= 0) return { r, c }; }
  } else {
    const r = Math.floor((p.y - gy) / cell);
    if (r < 0 || r >= h) return null;
    if (p.dir === 'left') { for (let c = w - 1; c >= 0; c--) if (grid[r][c] >= 0) return { r, c }; }
    else { for (let c = 0; c < w; c++) if (grid[r][c] >= 0) return { r, c }; }
  }
  return null;
}
function topGroup(i) {
  const t = G.tubes[i];
  if (!t.length) return 0;
  const c = t[t.length - 1].color;
  let n = 0;
  for (let k = t.length - 1; k >= 0 && t[k].color === c && !t[k].hidden; k--) n++;
  return n;
}
const isMono = t => t.length > 0 && t.every(s => !s.hidden && s.color === t[0].color);
const isSorted = t => t.length === CAP && isMono(t);
const isLocked = i => G.locks[i] !== undefined && G.painted < G.locks[i];

function hasMoves() {
  if (G.belt.length || G.queue.length || G.slots.some(Boolean) || G.proj.length) return true;
  if (G.tubes.some((t, i) => !isLocked(i) && isMono(t))) return true;
  for (let a = 0; a < G.tubes.length; a++) {
    const A = G.tubes[a];
    if (!A.length || isLocked(a)) continue;
    for (let b = 0; b < G.tubes.length; b++) {
      const B = G.tubes[b];
      if (a !== b && !isLocked(b) && B.length < CAP) return true;   // переливать можно на любой цвет
    }
  }
  return false;
}

// ---------- действия ----------
function toast(text, sec = 1.6) { G.toastText = text; G.toastT = sec; }

function launchFromTube(i) {
  const tube = G.tubes[i];
  if (!tube.length) return;
  if (!isMono(tube)) { toast(T('onlyMono')); G.sel = -1; return; }
  const free = BELT_CAP - G.belt.length - G.queue.length;
  if (free < tube.length) { toast(T('beltFull')); return; }
  const n = tube.length;
  const gold = isSorted(tube);
  // очередь банок: новая банка начинает открываться только после того, как предыдущая отпустила все капли
  let wait = 0;
  for (const q of G.queue) wait = Math.max(wait, q.rel || 0);
  const t0 = wait + (wait > 0 ? JAR_GAP : 0) + LID_OPEN;
  const sent = [];
  for (let k = 0; k < n; k++) {
    const s = tube.pop();
    s.gold = gold; s.state = 'queue'; s.locked = false; s.hitLap = false; s.laps = 0;
    s.jar = i; s.rel = t0 + k * DROP_GAP; s.ammo0 = s.ammo;
    G.queue.push(s); sent.push(s);
  }
  G.undoLaunch = { from: { type: 'tube', i }, drops: sent };
  jarKick(i, 1);
  if (gold) { toast(T('salvo')); G.salvos++; taskProgress('salvo', 1); }
  G.history = [];
  G.sel = -1;
  G.acted = true;
  sfx('launch');
}

// бесплатный возврат последнего запуска, пока ни одна капля из него не успела красить
function canCancelLaunch() {
  const u = G.undoLaunch;
  if (!u || G.state !== 'play' || G.bombMode) return false;
  if (!u.drops.length) return false;
  return u.drops.every(s => s.ammo === s.ammo0 && (G.queue.indexOf(s) >= 0 || G.belt.indexOf(s) >= 0));
}
function cancelLaunch() {
  if (!canCancelLaunch()) return;
  const u = G.undoLaunch, back = u.drops;
  if (u.from.type === 'tube') {
    const t = G.tubes[u.from.i];
    if (t.length + back.length > CAP) { toast(T('noRoomBack')); return; }
  } else if (G.slots[u.from.j]) {
    if (G.slots.every(Boolean)) { toast(T('noRoomBack')); return; }
  }
  G.queue = G.queue.filter(s => back.indexOf(s) < 0);
  G.belt = G.belt.filter(s => back.indexOf(s) < 0);
  if (u.from.type === 'tube') {
    const t = G.tubes[u.from.i];
    for (let k = back.length - 1; k >= 0; k--) {
      const s = back[k];
      s.state = 'tube'; s.locked = false; s.gold = false; s.rel = 0; s.jar = null; s.d = 0; s.hitLap = false; s.laps = 0;
      t.push(s);
    }
    jarKick(u.from.i, 0.9);
  } else {
    const s = back[0];
    const j = G.slots[u.from.j] ? G.slots.indexOf(null) : u.from.j;
    s.state = 'slot'; s.locked = false; s.gold = false; s.rel = 0; s.jar = null; s.d = 0; s.hitLap = false; s.laps = 0;
    G.slots[j] = s;
  }
  G.undoLaunch = null;
  G.sel = -1;
  sfx('pour');
}

function tryPour(a, b) {
  const A = G.tubes[a], B = G.tubes[b];
  if (!A.length || B.length >= CAP || isLocked(b)) return false;
  const col = A[A.length - 1].color;
  // по просьбе пользователя: каплю можно перелить в банку с любым цветом сверху, лишь бы было место
  const m = Math.min(topGroup(a), CAP - B.length);
  finishPourFx();
  const moved = [];
  for (let k = 0; k < m; k++) { const s = A.pop(); moved.push({ s, fromJ: A.length }); B.push(s); }
  // логика уже переложила капли; дальше только картинка: банка наклоняется и переливает струёй
  moved.forEach(mv => { mv.s.x = tubeCX(b); mv.s.y = tubeSlotY(B.indexOf(mv.s)); mv.s.pf = 0; });
  G.pourFx = { a, b, t: 0, side: b > a ? 1 : -1, col: G.colors[col], moved };
  // краска уходит из банки — на стекле остаётся плёнка и потёки: сохнут и сползают вниз
  { const top = tubeSlotY(A.length + moved.length - 1) - STEP / 2 - 12;   // уровень до переливания (по логике, не по кадру)
    (G.jarStains = G.jarStains || []).push({ i: a, y0: top, y1: top + moved.length * STEP, col: G.colors[col], t0: G.time + 0.9, seed: Math.random() * 100 }); }
  G.history.push({ from: a, to: b, n: m });
  jarKick(a, 0.3);
  G.pour[a] = POUR_DUR + 0.1; G.pour[b] = POUR_DUR + 0.1;        // краска переливается — открыты обе крышки
  sfx('glug', m);                                                // «бульки» переливания, по три на каплю (как в family-sort)
  if (isSorted(B)) { sfx('done'); burst(tubeCX(b), TUBE_Y, '#ffd84a', 22); floatText('★', tubeCX(b), TUBE_Y - 30, '#ffd84a', 40); buzz(20); }
  G.acted = true;
  return true;
}

function tapTube(i) {
  G.bombMode = false;
  if (isLocked(i)) { toast(T('lockedJar', { n: G.locks[i] - G.painted })); G.sel = -1; return; }
  if (G.sel < 0) { if (G.tubes[i].length) { G.sel = i; jarKick(i, 0.35); sfx('tap'); buzz(6); } return; }
  if (G.sel === i) { launchFromTube(i); return; }
  if (tryPour(G.sel, i)) { G.sel = -1; return; }
  G.sel = G.tubes[i].length ? i : -1;
  if (G.sel >= 0) sfx('tap');
}

function tapSlot(j) {
  const s = G.slots[j];
  if (!s) { if (G.sel >= 0) launchFromTube(G.sel); return; }   // банка выбрана — тап по палитре отправляет её красить
  if (G.belt.length + G.queue.length >= BELT_CAP) { toast(T('beltFull')); return; }
  G.slots[j] = null;
  s.state = 'queue'; s.locked = false; s.gold = false; s.hitLap = false; s.laps = 0;
  s.jar = null; s.rel = 0; s.ammo0 = s.ammo;
  G.queue.push(s);
  G.undoLaunch = { from: { type: 'slot', j }, drops: [s] };
  G.sel = -1;
  G.acted = true;
  sfx('launch');
}

function useBooster(k) {
  if (save.boosters[k] <= 0) { showBoosterOffer(k); return; }
  if (k === 'slot') {
    if (G.slots.length >= 7) { toast(T('maxSlots')); return; }
    G.slots.push(null);
  } else if (k === 'undo') {
    const h = G.history.pop();
    if (!h) { toast(T('noUndo')); return; }
    finishPourFx();
    const A = G.tubes[h.to], B = G.tubes[h.from];
    for (let i = 0; i < h.n; i++) B.push(A.pop());
    G.sel = -1;
  } else if (k === 'bomb') {
    G.bombMode = !G.bombMode;
    G.sel = -1;
    if (G.bombMode) toast(T('tapPicture'));
    return;
  }
  save.boosters[k]--; G.used++; persist();
  SDK.event('booster_use', { type: k });
  sfx('boost');
}

function paintCell(r, c, v) {
  G.paintT[r][c] = G.time || 0.001;
  G.painted++;
  save.stats.painted++;
  if (!G.pop) G.pop = G.grid.map(row => row.map(() => 1));
  if (!G.flash) G.flash = G.grid.map(row => row.map(() => 0));
  G.lastCell = { r, c };
  G.order.push([r, c]);      // порядок закраски — для ролика «Поделиться»
  G.pop[r][c] = 1.38;
  G.flash[r][c] = 1.0;

  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const nr = r + dr, nc = c + dc;
    if (nr >= 0 && nr < G.h && nc >= 0 && nc < G.w && G.pop[nr]) {
      G.pop[nr][nc] = Math.max(G.pop[nr][nc] || 1, 1.15);
    }
  }

  addPiggy(1);
  applyPaintSplat(r, c, v);
  if (G.painted % 10 === 0) taskProgress('paint', 10);
  for (const i in G.locks) {
    if (G.painted === G.locks[i]) { burst(tubeCX(+i), TUBE_Y + 80, '#ffd84a', 20); sfx('done'); }
  }
}

function bomb(r0, c0) {
  const hit = new Set(), cells = [];
  const BR = 2;                                    // радиус кляксы: круг 5×5 без углов (21 клетка), было 3×3
  for (let r = r0 - BR; r <= r0 + BR; r++) for (let c = c0 - BR; c <= c0 + BR; c++) {
    if (r < 0 || c < 0 || r >= G.h || c >= G.w) continue;
    if (Math.abs(r - r0) === BR && Math.abs(c - c0) === BR) continue;
    const v = G.grid[r][c];
    if (v < 0) continue;
    const extra = G.ice[r][c] === 1 ? 1 : 0;
    G.ice[r][c] = 0;
    G.grid[r][c] = -1; G.gridV++; G.remain[v] -= 1 + extra; G.left -= 1 + extra; hit.add(v);
    cells.push({ r, c, v });                       // покрасит прилетевшая капля (см. ниже)
  }
  if (!hit.size) { toast(T('empty')); return; }
  save.boosters.bomb--; G.used++; persist();
  SDK.event('booster_use', { type: 'bomb' });
  G.bombMode = false; G.shake = 0.55;
  G.bombFx = true;
  { // взрыв кляксы: из центра веером разлетаются капли — каждая в свою клетку, своего цвета, красит со шлепком
    const bx = G.gx + (c0 + 0.5) * G.cell, by = G.gy + (r0 + 0.5) * G.cell;
    cells.sort((p, q) => Math.hypot(p.r - r0, p.c - c0) - Math.hypot(q.r - r0, q.c - c0));
    cells.forEach((q, k) => {
      const dur = 0.22, delay = 0.42 + k * 0.025;   // сначала взрыв, потом заливка волной от центра
      G.proj.push({ x: bx, y: by - G.cell * 0.6, tx: G.gx + (q.c + 0.5) * G.cell, ty: G.gy + (q.r + 0.5) * G.cell, t: -delay / dur, dur,
        color: G.colors[q.v], v: q.v, r: q.r, c: q.c, ice: false, arc: G.cell * 2.2 });
    });
    // взрыв: разноцветные кляксы разлетаются из центра и тают, прежде чем полетят капли-заливки
    const cols = [...new Set(cells.map(q => G.colors[q.v]).concat(G.colors.filter(Boolean)))].slice(0, 5);
    // взрыв: ударная волна и фонтан капель краски всех цветов (частицы, без отдельных клякс и конфетти)
    fx('fx_nova', bx, by, '#ffffff', { size: G.cell * 13, dur: 0.5, rot: 0 });
    // фонтан заполняет всю картину: много капель, быстрые улетают к краям мольберта, крупные падают ближе
    for (let k = 0; k < 70; k++) {
      const a = Math.random() * Math.PI * 2, v = 180 + Math.random() * 460;
      G.parts.push({ x: bx, y: by, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160, life: 0.6 + Math.random() * 0.5, color: cols[k % cols.length], size: 4 + Math.random() * 9 });
    }
    for (let k = 0; k < 3; k++) G.rings.push({ x: bx, y: by, color: k === 1 ? '#ffffff' : G.colors[cells[k % cells.length].v], t: -k * 0.1, k: 3 + k * 1.5 });
    const pal = G.colors.filter(Boolean);
    void pal;
    buzz([30, 30, 60]);
  }
  sfx('poof');
  hit.forEach(checkDepleted);
}

function fire(s, t, p, quiet, delay = 0) {
  const v = s.color, tx = G.gx + (t.c + 0.5) * G.cell, ty = G.gy + (t.r + 0.5) * G.cell;
  let iceHit = false;
  if (G.ice[t.r][t.c] === 1) { G.ice[t.r][t.c] = 2; iceHit = true; }   // первый удар колет лёд
  else { G.grid[t.r][t.c] = -1; G.gridV++; }
  G.remain[v]--; G.left--; s.ammo--;
  const dist = Math.hypot(tx - p.x, ty - p.y);
  const dur = Math.max(0.05, dist / 1500);
  G.proj.push({ x: p.x, y: p.y, tx, ty, t: -delay / dur, dur, color: G.colors[v], v, r: t.r, c: t.c, ice: iceHit });
  s.kick = 1; s.hitLap = true;
  if (G.remain[v] === 0) G.dep.add(v);
  if (!quiet) sfx('shot');
}

function fireChick(s, seg, p) {
  const v = s.color;
  const sz = G.cell * G.w;
  const tx = G.gx + (seg.target.x / 350) * sz;
  const ty = G.gy + (seg.target.y / 350) * sz;
  G.remain[v]--; G.left--; s.ammo--;
  const dist = Math.hypot(tx - p.x, ty - p.y);
  G.proj.push({
    x: p.x, y: p.y, tx, ty, t: 0,
    dur: Math.max(0.06, dist / 1400),
    color: G.colors[v], v, seg: seg,
  });
  s.kick = 1; s.hitLap = true;
  if (G.remain[v] === 0) G.dep.add(v);
  sfx('shot');
}

function checkDepleted(color) {
  if (G.remain[color] > 0) return;
  if (G.left > 0) {
    floatText(T('colorDone'), BOARD_X, G.gy + G.cell * G.h * 0.3, G.colors[color], 34);
  startWave(G.lastCell, color, 0.7);
  G.look.wow = G.time;
    for (let k = 0; k < 3; k++) burst(G.gx + Math.random() * G.cell * G.w, G.gy + Math.random() * G.cell * G.h, G.colors[color], 14);
    sfx('color'); buzz([18, 40, 18]);
  }
  const keep = s => { if (s.color === color) { poof(s); return false; } return true; };
  G.belt = G.belt.filter(keep);
  G.queue = G.queue.filter(keep);
  G.tubes = G.tubes.map(t => t.filter(keep));
  G.slots = G.slots.map(s => (s && s.color === color) ? (poof(s), null) : s);
  G.history = [];
  if (G.sel >= 0 && !G.tubes[G.sel].length) G.sel = -1;
}

function finishLoop(s) {
  s.locked = false;
  const j = G.slots.indexOf(null);
  if (j >= 0) { G.slots[j] = s; s.state = 'slot'; }
  else onLose(s);
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 80 + Math.random() * 220;
    G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: 0.5 + Math.random() * 0.3, color, size: 3 + Math.random() * 5 });
  }
}
// ---------- эффекты-спрайты (Epic Toon FX, белые, перекрашиваются) ----------
// k — ключ спрайта, n — сетка кадров (3 → 3×3, 2 → 2×2, 1 — одиночный), f — кадр (для атласа случайных форм), anim — проиграть кадры
const FX_GRID = { fx_splash: 3, fx_blobs: 3, fx_confetti: 3, fx_nova: 3, fx_puff: 2, fx_splat: 1, fx_star: 1, fx_sparkle: 1 };
function fx(k, x, y, col, o = {}) {
  (G.fx = G.fx || []).push(Object.assign({ k, x, y, col, t0: G.time, dur: 0.45, size: 60, rot: Math.random() * Math.PI * 2, anim: true, vx: 0, vy: 0, g: 0, spin: 0, grow: 0, fade: 0.35 }, o));
}
function updateFx(dt) {
  if (!G.fx) return;
  G.fx = G.fx.filter(e => {
    if (G.time < e.t0) return true;
    e.vy += e.g * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.rot += e.spin * dt;
    return G.time - e.t0 < e.dur;
  });
}
function drawFx() {
  if (!G.fx || !G.fx.length) return;
  for (const e of G.fx) {
    if (G.time < e.t0) continue;
    const im = ART.fx(e.k, e.col); if (!im) continue;
    const v = (G.time - e.t0) / e.dur, n = FX_GRID[e.k] || 1, fw = im.width / n, fh = im.height / n;
    const fr = e.anim ? Math.min(n * n - 1, Math.floor(v * n * n)) : (e.f || 0);
    const sz = e.size * (1 + e.grow * v);
    ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.rot);
    ctx.globalAlpha = v > 1 - e.fade ? (1 - v) / e.fade : 1;
    ctx.drawImage(im, (fr % n) * fw, Math.floor(fr / n) * fh, fw, fh, -sz / 2, -sz / 2 * fh / fw, sz, sz * fh / fw);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
// сочный всплеск краски: анимированный «шлёп» + капли-кляксы разлетаются + искорки
function paintPop(x, y, col, k = 1) {
  fx('fx_splash', x, y, col, { size: 90 * k, dur: 0.42 });
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * Math.PI * 2, v = (120 + Math.random() * 200) * k;
    G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 140, life: 0.45 + Math.random() * 0.3, color: col, size: (4 + Math.random() * 6) * k });
  }
  fx('fx_sparkle', x + (Math.random() - 0.5) * 20, y - 10, '#ffffff', { size: 34 * k, dur: 0.35, rot: 0, grow: 0.4, fade: 0.6 });
}
function poof(s) { if (s.x !== undefined) { burst(s.x, s.y, G.colors[s.color], 8); paintPop(s.x, s.y, G.colors[s.color], 0.8); } sfx('poof'); }

// ---------- обновление ----------
function stepBelt(dt, boost) {
  for (let i = G.belt.length - 1; i >= 0; i--) {
    const s = G.belt[i];
    s.d += SPEED * boost * dt;
    if (s.d >= G.perim && s.hitLap && G.multiLap && (s.laps || 0) < EXTRA_LAPS) {
      s.d -= G.perim; s.hitLap = false; s.laps = (s.laps || 0) + 1;
    }
    if (s.d >= G.perim) {
      G.belt.splice(i, 1);
      finishLoop(s);
      if (G.state !== 'play') break;
      continue;
    }
    s.cd -= dt;
    if (s.cd > 0) continue;
    const p = pathPos(s.d), t = frontTarget(p);
    if (!t || G.grid[t.r][t.c] !== s.color) continue;
    // одно касание — и краска разом заливает всю область своего цвета, пока её не перекроет чужой цвет.
    // Каждая клетка по-прежнему стоит один заряд.
    const cells = G.ice[t.r][t.c] === 1 ? [{ r: t.r, c: t.c, d: 0 }] : floodFrom(t.r, t.c, s.color);
    const n = Math.min(cells.length, s.ammo), far = Math.max(1, cells[n - 1].d), wave = Math.min(0.45, far * 0.03);
    for (let j = 0; j < n; j++) fire(s, cells[j], p, j > 0, cells[j].d / far * wave);
    G.fireT = G.time;
    s.cd = 0.04;
    if (s.ammo <= 0) { G.belt.splice(i, 1); poof(s); }
  }
}
function update(dt) {
  G.toastT = Math.max(0, G.toastT - dt);
  G.shake = Math.max(0, G.shake - dt);
  if (paused) return;
  G.time += dt;
  if (G.state === 'play') G.idle = G.belt.length || G.queue.length || G.proj.length ? 0 : G.idle + dt;

  if (G.state === 'play') {
    if (G.queue.length) {
      let minD = Infinity;
      for (const s of G.belt) minD = Math.min(minD, s.d);
      if ((minD === Infinity || minD >= SPACING - 6) && (G.queue[0].rel || 0) <= 0.04) {
        const s = G.queue.shift();
        s.state = 'belt'; s.d = 0; s.cd = 0.05;
        G.belt.push(s);
      }
    }
    // капли не тянут время: пока никто не красит — едут быстрее, а если красить нечего всем — проносятся
    const idleBelt = G.time - (G.fireT === undefined ? -9 : G.fireT) > 0.15;
    const boost = !idleBelt ? 1 : G.belt.some(q => reachable(q.color).size) ? 2.2 : 4;
    const steps = Math.max(1, Math.ceil(SPEED * boost * dt / (G.cell * 0.8)));   // мелкими шагами, чтобы не проскочить клетку
    for (let k = 0; k < steps && G.state === 'play'; k++) stepBelt(dt / steps, boost);
    if (G.dep.size) { G.dep.forEach(checkDepleted); G.dep.clear(); }
    if (G.left === 0 && G.proj.length === 0) { G.state = 'won'; G.endT = 2.1; SDK.gameplayStop(); sfx('win'); celebrate(); startWave(G.lastCell, -1, 0.5); }
    else if (!hasMoves()) onStuck();
  }
  if (G.state === 'won') {
    G.fin += dt;
    G.endT -= dt;
    if (G.endT <= 0 && !G.shownWin) { G.shownWin = true; onWin(); }
  }

  updateWaves(dt);
  // Затухание отскока пикселей и вспышки
  if (G.pop) {
    for (let r = 0; r < G.h; r++) for (let c = 0; c < G.w; c++) {
      if (G.pop[r] && G.pop[r][c] > 1) G.pop[r][c] = 1 + (G.pop[r][c] - 1) * Math.exp(-dt * 14);
      if (G.flash && G.flash[r] && G.flash[r][c] > 0) G.flash[r][c] = Math.max(0, G.flash[r][c] - dt * 4.5);
    }
  }
  // След краски за каплями: мазок сохнет и исчезает
  updateTrails();
  for (const s of G.belt) lanePaint(s);

  for (let i = G.proj.length - 1; i >= 0; i--) {
    const pr = G.proj[i];
    pr.t += dt / pr.dur;
    if (pr.t >= 1) {
      G.proj.splice(i, 1);
      if (pr.ice) {
        if (G.ice[pr.r][pr.c] === 2) G.ice[pr.r][pr.c] = 0;
        burst(pr.tx, pr.ty, '#d8f4ff', 8); sfx('ice');
      } else {
        paintCell(pr.r, pr.c, pr.v);
        // вместо кляксы — лёгкий фонтанчик частиц: цветные искры вверх и белая искорка (не каждый раз)
        const rb = rainbowOn();
        for (let k = 0; k < (rb ? 7 : 5); k++) {
          const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 90 + Math.random() * 170;
          G.parts.push({ x: pr.tx, y: pr.ty, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.3 + Math.random() * 0.25,
            color: rb ? RAINBOW[Math.floor(Math.random() * 12)] : k ? pr.color : mix(pr.color, '#ffffff', 0.6), size: 2.5 + Math.random() * 3.5 });
        }
        if (Math.random() < 0.35) fx('fx_sparkle', pr.tx + (Math.random() - 0.5) * 10, pr.ty - 6, '#ffffff',
          { size: 22 + Math.random() * 12, dur: 0.35, anim: false, grow: 0.5, fade: 0.6, spin: (Math.random() - 0.5) * 6 });
        G.combo++; G.comboT = 1.1;
        if (G.combo === RAINBOW_COMBO && !G.rainbow) {
          G.rainbow = true;                      // надпись — один раз за уровень, сама радуга — на каждом длинном комбо
          floatText(T('rainbow'), BOARD_X, G.gy + G.cell * G.h * 0.75, '#ffffff', 44, true); sfx('done');
        }
        if (G.time - (G.splatT || 0) > 0.04) { G.splatT = G.time; sfx('splat', G.combo); }
        checkPraise();
      }
    }
  }
  updateJuice(dt);
  tickPourFx(dt);
  tickPourParts(dt);
  updateFx(dt);
  for (let i = G.parts.length - 1; i >= 0; i--) {
    const p = G.parts[i];
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 700 * dt; p.life -= dt;
    if (p.life <= 0) G.parts.splice(i, 1);
  }

  const k = 1 - Math.exp(-dt * 18);
  const place = (s, tx, ty, dir) => {
    s.dir = dir;
    s.kick = Math.max(0, (s.kick || 0) - dt * 8);
    if (s.x === undefined || s.locked) { s.x = tx; s.y = ty; return; }
    s.x += (tx - s.x) * k; s.y += (ty - s.y) * k;
    if (s.state === 'belt' && Math.abs(tx - s.x) + Math.abs(ty - s.y) < 10) s.locked = true;
  };
  G.tubes.forEach((t, i) => {
    if (t.length && t[t.length - 1].hidden) { const s = t[t.length - 1]; s.hidden = false; if (s.x !== undefined) burst(s.x, s.y, G.colors[s.color], 6); }
    const grp = i === G.sel ? topGroup(i) : 0;
    t.forEach((s, j) => place(s, tubeCX(i), tubeSlotY(j) - (j >= t.length - grp ? 11 : 0), 'up'));
  });
  G.slots.forEach((s, j) => { if (s) { const p = slotPos(j); place(s, p.x, p.y, 'up'); } });
  const start = pathPos(0);
  G.queue.forEach(s => {
    const held = (s.rel || 0) > 0;
    if (s.rel !== undefined) {
      const was = s.rel;
      s.rel -= dt;
      if (was > 0 && s.rel <= 0 && s.jar != null) { jarKick(s.jar, 0.6); sfx('pour'); }
    }
    if (held && s.jar != null) { const m = jarMouth(s.jar); place(s, m.x, m.y, 'up'); }
    else place(s, start.x, start.y, 'up');
  });
  // предпросмотр запуска: сколько краски ляжет, если отправить выбранную банку
  G.preview = null;
  if (G.sel >= 0 && G.state === 'play' && !G.bombMode) {
    const t = G.tubes[G.sel];
    if (t.length && isMono(t) && !isLocked(G.sel)) {
      if (G.isChick) {
        const col = t[0].color;
        const segs = G.segments.filter(sg => sg.colorIdx === col && sg.painted < sg.required);
        const totalNeed = segs.reduce((a, sg) => a + (sg.required - sg.painted), 0);
        const ammo = t.reduce((a, s) => a + s.ammo, 0);
        let hint = 'Уже всё закрашено этим цветом';
        if (totalNeed > 0) {
          if (col === 0) hint = 'Закрасит тело, крылья и хохолок!';
          else if (col === 1) hint = 'Закрасит клювик и лапки!';
          else if (col === 2) hint = 'Закрасит глазки цыплёнка!';
          else hint = `Закрасит ${segNames}!`;
        }
        G.preview = {
          color: col,
          fit: Math.min(totalNeed, ammo),
          ammo: ammo,
          hint: hint,
        };
      } else {
        const set = reachable(t[0].color);
        G.preview = { color: t[0].color, set, fit: set.size, ammo: t.reduce((a, s) => a + s.ammo, 0) };
      }
    }
  }

  // прогноз возврата: выбранная банка входит в расчёт, поэтому переполнение видно до запуска
  G.back = G.state === 'play'
    ? backState(G.preview && !G.bombMode && G.sel >= 0 ? G.tubes[G.sel] : null)
    : null;
  if (G.preview && G.back) G.preview.over = G.back.over;

  // кто на кого смотрит: сосед по банке своего цвета — повод улыбнуться
  G.tubes.forEach(t => t.forEach((s, j) => {
    const up = t[j + 1], dn = t[j - 1];
    s.buddy = !s.hidden && ((up && !up.hidden && up.color === s.color) || (dn && !dn.hidden && dn.color === s.color));
    s.look = 0;
  }));
  G.slots.forEach((s, j) => {
    if (!s) return;
    const l = G.slots[j - 1], r = G.slots[j + 1];
    s.buddy = (l && l.color === s.color) || (r && r.color === s.color);
    s.look = (r && r.color === s.color) ? 1 : (l && l.color === s.color) ? -1 : (j < G.slots.length / 2 ? 1 : -1);
  });
  G.tubes.forEach((t, i) => {
    const a = jarAnim(i);
    a.p += dt * 15; a.amp *= Math.exp(-dt * 5.5);
    if (a.amp < 0.002) a.amp = 0;
    // крышка открывается только у той банки, чья очередь выпускать каплю — этапом по баночке
    let lo = Infinity, hi = -Infinity;
    for (const q of G.queue) if (q.jar === i) { lo = Math.min(lo, q.rel || 0); hi = Math.max(hi, q.rel || 0); }
    if (G.pour[i] > 0) G.pour[i] -= dt;
    const open = (hi > -0.35 && lo <= LID_OPEN) ? 1
      : (G.pour[i] > 0) ? 1
      : (i === G.sel && t.length && !isLocked(i)) ? 0.22 : 0;   // выбранная — крышка лишь приподнята, не откинута вбок
    const cur = G.lids[i] || 0;
    G.lids[i] = cur + (open - cur) * (1 - Math.exp(-dt * 11));
  });
  G.belt.forEach(s => { const p = pathPos(s.d); place(s, p.x, p.y, p.dir); });
}

// ---------- отрисовка ----------
const splats = Array.from({ length: 14 }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H, r: 30 + Math.random() * 70,
  c: ['#ffd23f', '#5ad1ff', '#ff5d8f', '#5ccf4a', '#ff9f1c', '#9b5de5'][i % 6], v: 6 + Math.random() * 10 }));

let menuDt = 0;
function drawBackground(dt, menu) {
  if (menu && window.MenuFx) {
    if (screen === 'museum') return;                                    // галерея закрывает фон целиком
    menuDt += dt;
    if (!$('overlay').classList.contains('hidden') && menuDt < 0.1) return;   // под открытым окном фон размыт — хватит 10 кадров в секунду
    MenuFx.draw(ctx, W, H, Math.min(menuDt, 0.1), LAND); menuDt = 0; return;
  }
  // в уровне — фон темы (5 мест художника, меняются каждые 5 уровней), в меню — прежний
  const th = !menu && G && G.opts ? 'bg_t' + (Math.floor((G.opts.level || 0) / 5) % 5) : null;
  const bg = (th && (ART.img(th + (LAND ? '_wide' : '')) || ART.img(th)))
    || ART.img((menu ? 'bg_menu' : 'bg_game') + (LAND ? '_wide' : '')) || ART.img(menu ? 'bg_menu' : 'bg_game');
  if (bg) {
    const k = Math.max(W / bg.width, H / bg.height);
    ctx.drawImage(bg, (W - bg.width * k) / 2, (H - bg.height * k) / 2, bg.width * k, bg.height * k);
    ctx.fillStyle = menu ? 'rgba(18,12,40,0.45)' : 'rgba(18,12,40,0.38)';   // притемняем, чтобы кнопки, поле и белый текст читались на любом фоне
    ctx.fillRect(0, 0, W, H);
    return;
  }
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#231a45'); g.addColorStop(1, '#110d24');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = menu ? 0.16 : 0.07;
  for (const s of splats) {
    if (menu) { s.y -= s.v * dt; if (s.y < -120) { s.y = H + 120; s.x = Math.random() * W; } }
    ctx.fillStyle = s.c;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(s.x + s.r * 0.9, s.y + s.r * 0.5, s.r * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(s.x - s.r * 0.7, s.y + s.r * 0.8, s.r * 0.18, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function render(dt) {
  ctx.setTransform(pxScale, 0, 0, pxScale, 0, 0);
  if (!G || screen !== 'game') { drawBackground(dt, true); return; }
  drawBackground(dt, false);
  if (G.shake > 0) ctx.translate((Math.random() - 0.5) * 14 * G.shake, (Math.random() - 0.5) * 14 * G.shake);
  if (G.zoom > 0.002) {   // наезд камеры на последние клетки
    const z = 1 + 0.12 * G.zoom;
    ctx.translate(BOARD_X, BOARD_Y); ctx.scale(z, z); ctx.translate(-BOARD_X, -BOARD_Y);
  }
  drawHeader();
  drawEasel();
  drawBoardFx();
  drawPalette();
  drawJars();
  drawBoosters();
  for (const s of G.queue) drawDrop(s, s.x, s.y, 'up', (s.rel || 0) > 0 ? JAR_DROP : BELT_DROP);
  // капля скачет по желобку как мультяшная клякса: сплющивается при приземлении, вытягивается в прыжке,
  // и на каждом приземлении шлёпает пятно краски в след
  for (const s of G.belt) {
    const HOP = 0.34, u = ((G.time + (s.id || 0) * 0.137) / HOP) % 1, h = Math.sin(u * Math.PI);
    if (s.hopU !== undefined && u < s.hopU && !s.hidden) {
      G.trailDrops = G.trailDrops || [];
      for (let k = 0; k < 8; k++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 3, v = 25 + Math.random() * 45;
        G.trailDrops.push({ x: s.x, y: s.y + 14, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 2 + Math.random() * 3.6, col: G.colors[s.color], t0: G.time, life: 4 });   // брызги тоже сохнут и уходят
      }
      if (Math.random() < 0.35) fx('fx_splash', s.x, s.y + 10, G.colors[s.color], { size: TRAIL_W * 2.2, dur: 0.3 });
      if (s === G.belt[0] && Math.random() < 0.7) sfx('brush');      // звук: мазок кисти по мольберту (audio)
    }
    s.hopU = u;
    const land = Math.max(0, 1 - h / 0.35);                    // 1 — в момент касания
    const sx = 1 + 0.24 * land - 0.1 * h, sy = 1 - 0.22 * land + 0.14 * h;
    ctx.save(); ctx.translate(s.x, s.y + 22);                  // опора — низ капли
    ctx.translate(0, -h * 11);
    ctx.rotate((s.dir === 'left' ? -1 : s.dir === 'right' ? 1 : 0) * 0.12 * h);
    ctx.scale(sx, sy);
    ctx.translate(-s.x, -s.y - 22);
    drawDrop(s, s.x, s.y, s.dir, BELT_DROP);
    ctx.restore();
  }
  drawSplats();                                    // кляксы поверх холста, в том же стиле, что след (без обводки)
  // снаряд краски летит по дуге и тянется по ходу полёта, как капля жидкости
  for (const pr of G.proj) {
    if (pr.t < 0) continue;
    const pos = t => { const d = Math.hypot(pr.tx - pr.x, pr.ty - pr.y), h = pr.arc || Math.min(70, d * 0.22);
      return { x: pr.x + (pr.tx - pr.x) * t, y: pr.y + (pr.ty - pr.y) * t - Math.sin(Math.PI * t) * h }; };
    const p = pos(pr.t), q = pos(Math.max(0, pr.t - 0.06));
    const ang = Math.atan2(p.y - q.y, p.x - q.x), sp = Math.min(1, Math.hypot(p.x - q.x, p.y - q.y) / 18);
    const rb = rainbowOn(), col = pr.ice ? '#d8f4ff' : rb ? rainbowCol(pr.r + pr.c) : pr.color;
    // брызги-хвост
    for (let k = 1; k <= 3; k++) {
      const b = pos(Math.max(0, pr.t - 0.07 * k));
      ctx.fillStyle = rb ? rainbowCol(pr.r + pr.c - k * 2) : col; ctx.globalAlpha = 0.8 - k * 0.2;
      ctx.beginPath(); ctx.arc(b.x, b.y, 6 - k * 1.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang);
    const L = 10 + 9 * sp, Wd = 10 - 2 * sp;
    const drop = grow => { ctx.beginPath(); ctx.moveTo(-L - grow, 0);
      ctx.quadraticCurveTo(-L * 0.2, -Wd - grow, Wd * 0.4, -Wd - grow);
      ctx.arc(Wd * 0.4, 0, Wd + grow, -Math.PI / 2, Math.PI / 2);
      ctx.quadraticCurveTo(-L * 0.2, Wd + grow, -L - grow, 0); ctx.closePath(); };
    drop(2.2); ctx.fillStyle = INK; ctx.fill();
    drop(0); ctx.fillStyle = col; ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.ellipse(Wd * 0.3, -Wd * 0.45, Wd * 0.38, Wd * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (const p of G.parts) {
    ctx.globalAlpha = Math.min(1, p.life * 2);
    // капля краски: тянется по скорости (капля-«слеза»), снизу темнее, сверху блик
    const sp = Math.hypot(p.vx, p.vy), r = p.size / 2, st = Math.min(2.6, 1 + sp / 380);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.vy, p.vx));
    ctx.fillStyle = p.color[0] === '#' ? shade(p.color, -0.25) : p.color;
    ctx.beginPath(); ctx.ellipse(-r * (st - 1) * 0.5, r * 0.12, r * st, r * 0.95, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.ellipse(-r * (st - 1) * 0.5, 0, r * st * 0.94, r * 0.82, 0, 0, Math.PI * 2); ctx.fill();
    if (r > 2) { ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.ellipse(r * 0.2, -r * 0.35, r * 0.4 * Math.min(st, 1.6), r * 0.22, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  drawFx();
  drawJuice();
  drawTutorial();
  drawToast();
}

function fitStr(str, size, maxW, weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  if (ctx.measureText(str).width <= maxW) return str;
  while (str.length > 4 && ctx.measureText(str + '…').width > maxW) str = str.slice(0, -1);
  return str + '…';
}
function text(str, x, y, size, color = '#fff', align = 'center', weight = 800, outline = true) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (outline) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, size * 0.2);
    ctx.strokeStyle = INK;
    ctx.strokeText(str, x, y + size * 0.1);
    ctx.strokeText(str, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function roundButton(x, y, r, c1, c2) {
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.arc(x, y + 5, r + 3, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createLinearGradient(0, y - r, 0, y + r);
  g.addColorStop(0, c1); g.addColorStop(1, c2);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(x, y - r * 0.5, r * 0.6, r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
}

function drawHeader() {
  const back = ART.img('back');
  if (back) ctx.drawImage(back, 22, 20, 68, 68);
  else { roundButton(56, 54, 30, '#8a7dff', '#5b4ee0'); text('◀', 54, 55, 26); }
  const o = G.opts;
  const title = o.special ? o.title : o.daily ? T('dailyTitle') : o.custom ? T('customTitle') : T('level', { n: o.level + 1 });
  // название и плашка «Сложный / Финал альбома» — одной строкой по центру, между кнопкой «назад» и монетами
  const label = G.P.boss ? '★ ' + T('boss') : G.P.hard ? T('hard') : '';
  ctx.font = `900 38px ${FONT}`; const tw = ctx.measureText(title).width;
  ctx.font = `800 17px ${FONT}`; const bw = label ? ctx.measureText(label).width + 26 : 0, gap = label ? 14 : 0;
  const room = 2 * Math.min(BOARD_X - 104, W - 160 - BOARD_X), hk = Math.min(1, room / (tw + gap + bw)), hx = BOARD_X - (tw + gap + bw) * hk / 2;
  text(title, hx + tw * hk / 2, 42, 38 * hk, '#ffd23f', 'center', 900);
  if (label) {
    const x = hx + (tw + gap) * hk, w = bw * hk, h = 30 * hk;
    ctx.fillStyle = G.P.boss ? '#9b5de5' : '#e0365f';
    rr(x, 42 - h / 2, w, h, h / 2); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    text(label, x + w / 2, 42, 17 * hk, '#fff', 'center', 800);
  }
  const freeSlots = G.slots.filter(s => !s).length;
  text(`${T('easel', { a: G.belt.length + G.queue.length, b: BELT_CAP })}  ·  ${T('palette', { a: freeSlots, b: G.slots.length })}`, BOARD_X, 84, 19, '#d8d0ff', 'center', 700);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  const cx0 = W - 146;
  rr(cx0, 32, 124, 46, 23); ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  const coin = ART.img('coin');
  if (coin) { ctx.drawImage(coin, cx0 + 6, 37, 34, 34); text(String(save.coins), cx0 + 78, 55, 24, '#ffd23f', 'center', 900); }
  else text(`● ${save.coins}`, cx0 + 62, 55, 24, '#ffd23f', 'center', 900);
}

// мольберт: деревянная рама, по которой едут капли
function drawEasel() {
  const { L, R, T: Tp, B } = G.path;
  const fr = ART.img('easel');
  if (fr) {
    const o = FRAME_OUT;
    ART.nine(ctx, fr, L - o, Tp - o, R - L + o * 2, B - Tp + o * 2, FRAME_S * fr.width / 240, FRAME_D);   // разметка рамы задана для 240 px, спрайт может быть крупнее
  } else {
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = FRAME_OUT * 2 + 6;
    rr(L, Tp, R - L, B - Tp, RAIL_R); ctx.stroke();
    ctx.strokeStyle = '#b07440'; ctx.lineWidth = FRAME_OUT * 2;
    rr(L, Tp, R - L, B - Tp, RAIL_R); ctx.stroke();
    ctx.strokeStyle = '#6d3f1d'; ctx.lineWidth = RAIL_W * 2;      // выемка
    rr(L, Tp, R - L, B - Tp, RAIL_R); ctx.stroke();
  }
}
// =====================================================================
// Движок мультяшного раскрашивания: скетч-раскраска + живая заливка краской
// =====================================================================
function initArtCanvases() {
  const w = G.w * G.cell, h = G.h * G.cell;
  G.artW = w; G.artH = h;
  G.colorCanvas = document.createElement('canvas'); G.colorCanvas.width = w; G.colorCanvas.height = h;
  G.sketchCanvas = document.createElement('canvas'); G.sketchCanvas.width = w; G.sketchCanvas.height = h;
  G.maskCanvas = document.createElement('canvas'); G.maskCanvas.width = w; G.maskCanvas.height = h;
  G.compCanvas = document.createElement('canvas'); G.compCanvas.width = w; G.compCanvas.height = h;
  G.maskCtx = G.maskCanvas.getContext('2d');
  G.compCtx = G.compCanvas.getContext('2d');
  G.splats = [];

  renderArtBuffers();
}

function renderArtBuffers() {
  const w = G.artW, h = G.artH;
  if (!G.colorCanvas || !G.sketchCanvas) return;
  const cCtx = G.colorCanvas.getContext('2d');
  const sCtx = G.sketchCanvas.getContext('2d');
  cCtx.clearRect(0, 0, w, h);
  sCtx.clearRect(0, 0, w, h);

  const smooth = smoothArt(G.art.id, () => {
    if (G && G.colorCanvas) renderArtBuffers();
  });
  const sketch = sketchArt(G.art.id, () => {
    if (G && G.sketchCanvas) renderArtBuffers();
  });

  if (smooth && smooth.complete && smooth.naturalWidth > 0) {
    // 1. Полноцветная чистая иллюстрация
    cCtx.drawImage(smooth, 0, 0, w, h);

    // 2. Карандашная раскраска (эскиз)
    if (sketch && sketch.complete && sketch.naturalWidth > 0) {
      sCtx.drawImage(sketch, 0, 0, w, h);
    } else {
      sCtx.save();
      // Конвертируем в мягкий карандашный скетч с контрастным контуром
      sCtx.filter = 'grayscale(100%) contrast(130%) brightness(108%) opacity(45%)';
      sCtx.drawImage(smooth, 0, 0, w, h);
      sCtx.filter = 'none';

      // Мягкий контур раскраски
      sCtx.strokeStyle = 'rgba(50, 35, 70, 0.22)';
      sCtx.lineWidth = 1.2;
      for (let r = 0; r < G.h; r++) for (let c = 0; c < G.w; c++) {
        const v0 = G.orig[r][c];
        if (v0 < 0) continue;
        const x = c * G.cell, y = r * G.cell;
        if (r === 0 || G.orig[r - 1][c] !== v0) { sCtx.beginPath(); sCtx.moveTo(x, y); sCtx.lineTo(x + G.cell, y); sCtx.stroke(); }
        if (r === G.h - 1 || G.orig[r + 1][c] !== v0) { sCtx.beginPath(); sCtx.moveTo(x, y + G.cell); sCtx.lineTo(x + G.cell, y + G.cell); sCtx.stroke(); }
        if (c === 0 || G.orig[r][c - 1] !== v0) { sCtx.beginPath(); sCtx.moveTo(x, y); sCtx.lineTo(x, y + G.cell); sCtx.stroke(); }
        if (c === G.w - 1 || G.orig[r][c + 1] !== v0) { sCtx.beginPath(); sCtx.moveTo(x + G.cell, y); sCtx.lineTo(x + G.cell, y + G.cell); sCtx.stroke(); }
      }
      sCtx.restore();
    }
  } else {
    // Векторная плавная мультяшная иллюстрация
    renderVectorArt(cCtx, sCtx, w, h);
  }

  // Восстанавливаем маску краски для уже раскрашенных элементов
  if (G.maskCtx) {
    G.maskCtx.clearRect(0, 0, w, h);
    if (G.isChick) {
      for (const seg of G.segments) {
        if (seg.painted > 0) {
          for (let k = 0; k < seg.painted; k++) applyChickSplat(seg, false);
        }
      }
    } else {
      for (let r = 0; r < G.h; r++) for (let c = 0; c < G.w; c++) {
        if (G.paintT[r][c] > 0) applyPaintSplat(r, c, G.orig[r][c], false);
      }
    }
  }
}

function renderVectorArt(cCtx, sCtx, w, h) {
  const cell = G.cell;
  // Слой плавных цветовых форм (без пиксельной решетки)
  for (let r = 0; r < G.h; r++) for (let c = 0; c < G.w; c++) {
    const v = G.orig[r][c];
    if (v < 0) continue;
    const x = c * cell, y = r * cell, col = G.colors[v];
    const mx = x + cell / 2, my = y + cell / 2;
    const rad = cell * 0.72;

    // Сочный цвет
    cCtx.fillStyle = col;
    cCtx.beginPath(); cCtx.arc(mx, my, rad, 0, Math.PI * 2); cCtx.fill();
    if (r > 0 && G.orig[r - 1][c] === v) cCtx.fillRect(x + 1, y - 2, cell - 2, cell);
    if (c > 0 && G.orig[r][c - 1] === v) cCtx.fillRect(x - 2, y + 1, cell, cell - 2);

    // Блик и тень
    cCtx.fillStyle = 'rgba(255,255,255,0.32)';
    cCtx.beginPath(); cCtx.ellipse(mx - cell * 0.16, my - cell * 0.16, cell * 0.22, cell * 0.1, -0.4, 0, Math.PI * 2); cCtx.fill();
    cCtx.fillStyle = 'rgba(0,0,0,0.12)';
    cCtx.beginPath(); cCtx.ellipse(mx, y + cell - 3, cell * 0.35, cell * 0.12, 0, 0, Math.PI * 2); cCtx.fill();

    // Скетч раскраски
    sCtx.fillStyle = '#f7f3ea';
    sCtx.beginPath(); sCtx.arc(mx, my, rad, 0, Math.PI * 2); sCtx.fill();
    if (r > 0 && G.orig[r - 1][c] === v) sCtx.fillRect(x + 1, y - 2, cell - 2, cell);
    if (c > 0 && G.orig[r][c - 1] === v) sCtx.fillRect(x - 2, y + 1, cell, cell - 2);
    sCtx.strokeStyle = 'rgba(60, 45, 75, 0.2)';
    sCtx.lineWidth = 1.2;
    sCtx.stroke();
    // Деликатная точка цвета
    sCtx.fillStyle = col; sCtx.globalAlpha = 0.55;
    sCtx.beginPath(); sCtx.arc(mx, my, Math.max(2, cell * 0.14), 0, Math.PI * 2); sCtx.fill();
    sCtx.globalAlpha = 1;
  }

  // Мультяшный контур
  cCtx.strokeStyle = INK; cCtx.lineWidth = Math.max(3, cell * 0.14); cCtx.lineCap = 'round';
  for (let r = 0; r < G.h; r++) for (let c = 0; c < G.w; c++) {
    const v = G.orig[r][c];
    if (v < 0) continue;
    const x = c * cell, y = r * cell;
    if (r === 0 || G.orig[r - 1][c] !== v) { cCtx.beginPath(); cCtx.moveTo(x, y); cCtx.lineTo(x + cell, y); cCtx.stroke(); }
    if (r === G.h - 1 || G.orig[r + 1][c] !== v) { cCtx.beginPath(); cCtx.moveTo(x, y + cell); cCtx.lineTo(x + cell, y + cell); cCtx.stroke(); }
    if (c === 0 || G.orig[r][c - 1] !== v) { cCtx.beginPath(); cCtx.moveTo(x, y); cCtx.lineTo(x, y + cell); cCtx.stroke(); }
    if (c === G.w - 1 || G.orig[r][c + 1] !== v) { cCtx.beginPath(); cCtx.moveTo(x + cell, y); cCtx.lineTo(x + cell, y + cell); cCtx.stroke(); }
  }
}

function applyPaintSplat(r, c, v, spawnBurst = true) {
  if (!G.maskCtx) return;
  const cell = G.cell;
  const cx = (c + 0.5) * cell, cy = (r + 0.5) * cell;
  const rad = cell * 0.95;
  const m = G.maskCtx;

  m.save();
  m.fillStyle = '#fff';

  // 1. Ядро кляксы краски
  m.beginPath();
  m.arc(cx, cy, rad, 0, Math.PI * 2);
  m.fill();

  // 2. Лучи и брызги краски
  const R = rng(r * 31 + c * 17 + v * 97);
  const nDrops = 6 + Math.floor(R() * 4);
  for (let k = 0; k < nDrops; k++) {
    const ang = k * (Math.PI * 2 / nDrops) + (R() - 0.5) * 0.5;
    const dist = rad * (0.85 + R() * 0.5);
    const dropR = rad * (0.22 + R() * 0.25);
    const dx = cx + Math.cos(ang) * dist;
    const dy = cy + Math.sin(ang) * dist;

    m.beginPath();
    m.arc(dx, dy, dropR, 0, Math.PI * 2);
    m.fill();

    m.beginPath();
    m.moveTo(cx + Math.cos(ang - 0.35) * (rad * 0.7), cy + Math.sin(ang - 0.35) * (rad * 0.7));
    m.lineTo(dx, dy);
    m.lineTo(cx + Math.cos(ang + 0.35) * (rad * 0.7), cy + Math.sin(ang + 0.35) * (rad * 0.7));
    m.closePath();
    m.fill();
  }

  // 3. Слияние с уже раскрашенными соседними пятнами (эффект заливки)
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const nr = r + dr, nc = c + dc;
    if (nr >= 0 && nr < G.h && nc >= 0 && nc < G.w && G.paintT[nr][nc] > 0) {
      const nx = (nc + 0.5) * cell, ny = (nr + 0.5) * cell;
      m.lineWidth = rad * 1.25;
      m.lineCap = 'round';
      m.strokeStyle = '#fff';
      m.beginPath();
      m.moveTo(cx, cy);
      m.lineTo(nx, ny);
      m.stroke();
    }
  }
  m.restore();

  if (spawnBurst) {
    G.splats.push({
      x: G.gx + cx, y: G.gy + cy,
      col: G.colors[v], rad: rad, t: G.time,
    });
  }
}

function applyChickSplat(seg, spawnBurst = true) {
  if (!G.maskCtx) return;
  const m = G.maskCtx;
  const tx = seg.target.x, ty = seg.target.y;
  const rad = seg.id === 'body' ? 80 : seg.id === 'head' ? 70 : seg.id === 'beak' ? 42 : seg.id === 'eyes' ? 45 : 55;

  m.save();
  m.fillStyle = '#ffffff';

  // Пятно жидкой краски
  m.beginPath();
  m.arc(tx, ty, rad, 0, Math.PI * 2);
  m.fill();

  // Для глазок красим оба глаза сразу
  if (seg.id === 'eyes') {
    m.beginPath(); m.arc(147, 130, 34, 0, Math.PI * 2); m.fill();
    m.beginPath(); m.arc(219, 126, 34, 0, Math.PI * 2); m.fill();
  }

  // Брызги и капли краски вокруг центра удара
  const nDrops = 8;
  for (let k = 0; k < nDrops; k++) {
    const ang = k * (Math.PI * 2 / nDrops) + (Math.random() - 0.5) * 0.4;
    const dist = rad * (0.8 + Math.random() * 0.5);
    const dropR = rad * (0.2 + Math.random() * 0.22);
    const dx = tx + Math.cos(ang) * dist;
    const dy = ty + Math.sin(ang) * dist;

    m.beginPath();
    m.arc(dx, dy, dropR, 0, Math.PI * 2);
    m.fill();

    m.beginPath();
    m.moveTo(tx + Math.cos(ang - 0.4) * (rad * 0.6), ty + Math.sin(ang - 0.4) * (rad * 0.6));
    m.lineTo(dx, dy);
    m.lineTo(tx + Math.cos(ang + 0.4) * (rad * 0.6), ty + Math.sin(ang + 0.4) * (rad * 0.6));
    m.closePath();
    m.fill();
  }

  // Если все капли для сегмента собраны — заливаем контур этого сегмента с запасом
  if (seg.painted >= seg.required) {
    if (seg.id === 'head') { m.beginPath(); m.ellipse(178, 125, 110, 95, 0, 0, Math.PI * 2); m.fill(); }
    else if (seg.id === 'body') { m.beginPath(); m.ellipse(178, 225, 125, 115, 0, 0, Math.PI * 2); m.fill(); }
    else if (seg.id === 'wing_l') { m.beginPath(); m.ellipse(92, 205, 55, 65, -0.3, 0, Math.PI * 2); m.fill(); }
    else if (seg.id === 'wing_r') { m.beginPath(); m.ellipse(267, 164, 60, 75, 0.4, 0, Math.PI * 2); m.fill(); }
    else if (seg.id === 'beak') { m.beginPath(); m.ellipse(188, 154, 45, 38, 0, 0, Math.PI * 2); m.fill(); }
    else if (seg.id === 'feet') { m.beginPath(); m.ellipse(171, 294, 90, 45, 0, 0, Math.PI * 2); m.fill(); }
  }

  // Если весь уровень завершён — открываем 100% площади картины
  if (G.left === 0) {
    m.fillRect(0, 0, G.artW, G.artH);
  }

  m.restore();

  if (spawnBurst && G.splats) {
    G.splats.push({
      x: G.gx + tx, y: G.gy + ty,
      col: G.colors[seg.colorIdx], rad: rad, t: G.time,
    });
  }
}

function drawChickHints(ctx, gx, gy) {
  const selCol = G.preview ? G.preview.color : null;
  const time = G.time || 0;

  for (const seg of G.segments) {
    if (seg.painted >= seg.required) continue;
    const isTarget = selCol !== null && selCol === seg.colorIdx;
    const colHex = G.colors[seg.colorIdx];
    const tx = gx + seg.target.x;
    const ty = gy + seg.target.y;

    // Пульсирующая подсветка, если выбрана подходящая банка
    if (isTarget) {
      const pulse = 1 + Math.sin(time * 8) * 0.16;
      ctx.save();
      ctx.strokeStyle = colHex;
      ctx.lineWidth = 4;
      ctx.shadowColor = colHex;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(tx, ty, 30 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Иконка-капелька с подсказкой цвета
    const bob = isTarget ? Math.sin(time * 10) * 5 : 0;
    drawDropletBadge(ctx, tx, ty - 6 + bob, colHex, isTarget);
  }
}

function drawDropletBadge(ctx, x, y, colHex, isBig = false) {
  const r = isBig ? 13 : 9.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = colHex;
  ctx.strokeStyle = INK;
  ctx.lineWidth = isBig ? 3.5 : 2.5;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.3);
  ctx.bezierCurveTo(r * 0.7, -r * 0.7, r, -r * 0.2, r, r * 0.3);
  ctx.arc(0, r * 0.3, r, 0, Math.PI);
  ctx.bezierCurveTo(-r, -r * 0.2, -r * 0.7, -r * 0.7, 0, -r * 1.3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.beginPath();
  ctx.arc(-r * 0.3, r * 0.1, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------- сочность: комбо, кольца, надписи, конфетти ----------
const PRAISE = [[15, 'praise1'], [35, 'praise2'], [60, 'praise3'], [100, 'praise4']];
// Волна по готовым клеткам: расходится кругом от точки, клетки подпрыгивают и вспыхивают.
// v — номер цвета (только его клетки) или -1 — вся картина.
function startWave(from, v, flash) {
  const o = from || { r: (G.h - 1) / 2, c: (G.w - 1) / 2 };
  G.waves.push({ r: o.r, c: o.c, v, flash, d: -0.5, speed: Math.hypot(G.w, G.h) / 0.85 });
}
function updateWaves(dt) {
  for (let i = G.waves.length - 1; i >= 0; i--) {
    const q = G.waves[i], a = q.d, b = q.d += q.speed * dt;
    for (let r = 0; r < G.h; r++) for (let c = 0; c < G.w; c++) {
      if (G.orig[r][c] < 0 || G.grid[r][c] >= 0 || !G.paintT[r][c] || (q.v >= 0 && G.orig[r][c] !== q.v)) continue;
      const d = Math.hypot(r - q.r, c - q.c);
      if (d > a && d <= b) { G.pop[r][c] = Math.max(G.pop[r][c], 1.45); G.flash[r][c] = Math.max(G.flash[r][c], q.flash); }
    }
    if (q.d > Math.hypot(G.w, G.h)) G.waves.splice(i, 1);
  }
}
// Финал: сетка растворяется, а картина «оживает» — пружинит, как желе
function drawBoardFx() {
  const u = G.state === 'won' ? G.fin - 0.8 : -1;
  if (u <= 0) { drawBoard(); return; }
  const k = Math.sin(u * 13) * Math.exp(-u * 3.2) * 0.07, x = G.gx + G.cell * G.w / 2, y = G.gy + G.cell * G.h;
  ctx.save();
  ctx.translate(x, y); ctx.scale(1 + k, 1 - k); ctx.translate(-x, -y);
  drawBoard();
  ctx.restore();
}
// ---------- последние клетки: время замедляется, камера чуть наезжает на картину ----------
// Живёт только в кадре игрока (frame), бот-валидатор через step() идёт в обычном темпе.
const SLOW_CELLS = 10, SLOW_MAX = 2.2;   // за сколько клеток до конца, потолок замедления в секундах
function slowmo(dt) {
  const rest = G.totalCells - G.painted;
  const on = !paused && rest > 0 && rest <= SLOW_CELLS && G.slowT < SLOW_MAX && G.proj.some(p => p.t >= 0);
  if (on) G.slowT += dt;
  // камера держится на картине до конца волны, потом плавно отъезжает
  const hold = on || (G.slowT > 0 && G.state === 'won' && G.fin < 0.5);
  G.zoom += ((hold ? 1 : 0) - G.zoom) * (1 - Math.exp(-dt * (hold ? 7 : 4)));
  G.slow += ((on ? 0.28 : 1) - G.slow) * (1 - Math.exp(-dt * 14));
  return G.slow;
}
// ---------- радуга: длинное комбо красит летящие капли и искры во все цвета ----------
const RAINBOW = ['#ff4d5e', '#ff8a1f', '#ffc21f', '#b8e02c', '#3fd45f', '#22d6b4', '#2bb8ff', '#4b7bff', '#8d5bff', '#d24bff', '#ff4fc3', '#ff4f8f'];
const RAINBOW_COMBO = 60;
const rainbowOn = () => G.combo >= RAINBOW_COMBO && (G.combo - RAINBOW_COMBO) % 180 < 60 && G.comboT > 0;   // вспышками по 60 клеток, иначе приедается
const rainbowCol = k => RAINBOW[((Math.floor(G.time * 14 + k) % 12) + 12) % 12];
// ---------- живые глаза мем-персонажей ----------
// Глаз оживает, когда вокруг зрачка всё закрашено: следит за каплями, моргает, на победе смотрит на игрока.
function eyeReady(e) {
  const x1 = Math.max(e[0] + e[2], e[5] + e[2]), y1 = Math.max(e[1] + e[3], e[7] + e[3]);
  for (let r = Math.min(e[1], e[6]); r < y1; r++) for (let c = Math.min(e[0], e[4]); c < x1; c++)
    if (!G.paintT[r] || !G.paintT[r][c]) return false;
  return true;
}
function drawEyes() {
  const E = G.art.eyes;
  if (!E) return;
  const { gx, gy, cell } = G, look = G.look;
  // куда смотреть: ведущая капля на рамке → выбранная банка → лениво по сторонам
  let tx = 0, ty = 0;
  const cx = gx + cell * G.w / 2, cy = gy + cell * G.h * 0.45, lead = G.belt[0];
  if (G.state !== 'won') {
    if (lead) { tx = (lead.x - cx) / (cell * G.w * 0.5); ty = (lead.y - cy) / (cell * G.h * 0.5); }
    else if (G.sel >= 0) { tx = (tubeCX(G.sel) - cx) / (cell * G.w * 0.5); ty = LAND ? 0 : 1; }
    else { tx = Math.sin(G.time * 0.7) * 0.9; ty = Math.sin(G.time * 0.43) * 0.5; }
  }
  const clamp = v => Math.max(-1, Math.min(1, v)), ease = 1 - Math.exp(-Math.max(0, G.time - look.t) * 9);
  look.t = G.time;
  look.x += (clamp(tx) - look.x) * ease; look.y += (clamp(ty) - look.y) * ease;
  const b = (G.time + 1.3) % 3.4, blink = G.state === 'won' ? 0 : b < 0.16 ? Math.sin(b / 0.16 * Math.PI) : 0;
  const wow = 1 + 0.35 * Math.max(0, 1 - (G.time - look.wow) / 0.5);          // цвет закрыт — зрачки расширяются
  for (const e of E.list) {
    if (!eyeReady(e)) continue;
    const [x, y, w, h, x0, x1, y0, y1] = e;
    ctx.fillStyle = E.fill;
    ctx.fillRect(gx + x * cell - 0.3, gy + y * cell - 0.3, w * cell + 0.6, h * cell + 0.6);
    const px = x0 + (x1 - x0) * (look.x + 1) / 2, py = y0 + (y1 - y0) * (look.y + 1) / 2;
    const pw = w * cell * wow, ph = Math.max(2, h * cell * wow * (1 - blink * 0.9));
    ctx.fillStyle = E.pupil;
    ctx.fillRect(gx + (px + w / 2) * cell - pw / 2, gy + (py + h / 2) * cell - ph / 2, pw, ph);
    if (w > 1 && E.pupil !== '#ffffff' && E.pupil !== '#fff8ec' && blink < 0.3) {   // блик, чтобы взгляд был живым
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(gx + (px + w / 2) * cell - pw / 2 + cell * 0.25, gy + (py + h / 2) * cell - ph / 2 + cell * 0.25, cell * 0.6, cell * 0.6);
    }
  }
}
function checkPraise() {
  const next = PRAISE[G.praised];
  if (!next || G.combo < next[0]) return;
  if (G.time - (G.praiseT === undefined ? -9 : G.praiseT) < 0.45) return;   // большая заливка набирает комбо мгновенно: похвалы по очереди
  G.praiseT = G.time;
  while (PRAISE[G.praised + 1] && G.combo >= PRAISE[G.praised + 1][0]) G.praised++;   // сразу самая сильная из заслуженных
  const best = PRAISE[G.praised++];
  G.floats = G.floats.filter(f => !f.praise);
  floatText(T(best[1]), BOARD_X, G.gy + G.cell * G.h / 2, ['#ffd23f', '#5ad1ff', '#ff5d8f', '#7ef29a'][G.praised - 1], 52 + G.praised * 6, true);
  G.floats[G.floats.length - 1].praise = true;
  sfx('praise', G.praised); buzz(25);
  G.shake = Math.max(G.shake, 0.12 + G.praised * 0.04);
}
function floatText(str, x, y, color, size = 30, big = false) {
  G.floats.push({ str, x, y, color, size, t: 0, life: big ? 1.3 : 1.0, big });
}
function celebrate() {
  G.shine = 0;
  const cols = G.colors.concat(['#ffd23f', '#ffffff', '#ff5d8f']);
  for (let i = 0; i < 140; i++) {
    G.confetti.push({
      x: Math.random() * W, y: -20 - Math.random() * H * 0.4, vx: (Math.random() - 0.5) * 120, vy: 160 + Math.random() * 240,
      rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, w: 8 + Math.random() * 8, h: 5 + Math.random() * 6,
      c: cols[i % cols.length], sway: Math.random() * 6,
    });
  }
  buzz([30, 50, 60]);
}
function updateJuice(dt) {
  if (G.comboT > 0) { G.comboT -= dt; if (G.comboT <= 0) { G.combo = 0; G.praised = 0; } }
  for (let i = G.rings.length - 1; i >= 0; i--) { G.rings[i].t += dt * 3.2; if (G.rings[i].t >= 1) G.rings.splice(i, 1); }
  for (let i = G.floats.length - 1; i >= 0; i--) { const f = G.floats[i]; f.t += dt; if (f.t >= f.life) G.floats.splice(i, 1); }
  for (let i = G.confetti.length - 1; i >= 0; i--) {
    const c = G.confetti[i];
    c.x += (c.vx + Math.sin(G.time * 3 + c.sway) * 60) * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
    if (c.y > H + 30) G.confetti.splice(i, 1);
  }
  if (G.shine >= 0) { G.shine += dt * 1.4; if (G.shine > 1.6) G.shine = -1; }
  if (G.taps) for (let i = G.taps.length - 1; i >= 0; i--) { G.taps[i].t += dt * 3.4; if (G.taps[i].t >= 1) G.taps.splice(i, 1); }
}
function drawJuice() {
  ctx.save();
  // кольцо под пальцем убрано по просьбе пользователя (G.taps ещё ведётся, но не рисуется)
  if (false && G.taps) for (const r of G.taps) {
    const k = 1 - r.t;
    ctx.globalAlpha = k * (r.dead ? 0.4 : 0.75);
    ctx.lineWidth = 6 * k + 1.5;
    ctx.strokeStyle = r.dead ? '#b9b0d8' : '#ffd23f';
    ctx.beginPath(); ctx.arc(r.x, r.y, 14 + r.t * 34, 0, Math.PI * 2); ctx.stroke();
    if (!r.dead && r.t < 0.5) {
      ctx.globalAlpha = (0.5 - r.t) * 0.8;
      ctx.fillStyle = '#fff6d0';
      ctx.beginPath(); ctx.arc(r.x, r.y, 12 * (1 - r.t * 2) + 4, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  // кольца от удара капли
  for (const r of G.rings) {
    if (r.t < 0) continue;
    ctx.globalAlpha = (1 - r.t) * 0.9;
    ctx.strokeStyle = r.color; ctx.lineWidth = 5 * (1 - r.t) + 1;
    ctx.beginPath(); ctx.arc(r.x, r.y, G.cell * (0.4 + r.t * 0.9) * (r.k || 1), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // блик по готовой картине
  if (G.shine >= 0) {
    const x0 = G.gx - 80 + (G.cell * G.w + 160) * Math.min(1, G.shine), w = G.cell * G.w, h = G.cell * G.h;
    ctx.save();
    ctx.beginPath(); ctx.rect(G.gx, G.gy, w, h); ctx.clip();
    const g = ctx.createLinearGradient(x0 - 60, 0, x0 + 60, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.65)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.translate(0, 0); ctx.fillRect(x0 - 60, G.gy, 120, h);
    ctx.restore();
  }
  // счётчик комбо у края картины
  if (G.combo >= 6 && G.state === 'play') {
    const a = Math.min(1, G.comboT * 2), sc = 1 + Math.max(0, G.comboT - 0.9) * 2;
    ctx.globalAlpha = a;
    ctx.save(); ctx.translate(G.path.R - 10, G.path.T + 4); ctx.scale(sc, sc); ctx.rotate(0.12);
    text('×' + G.combo, 0, 0, 30, rainbowOn() ? rainbowCol(0) : '#ffd23f', 'right', 900);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  // всплывающие надписи: выпрыгивают, держатся, уплывают
  for (const f of G.floats) {
    const p = f.t / f.life;
    const pop = p < 0.15 ? 0.4 + p / 0.15 * 0.8 : p < 0.25 ? 1.2 - (p - 0.15) / 0.1 * 0.2 : 1;
    ctx.globalAlpha = p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1;
    ctx.save(); ctx.translate(f.x, f.y - (f.big ? 20 : 50) * p); ctx.scale(pop, pop); ctx.rotate(f.big ? Math.sin(f.t * 8) * 0.03 : 0);
    text(f.str, 0, 0, f.size, f.color, 'center', 900);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  // конфетти
  for (const c of G.confetti) {
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot); ctx.scale(1, Math.cos(c.rot * 1.7));
    ctx.fillStyle = c.c; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    ctx.restore();
  }
  ctx.restore();
}

// ---------- след краски за каплей ----------
// Мазок кисти, а не трубка: полупрозрачная основа + «волоски» разных оттенков + брызги.
// След свежий и яркий у капли, дальше сохнет: тускнеет, истончается и исчезает за TRAIL_LIFE.
const TRAIL_DRY = 0.2, TRAIL_LIFE = 30, TRAIL_STEP = 7, TRAIL_W = 27;   // на всю ширину желобка рамы — краска заливает его целиком
const BRISTLES = [[-0.38, -0.2], [-0.14, 0.14], [0.1, -0.08], [0.34, 0.22]];   // [смещение поперёк, оттенок]
const LANE_N = 520;   // ячеек краски вдоль всего желобка (в долях пути — переживает смену раскладки)
function makePaintLayer() {
  G.trails = []; G.dryStrokes = []; paintBake = null;
  G.lane = { col: new Array(LANE_N).fill(null), t: new Float32Array(LANE_N), pr: new Float32Array(LANE_N), wb: new Float32Array(LANE_N), blob: new Uint8Array(LANE_N), sid: new Int32Array(LANE_N) };
}
// капля красит дорожку под собой: ОДНА полоса на всех, капли одного цвета просто подкрашивают её заново.
// Нажим кисти и виляние задаются при покраске — каждый проход ложится по-своему, хаотично
function lanePaint(s) {
  const L = G.lane; if (!L || s.hidden) return;
  const len = G.rail.len, k = Math.floor(((s.d % len + len) % len) / len * LANE_N) % LANE_N;
  if (s.laneSeed === undefined || s.d < (s.laneD || 0)) { s.laneSeed = Math.random() * 1000; s.laneK = k; if (G.laneGone) delete G.laneGone[(s.id || 0) + 1]; }
  s.laneD = s.d;
  const col = G.colors[s.color];
  let j = s.laneK, guard = 0;
  while (guard++ < 40) {
    // клетку, уже покрашенную этим цветом, следующие капли не перекрашивают: иначе поверх первого мазка
    // ложится второй со сдвигом — выглядит как шлейф за каждой каплей
    const fresh = L.col[j] !== col;
    if (fresh) {
      const z = j + s.laneSeed;
      const lift = smooth01((noise1(z * 0.032 + 90) - 0.3) / 0.12);   // кисть отрывается: ~четверть пути без краски
      L.pr[j] = (noise1(z * 0.09) * 0.7 + noise1(z * 0.37) * 0.3) * lift;
      L.wb[j] = noise1(z * 0.13 + 50) - 0.5;
      L.blob[j] = L.pr[j] > 0.3 && Math.random() < 0.014 ? 1 + Math.floor(Math.random() * 3) : 0;   // 1..3 — разный вид кляксы
      if (L.blob[j]) {
        const p = pathPos(j / LANE_N * len);
        fx('fx_splash', p.x, p.y, col, { size: TRAIL_W * 2.6, dur: 0.3 });
      }
    }
    if (fresh) { L.col[j] = col; L.t[j] = G.time; L.sid[j] = (s.id || 0) + 1; }   // sid — чей это мазок
    if (j === k) break;
    j = (j + 1) % LANE_N;
  }
  s.laneK = k;
}
let laneBuf = null;
// дорожка рисуется в свой слой: там краска плотная, потом из неё «выедаются» тонкие места (разная плотность мазка,
// высохшая краска тоньше), и слой кладётся на раму — краска просвечивает неравномерно, как настоящий мазок
function drawLane() {
  const L = G.lane; if (!L || !L.col.some(Boolean)) return;
  const main = ctx, cv = main.canvas;
  if (!laneBuf || laneBuf.width !== cv.width || laneBuf.height !== cv.height) { laneBuf = document.createElement('canvas'); laneBuf.width = cv.width; laneBuf.height = cv.height; }
  const bc = laneBuf.getContext('2d');
  bc.setTransform(1, 0, 0, 1, 0, 0); bc.clearRect(0, 0, laneBuf.width, laneBuf.height); bc.setTransform(main.getTransform());
  ctx = bc;
  try { drawLaneBody(L); } finally { ctx = main; }
  main.save(); main.setTransform(1, 0, 0, 1, 0, 0); main.globalAlpha = 0.95; main.drawImage(laneBuf, 0, 0); main.restore();
}
const LANE_HOLD = 1.5, LANE_DRY = 1.5;   // мазок ушедшей капли держится LANE_HOLD с, потом тает за LANE_DRY с
function drawLaneBody(L) {
  const len = G.rail.len, Wf = TRAIL_W * 0.95;   // ширина желобка: краска заполняет его, но не вылезает
  const P = [];
  for (let k = 0; k <= LANE_N; k++) P.push(pathPos(k % LANE_N / LANE_N * len));
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // цвет мазка ровный: никакой «мокрой» светлой полосы, которая ползёт за каплей и темнеет по очереди
  const colAt = k => shade(L.col[k], -0.08);
  const off = k => {
    const a = P[(k + LANE_N - 1) % LANE_N], b = P[k + 1], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, o = L.wb[k] * Wf * 0.12;
    return { x: P[k].x - (b.y - a.y) / l * o, y: P[k].y + (b.x - a.x) / l * o };
  };
  const seg = (k, wk, ox, style, alpha) => {
    const c = L.col[k], n = (k + 1) % LANE_N;
    if (!c || L.pr[k] < 0.3) return;
    const w = Wf * Math.min(1, 0.5 + (L.pr[k] - 0.3) * 1.2);
    const a = off(k), b = L.col[n] === c && L.pr[n] >= 0.3 ? off(n) : { x: a.x + 0.01, y: a.y };
    const nx = -(b.y - a.y), ny = b.x - a.x, l = Math.hypot(nx, ny) || 1, o = ox * w / 2;
    ctx.globalAlpha = alpha; ctx.strokeStyle = style; ctx.lineWidth = Math.max(1, w * wk);
    ctx.beginPath(); ctx.moveTo(a.x + nx / l * o, a.y + ny / l * o); ctx.lineTo(b.x + nx / l * o, b.y + ny / l * o); ctx.stroke();
  };
  const wetK = k => 1 - smooth01((G.time - L.t[k]) / TRAIL_DRY);
  // 1) нижний край краски чуть темнее — объём без обводки
  for (let k = 0; k < LANE_N; k++) if (L.col[k]) seg(k, 1, 0.06, shade(colAt(k), -0.22), 1);
  // 2) тело мазка
  for (let k = 0; k < LANE_N; k++) if (L.col[k]) seg(k, 0.88, -0.03, colAt(k), 1);
  // 3) следы ворсинок кисти: тонкие тёмные и светлые полосы вдоль мазка, рвутся
  for (let r = 0; r < 6; r++) {
    const ox = (r / 5 - 0.5) * 1.3, dark = r % 2 === 0;
    for (let k = 0; k < LANE_N; k++) {
      if (!L.col[k] || noise1(k * 0.21 + r * 7.7) < 0.45) continue;
      seg(k, 0.06, ox, shade(colAt(k), dark ? -0.16 : -0.08), 0.35);
    }
  }
  // 4) мокрый глянец: мягкий светлый тон по верху мазка, пока краска не высохла (уходит за TRAIL_DRY)
  // (светлой полосы по мазку нет — мокрая краска просто ярче, см. colAt)
  // кляксы и брызги вокруг них — там, где кисть надавила сильнее всего
  for (let k = 0; k < LANE_N; k++) {
    if (!L.blob[k] || !L.col[k]) continue;
    const p = off(k), c = colAt(k), kind = L.blob[k], R0 = Wf * (0.22 + 0.1 * kind + 0.08 * hash1(k));
    ctx.globalAlpha = 1;
    // тело: несколько слипшихся пятен разного размера
    const nb = 3 + kind * 2;
    for (let q = 0; q < nb; q++) {
      const a = hash1(k * 7 + q) * 6.28, d = R0 * 0.55 * hash1(k * 3 + q * 1.3), r = R0 * (0.45 + 0.5 * hash1(k * 5 + q));
      const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      ctx.fillStyle = shade(c, -0.2); ctx.beginPath(); ctx.arc(x, y + r * 0.12, r, 0, 6.29); ctx.fill();
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r * 0.9, 0, 6.29); ctx.fill();
    }
    // разлёт: капли разной величины, дальние мельче, некоторые вытянуты лучом от центра
    const nd = 4 + kind * 3;
    for (let q = 0; q < nd; q++) {
      const a = hash1(k * 11 + q * 2.1) * 6.28, t = hash1(k * 13 + q), d = R0 * (1.1 + 1.6 * t), r = Math.max(1, R0 * 0.32 * (1.2 - t));
      const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y, r * (1 + t), r, a, 0, 6.29); ctx.fill();
    }
    // блик, пока мокрая
    // та же фактура, что у мазка: ворсинки вдоль хода кисти, только поверх уже лежащей краски
    {
      const a0 = P[(k + LANE_N - 2) % LANE_N], b0 = P[(k + 2) % LANE_N], l0 = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1;
      const tx = (b0.x - a0.x) / l0, ty = (b0.y - a0.y) / l0, span = R0 * 2.4;
      ctx.globalCompositeOperation = 'source-atop'; ctx.lineCap = 'round';
      for (let q = 0; q < 7; q++) {
        const o = (q / 6 - 0.5) * span, h0 = (hash1(k * 17 + q) - 0.5) * span * 0.6, h1 = span * (0.3 + 0.5 * hash1(k * 19 + q));
        const cx = p.x - ty * o + tx * h0, cy = p.y + tx * o + ty * h0;
        ctx.globalAlpha = 0.35; ctx.strokeStyle = shade(c, q % 2 ? -0.08 : -0.16); ctx.lineWidth = Math.max(1, Wf * 0.06);
        ctx.beginPath(); ctx.moveTo(cx - tx * h1, cy - ty * h1); ctx.lineTo(cx + tx * h1, cy + ty * h1); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  // разная прозрачность: мягкие пятна «выедают» краску — где-то густо, где-то тонко; высохшая тоньше
  ctx.globalCompositeOperation = 'destination-out';
  // высыхание: мазок капли, ушедшей с рамы, тает ЦЕЛИКОМ за LANE_DRY (не по очереди за персонажем)
  const alive = new Set(G.belt.map(b => (b.id || 0) + 1));
  const gone = G.laneGone = G.laneGone || {};
  const dryF = k => {
    const id = L.sid[k]; if (!id || alive.has(id)) return 0;
    if (gone[id] === undefined) gone[id] = G.time;
    return smooth01((G.time - gone[id] - LANE_HOLD) / LANE_DRY);
  };
  for (let k = 0; k < LANE_N; k++) {
    if (!L.col[k]) continue;
    const f = dryF(k); if (f <= 0) continue;
    if (f >= 1) { L.col[k] = null; L.blob[k] = 0; L.sid[k] = 0; continue; }
    const p = P[k];
    ctx.globalAlpha = f; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(p.x, p.y, Wf * (L.blob[k] ? 1.7 : 0.9), 0, Math.PI * 2); ctx.fill();
  }
  for (let k = 0; k < LANE_N; k += 2) {
    if (!L.col[k]) continue;
    const thin = Math.max(0, noise1(k * 0.11 + 7) * 1.3 - 0.45) * 0.4;
    if (thin < 0.03) continue;
    const p = off(k), r = Wf * (0.45 + 0.35 * hash1(k * 2.2));
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, `rgba(0,0,0,${Math.min(0.7, thin)})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
  // мелкие брызги вдоль дорожки (детерминированно по ячейке — не мигают)
  for (let k = 0; k < LANE_N; k += 2) {
    if (!L.col[k] || dryF(k) > 0) continue;
    const n2 = (k + 6) % LANE_N, edge = (L.pr[k] >= 0.3) !== (L.pr[n2] >= 0.3);   // край мазка — кисть брызнула
    if (hash1(k * 1.7 + 3) > (edge ? 0.5 : 0.1)) continue;
    const cnt = edge ? 3 : 1;
    for (let q = 0; q < cnt; q++) {
      const p = P[(k + q * 2) % LANE_N], a = hash1(k * 5.1 + q) * 6.28, d = Wf * (0.1 + 0.32 * hash1(k * 2.9 + q)), r = 0.8 + 3.2 * Math.pow(hash1(k * 4.4 + q), 2);
      ctx.globalAlpha = 0.9; ctx.fillStyle = colAt(k);
      ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore(); ctx.globalAlpha = 1;
}
function trailAdd(s, p) {
  if (!s.trail || s.d < (s.trailD || 0)) {             // новый запуск капли — новый мазок
    s.trail = { col: G.colors[s.color], pts: [], dots: [] };
    G.trails.push(s.trail);
  }
  s.trailD = s.d;
  const tr = s.trail, last = tr.pts[tr.pts.length - 1];
  if (last && Math.hypot(p.x - last.x, p.y - last.y) < TRAIL_STEP) return;
  tr.pts.push({ x: p.x, y: p.y, t: G.time, j: Math.random() - 0.5 });
  if (Math.random() < 0.12) {
    const a = Math.random() * Math.PI * 2, d = 10 + Math.random() * 12;
    tr.dots.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r: 1.5 + Math.random() * 3, t: G.time });
  }
}
function updateTrails() {
  // мазок высох — переезжает в засохшую краску: она остаётся на мольберте до конца уровня
  G.dryStrokes = G.dryStrokes || [];
  G.trails = G.trails.filter(tr => {
    if (!tr.pts.length) return false;
    if (G.time - tr.pts[tr.pts.length - 1].t < TRAIL_DRY + 0.5) return true;
    G.dryStrokes.push(tr); tr.baked = false;
    // капля всё ещё едет — продолжит новый мазок
    for (const s of G.belt) if (s.trail === tr) s.trail = null;
    return false;
  });
}
// плевки краски на холсте: клякса с лучами и брызгами, втягивается в клетку
function drawSplats(c = ctx) {
  if (G.splats) G.splats.length = 0;   // кляксы при закрашивании убраны (просьба пользователя) — только частицы
  if (!G.splats || !G.splats.length) return;
  G.splats = G.splats.filter(sp => G.time - sp.t0 < (sp.life || 0.32));
  for (const sp of G.splats) {
    if (G.time < sp.t0) continue;                            // с задержкой (волна от кляксы)
    const v = (G.time - sp.t0) / (sp.life || 0.32);
    const grow = v < 0.18 ? v / 0.18 : 1 - (v - 0.18) / 0.82;   // резко шлёпнулась, потом втягивается
    const R0 = G.cell * (0.55 + 0.75 * grow) * (sp.k || 1);
    c.save(); c.translate(sp.x, sp.y);
    const shape = (gr, dy) => {
      c.beginPath();
      const N = 48, pts = [];
      for (let k = 0; k < N; k++) {
        const a = k / N * Math.PI * 2, n = Math.sin(a * 5 + sp.seed) * 0.18 + Math.sin(a * 3 + sp.seed * 2) * 0.1 + Math.max(0, Math.sin(a * 7 + sp.seed * 3)) ** 6 * 0.35;
        const r = R0 * (1 + n + Math.cos(a - sp.a) * 0.2) + gr;
        pts.push([Math.cos(a) * r, Math.sin(a) * r + dy]);
      }
      const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const m0 = mid(pts[N - 1], pts[0]); c.moveTo(m0[0], m0[1]);
      for (let k = 0; k < N; k++) { const q = pts[k], m = mid(q, pts[(k + 1) % N]); c.quadraticCurveTo(q[0], q[1], m[0], m[1]); }
      c.closePath();
    };
    c.globalAlpha = Math.min(1, (1 - v) * 3);
    shape(0, R0 * 0.06); c.fillStyle = shade(sp.col, -0.28); c.fill();     // тень снизу — как у следа
    shape(-R0 * 0.08, -R0 * 0.02); c.fillStyle = sp.col; c.fill();
    for (let k = 0; k < 4; k++) {                                          // капельки-сателлиты, без обводки
      const a = sp.a + (k - 1.5) * 0.5, d = R0 * (1.35 + 0.35 * (k % 2)) * (0.6 + grow * 0.6);
      c.fillStyle = sp.col; c.beginPath(); c.arc(Math.cos(a) * d, Math.sin(a) * d, 2.8, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = mix(sp.col, '#ffffff', 0.35);
    c.beginPath(); c.ellipse(-R0 * 0.25, -R0 * 0.3, R0 * 0.32, R0 * 0.14, -0.4, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.9)';
    c.beginPath(); c.ellipse(-R0 * 0.32, -R0 * 0.36, R0 * 0.1, R0 * 0.06, -0.4, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  c.globalAlpha = 1;
}
let trailBuf = null;
let paintBake = null;
const hash1 = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const noise1 = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash1(i) * (1 - u) + hash1(i + 1) * u; };
// мазок кисти: подложка во всю ширину желобка + полосы от ворсинок, рваные края и сухие просветы.
// wetAt(q) — 1 мокрая, 0 высохла (цвет темнеет, полосы гаснут)
function brushStroke(c, tr, wetAt) {
  const P = tr.pts, n = P.length;
  if (n < 2) return;
  const seed = tr.seed || (tr.seed = Math.random() * 100), Wf = TRAIL_W * 1.62;
  const N = [], D = [0];
  for (let q = 0; q < n; q++) {
    const a = P[Math.max(0, q - 1)], b = P[Math.min(n - 1, q + 1)];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    N.push([-(b.y - a.y) / l, (b.x - a.x) / l]);
    if (q) D.push(D[q - 1] + Math.hypot(P[q].x - P[q - 1].x, P[q].y - P[q - 1].y));
  }
  const colAt = q => mix(shade(tr.col, -0.22), tr.col, Math.round(wetAt(q) * 8) / 8);
  // ОДИН мазок, но неровный: «нажим» кисти гуляет — где-то густо во весь желобок, где-то тонко и с пропусками,
  // где-то шлепок-клякса; середина мазка виляет поперёк желобка
  const press = q => noise1(D[q] * 0.011 + seed) * 0.75 + noise1(D[q] * 0.05 + seed * 2) * 0.25;
  const wob = q => (noise1(D[q] * 0.017 + seed * 3) - 0.5) * Wf * 0.35;
  const startK = q => smooth01(D[q] / 22);
  c.lineCap = 'round'; c.lineJoin = 'round';
  for (let q = 0; q < n - 1; q++) {
    const pr = press(q);
    if (pr < 0.3) continue;                                    // кисть оторвалась — не докрасили
    const w = Wf * Math.min(1.05, 0.35 + (pr - 0.3) * 1.5) * startK(q);
    if (w < 1) continue;
    const o0 = wob(q), o1 = wob(q + 1);
    c.globalAlpha = 0.55 + 0.4 * Math.min(1, (pr - 0.3) * 2.5); c.strokeStyle = colAt(q); c.lineWidth = w;
    c.beginPath(); c.moveTo(P[q].x + N[q][0] * o0, P[q].y + N[q][1] * o0); c.lineTo(P[q + 1].x + N[q + 1][0] * o1, P[q + 1].y + N[q + 1][1] * o1); c.stroke();
  }
  // редкие тонкие волоски-полосы только внутри мазка (без парных линий по краям)
  for (let k = 0; k < 5; k++) {
    const u = hash1(seed + k * 9.1) - 0.5, lw = 1.4 + 1.6 * hash1(seed + k);
    for (let q = 0; q < n - 1; q++) {
      const pr = press(q); if (pr < 0.42) continue;
      if (noise1(D[q] * 0.06 + k * 17 + seed) < 0.55) continue;
      const half = Wf * Math.min(1.05, 0.35 + (pr - 0.3) * 1.5) * 0.4, o0 = wob(q) + u * half * 2, o1 = wob(q + 1) + u * half * 2;
      c.globalAlpha = 0.35 * (0.5 + 0.5 * wetAt(q)) * startK(q);
      c.strokeStyle = hash1(seed + k * 4) < 0.5 ? shade(colAt(q), -0.2) : mix(colAt(q), '#ffffff', 0.18);
      c.lineWidth = lw;
      c.beginPath(); c.moveTo(P[q].x + N[q][0] * o0, P[q].y + N[q][1] * o0); c.lineTo(P[q + 1].x + N[q + 1][0] * o1, P[q + 1].y + N[q + 1][1] * o1); c.stroke();
    }
  }
  // кляксы: там, где нажим максимальный, — шлепок с брызгами (детерминированно, не мигает)
  const blob = ART.fx('fx_splat', colAt(n - 1));
  for (let q = 0; q < n; q += 3) {
    const h = hash1(seed + q * 0.37);
    if (h > 0.06 || press(q) < 0.5) continue;
    const sz = Wf * (0.9 + 0.7 * hash1(seed + q)), cx = P[q].x + N[q][0] * wob(q), cy = P[q].y + N[q][1] * wob(q);
    c.globalAlpha = 0.9 * startK(q);
    if (blob) {
      const im = ART.fx('fx_splat', colAt(q));
      c.save(); c.translate(cx, cy); c.rotate(hash1(seed + q * 3) * 6.28); c.drawImage(im, -sz / 2, -sz / 2, sz, sz); c.restore();
    } else { c.fillStyle = colAt(q); c.beginPath(); c.arc(cx, cy, sz * 0.35, 0, Math.PI * 2); c.fill(); }
  }
  c.globalAlpha = 1;
}

function drawTrails() {
  // краска только на раме мольберта: не вылетает на фон
  const len = G.rail && G.rail.len;
  if (!len) return drawTrailsInner();
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let k = 0; k < 64; k++) { const p = pathPos(k / 64 * len); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  // кольцо желобка (с небольшим запасом): краска и брызги не вылезают на планки рамы
  const m = TRAIL_W * 0.75;
  const rp = (x, y, w, h, r) => { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
  ctx.save(); ctx.beginPath();
  rp(x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m, m * 1.6);
  rp(x0 + m, y0 + m, x1 - x0 - 2 * m, y1 - y0 - 2 * m, 4);
  ctx.clip('evenodd');
  drawTrailsInner();
  ctx.restore();
}
function drawTrailsInner() {
  drawLane();
  const drops = G.trailDrops || [];
  const cv = ctx.canvas;
  const b0 = trailBuf && trailBuf.getContext('2d');
  // засохшая краска — запечена в слой (в координатах мольберта), рисуется одной картинкой
  const dry = G.dryStrokes || [];
  if (dry.length) {
    const sc = ctx.getTransform().a;
    if (!paintBake || Math.abs(paintBake.sc - sc) > 0.01) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      const fr = [G.gx - 90, G.gy - 90, G.gx + G.grid[0].length * G.cell + 90, G.gy + G.grid.length * G.cell + 90];
      [x0, y0, x1, y1] = fr;
      const cnv = document.createElement('canvas');
      cnv.width = Math.ceil((x1 - x0) * sc); cnv.height = Math.ceil((y1 - y0) * sc);
      paintBake = { cnv, sc, x0, y0, w: x1 - x0, h: y1 - y0 };
      dry.forEach(tr => { tr.baked = false; });
    }
    const bc = paintBake.cnv.getContext('2d');
    for (const tr of dry) {
      if (tr.baked) continue;
      bc.setTransform(paintBake.sc, 0, 0, paintBake.sc, -paintBake.x0 * paintBake.sc, -paintBake.y0 * paintBake.sc);
      brushStroke(bc, tr, () => 0);
      tr.baked = true;
    }
    ctx.globalAlpha = 0.9;
    ctx.drawImage(paintBake.cnv, paintBake.x0, paintBake.y0, paintBake.w, paintBake.h);
    ctx.globalAlpha = 1;
  }
  void b0;
  if ((!G.trails || !G.trails.length) && !drops.length) return;
  if (!trailBuf || trailBuf.width !== cv.width || trailBuf.height !== cv.height) { trailBuf = document.createElement('canvas'); trailBuf.width = cv.width; trailBuf.height = cv.height; }
  const b = trailBuf.getContext('2d');
  const flush = a => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.drawImage(trailBuf, 0, 0); ctx.restore(); };
  const begin = () => { b.setTransform(1, 0, 0, 1, 0, 0); b.clearRect(0, 0, trailBuf.width, trailBuf.height); b.setTransform(ctx.getTransform()); b.lineCap = 'round'; b.lineJoin = 'round'; };
  for (const tr of G.trails) {
    if (tr.pts.length < 2) continue;
    begin();
    brushStroke(b, tr, q => 1 - smooth01((G.time - tr.pts[q].t) / TRAIL_DRY));
    flush(0.9);
  }
  // брызги: вылетают из-под капли, шлёпаются пятнышком, высыхают и тают
  const DL = 4;
  G.trailDrops = drops.filter(d => G.time - d.t0 < (d.life || DL));
  if (G.trailDrops.length) {
    begin();
    for (const d of G.trailDrops) {
      const tau = G.time - d.t0, TL = 0.28, life = d.life || DL;
      if (tau < TL) {
        const x = d.x + d.vx * tau, y = d.y + d.vy * tau + 600 * tau * tau;
        b.fillStyle = d.col; b.beginPath(); b.arc(x, y, d.r, 0, Math.PI * 2); b.fill();
        b.fillStyle = 'rgba(255,255,255,0.8)'; b.beginPath(); b.arc(x - d.r * 0.3, y - d.r * 0.3, d.r * 0.3, 0, Math.PI * 2); b.fill();
      } else {
        const k = 1 - (tau - TL) / (life - TL), x = d.x + d.vx * TL, y = d.y + d.vy * TL + 600 * TL * TL;
        const sp = 1 + 0.5 * Math.min(1, (tau - TL) * 8), rr = d.r * sp * smooth01(k / 0.4);
        if (rr < 0.4) continue;
        // высыхает за 0,3 с до цвета мазка дорожки (shade -0.08), дальше цвет не меняется
        b.fillStyle = mix(d.col, shade(d.col, -0.08), smooth01((tau - TL) / 0.3));
        b.beginPath(); b.ellipse(x, y, rr, rr * 0.8, 0, 0, Math.PI * 2); b.fill();
      }
    }
    flush(0.9);
  }
}

// подсказка нераскрашенной клетки: бледный оттенок своего цвета — сразу видно, какой цвет куда нужен
const grayCache = {};
function grayHint(hex) {
  if (grayCache[hex]) return grayCache[hex];
  return grayCache[hex] = mix(hex, '#ffffff', 0.6);
}
function drawBoard() {
  const { gx, gy, cell, w, h } = G;

  drawTrails();

  // Рама под холстом
  ctx.fillStyle = INK;
  rr(gx - 14, gy - 14, cell * w + 28, cell * h + 28, 12); ctx.fill();

  // Чистый теплый художественный холст
  const bgGrad = ctx.createLinearGradient(gx, gy, gx, gy + cell * h);
  bgGrad.addColorStop(0, '#fdfbf7');
  bgGrad.addColorStop(1, '#f4efe4');
  ctx.fillStyle = bgGrad;
  rr(gx - 11, gy - 11, cell * w + 22, cell * h + 22, 10); ctx.fill();

  // Мягкая внутренняя тень от рамы
  ctx.strokeStyle = 'rgba(30, 20, 15, 0.12)';
  ctx.lineWidth = 3;
  rr(gx - 9, gy - 9, cell * w + 18, cell * h + 18, 8); ctx.stroke();

  // 1. СТИЛИЗОВАННЫЙ ОБЪЁМНЫЙ ПИКСЕЛЬ-АРТ
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const origV = G.orig[r][c];
      if (origV < 0) continue;

      const isPainted = G.grid[r][c] < 0 && !!G.paintT[r][c];   // цвет появляется, когда долетела краска, а не в момент выстрела
      const x = gx + c * cell, y = gy + r * cell;
      const col = G.colors[origV];
      const pop = (G.pop && G.pop[r] && G.pop[r][c]) ? G.pop[r][c] : 1;
      const flash = (G.flash && G.flash[r] && G.flash[r][c]) ? G.flash[r][c] : 0;

      const sz = cell * pop;
      const px = x + (cell - sz) / 2;
      const py = y + (cell - sz) / 2;
      const cr = Math.max(4, Math.floor(cell * 0.22));

      if (PIX_FLAT) {
        // образец нового стиля (?pix=1): плоские квадраты без скруглений и бликов, как в эталоне заказчика;
        // нераскрашенная клетка — бледный оттенок своего цвета, сетка рисуется поверх всей картины
        ctx.fillStyle = isPainted ? col : grayHint(col);
        // на 0,6 px внахлёст: иначе на дробных координатах между клетками проступают светлые швы-линии
        const ov = pop === 1 ? 0.6 : 0;
        ctx.fillRect(px, py, sz + ov, sz + ov);
        if (isPainted && flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash * 0.8})`; ctx.fillRect(px, py, sz, sz); }
      } else if (isPainted) {
        // РАСКРАШЕННЫЙ ПИКСЕЛЬ: яркий, объёмный лаковый глянец
        ctx.save();
        ctx.fillStyle = col;
        rr(px + 1, py + 1, sz - 2, sz - 2, cr);
        ctx.fill();

        // Нижняя мягкая тень (3D рельеф)
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        ctx.beginPath();
        ctx.ellipse(px + sz * 0.5, py + sz - 2.5, sz * 0.38, sz * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();

        // Верхний левый блик (глянцевая конфета/краска)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.beginPath();
        ctx.ellipse(px + sz * 0.3, py + sz * 0.28, sz * 0.22, sz * 0.12, -0.4, 0, Math.PI * 2);
        ctx.fill();

        // Вспышка при попадании капли
        if (flash > 0) {
          ctx.fillStyle = `rgba(255, 255, 255, ${flash * 0.8})`;
          rr(px + 1, py + 1, sz - 2, sz - 2, cr);
          ctx.fill();
        }
        ctx.restore();
      } else {
        // НЕРАСКРАШЕННЫЙ ПИКСЕЛЬ: чистый холст, контур и аккуратная цветная точка
        ctx.save();
        ctx.fillStyle = '#faf7ed';
        rr(px + 1, py + 1, sz - 2, sz - 2, cr);
        ctx.fill();

        ctx.strokeStyle = 'rgba(40, 25, 60, 0.18)';
        ctx.lineWidth = 1.3;
        rr(px + 1, py + 1, sz - 2, sz - 2, cr);
        ctx.stroke();

        ctx.fillStyle = col;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.arc(px + sz / 2, py + sz / 2, Math.max(3.5, cell * 0.18), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Подсветка целей при выбранной банке
      if (!isPainted && G.preview && G.preview.color === origV) {
        const pulse = 0.6 + 0.38 * Math.sin(G.time * 7);
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 3.5;
        ctx.shadowColor = col;
        ctx.shadowBlur = 10;
        rr(px + 1, py + 1, sz - 2, sz - 2, cr);
        ctx.stroke();
        ctx.fillStyle = `rgba(255, 255, 255, ${pulse * 0.25})`;
        rr(px + 1, py + 1, sz - 2, sz - 2, cr);
        ctx.fill();
        ctx.restore();
      }

      // Лёд
      const iceImg = ART.img('ice');
      if (G.ice[r][c] && iceImg) {
        ctx.globalAlpha = G.ice[r][c] === 1 ? 0.9 : 0.45;
        ctx.drawImage(iceImg, x, y, cell, cell);
        ctx.globalAlpha = 1;
      } else if (G.ice[r][c]) {
        ctx.fillStyle = G.ice[r][c] === 1 ? 'rgba(190,235,255,0.85)' : 'rgba(190,235,255,0.48)';
        rr(x + 1, y + 1, cell - 2, cell - 2, 6); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(x + cell * 0.25, y + cell * 0.7); ctx.lineTo(x + cell * 0.7, y + cell * 0.25); ctx.stroke();
      }
    }
  }

  drawEyes();
  // тонкая сетка между клетками (стиль ?pix=1)
  if (PIX_FLAT) {
    ctx.save();
    if (G.state === 'won') ctx.globalAlpha = Math.max(0, 1 - G.fin * 1.6);
    // линии сетки ровно по пикселям экрана — без «мерцающих» полос разной толщины
    const m = ctx.getTransform(), k = m.a || 1;
    const sx = v => (Math.round(v * k + m.e) + 0.5 - m.e) / k, sy = v => (Math.round(v * k + m.f) + 0.5 - m.f) / k;
    ctx.strokeStyle = 'rgba(25,18,40,0.32)'; ctx.lineWidth = 1 / k;
    ctx.beginPath();
    for (let r = 0; r <= h; r++) { const y = sy(gy + r * cell); ctx.moveTo(gx, y); ctx.lineTo(gx + w * cell, y); }
    for (let c = 0; c <= w; c++) { const x = sx(gx + c * cell); ctx.moveTo(x, gy); ctx.lineTo(x, gy + h * cell); }
    ctx.stroke();
    ctx.restore();
  }
  // 2. Чёткий внешний мультяшный контур вокруг пиксель-арта
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(3, cell * 0.14);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const v = G.orig[r][c];
    if (v < 0) continue;
    const x = gx + c * cell, y = gy + r * cell;
    if (r === 0 || G.orig[r - 1][c] < 0) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + cell, y); ctx.stroke(); }
    if (r === h - 1 || G.orig[r + 1][c] < 0) { ctx.beginPath(); ctx.moveTo(x, y + cell); ctx.lineTo(x + cell, y + cell); ctx.stroke(); }
    if (c === 0 || G.orig[r][c - 1] < 0) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + cell); ctx.stroke(); }
    if (c === w - 1 || G.orig[r][c + 1] < 0) { ctx.beginPath(); ctx.moveTo(x + cell, y); ctx.lineTo(x + cell, y + cell); ctx.stroke(); }
  }
  ctx.restore();

  // 3. Активные всплески и летящие брызги краски
  if (G.splats) {
    for (let i = G.splats.length - 1; i >= 0; i--) {
      const sp = G.splats[i];
      const age = G.time - sp.t;
      if (age > 0.4) { G.splats.splice(i, 1); continue; }

      const t = age / 0.4;
      const pop = (1 - t) * (1 + 0.35 * Math.sin(t * Math.PI));

      for (let k = 0; k < 6; k++) {
        const ang = (k * 1.05 + sp.x * 0.1) % (Math.PI * 2);
        const dist = sp.rad * (0.6 + t * 0.65);
        const bRad = sp.rad * (0.22 * pop);
        const bx = sp.x + Math.cos(ang) * dist;
        const by = sp.y + Math.sin(ang) * dist;

        ctx.fillStyle = sp.col;
        ctx.beginPath(); ctx.arc(bx, by, bRad, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath(); ctx.arc(bx - bRad * 0.3, by - bRad * 0.3, bRad * 0.4, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  if (G.bombMode) {
    ctx.strokeStyle = `rgba(255,80,120,${0.5 + 0.4 * Math.sin(G.time * 8)})`;
    ctx.lineWidth = 5;
    rr(gx - 14, gy - 14, cell * w + 28, cell * h + 28, 12); ctx.stroke();
    // предпросмотр радиуса «Кляксы»: та же фигура, что закрасит bomb() (5×5 без углов), — под курсором или по центру
    const BR = 2, A = G.aim;
    let c0 = Math.floor(w / 2), r0 = Math.floor(h / 2);
    if (A && A.x >= gx && A.x < gx + cell * w && A.y >= gy && A.y < gy + cell * h) { c0 = Math.floor((A.x - gx) / cell); r0 = Math.floor((A.y - gy) / cell); }
    const pul = 0.5 + 0.5 * Math.sin(G.time * 6);
    ctx.save();
    for (let r = r0 - BR; r <= r0 + BR; r++) for (let c = c0 - BR; c <= c0 + BR; c++) {
      if (Math.abs(r - r0) === BR && Math.abs(c - c0) === BR) continue;
      if (r < 0 || r >= h || c < 0 || c >= w) continue;
      ctx.fillStyle = `rgba(255,94,140,${0.28 + 0.18 * pul})`;
      ctx.fillRect(gx + c * cell + 1, gy + r * cell + 1, cell - 2, cell - 2);
    }
    // контур фигуры
    const X = c => gx + c * cell, Y = r => gy + r * cell;
    const pts = [[c0 - 1, r0 - 2], [c0 + 2, r0 - 2], [c0 + 2, r0 - 1], [c0 + 3, r0 - 1], [c0 + 3, r0 + 2], [c0 + 2, r0 + 2],
      [c0 + 2, r0 + 3], [c0 - 1, r0 + 3], [c0 - 1, r0 + 2], [c0 - 2, r0 + 2], [c0 - 2, r0 - 1], [c0 - 1, r0 - 1]];
    ctx.beginPath(); pts.forEach(([c, r], k) => k ? ctx.lineTo(X(c), Y(r)) : ctx.moveTo(X(c), Y(r))); ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${0.75 + 0.25 * pul})`; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -G.time * 20; ctx.stroke();
    ctx.setLineDash([]);
    // значок кляксы в центре
    const bimg = ART.img && ART.img('booster_bomb');
    const cxp = X(c0) + cell / 2, cyp = Y(r0) + cell / 2, isz = cell * 1.6 * (0.92 + 0.08 * pul);
    if (bimg) ctx.drawImage(bimg, cxp - isz / 2, cyp - isz / 2, isz, isz);
    ctx.restore();
  }
}

// капля краски: всегда смотрит прямо на нас (в экран), доброжелательная и живая
function dropLife(s) {
  const t = G.time + (s.id % 97) * 0.37;
  const cycle = 3.6 + (s.id % 5) * 0.4;
  const ph = t % cycle;
  return { blink: ph < 0.16, t };
}
function dropEmotion(s) {
  if (s.hidden) return 'hidden';
  if ((s.kick || 0) > 0.12) return 'happy';
  if (s.state === 'belt') return (s.kick || 0) > 0.04 ? 'happy' : 'idle';
  if (s.buddy) return 'happy';
  const L = dropLife(s);
  if (L.blink) return 'sleep';                 // мягкое моргание
  return 'idle';                               // всегда открытый прямой взгляд на игрока
}
function drawDrop(s, x, y, dir, scale = 1) {
  const sprite = s.hidden ? ART.img('drop_hidden') : ART.drop(dropEmotion(s), s.state === 'belt' && rainbowOn() ? rainbowCol(s.id * 3) : G.colors[s.color]);
  if (sprite) {
    const sz = 82 * scale, bob = s.state === 'tube' ? Math.sin(G.time * 2 + s.id) * 1.2 : 0;
    const kick = (s.kick || 0) * 4;
    const kx = dir === 'left' ? kick : dir === 'right' ? -kick : 0, ky = dir === 'up' ? kick : dir === 'down' ? -kick : 0;
    // свечения вокруг капли нет (просьба пользователя): залп виден по подписи и эффектам
    const L = s.hidden ? null : dropLife(s);
    const breath = s.state === 'tube' ? 1 + Math.sin(L ? L.t * 2.2 : 0) * 0.025 : 1;
    ctx.save();
    ctx.translate(x + kx, y - sz * 0.06 + bob + ky);
    // Всегда смотрит прямо на игрока (без поворота вбок)
    ctx.scale(breath, 2 - breath);
    ctx.drawImage(sprite, -sz / 2, -sz * 0.5, sz, sz);
    ctx.restore();
    return;
  }
  const col = s.hidden ? '#8f88b8' : G.colors[s.color], r = DROP_R * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.save();
  ctx.translate(0, (s.kick || 0) * 5);
  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.35);
    ctx.bezierCurveTo(r * 0.5, -r * 0.8, r, -r * 0.3, r, r * 0.2);
    ctx.arc(0, r * 0.2, r, 0, Math.PI);
    ctx.bezierCurveTo(-r, -r * 0.3, -r * 0.5, -r * 0.8, 0, -r * 1.35);
    ctx.closePath();
  };
  shape();
  const g = ctx.createLinearGradient(-r, -r, r, r * 1.2);
  g.addColorStop(0, shade(col, 0.3)); g.addColorStop(1, shade(col, -0.2));
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = s.gold ? '#ffd84a' : INK; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(-r * 0.45, -r * 0.1, r * 0.16, r * 0.3, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // лицо — всегда смотрит прямо на нас (на зрителя)
  const cx = 0, cy = 0.2 * r;
  if (s.hidden) {
    text('?', cx, cy + 1, 24, '#fff', 'center', 900);
  } else {
    for (const ex of [-r * 0.33, r * 0.33]) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(cx + ex, cy - r * 0.3, r * 0.22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(cx + ex, cy - r * 0.3, r * 0.11, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

// Лунка, вырезанная в деревянной палитре: тёмная чаша без ободка, тень под верхним краем,
// светлая кромка дерева снизу — будто выдолблена в самой доске.
function drawCarvedWell(x, y, r) {
  // плоская выемка тоном темнее доски, без теней; тонкая светлая кромка снизу — срез дерева
  ctx.save();
  ctx.fillStyle = '#8a4e22';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,210,140,0.7)';
  ctx.beginPath(); ctx.arc(x, y, r - 1, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  ctx.restore();
}
// лужица краски в лунке: глянцевый диск цвета капли, светлая кромка-мениск и мягкая рябь
function wellPaint(x, y, r, col) {
  const g = ctx.createRadialGradient(x, y - r * 0.15, r * 0.1, x, y, r);
  g.addColorStop(0, shade(col, -0.12)); g.addColorStop(0.7, shade(col, -0.3)); g.addColorStop(1, shade(col, -0.62));
  return g;
}
function drawWellPool(x, y, r, col, seed) {
  // краска в ямке: ровный круг, к краю уходит в темноту ямки — без обводки, не задевает ободок лунки
  ctx.save();
  ctx.fillStyle = wellPaint(x, y, r, col);
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
// капля плавает в лунке: качается на волне, время от времени ныряет в краску и выныривает с брызгами
const SWIM_T = 3.4;
function swimPose(ph) {
  // d — насколько погружена (0 — на плаву, 1 — целиком под краской), sq — сплющивание (+) / вытягивание (−)
  const e = v => v * v * (3 - 2 * v), c = v => Math.max(0, Math.min(1, v));
  if (ph < 0.56) return { d: 0.12 + Math.sin(ph / 0.56 * Math.PI * 2) * 0.05, sq: Math.sin(ph / 0.56 * Math.PI * 4) * 0.04, tilt: Math.sin(ph * 11) * 0.08 };
  if (ph < 0.62) { const v = c((ph - 0.56) / 0.06); return { d: 0.12 - 0.12 * Math.sin(v * Math.PI), sq: -0.12 * Math.sin(v * Math.PI), tilt: 0 }; }   // подпрыгнула перед нырком
  if (ph < 0.72) { const v = c((ph - 0.62) / 0.1); return { d: 0.12 + 1.0 * v * v, sq: -0.15 * v, tilt: 0.2 * v }; }  // ныряет головой вниз… почти
  if (ph < 0.8) return { d: 1.15, sq: 0, tilt: 0 };                                                                     // под краской, идут пузыри
  if (ph < 0.88) { const v = c((ph - 0.8) / 0.08); return { d: 1.15 - 1.5 * e(v), sq: -0.22 * Math.sin(v * Math.PI), tilt: -0.15 * (1 - v) }; }  // выныривает с разгона
  const v = c((ph - 0.88) / 0.12);
  return { d: -0.35 + 0.47 * e(v), sq: 0.2 * Math.sin(v * Math.PI) * (1 - v * 0.5), tilt: Math.sin(v * 9) * 0.1 * (1 - v) };   // плюхнулась обратно, сплющилась
}
function drawWellSwimmer(s, x, y, r, col, j) {
  // капля сидит в краске по пояс, ровно по центру: покачивается, иногда ныряет и выныривает
  const ph = ((G.time + j * 1.37) / SWIM_T) % 1, P = swimPose(ph);
  const sink = Math.max(-0.3, Math.min(1.1, P.d));
  const wl = y + 2;                                          // линия краски
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.rect(x - 40, y - 80, 80, 80 + 2); ctx.clip('nonzero');
  ctx.translate(x, wl + 3 + sink * 24);
  ctx.scale(1 + P.sq, 1 - P.sq);
  drawDrop(s, 0, -16, 'up', 0.47);
  ctx.restore();
  // передний край краски закрывает низ капли: нижняя часть круга под ровной дугой
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.beginPath(); ctx.ellipse(x, wl, r, r * 0.3, 0, Math.PI, 0, true); ctx.lineTo(x + r, y + r); ctx.lineTo(x - r, y + r); ctx.closePath();
  ctx.fillStyle = wellPaint(x, y, r, col); ctx.fill();
  const ring = (t0, dur) => {
    const v = (ph - t0) / dur; if (v < 0 || v > 1) return;
    ctx.globalAlpha = 0.7 * (1 - v); ctx.strokeStyle = shade(col, 0.15); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(x, wl, 4 + v * (r - 4), 1.5 + v * r * 0.3, 0, 0, Math.PI * 2); ctx.stroke();
  };
  ring(0.66, 0.22); ring(0.84, 0.22);
  if (ph > 0.7 && ph < 0.84) {
    ctx.globalAlpha = 1; ctx.fillStyle = shade(col, 0.2);
    for (let k = 0; k < 3; k++) { const v = ((ph - 0.7) / 0.14 * 2 + k / 3) % 1; ctx.beginPath(); ctx.arc(x - 5 + k * 5, wl + 3 - v * 5, 1.4 + (k % 2), 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
  if (ph > 0.84 && ph < 0.97) {                              // брызги краски — без обводки
    const v = (ph - 0.84) / 0.13;
    ctx.save(); ctx.fillStyle = col;
    for (let k = 0; k < 5; k++) {
      const a = -Math.PI / 2 + (k - 2) * 0.55, sp = 16 + (k % 2) * 6;
      ctx.globalAlpha = 1 - v;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * sp * v, wl + Math.sin(a) * sp * v + 30 * v * v, 2.4 - v * 1.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}
// передний край лужицы поверх капли: полупрозрачная краска закрывает низ персонажа
function drawWellFront(x, y, r, col) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  const yy = y + r * 0.28 + Math.sin(G.time * 3 + x) * 1.2;
  ctx.globalAlpha = 0.82; ctx.fillStyle = shade(col, -0.08);
  ctx.beginPath(); ctx.ellipse(x, yy + r, r * 1.1, r, 0, Math.PI, 0); ctx.lineTo(x + r, y + r); ctx.lineTo(x - r, y + r); ctx.fill();
  ctx.globalAlpha = 0.9; ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(x, yy + r, r * 1.1, r, 0, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
  ctx.restore();
}
// палитра художника с лунками для вернувшихся капель
function drawPalette() {
  const n = G.slots.length, w = n * slotStep() + 40, x0 = COLX - w / 2;
  const bk = G.back, over = !!(bk && bk.over);
  const bar = ART.img('palette_bar');
  if (bar) {   // деревянная палитра (Codex): 3 куска — концы-полукруги (56 % высоты) и растягиваемая середина
    const bx = x0 - 26, by = SLOT_Y - 48, bw = w + 52, bh = 98;   // с запасом: крайние лунки не касаются закруглений
    const se = Math.round(bar.height * 0.56), de = Math.min(bw / 2, se * bh / bar.height);
    ctx.drawImage(bar, 0, 0, se, bar.height, bx, by, de, bh);
    ctx.drawImage(bar, se, 0, bar.width - se * 2, bar.height, bx + de - 0.5, by, bw - de * 2 + 1, bh);
    ctx.drawImage(bar, bar.width - se, 0, se, bar.height, bx + bw - de, by, de, bh);
  } else {
    ctx.fillStyle = INK;
    rr(x0 - 3, SLOT_Y - 40, w + 6, 82, 40); ctx.fill();
    const g = ctx.createLinearGradient(0, SLOT_Y - 38, 0, SLOT_Y + 38);
    g.addColorStop(0, '#f0d3a6'); g.addColorStop(1, '#d4a970');
    ctx.fillStyle = g;
    rr(x0, SLOT_Y - 37, w, 76, 37); ctx.fill();
  }
  const well = ART.img('well');
  G.slots.forEach((s, j) => {
    const p = slotPos(j);
    if (bar && well) { ctx.drawImage(well, p.x - 31, SLOT_Y + 1 - 31, 62, 62); return; }   // лунка целиком внутри доски, бортик не задевает   // с запасом от кромки доски
    if (bar) { drawCarvedWell(p.x, SLOT_Y + 1, 23); return; }
    if (well) { ctx.drawImage(well, p.x - 31, p.y - 29, 62, 62); return; }
    ctx.fillStyle = '#b8874f';
    ctx.beginPath(); ctx.arc(p.x, p.y + 2, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c99a62';
    ctx.beginPath(); ctx.arc(p.x, p.y + 4, 27, 0, Math.PI * 2); ctx.fill();
  });
  // Лунки, забронированные каплями, которые вернутся с краской: бледный силуэт своего цвета.
  // Игрок видит, сколько места у него УЖЕ нет, и успевает вернуть запуск или добавить лунку.
  if (bk && bk.cols.length) {
    const freeIdx = [];
    G.slots.forEach((s, j) => { if (!s) freeIdx.push(j); });
    const pulse = 0.5 + 0.22 * Math.sin(G.time * 5);
    bk.cols.forEach((v, k) => {
      if (k >= freeIdx.length) return;
      const p = slotPos(freeIdx[k]);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = G.colors[v];
      ctx.beginPath(); ctx.arc(p.x, SLOT_Y + 1, 21, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.setLineDash([6, 5]); ctx.lineDashOffset = -G.time * 12;   // белый бегущий пунктир — сюда встанет капля
      ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(p.x, SLOT_Y + 1, 26, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    });
  }
  // в занятой лунке налита краска цвета капли, капля сидит в ней
  // капля плюхнулась в лунку — вокруг на доске остаются кляксы краски (высыхают и тают)
  G.slots.forEach((s, j) => {
    if (!s || !bar) return;
    const p = slotPos(j), home = Math.abs(s.x - p.x) + Math.abs(s.y - p.y) < 30;
    if (home && !s.wellSplashed && !s.hidden) {
      const col = G.colors[s.color];
      G.wellStains = G.wellStains || [];
      for (let k = 0; k < 5; k++) {
        const a = Math.random() * Math.PI * 2, d = 25 + Math.random() * 9;
        G.wellStains.push({ x: p.x + Math.cos(a) * d, y: SLOT_Y + 1 + Math.sin(a) * d * 0.55, r: 2.5 + Math.random() * 3.5, col, t0: G.time + k * 0.03, seed: Math.random() * 9 });
      }
      paintPop(p.x, SLOT_Y - 2, col, 0.7);
    }
    s.wellSplashed = home;
  });
  G.wellStains = (G.wellStains || []).filter(st => G.time - st.t0 < 4);
  for (const st of G.wellStains) {
    const tau = G.time - st.t0; if (tau < 0) continue;
    const k = 1 - tau / 4, grow = Math.min(1, tau * 10), r = st.r * (0.4 + 0.6 * grow) * smooth01(k / 0.35);
    if (r < 0.4) continue;
    ctx.globalAlpha = 0.9; ctx.fillStyle = mix(shade(st.col, -0.2), st.col, Math.round(smooth01((k - 0.5) / 0.5) * 12) / 12);
    ctx.beginPath(); ctx.ellipse(st.x, st.y, r * 1.2, r * 0.85, st.seed, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(st.x + r * 1.3 * Math.cos(st.seed), st.y + r * 0.9 * Math.sin(st.seed), r * 0.4, 0, Math.PI * 2); ctx.fill();
    if (k > 0.6) { ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.arc(st.x - r * 0.35, st.y - r * 0.3, r * 0.25, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  G.slots.forEach((s, j) => {
    if (!s) return;
    const p = slotPos(j);
    const home = bar && Math.abs(s.x - p.x) + Math.abs(s.y - p.y) < 30, col = s.hidden ? '#8f88b8' : G.colors[s.color];
    if (home) {   // капля в лунке ждёт тапа — лунка мягко светится её цветом
      const pul = 0.6 + 0.4 * Math.sin(G.time * 5 + j);
      ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 18 * pul;
      ctx.strokeStyle = mix(col, '#ffffff', 0.45); ctx.globalAlpha = 0.85 * pul; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, SLOT_Y + 1, 24, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    if (home) drawWellPool(p.x, SLOT_Y + 1, 18, col, j);   // внутри тёмной ямки лунки   // светлая глянцевая лужица — капля на ней читается
    if (home) drawWellSwimmer(s, p.x, SLOT_Y + 1, 18, col, j);
    else drawDrop(s, s.x, s.y - 8, 'up', bar ? 0.6 : 0.92);
  });
  // счётчик цветов под палитрой убран по просьбе пользователя (drawColorCounter не вызывается)
  if (over) drawOverflowWarn(bk, x0, w);
}

// счётчик цветов под палитрой: кружок цвета и сколько клеток этого цвета ещё не закрашено
function drawColorCounter() {
  const items = [];
  G.remain.forEach((n, v) => { if (n > 0 && G.colors[v]) items.push({ v, n }); });
  if (!items.length) return;
  ctx.save();
  ctx.font = `900 19px ${FONT}`;
  const ws = items.map(it => 32 + ctx.measureText(String(it.n)).width + 12);
  const gap = 6, total = ws.reduce((a, b) => a + b, 0) + gap * (items.length - 1);
  let x = COLX - total / 2;
  const y = SLOT_Y + 54;
  items.forEach((it, k) => {
    const w = ws[k], col = G.colors[it.v];
    ctx.fillStyle = 'rgba(26,18,54,0.72)'; rr(x, y - 15, w, 30, 15); ctx.fill();
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x + 15, y, 11.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + 15, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(x + 12.5, y - 3.5, 2.8, 0, Math.PI * 2); ctx.fill();
    text(String(it.n), x + 31, y + 1, 19, '#fff', 'left', 900, false);
    x += w + gap;
  });
  ctx.restore();
}
// Палитра не вместит всё, что возвращается: красная рамка и прямая надпись над палитрой.
// Надпись отдельно от строки подсказки: именно в этот момент там стоит кнопка «вернуть банку».
function drawOverflowWarn(bk, x0, w) {
  const a = 0.55 + 0.45 * Math.sin(G.time * 6);
  ctx.save();
  ctx.lineWidth = 5;
  ctx.strokeStyle = `rgba(255,86,120,${a})`;
  rr(x0 - 3, SLOT_Y - 40, w + 6, 82, 40); ctx.stroke();
  ctx.restore();
  const label = T('willOverflow', { n: bk.cols.length, m: bk.free });
  const size = LAND ? 17 : 19;
  ctx.font = `900 ${size}px ${FONT}`;
  const bw = Math.min(LAND ? 560 : 660, ctx.measureText(label).width + 34), by = SLOT_Y - 84;
  ctx.fillStyle = INK; rr(COLX - bw / 2 - 3, by - 3, bw + 6, 40, 23); ctx.fill();
  ctx.fillStyle = `rgba(224,54,95,${0.82 + 0.18 * a})`;
  rr(COLX - bw / 2, by, bw, 34, 17); ctx.fill();
  text(fitStr(label, size, bw - 24, 900), COLX, by + 17, size, '#fff', 'center', 900, false);
}

// банки с красками
// общая «пружинка» банки: сжатие-растяжение от донышка + лёгкий наклон
// ---------- переливание: банка подлетает к горлышку цели, наклоняется и льёт струёй ----------
const POUR_DUR = 1.45;
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth01 = v => { v = clamp01(v); return v * v * (3 - 2 * v); };
const easeOutCubic = v => { v = clamp01(v); return 1 - (1 - v) * (1 - v) * (1 - v); };
const pourEase = t => easeOutCubic(t / 0.2) * (1 - smooth01((t - 0.84) / 0.16));
const pourFill = t => clamp01((t - 0.3) / 0.52);    // цель наполняется, когда струя уже долетела
const pourDrain = t => clamp01((t - 0.2) / 0.54);   // источник пустеет вместе с вылетом струи
// струя: голова падает с ускорением, хвост отрывается в конце
const streamHead = t => { const v = clamp01((t - 0.2) / 0.06); return v * v; };
const streamTail = t => { const v = clamp01((t - 0.8) / 0.06); return v * v; };
function tickPourFx(dt) {
  const P = G.pourFx;
  if (!P) return;
  P.t += dt / POUR_DUR;
  const n = P.moved.length, f = pourFill(P.t);
  P.moved.forEach((mv, k) => { mv.s.pf = clamp01(f * n - k); });
  if (streamHead(P.t) >= 1 && !P.landed) { P.landed = true; jarKick(P.b, 0.35); fx('fx_splash', tubeCX(P.b), ((G.lqSurf && G.lqSurf[P.b]) || TUBE_Y + TUBE_H - 20) - 6, P.col, { size: 54, dur: 0.4 }); }
  // настоящая струя: частицы жидкости вылетают из горлышка по оси наклона и падают под гравитацией
  const pp = pourPose(P.a);
  if (pp && P.t > 0.2 && P.t < 0.8) {
    const flow = smooth01((P.t - 0.2) / 0.08) * (1 - smooth01((P.t - 0.72) / 0.08));
    P.emit = (P.emit || 0) + dt * 90 * (0.4 + 0.6 * flow);
    G.pourParts = G.pourParts || [];
    while (P.emit >= 1) {
      P.emit -= 1;
      const dx = Math.sin(pp.rot) * 0.6 + P.side * 0.4, dy = Math.max(0.1, -Math.cos(pp.rot)), sp = 40 + Math.random() * 10;
      G.pourParts.push({ x: pp.mouth.x + dx * 2, y: pp.mouth.y + dy * 2, vx: dx * sp + (Math.random() - 0.5) * 6, vy: dy * sp, r: 4.5 + 4 * flow, col: P.col, b: P.b, id: (G.pourSeq = (G.pourSeq || 0) + 1) });
    }
  }
  if (P.landed && streamTail(P.t) < 1 && Math.random() < dt * 55) {        // брызги в точке удара струи
    const y = (G.lqSurf && G.lqSurf[P.b]) || TUBE_Y + TUBE_H - 20;
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6, v = 90 + Math.random() * 120;
    G.parts.push({ x: tubeCX(P.b) + (Math.random() - 0.5) * 10, y: y - 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.28 + Math.random() * 0.18, color: P.col, size: 2.5 + Math.random() * 3 });
  }
  if (P.t >= 1) finishPourFx();
}
function tickPourParts(dt) {
  if (!G.pourParts || !G.pourParts.length) return;
  G.pourParts = G.pourParts.filter(q => {
    q.vy += 1500 * dt; q.x += q.vx * dt; q.y += q.vy * dt;
    const surf = ((G.lqSurf && G.lqSurf[q.b]) || TUBE_Y + TUBE_H - 20) + 2, cx = tubeCX(q.b), hw = (G.tubeW - 12) / 2;
    if (q.y >= surf && Math.abs(q.x - cx) < hw + 6) {            // влилась в краску банки-цели
      if (Math.random() < 0.25) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.8, v = 70 + Math.random() * 110;
        G.parts.push({ x: q.x, y: surf - 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.25 + Math.random() * 0.15, color: q.col, size: 2 + Math.random() * 3 });
      }
      return false;
    }
    return q.y < 3000;
  });
}
function finishPourFx() {
  const P = G.pourFx;
  if (!P) return;
  P.moved.forEach(mv => { mv.s.pf = 1; });
  if (!P.landed) jarKick(P.b, 0.35);
  G.pourFx = null;
}
// поза банки-источника: горлышко ровно над краем цели; наклон растёт по мере того, как банка пустеет
// ФИЗИКА ПЕРЕЛИВАНИЯ. Краска в банке всегда держит горизонт (в мире), объём сохраняется.
// Сетка точек внутри банки (локальные координаты относительно её центра) — по ней считаем объёмы.
let POUR_G = null;
const pourCapCache = {};
function pourGrid() {
  const w = G.tubeW - 20, h = TUBE_H - 10;
  if (POUR_G && POUR_G.w === w) return POUR_G;
  const pts = [], NX = 16, NY = 56;
  for (let yy = 0; yy < NY; yy++) for (let xx = 0; xx < NX; xx++) pts.push([((xx + 0.5) / NX - 0.5) * w, ((yy + 0.5) / NY - 0.5) * h]);
  for (const k in pourCapCache) delete pourCapCache[k];
  return (POUR_G = { pts, cell: (w * h) / pts.length, w, h });
}
// «высота» точки в мире при повороте банки на rot (вниз — больше)
const pourH = (rot, lx, ly) => Math.sin(rot) * lx + Math.cos(rot) * ly;
// сколько краски (в слоях) помещается в банке ниже края горлышка при наклоне rot
function pourCapacity(rot) {
  const k = Math.round(rot * 200);
  if (pourCapCache[k] !== undefined) return pourCapCache[k];
  const g = pourGrid(), sd = Math.sign(rot) || 1, lip = pourH(rot, sd * g.w / 2, -g.h / 2);
  let n = 0;
  for (const [lx, ly] of g.pts) if (pourH(rot, lx, ly) > lip) n++;
  return (pourCapCache[k] = n * g.cell / (STEP * g.w));
}
// угол, при котором в банке остаётся ровно vol слоёв: всё, что выше края горлышка, выливается
function pourAngleFor(vol, side) {
  let lo = 0, hi = 2.3;
  for (let it = 0; it < 22; it++) { const m = (lo + hi) / 2; if (pourCapacity(side * m) > vol) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
// объём краски в банке-источнике сейчас (в слоях)
function pourVolume(i) {
  const P = G.pourFx;
  return G.tubes[i].length + P.moved.length * (1 - pourDrain(P.t));
}
// поза банки-источника: край горлышка ровно над банкой-целью; наклон такой, чтобы уровень краски стоял
// чуть выше края — лишнее переливается. В конце остаётся ровно столько, сколько должно остаться.
function pourPose(i) {
  const P = G.pourFx;
  if (!P || P.a !== i) return null;
  const e = pourEase(P.t), side = P.side, g = pourGrid();
  const flowing = smooth01((P.t - 0.12) / 0.1) * (1 - smooth01((P.t - 0.72) / 0.1));
  const vol = pourVolume(i), tilt = Math.min(2.15, pourAngleFor(Math.max(0, vol - 0.25 * flowing), side));
  const px = tubeCX(i), py = TUBE_Y + 2 + g.h / 2;
  // струя выходит из края горлышка (верх спрайта банки), а не из угла краски внутри
  const lx = side * (g.w / 2 - 1), ly = (TUBE_Y - 19) - py;
  const rotM = (a, x, y) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  const [mx, my] = rotM(side * tilt, lx, ly);
  const dx = tubeCX(P.b) - side * 6 - px - mx, dy = (TUBE_Y - 40) - py - my;
  const rot = side * tilt * e;
  const [ex, ey] = rotM(rot, lx, ly);
  const [qx, qy] = rotM(rot, side * (g.w / 2 - 3), -g.h / 2 + 4);       // плечо банки — отсюда краска стекает к горлышку
  return { e, px, py, dx: dx * e, dy: dy * e, rot, vol, mouth: { x: px + dx * e + ex, y: py + dy * e + ey },
    lip: { x: px + dx * e + qx, y: py + dy * e + qy } };
}
// краска в наклонённой банке-источнике: слои лежат горизонтально в мире, верхний слой — у горлышка
function drawPourLiquid(i, pp) {
  const P = G.pourFx, g = pourGrid(), rot = pp.rot, cx = tubeCX(i), cy = pp.py;
  const t = G.tubes[i], layers = [];
  t.forEach((s, j) => layers.push({ col: s.hidden ? '#8f88b8' : G.colors[s.color], v: 1 }));
  const left = pp.vol - t.length; if (left > 0.001) layers.push({ col: P.col, v: left });
  const hs = g.pts.map(([lx, ly]) => pourH(rot, lx, ly)).sort((a, b) => b - a);   // от самой нижней точки
  const unit = STEP * g.w / g.cell;
  const levelFor = v => hs[Math.min(hs.length - 1, Math.max(0, Math.round(v * unit) - 1))];
  const sn = Math.sin(rot), cs = Math.cos(rot);
  // полуплоскость «ниже уровня L» (в мире) в локальных координатах банки, с волной на поверхности
  const fillBelow = (L, wave) => {
    const ox = cx + sn * L, oy = cy + cs * L, tx = cs, ty = -sn;
    ctx.beginPath();
    for (let k = -12; k <= 12; k++) {
      const d = k * 12, wv = wave ? Math.sin(G.time * 9 + d * 0.09) * 1.8 : 0;
      ctx.lineTo(ox + tx * d + sn * wv, oy + ty * d + cs * wv);
    }
    ctx.lineTo(ox + tx * 144 + sn * 400, oy + ty * 144 + cs * 400);
    ctx.lineTo(ox - tx * 144 + sn * 400, oy - ty * 144 + cs * 400);
    ctx.closePath();
  };
  ctx.save();
  liquidClip(i); ctx.clip();
  let cum = pp.vol;
  layers.forEach((ly, n) => {                       // от дна банки (верх в мире) к горлышку
    const L = levelFor(cum);
    const top = n === layers.length - 1;
    const gr = ctx.createLinearGradient(cx + sn * L, cy + cs * L, cx + sn * (L + 120), cy + cs * (L + 120));
    gr.addColorStop(0, mix(ly.col, '#ffffff', 0.1)); gr.addColorStop(1, shade(ly.col, -0.3));
    ctx.fillStyle = gr; fillBelow(L, n === 0); ctx.fill();
    cum -= ly.v;
    void top;
  });
  // блик-полоска по поверхности
  const L0 = levelFor(pp.vol);
  ctx.globalAlpha = 0.5; ctx.strokeStyle = mix(layers.length ? layers[0].col : P.col, '#ffffff', 0.5); ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let k = -12; k <= 12; k++) { const d = k * 12, wv = Math.sin(G.time * 9 + d * 0.09) * 1.8 + 1.5; ctx.lineTo(cx + sn * L0 + cs * d + sn * wv, cy + cs * L0 - sn * d + cs * wv); }
  ctx.stroke();
  ctx.restore();
}
// доля времени капли, которую она летит по струе; остаток — погружается на своё место
const DROP_FALL = 0.62;
function drawFallingDrops(pt, tx, ty) {
  const P = G.pourFx;
  P.moved.forEach(mv => {
    const f = mv.s.pf;
    if (f <= 0 || f > DROP_FALL) return;
    const u = f / DROP_FALL, p = pt(Math.min(1, u * u * 0.85 + u * 0.15));
    const sp = Math.min(1, u * 2.2);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate((1 - u) * P.side * 1.0);
    ctx.scale(1 - 0.12 * sp, 1 + 0.16 * sp);          // вытягивается в падении
    drawDrop(mv.s, 0, 0, 'up', JAR_DROP * 0.98);
    ctx.restore();
  });
}
// струя: снаружи — поверх всего, а в банку-цель входит под стекло (рисуется внутри неё, до бликов)
function drawPourStream(mode) {
  const P = G.pourFx;
  if (!P) { if (mode === 'out') drawPourParts(); return; }   // хвост струи догорает после конца переливания
  const x = G.tubeX0 + P.b * G.tubeW + 6, w = G.tubeW - 12;
  ctx.save();
  if (mode === 'in') { liquidClip(P.b); ctx.clip(); }
  else { ctx.beginPath(); ctx.rect(-5000, -5000, 10000, 10000); ctx.rect(x - 2, TUBE_Y - 2, w + 4, TUBE_H + 40); ctx.clip('evenodd'); }
  drawPourStreamRaw();
  ctx.restore();
}
function drawPourParts() {
  const Q = G.pourParts;
  if (!Q || Q.length < 1) return;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // соседние по времени частицы соединяются, пока они близко: струя сплошная, на конце сама рвётся на капли
  const pass = (colf, kw, ox, oy) => {
    for (let k = 0; k < Q.length; k++) {
      const a = Q[k], b = Q[k + 1];
      ctx.strokeStyle = colf(a.col);
      ctx.lineWidth = a.r * 2 * kw;
      ctx.beginPath(); ctx.moveTo(a.x + ox * a.r, a.y + oy * a.r);
      if (b && b.id === a.id + 1 && Math.hypot(b.x - a.x, b.y - a.y) < 22) ctx.lineTo(b.x + ox * b.r, b.y + oy * b.r);
      else ctx.lineTo(a.x + ox * a.r + 0.01, a.y + oy * a.r);
      ctx.stroke();
    }
  };
  pass(c => shade(c, -0.3), 1.15, 0.12, 0);       // тёмный край — объём
  pass(c => c, 1, 0, 0);                           // тело
  pass(c => mix(c, '#ffffff', 0.45), 0.32, -0.38, 0); // блик вдоль струи
  ctx.restore();
}
function drawPourStreamRaw() {
  const P = G.pourFx;
  drawPourParts();
  if (!P) return;
  const head = streamHead(P.t), tail = streamTail(P.t);
  if (head <= 0 || tail >= 1) return;
  const pp = pourPose(P.a), m = pp.mouth;
  const tx = tubeCX(P.b), ty = ((G.lqSurf && G.lqSurf[P.b]) || TUBE_Y + TUBE_H - 20) + 2;
  // путь капель-персонажей — та же парабола, что у частиц
  const vx = (Math.sin(pp.rot) * 0.6 + P.side * 0.4) * 45, vy = Math.max(0.1, -Math.cos(pp.rot)) * 45, g = 1500;
  const T = (-vy + Math.sqrt(vy * vy + 2 * g * Math.max(1, ty - m.y))) / g;
  const pt = u => ({ x: m.x + vx * T * u, y: m.y + vy * T * u + 0.5 * g * (T * u) * (T * u), w: 12 });
  drawFallingDrops(pt, tx, ty);                       // персонажи съезжают по струе в банку-цель
  // удар о поверхность: расходящиеся кольца ряби и «корона»
  if (head >= 1) {
    ctx.save();
    for (let k = 0; k < 2; k++) {
      const ph = (G.time * 2.4 + k * 0.5) % 1;
      ctx.globalAlpha = 0.6 * (1 - ph) * (1 - tail);
      ctx.strokeStyle = mix(P.col, '#ffffff', 0.35); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(tx, ty, 6 + ph * 18, 2 + ph * 5, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1 - tail;
    ctx.fillStyle = P.col;
    for (let k = -1; k <= 1; k += 2) {
      const hgt = 7 + Math.sin(G.time * 26 + k) * 2.5;
      ctx.beginPath(); ctx.ellipse(tx + k * 9, ty - hgt / 2, 3, hgt / 2 + 1, k * 0.35, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}
const jarOrder = () => {
  const o = G.tubes.map((_, i) => i);
  if (G.pourFx) { o.splice(o.indexOf(G.pourFx.a), 1); o.push(G.pourFx.a); }
  return o;
};
// капля в банке с учётом переливания: f < 1 — капля растворяется (источник) или всплывает (цель)
function drawJarDrop(s, x, y, f, sink, i) {
  if (f <= 0.02) return;
  const k = 0.55 + 0.45 * Math.min(1, f);
  // капля держится на плаву: мягко покачивается и плывёт из стороны в сторону, у каждой свой ритм
  const sd = (s.id || 0) * 1.37, tt = G.time;
  let sway = Math.sin(tt * 1.3 + sd) * 2.6, bob = Math.sin(tt * 1.9 + sd * 2.1) * 2.2, tilt = Math.sin(tt * 1.3 + sd + 0.6) * 0.07;
  if (i !== undefined) {
    // инерция в жидкости: банку дёрнуло — капли отстают и качаются в обратную сторону, верхние сильнее
    const t = G.tubes[i], k = t ? t.indexOf(s) : -1, hi = k >= 0 ? (k + 1) / 4 : 0.5, wb = jarWob(i);
    sway -= wb * 14 * hi; tilt -= wb * 0.45 * hi;
    // верхняя капля качается на волне поверхности
    if (t && k === t.length - 1 && G.lqSurf && G.lqSurf[i]) bob += Math.sin(tt * 3.2 + i * 1.3 + 5.4) * 2.4;
    // в банку что-то упало / из неё льют — краска волнуется, капли толкаются
    const pr = G.pour && G.pour[i] > 0 ? Math.min(1, G.pour[i]) : 0;
    if (pr) { bob += Math.sin(tt * 14 + sd) * 3 * pr; sway += Math.sin(tt * 11 + sd * 1.7) * 2.5 * pr; }
  }
  ctx.save();
  if (f < 1) ctx.globalAlpha *= Math.min(1, f * 1.4);
  ctx.translate(x + sway, y + bob + (1 - Math.min(1, f)) * 18);
  ctx.rotate(tilt);
  ctx.scale(k, k);
  if (sink) { const q = Math.sin(sink * Math.PI) * 0.22; ctx.translate(0, -sink * sink * 30); ctx.scale(1 + q, 1 - q); }   // только что плюхнулась: всплывает и сплющивается
  drawDrop(s, 0, 0, 'up', JAR_DROP * 0.98);   // капли крупные — персонажи и цвет читаются сразу
  // пузырьки воздуха изредка срываются с макушки и всплывают
  const bph = (tt * 0.45 + sd * 0.29) % 1;
  if (bph < 0.45) {
    const v = bph / 0.45;
    ctx.fillStyle = `rgba(255,255,255,${0.8 * (1 - v)})`;
    ctx.beginPath(); ctx.arc(6 + Math.sin(v * 9) * 2, -26 - v * 18, 2.2 - v, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-3 + Math.sin(v * 7 + 1) * 2, -22 - v * 12, 1.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function jarTransform(i) {
  const wob = jarWob(i), t = G.tubes[i];
  const idle = (t && t.length && isMono(t) && !isLocked(i)) ? Math.sin(G.time * 3 + i * 1.7) * 0.016 : 0;
  const cx = tubeCX(i), by = TUBE_Y + TUBE_H;
  ctx.save();
  const pp = pourPose(i);
  if (pp) { ctx.translate(pp.px + pp.dx, pp.py + pp.dy); ctx.rotate(pp.rot); ctx.translate(-pp.px, -pp.py); }
  ctx.translate(cx, by);
  ctx.rotate(wob * 0.05);
  ctx.scale(1 + wob * 0.11 + idle, 1 - wob * 0.11 - idle);
  ctx.translate(-cx, -by);
}
// Жидкая краска в банке: каждая капля — слой своего цвета, слои одного цвета сливаются.
// Жидкость полупрозрачная, капли-персонажи плавают в ней. Поверхность колышется,
// при «пружинке» банки волна сильнее. Возвращает геометрию для глазури поверх капель.
function liquidClip(i) {
  const x = G.tubeX0 + i * G.tubeW + 6, w = G.tubeW - 12;
  rr(x + 4, TUBE_Y + 2, w - 8, TUBE_H - 10, 12);
  return { x: x + 4, w: w - 8 };
}
// слои жидкости банки: капли (f — насколько слой налит) + «уходящие» слои источника при переливании
function liquidBands(i, t) {
  const cx = tubeCX(i), half = (G.tubeW - 12) / 2, out = [];
  t.forEach((s, j) => {
    const near = 1 - Math.min(1, Math.max(0, Math.abs(s.x - cx) - half * 0.3) / half);
    if (near <= 0 || s.y < TUBE_Y - 40) return;
    out.push({ col: s.hidden ? '#8f88b8' : G.colors[s.color], a: near, y: s.y, j, f: s.pf === undefined ? 1 : s.pf });
  });
  const P = G.pourFx;
  if (P && P.a === i) P.moved.slice().sort((p, q) => p.fromJ - q.fromJ)
    .forEach(mv => { const k = P.moved.indexOf(mv); out.push({ col: P.col, a: 1, y: tubeSlotY(mv.fromJ), j: mv.fromJ, f: 1 - clamp01(pourDrain(P.t) * P.moved.length - k), ghost: mv }); });
  return out.filter(b => b.f > 0.001).sort((p, q) => p.j - q.j);
}
function drawLiquid(i, t) {
  const bottom = TUBE_Y + TUBE_H - 8;
  const bands = liquidBands(i, t);
  if (!bands.length) return null;
  // слой — от низа своего места вверх на STEP·f; над верхним слоем ещё запас, чтобы капля была под поверхностью
  bands.forEach((b, n) => {
    const sy = tubeSlotY(b.j);                     // по номеру места, а не по прыгающей капле — слои всегда встык
    b.bot = b.j === 0 ? bottom + 4 : sy + STEP / 2 + 2;
    b.top = sy + STEP / 2 - STEP * b.f;
    if (n === bands.length - 1) b.top -= 14 * (bands.length > 1 ? 1 : Math.min(1, b.f * 3));
  });
  const surf = Math.max(TUBE_Y + 8, bands[bands.length - 1].top);
  const pp = pourPose(i);
  if (pp) { drawPourLiquid(i, pp); return null; }
  const amp = (2.2 + Math.abs(jarWob(i)) * 9 + (G.pourFx && (G.pourFx.a === i || G.pourFx.b === i) ? 2.5 : 0)) * (pp ? 1 - 0.7 * pp.e : 1);
  ctx.save();
  const { x, w } = liquidClip(i);
  ctx.clip();
  // в наклонённой банке жидкость держит горизонт: границы слоёв — линии под углом -rot в координатах банки
  const lv = { cx: x + w / 2, tg: pp ? -Math.tan(pp.rot * 0.88) : 0,   // поверхность почти горизонтальна (как в family-sort)   // слабый горизонт: слои остаются вдоль банки, верхний — у горлышка, видно, что льётся именно он
    x0: x - 2, x1: x + w + 2, far: bottom + 4 + (pp ? 400 : 0), i, amp, surf };
  liquidSurfacePath(lv, surf, true); ctx.clip();
  bands.forEach((b, n) => {
    const top = n === bands.length - 1 ? surf - amp - 2 - Math.abs(lv.tg) * w : b.top, bot = b.j === 0 ? lv.far : b.bot;
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, shade(b.col, -0.3)); g.addColorStop(0.35, mix(b.col, '#ffffff', 0.08));
    g.addColorStop(0.7, b.col); g.addColorStop(1, shade(b.col, -0.4));
    ctx.globalAlpha = b.a;                         // непрозрачная густая краска
    ctx.fillStyle = g;
    levelQuad(lv, top, bot); ctx.fill();
  });
  drawMiniDrops(i, bands, x, w, false);
  // глубина: книзу гуще
  ctx.globalAlpha = 1;
  const dg = ctx.createLinearGradient(0, surf, 0, bottom);
  dg.addColorStop(0, 'rgba(255,255,255,0)'); dg.addColorStop(1, 'rgba(20,10,50,0.22)');
  ctx.fillStyle = dg; ctx.fillRect(x - 2, surf - 200, w + 4, lv.far - surf + 200);
  ctx.restore();
  return { surf, amp, bottom, lv, bands, top: bands[bands.length - 1] };
}
// мелкие капельки краски парят в своём слое: медленно дрейфуют, покачиваются и поворачиваются.
// Половина — за персонажами, половина — перед ними, поэтому жидкость выглядит живой и густой.
function drawMiniDrops(i, bands, x, w, front) {
  bands.forEach(b => {
    if (b.f < 0.25) return;
    const cy = b.y, k0 = b.f * b.a;
    for (let k = front ? 4 : 0; k < (front ? 8 : 4); k++) {
      const sd = i * 31 + b.j * 7 + k * 13 + (b.ghost ? 101 : 0);
      const fr = (sd * 0.6180339) % 1, tt = G.time;
      const px = x + w * (0.12 + 0.76 * fr) + Math.sin(tt * (0.5 + fr * 0.4) + sd) * 8;
      const py = cy + Math.sin(tt * (0.45 + fr * 0.3) + sd * 1.7) * STEP * 0.4;
      const r = (front ? 2.6 : 3.4) + ((sd * 7) % 4) * 0.8;
      ctx.save();
      ctx.translate(px, py); ctx.rotate(Math.sin(tt * 1.1 + sd) * 0.45);
      ctx.scale(0.6 + 0.4 * k0, 0.6 + 0.4 * k0);
      ctx.globalAlpha = (front ? 0.8 : 0.95) * k0;
      ctx.beginPath();
      ctx.moveTo(0, -1.8 * r); ctx.quadraticCurveTo(r, -0.6 * r, r, 0);
      ctx.arc(0, 0, r, 0, Math.PI); ctx.quadraticCurveTo(-r, -0.6 * r, 0, -1.8 * r);
      ctx.fillStyle = k % 2 ? mix(b.col, '#ffffff', 0.35) : shade(b.col, -0.2); ctx.fill();
      ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(26,18,54,0.6)'; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.2, r * 0.32, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  });
}
const liquidLineY = (lv, base, px) => base + (px - lv.cx) * lv.tg;
function levelQuad(lv, top, bot) {
  ctx.beginPath();
  ctx.moveTo(lv.x0, liquidLineY(lv, top, lv.x0)); ctx.lineTo(lv.x1, liquidLineY(lv, top, lv.x1));
  ctx.lineTo(lv.x1, liquidLineY(lv, bot, lv.x1)); ctx.lineTo(lv.x0, liquidLineY(lv, bot, lv.x0));
  ctx.closePath();
}
// волнистая поверхность; closed — замкнуть вниз (для заливки/обрезки), иначе только линия мениска
function liquidSurfacePath(lv, surf, closed) {
  ctx.beginPath();
  if (closed) ctx.moveTo(lv.x0, liquidLineY(lv, lv.far + 400, lv.x0));
  for (let k = 0; k <= 12; k++) {
    const px = lv.x0 + (lv.x1 - lv.x0) * k / 12, py = liquidLineY(lv, surf, px) + Math.sin(G.time * 3.2 + lv.i * 1.3 + k * 0.9) * lv.amp;
    (closed || k) ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  if (closed) { ctx.lineTo(lv.x1, liquidLineY(lv, lv.far + 400, lv.x1)); ctx.closePath(); }
}
// поверх капель: лёгкая дымка цвета, мениск, блик стекла и пузырьки — капли «внутри»
function drawLiquidGlaze(i, lq) {
  const { surf, bottom, lv } = lq;
  ctx.save();
  const { x, w } = liquidClip(i);
  ctx.clip();
  ctx.save();
  liquidSurfacePath(lv, surf, true); ctx.clip();
  ctx.globalAlpha = 0.07 * lq.top.a;   // лёгкая дымка: жидкость плотная, капли не должны тонуть в ней
  ctx.fillStyle = lq.top.col; ctx.fillRect(x - 2, surf - 200, w + 4, lv.far - surf + 200);
  ctx.globalAlpha = 1;
  drawMiniDrops(i, lq.bands, x, w, true);
  // густая краска: широкий мягкий глянец вдоль банки и узкий яркий блик (без пузырьков — это не вода)
  ctx.globalAlpha = 1;
  const sh = ctx.createLinearGradient(x, 0, x + w, 0);
  sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.18, 'rgba(255,255,255,0.22)');
  sh.addColorStop(0.32, 'rgba(255,255,255,0.05)'); sh.addColorStop(0.78, 'rgba(255,255,255,0)');
  sh.addColorStop(0.9, 'rgba(255,255,255,0.12)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sh; ctx.fillRect(x - 2, surf - 20, w + 4, lv.far - surf + 20);
  ctx.restore();
  const top = lq.top.col;
  // мениск: толстая сливочная кромка краски, а не белая линия
  ctx.globalAlpha = 1; ctx.lineCap = 'round';
  ctx.strokeStyle = shade(top, -0.15); ctx.lineWidth = 6;
  liquidSurfacePath(lv, surf + 1.5, false); ctx.stroke();
  ctx.strokeStyle = mix(top, '#ffffff', 0.35); ctx.lineWidth = 3.5;
  liquidSurfacePath(lv, surf, false); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.4;
  liquidSurfacePath(lv, surf - 0.8, false); ctx.stroke();
  // блик стекла поверх жидкости
  if (!lv.tg) {
    ctx.globalAlpha = 1;
    const hg = ctx.createLinearGradient(x, 0, x + 12, 0);
    hg.addColorStop(0, 'rgba(255,255,255,0.45)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg; rr(x + 3, surf + 6, 9, Math.max(0, bottom - surf - 20), 4.5); ctx.fill();
  }
  ctx.restore();
}
const STAIN_LIFE = 9;
function drawJarStains(i) {
  if (!G.jarStains || !G.jarStains.length) return;
  G.jarStains = G.jarStains.filter(st => G.time - st.t0 < STAIN_LIFE);
  const list = G.jarStains.filter(st => st.i === i && G.time >= st.t0);
  if (!list.length || pourPose(i)) return;
  jarTransform(i);
  ctx.save(); liquidClip(i); ctx.clip();
  const { x, w } = liquidClip(i); ctx.beginPath();
  const surf = (G.lqSurf && G.lqSurf[i]) || TUBE_Y + TUBE_H;
  ctx.beginPath(); ctx.rect(x - 4, TUBE_Y - 30, w + 8, Math.max(0, surf - 2 - TUBE_Y + 30)); ctx.clip();   // только над краской
  for (const st of list) {
    const tau = G.time - st.t0, fade = 1 - smooth01((tau / STAIN_LIFE - 0.55) / 0.45);
    const dry = smooth01(tau / 2.5), col = mix(st.col, shade(st.col, -0.2), Math.round(dry * 6) / 6);
    // стекло после переливания облеплено краской от старого уровня до нынешней поверхности; плёнка стекает ВНИЗ:
    // её верхний край опускается к краске, на конце — язычки-потёки; выше края остаются тонкие подсохшие следы
    const bot = surf + 4, span = Math.max(6, bot - st.y0);
    const NQ = 28;
    const edgeAt = q => {
      let y = st.y0 + span * smooth01(tau / 2.2) * 0.92 + Math.sin(q * 9 + st.seed) * 2;
      for (let k2 = 0; k2 < 4; k2++) {                        // где-то краска задерживается — язычок тянется вверх
        const c = 0.12 + 0.76 * hash1(st.seed + k2 * 3.1), wd = 0.05 + 0.04 * hash1(st.seed + k2 * 5.3);
        y -= span * 0.35 * hash1(st.seed + k2) * (1 - smooth01(tau / 3.2)) * Math.exp(-Math.pow((q - c) / wd, 2));
      }
      return Math.min(bot, y);
    };
    // 1) следы над плёнкой: тонкие вертикальные дорожки, где стекла краска (остаются и сохнут)
    for (let k2 = 0; k2 < 6; k2++) {
      const q = 0.08 + 0.84 * hash1(st.seed * 1.7 + k2), dx = x + w * q, rw = 3 + 3.5 * hash1(st.seed + k2 * 9);
      // след-потёк застрял на стекле: от старого уровня вниз на свою длину, на конце капля
      const y1 = st.y0 - 2, y2 = Math.min(edgeAt(q), y1 + 14 + span * 0.7 * hash1(st.seed + k2 * 4.4));
      if (y2 - y1 < 4) continue;
      ctx.globalAlpha = (0.6 + 0.3 * hash1(st.seed + k2 * 2)) * fade;
      ctx.fillStyle = col; rr(dx - rw / 2, y1, rw, y2 - y1, rw / 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(dx, y2 - rw * 0.3, rw * 0.85, rw * 1.05, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = mix(st.col, '#ffffff', 0.45); ctx.globalAlpha = 0.6 * fade * (1 - dry * 0.7);
      ctx.beginPath(); ctx.ellipse(dx - rw * 0.25, y2 - rw * 0.55, rw * 0.22, rw * 0.35, 0, 0, Math.PI * 2); ctx.fill();
    }
    // 2) сама плёнка: от опускающегося края до краски, к низу гуще
    ctx.beginPath(); ctx.moveTo(x - 2, bot + 6);
    for (let q = 0; q <= NQ; q++) ctx.lineTo(x + w * q / NQ, edgeAt(q / NQ));
    ctx.lineTo(x + w + 2, bot + 6); ctx.closePath();
    const top = st.y0 + span * smooth01(tau / 2.2) * 0.6;
    const gr = ctx.createLinearGradient(0, top, 0, bot);
    gr.addColorStop(0, col); gr.addColorStop(1, col);
    ctx.globalAlpha = (0.85 - 0.25 * dry) * fade; ctx.fillStyle = gr; ctx.fill();
    ctx.globalAlpha = 0.25 * fade * (1 - dry); ctx.fillStyle = '#ffffff'; { const ye = edgeAt(0.1) + 4; if (bot > ye) ctx.fillRect(x + 4, ye, 4, bot - ye); }   // глянец стекла сквозь краску
    // 3) валик на краю плёнки — краска собирается, когда стекает
    ctx.globalAlpha = 0.9 * fade; ctx.strokeStyle = shade(col, -0.15); ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.beginPath(); for (let q = 0; q <= NQ; q++) ctx.lineTo(x + w * q / NQ, edgeAt(q / NQ) + 1.5); ctx.stroke();
    ctx.globalAlpha = 0.55 * fade * (1 - dry); ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1;
    ctx.beginPath(); for (let q = 0; q <= NQ; q++) ctx.lineTo(x + w * q / NQ, edgeAt(q / NQ) + 0.5); ctx.stroke();
  }
  ctx.restore(); ctx.restore();
  ctx.globalAlpha = 1;
}
function drawJars() {
  jarOrder().forEach(i => {
    const t = G.tubes[i];
    const x = G.tubeX0 + i * G.tubeW + 6, w = G.tubeW - 12, sel = i === G.sel, locked = isLocked(i);
    const jar = ART.img('jar');
    jarTransform(i);
    if (jar) {
      // выбранная банка — без плоского прямоугольника, только жёлтое свечение по контуру (как у готовых)
      // готовая банка (одноцветная — можно отправлять красить) светится: зелёный ореол, у «залпа» — золотой
      const rdy = !sel && !locked && t.length && isMono(t) && !pourPose(i);
      const gl = sel && !locked ? '255,226,110' : rdy ? (isSorted(t) ? '255,214,74' : '110,255,170') : null;
      const pul = 0.65 + 0.35 * Math.sin(G.time * 5 + i);
      if (gl) {
        ctx.save();
        ctx.shadowColor = `rgba(${gl},${0.95 * pul})`; ctx.shadowBlur = 26;
        ctx.fillStyle = `rgba(${gl},${0.3 * pul})`;
        rr(x - 3, TUBE_Y - 18, w + 6, TUBE_H + 24, 16); ctx.fill(); ctx.fill();
        ctx.restore();
      }
      ctx.drawImage(jar, x - 6, TUBE_Y - 22, w + 12, TUBE_H + 30);
      if (gl) {
        ctx.save();
        ctx.strokeStyle = `rgba(${gl},${0.85 * pul})`; ctx.lineWidth = 3;
        ctx.shadowColor = `rgba(${gl},1)`; ctx.shadowBlur = 12;
        rr(x - 4, TUBE_Y - 19, w + 8, TUBE_H + 26, 16); ctx.stroke();
        ctx.restore();
      }
      // крышек нет — у банки только горлышко (оно в спрайте jar)
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      rr(x, TUBE_Y, w, TUBE_H, 16); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = sel ? '#ffd84a' : 'rgba(255,255,255,0.3)'; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      rr(x + 6, TUBE_Y + 10, 6, TUBE_H - 30, 3); ctx.fill();
    }
    ctx.restore();
    if (locked) return;
    if (i === G.sel && G.preview) {
      const p = G.preview, cx = tubeCX(i);
      const label = Math.min(p.fit, p.ammo) + '/' + p.ammo;
      const col = p.over ? '#e0365f' : !p.fit ? '#ff6b95' : p.fit >= p.ammo ? '#3fbf78' : '#e8a800';
      ctx.font = `900 16px ${FONT}`;
      const bw = ctx.measureText(label).width + 20;
      ctx.fillStyle = INK; rr(cx - bw / 2 - 2, TUBE_Y - 24, bw + 4, 28, 14); ctx.fill();
      ctx.fillStyle = col; rr(cx - bw / 2, TUBE_Y - 22, bw, 24, 12); ctx.fill();
      text(label, cx, TUBE_Y - 10, 16, '#fff', 'center', 900, false);
    }
    // ярлыка «ГОТОВО» нет — готовую банку видно по свечению
  });
  G.lqSurf = G.lqSurf || [];
  jarOrder().forEach(i => {
    const t = G.tubes[i], P = G.pourFx;
    G.lqSurf[i] = TUBE_Y + TUBE_H - 12;
    drawJarStains(i);
    if (!t.length && !(P && P.a === i)) return;
    jarTransform(i);
    const lq = drawLiquid(i, t);
    if (lq) G.lqSurf[i] = lq.surf;
    t.forEach(s => { if (s.pf === undefined || s.pf >= 1) drawJarDrop(s, s.x, s.y, 1, 0, i); else if (s.pf > DROP_FALL) drawJarDrop(s, s.x, s.y, 1, (1 - s.pf) / (1 - DROP_FALL), i); });
    if (P && P.a === i) P.moved.forEach(mv => { if (mv.s.pf <= 0) drawJarDrop(mv.s, tubeCX(i), tubeSlotY(mv.fromJ), 1, 0, i); });
    if (P && P.b === i) drawPourStream('in');
    if (lq) drawLiquidGlaze(i, lq);
    ctx.restore();
  });
  if (G.pourFx && !G.tubes[G.pourFx.b].length) drawPourStream('in');   // цель была пуста — второй проход её пропустил
  drawPourStream('out');
  // замки поверх
  G.tubes.forEach((t, i) => {
    if (!isLocked(i)) return;
    const x = G.tubeX0 + i * G.tubeW + 6, w = G.tubeW - 12;
    ctx.fillStyle = 'rgba(20,14,48,0.72)';
    rr(x, TUBE_Y, w, TUBE_H, 16); ctx.fill();
    ctx.strokeStyle = '#9a93c8'; ctx.lineWidth = 5;
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(x, TUBE_Y + 50 + k * 70); ctx.lineTo(x + w, TUBE_Y + 90 + k * 70); ctx.stroke(); }
    const cx = tubeCX(i), cy = TUBE_Y + TUBE_H / 2;
    ctx.fillStyle = '#ffd23f';
    rr(cx - 18, cy - 8, 36, 30, 6); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy - 8, 11, Math.PI, 0); ctx.lineWidth = 6; ctx.stroke();
    text(String(G.locks[i] - G.painted), cx, cy + 46, 22, '#ffd23f', 'center', 900);
  });
}

function drawSplatIcon(x, y, r, col) {
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, Math.PI * 2); ctx.fill();
  for (let k = 0; k < 7; k++) {
    const a = k / 7 * Math.PI * 2, d = r * (0.62 + (k % 2) * 0.22);
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.2 - (k % 2) * 0.07), 0, Math.PI * 2); ctx.fill();
  }
}

function drawBoosters() {
  for (const b of BOOSTERS) {
    const active = b.key === 'bomb' && G.bombMode;
    const icon = ART.img('booster_' + b.key), pulse = active ? 4 * Math.sin(G.time * 10) : 0;
    if (icon) ctx.drawImage(icon, b.x - 48 - pulse, b.y - 48 - pulse, 96 + pulse * 2, 96 + pulse * 2);
    else {
      roundButton(b.x, b.y, 42 + pulse, b.c[0], b.c[1]);
      if (b.key === 'bomb') drawSplatIcon(b.x, b.y + 1, 24, '#fff');
      else text(b.key === 'slot' ? '＋' : '↶', b.x, b.y + 2, 36, '#fff', 'center', 900);
    }
    const n = save.boosters[b.key];
    ctx.fillStyle = n > 0 ? '#2fbf71' : '#e8364f';
    ctx.beginPath(); ctx.arc(b.x + 32, b.y - 32, 16, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    text(n > 0 ? String(n) : '▶', b.x + 32, b.y - 31, 17, '#fff', 'center', 900);
    text(T(B_NAME[b.key]), b.x, b.y + 64, 19, '#fff', 'center', 800);
  }
  const p = G.preview;
  const hint = G.bombMode ? T('hintBomb')
    : p && p.hint ? p.hint
    : p ? (p.fit ? T('willPaint', { n: Math.min(p.fit, p.ammo), m: p.ammo }) : T('willPaintNone'))
    : G.sel >= 0 ? (isMono(G.tubes[G.sel]) ? T('hintSelMono') : T('hintSel'))
    : T('hintIdle');
  if (canCancelLaunch()) {
    const b = takeBackBox();
    ctx.fillStyle = INK; rr(b.x - 3, b.y - 3, b.w + 6, b.h + 6, b.h / 2 + 3); ctx.fill();
    const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    g.addColorStop(0, '#ffe066'); g.addColorStop(1, '#ffb11f');
    ctx.fillStyle = g; rr(b.x, b.y, b.w, b.h, b.h / 2); ctx.fill();
    text(T('takeBack'), COLX, b.y + b.h / 2, 20, INK, 'center', 900, false);
  } else {
    const hs = LAND ? 16 : 19;
    text(fitStr(hint, hs, LAND ? 640 : 690), COLX, HINT_Y, hs, '#cfc6ff', 'center', 700);
  }
}

const takeBackBox = () => ({ x: COLX - 125, y: TAKE_Y, w: 250, h: 44 });

// ---------- подсказка для зависшего игрока: рука показывает полезный ход ----------
// Сама не лезет: только если на мольберте пусто и несколько секунд не было тапов.
// Капли едут красить только по нажатию игрока. Показали рукой банку и игрок её выбрал — следующий шаг показываем почти сразу.
function hintReady() {
  if (G.belt.length || G.queue.length || G.proj.length) { G.hinted = false; return false; }
  const wait = (G.opts.level ?? 99) < 12 ? 6 : 10;
  if (G.sel < 0 && G.idle < wait) G.hinted = false;
  const ready = G.idle > (G.hinted && G.sel >= 0 ? 1.2 : wait);
  if (ready) G.hinted = true;
  return ready;
}
const canPaint = c => reachable(c).size > 0;
// лучшее переливание: from — если банка уже выбрана, иначе ищем среди всех
function bestPour(from = -1) {
  let best = null;
  G.tubes.forEach((A, a) => {
    if ((from >= 0 && a !== from) || !A.length || isLocked(a)) return;
    const col = A[A.length - 1].color, am = isMono(A);
    G.tubes.forEach((B, b) => {
      if (a === b || isLocked(b) || B.length >= CAP) return;
      let v;
      if (!B.length) { if (am) return; v = 3; }
      else if (B[B.length - 1].color === col && !B[B.length - 1].hidden) { if (am && !isMono(B)) return; v = isMono(B) ? 5 : 2; }
      else { if (am) return; v = 0; }
      if (v && canPaint(col)) v += 1.5;
      if (!best || v > best.v) best = { a, b, v };
    });
  });
  return best;
}
function tutorialTarget() {
  if (G.state !== 'play' || G.bombMode || !hintReady()) return null;
  const jarPt = i => ({ x: tubeCX(i), y: TUBE_Y + TUBE_H - 30 });
  if (G.sel >= 0 && G.tubes[G.sel] && G.tubes[G.sel].length) {
    const t = G.tubes[G.sel];
    if (isMono(t) && canPaint(t[0].color)) return { x: G.gx + G.w * G.cell / 2, y: G.gy + G.h * G.cell * 0.55 };
    const m = bestPour(G.sel);
    return m ? jarPt(m.b) : null;
  }
  const sj = G.slots.findIndex(s => s && canPaint(s.color));
  if (sj >= 0) { const q = slotPos(sj); return { x: q.x, y: SLOT_Y + 14 }; }   // капля в палитре уже может красить
  const mono = G.tubes.findIndex((t, i) => !isLocked(i) && isMono(t) && canPaint(t[0].color));
  if (mono >= 0) return jarPt(mono);
  const m = bestPour();
  return m ? jarPt(m.a) : null;
}

// ---------- пошаговое обучение на первом уровне ----------
// Затемняет экран, оставляет «окно» над нужным местом и ждёт именно этот тап. Проходится один раз (save.tutDone).
// at — где облачко с текстом: 'board' над картиной, 'jars' над банками. tap — шаг листается тапом в любое место.
const TUT = [
  { id: 'goal', at: 'jars', hole: 'board', tap: true },
  { id: 'pickA', at: 'board', hole: 'a', ok: q => G.sel === q.a },
  { id: 'pourA', at: 'board', hole: 'e', ok: q => G.sel < 0 && G.tubes[q.e].length > 0 },
  { id: 'pickB', at: 'board', hole: 'b', ok: q => G.sel === q.b },
  { id: 'pourB', at: 'board', hole: 'e', ok: q => G.sel < 0 && G.tubes[q.e].length > 1 },
  { id: 'pickE', at: 'board', hole: 'e', ok: q => G.sel === q.e || !G.tubes[q.e].length },
  { id: 'launch', at: 'jars', hole: 'board', ok: q => !G.tubes[q.e].length },
  { id: 'watch', at: 'jars', wait: true, ok: () => !G.queue.length && !G.belt.length && !G.proj.length },
  { id: 'slots', at: 'jars', hole: 'slots', tap: true },
  { id: 'salvo', at: 'board', hole: 'jars', tap: true },
  { id: 'boost', at: 'board', hole: 'boost', tap: true },
  { id: 'end', at: 'jars', tap: true },
];
function tutStart() {
  // пара банок с одинаковой каплей сверху, которой уже есть что красить, и пустая банка
  const top = i => { const t = G.tubes[i]; return t.length ? t[t.length - 1] : null; };
  const e = G.tubes.findIndex(t => !t.length);
  if (e < 0) return;
  for (let a = 0; a < G.tubes.length; a++) for (let b = a + 1; b < G.tubes.length; b++) {
    const A = top(a), B = top(b);
    if (A && B && !A.hidden && !B.hidden && A.color === B.color && canPaint(A.color)) { G.tut = { i: 0, a, b, e, color: A.color, t0: G.time, shake: -9 }; return; }
  }
}
function tutEnd() { G.tut = null; G.idle = 0; save.tutDone = true; persist(); }
function tutNext() { G.tut.i++; G.tut.t0 = G.time; if (G.tut.i >= TUT.length) tutEnd(); }
function tutHole(k) {
  const jar = i => ({ x: tubeCX(i) - G.tubeW / 2 + 2, y: TUBE_Y - 16, w: G.tubeW - 4, h: TUBE_H + 26 });
  if (k === 'board') { const p = 26; return { x: G.gx - p, y: G.gy - p, w: G.w * G.cell + 2 * p, h: G.h * G.cell + 2 * p }; }
  if (k === 'jars') return { x: G.tubeX0 - 8, y: TUBE_Y - 16, w: G.tubeW * G.tubes.length + 16, h: TUBE_H + 26 };
  if (k === 'slots') { const l = slotPos(0).x, r = slotPos(G.slots.length - 1).x; return { x: l - 62, y: SLOT_Y - 48, w: r - l + 124, h: 96 }; }
  if (k === 'boost') { const l = BOOSTERS[0], r = BOOSTERS[BOOSTERS.length - 1]; return { x: l.x - 70, y: l.y - 62, w: r.x - l.x + 140, h: 144 }; }
  return k ? jar(G.tut[k]) : null;
}
// куда нажать «Пропустить»: под облачком
function tutLayout() {
  const st = TUT[G.tut.i], size = 25, maxW = 410, line = 33;
  ctx.font = `800 ${size}px ${FONT}`;
  const lines = [];
  let cur = '';
  for (const wd of T('tut_' + st.id).split(' ')) { const t = cur ? cur + ' ' + wd : wd; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = wd; } else cur = t; }
  lines.push(cur);
  const w = 580, h = Math.max(118, lines.length * line + (st.tap ? 62 : 36));
  const cx = st.at === 'board' ? BOARD_X : COLX, cy = st.at === 'board' ? G.gy + G.h * G.cell / 2 : TUBE_Y + TUBE_H / 2;
  return { st, size, line, lines, w, h, x: cx - w / 2, y: cy - h / 2, skip: { x: cx - 115, y: cy + h / 2 + 14, w: 230, h: 44 } };
}
function tutTap(x, y) {
  const L = tutLayout(), st = L.st, s = L.skip;
  if (st.id !== 'end' && x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h) { sfx('tap'); tutEnd(); return; }
  if (st.wait) return;
  if (st.tap) { if (G.time - G.tut.t0 > 0.35) { sfx('tap'); tutNext(); } return; }   // пауза от случайного двойного тапа
  const h = tutHole(st.hole);
  if (x > h.x && x < h.x + h.w && y > h.y && y < h.y + h.h) { onTapAct(x, y); if (st.ok(G.tut)) tutNext(); }   // шаг меняем сразу: быстрый двойной тап не проскочит
  else G.tut.shake = G.time;
}
function drawTut() {
  let q = G.tut, st = TUT[q.i];
  if (!st.tap && st.ok(q) && (!st.wait || G.time - q.t0 > 1)) { tutNext(); q = G.tut; st = TUT[q.i]; }
  const L = tutLayout(), h = tutHole(st.hole), k = Math.min(1, (G.time - q.t0) / 0.25);
  ctx.save();
  if (!st.wait) {
    ctx.fillStyle = 'rgba(14,8,40,0.66)';
    ctx.beginPath(); ctx.rect(-W, -H, W * 3, H * 3);
    if (h) ctx.roundRect(h.x, h.y, h.w, h.h, 22);
    ctx.fill('evenodd');
    if (h) { ctx.lineWidth = 5; ctx.strokeStyle = `rgba(255,216,74,${0.65 + 0.35 * Math.sin(G.time * 5)})`; ctx.beginPath(); ctx.roundRect(h.x, h.y, h.w, h.h, 22); ctx.stroke(); }
  }
  // облачко с каплей-учителем
  const sh = G.time - q.shake < 0.4 ? Math.sin((G.time - q.shake) * 50) * 8 : 0, pop = 0.85 + 0.15 * (1 - Math.pow(1 - k, 3));
  ctx.save();
  ctx.globalAlpha = k;
  ctx.translate(L.x + L.w / 2 + sh, L.y + L.h / 2); ctx.scale(pop, pop); ctx.translate(-L.w / 2, -L.h / 2);
  ctx.fillStyle = INK; rr(-4, -4, L.w + 8, L.h + 10, 30); ctx.fill();
  ctx.fillStyle = '#fff8e8'; rr(0, 0, L.w, L.h, 26); ctx.fill();
  const im = ART.drop('happy', G.colors[q.color]) || ART.drop('idle', G.colors[q.color]);
  if (im) { const b = Math.abs(Math.sin(G.time * 3)) * 7; ctx.drawImage(im, 8, L.h / 2 - 64 - b, 128, 128); }
  const top = (L.h - (st.tap ? 26 : 0)) / 2 - (L.lines.length - 1) * L.line / 2;
  L.lines.forEach((l, i) => text(l, 140, top + i * L.line, L.size, '#3a2466', 'left', 800, false));
  if (st.tap) text(T(st.id === 'end' ? 'tutGo' : 'tutTap'), L.w - 24, L.h - 24, 19, '#e0781a', 'right', 900, false);
  ctx.restore();
  if (st.id !== 'end') {
    const s = L.skip;
    ctx.fillStyle = 'rgba(40,30,90,0.92)'; rr(s.x, s.y, s.w, s.h, 22); ctx.fill();
    text(`${T('tutSkip')} · ${q.i + 1}/${TUT.length}`, s.x + s.w / 2, s.y + s.h / 2 + 1, 19, '#cfc6ff', 'center', 800, false);
  }
  ctx.restore();
  if (h && !st.tap) drawPointer(h.x + h.w / 2, st.hole === 'board' ? h.y + h.h * 0.55 : TUBE_Y + TUBE_H - 40, 0, -1);
}
function drawTutorial() {
  if (G.tut) { if (G.state === 'play') drawTut(); return; }
  const t = tutorialTarget();
  if (!t) return;
  drawPointer(t.x, t.y - 10, 0, -1);      // только рука, без надписей: сначала банка, потом палитра
}
// рука «нажимает» в точку: снизу справа, палец вверх (без кольца на касании).
// pair: -1 одна рука; 0/1 — две руки по очереди (каждая жмёт половину цикла)
function drawPointer(tipX, tipY, phase, pair) {
  let ph = (G.time * 1.6 + phase) % 1;
  let press = ph < 0.5 ? Math.sin(ph * 2 * Math.PI) : 0;    // 0..1..0
  if (pair >= 0) { ph = (G.time * 0.8 + phase) % 1; press = ph < 0.5 ? Math.sin(ph * 2 * Math.PI) : 0; }
  ctx.save();
  // жёлтое кольцо под пальцем руки-подсказки убрано по просьбе пользователя
  const off = (1 - press) * 20;
  drawHand(tipX + 4 + off * 0.35, tipY + off, -0.35, 1.15 - press * 0.06, true);
  ctx.restore();
}

// Мультяшная перчатка художника. В своих координатах палец смотрит вниз, кончик — точка (x, y);
// up = true — палец вверх (зеркально по вертикали), rot — наклон.
// Как всё в игре: толстая тёмная обводка, мягкая заливка, блик, фиолетовая манжета.
function drawHand(x, y, rot = 0, sc = 1, up = false) {
  const im = window.ART && ART.img('hand');
  if (im) {   // спрайт assets/ui/hand_pointer.png: тыльная сторона, палец вверх, кончик в (120, 10) на 256×256
    const k = 0.5 * sc;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(up ? rot : rot + Math.PI); ctx.scale(k, k);   // палец вниз — поворот, не зеркало
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 6;
    ctx.drawImage(im, -120, -10, 256, 256);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sc, up ? -sc : sc);   // up — отражение: палец вверх, свет остаётся слева
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const shapes = [
    () => { rr(-15, -100, 54, 22, 9); },                                         // манжета
    () => { rr(-13, -84, 48, 50, 18); },                                         // ладонь
    () => { ctx.ellipse(-12, -58, 9, 17, -0.45, 0, Math.PI * 2); },              // большой палец
    () => { ctx.arc(12, -34, 9.5, 0, Math.PI * 2); },                            // согнутые пальцы
    () => { ctx.arc(24, -37, 9, 0, Math.PI * 2); },
    () => { ctx.arc(34, -42, 8, 0, Math.PI * 2); },
    () => { rr(-9.5, -60, 19, 60, 9.5); },                                       // указательный
  ];
  const path = f => { ctx.beginPath(); f(); };
  // 1) общая обводка-силуэт и тень
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 5;   // тень не зависит от трансформации
  ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = 10;
  for (const f of shapes) { path(f); ctx.fill(); ctx.stroke(); }
  ctx.shadowColor = 'transparent';
  // 2) заливка: перчатка тёплая белая с лавандовой тенью, манжета — фирменный фиолетовый
  shapes.forEach((f, i) => {
    path(f);
    if (i === 0) {
      const g = ctx.createLinearGradient(0, -100, 0, -78);
      g.addColorStop(0, '#a99cff'); g.addColorStop(1, '#5b4ee0');
      ctx.fillStyle = g;
    } else {
      const g = ctx.createLinearGradient(-15, 0, 40, 0);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#fbf7ff'); g.addColorStop(1, '#ddd5f5');
      ctx.fillStyle = g;
    }
    ctx.fill();
  });
  // 3) детали: складки между пальцами, ноготь-блик, капля краски на манжете
  ctx.strokeStyle = INK; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(12, -34, 9.5, Math.PI * 1.05, Math.PI * 1.65); ctx.stroke();
  ctx.beginPath(); ctx.arc(24, -37, 9, Math.PI * 1.1, Math.PI * 1.7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-9.5, -44); ctx.quadraticCurveTo(-4, -40, 1, -44); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath(); ctx.ellipse(-3.5, -16, 3, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-2, -72, 9, 4, -0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath(); ctx.ellipse(6, -96, 14, 3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(28, -89, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawToast() {
  if (G.toastT <= 0) return;
  ctx.globalAlpha = Math.min(1, G.toastT * 3);
  ctx.font = `800 24px ${FONT}`;
  const words = G.toastText.split(' '), lines = [];
  let cur = '';
  for (const wd of words) {
    const t = cur ? cur + ' ' + wd : wd;
    if (ctx.measureText(t).width > 520 && cur) { lines.push(cur); cur = wd; } else cur = t;
  }
  lines.push(cur);
  const bw = Math.max(...lines.map(l => ctx.measureText(l).width)) + 48, bh = lines.length * 32 + 24;
  const cy = G.gy + G.cell * G.h / 2;
  ctx.fillStyle = '#7a3f12';
  const tx = BOARD_X;
  rr(tx - bw / 2 - 3, cy - bh / 2 - 3, bw + 6, bh + 6, 18); ctx.fill();
  ctx.fillStyle = '#fff3d6';
  rr(tx - bw / 2, cy - bh / 2, bw, bh, 16); ctx.fill();
  lines.forEach((l, i) => text(l, tx, cy - (lines.length - 1) * 16 + i * 32, 24, '#4a2c1a', 'center', 800, false));
  ctx.globalAlpha = 1;
}

// ---------- ввод ----------
// курсор над картиной — для предпросмотра радиуса «Кляксы»
cv.addEventListener('pointermove', e => {
  if (!G) return;
  const r = cv.getBoundingClientRect();
  G.aim = { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
});
cv.addEventListener('pointerdown', e => {
  if (!G || screen !== 'game') return;
  const r = cv.getBoundingClientRect();
  onTap((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H);
});

function onTap(x, y) {
  if (G.state !== 'play' || paused) return;
  G.idle = 0;
  const act = G.acted, sel0 = G.sel, bomb0 = G.bombMode;
  tapRing(x, y);
  if (G.tut && Math.hypot(x - 56, y - 54) >= 40) { tutTap(x, y); return; }   // обучение: только нужный тап и «в меню»
  const ring = G.taps[G.taps.length - 1];
  onTapAct(x, y);
  // тап «в молоко» (ничего не выбрано, ничего не изменилось) — кольцо гаснет серым
  // (кнопка «в меню» обнуляет G прямо в onTapAct — поэтому ссылку на кольцо берём заранее)
  if (G && ring && G.sel < 0 && sel0 < 0 && !bomb0 && G.acted === act) ring.dead = true;
}
function tapRing(x, y) {
  if (!G.taps) G.taps = [];
  if (G.taps.length > 6) G.taps.shift();
  G.taps.push({ x, y, t: 0, dead: false });
}
function onTapAct(x, y) {
  if (Math.hypot(x - 56, y - 54) < 40) {
    const acted = G.acted;
    G = null;
    show('menu');
    if (acted && adsAllowed()) SDK.interstitial(() => {}, 'level_exit');
    return;
  }
  if (canCancelLaunch()) {
    const b = takeBackBox();
    if (x > b.x && x < b.x + b.w && y > b.y - 6 && y < b.y + b.h + 6) { cancelLaunch(); return; }
  }
  for (const b of BOOSTERS) if (Math.hypot(x - b.x, y - b.y) < 52) { useBooster(b.key); return; }
  if (y > TUBE_Y - 30 && y < TUBE_Y + TUBE_H + 12) {
    const i = Math.floor((x - G.tubeX0) / G.tubeW);
    if (i >= 0 && i < G.tubes.length) { tapTube(i); return; }
  }
  for (let j = 0; j < G.slots.length; j++) {
    const p = slotPos(j);
    if (Math.abs(x - p.x) < 36 && Math.abs(y - p.y) < 36) { tapSlot(j); return; }
  }
  // банка выбрана — тап в любое место планки палитры отправляет её красить
  if (G.sel >= 0 && G.slots.length && Math.abs(y - SLOT_Y) < 48 &&
      x > slotPos(0).x - 60 && x < slotPos(G.slots.length - 1).x + 60) { launchFromTube(G.sel); return; }
  const p = G.path;
  if (x > p.L - 30 && x < p.R + 30 && y > p.T - 30 && y < p.B + 30) {
    if (G.bombMode) {
      const c = Math.floor((x - G.gx) / G.cell), r = Math.floor((y - G.gy) / G.cell);
      if (r >= 0 && r < G.h && c >= 0 && c < G.w) bomb(r, c); else G.bombMode = false;
      return;
    }
    if (G.sel >= 0) { launchFromTube(G.sel); return; }
  }
  G.sel = -1;
  G.bombMode = false;
}

// ---------- ежедневное: серия входов и задания ----------
function yesterdayStr() { return new Date(Date.now() - 86400000).toISOString().slice(0, 10); }
const TASK_POOL = [
  { id: 'win', goals: [3, 5], reward: 50 },
  { id: 'salvo', goals: [2, 4], reward: 50 },
  { id: 'paint', goals: [300, 600], reward: 40 },
  { id: 'clean', goals: [2, 3], reward: 60 },
];
function ensureTasks() {
  const today = todayStr();
  if (save.tasks.date === today) return;
  const R = rng(dayNum());
  const pool = TASK_POOL.slice().sort(() => R() - 0.5).slice(0, 3);
  save.tasks = { date: today, list: pool.map(t => ({ id: t.id, goal: t.goals[Math.floor(R() * t.goals.length)], progress: 0, claimed: false, reward: t.reward })) };
  persist();
}
function taskProgress(id, n) {
  ensureTasks();
  for (const t of save.tasks.list) if (t.id === id && !t.claimed) t.progress = Math.min(t.goal, t.progress + n);
}
const tasksReady = () => save.tasks.list.filter(t => t.progress >= t.goal && !t.claimed).length;

function checkStreak() {
  const today = todayStr();
  if (save.streak.last === today) return false;
  save.streak.count = save.streak.last === yesterdayStr() ? save.streak.count + 1 : 1;
  save.streak.last = today;
  persist();
  return save.stats.wins > 0;    // новичку не показываем окно в первый же вход
}
function showStreak() {
  const n = save.streak.count, reward = 10 + Math.min(7, n) * 15;
  const days = Array.from({ length: 7 }, (_, i) => `<div class="day ${i < Math.min(7, n) ? 'on' : ''}"><b>${i + 1}</b><span>${10 + (i + 1) * 15}</span></div>`).join('');
  overlay(`<h2>${T('streakTitle', { n })}</h2><p>${T('streakText')}</p><div class="days">${days}</div>
    <div class="reward">+${reward} ●</div>
    ${adBtn('sX2', T('claimX2'))}<button class="btn" id="sOk">${T('claim')}</button>`);
  const give = m => { save.coins += reward * m; persist(); Audio2.play('coin'); hideOverlay(); renderMenu(); };
  $('sOk').onclick = () => give(1);
  bind('sX2', () => SDK.rewarded(() => give(2), 'streak_x2'));
}
function showTasks() {
  ensureTasks();
  const rows = save.tasks.list.map((t, i) => {
    const done = t.progress >= t.goal;
    return `<div class="task ${t.claimed ? 'claimed' : ''}">
      <img class="ticon" src="assets/ui/task_${t.id}.png" alt=""><div class="tinfo"><b>${T('task_' + t.id, { g: t.goal })}</b>
        <div class="bar"><i style="width:${t.progress / t.goal * 100}%"></i></div><span>${t.progress}/${t.goal}</span></div>
      ${t.claimed ? `<span class="tdone">✓</span>` : `<button class="btn gold small" data-t="${i}" ${done ? '' : 'disabled'}>+${t.reward} ●</button>`}
    </div>`;
  }).join('');
  overlay(`<h2>${T('tasksTitle')}</h2><div class="tasks">${rows}</div><button class="btn" id="tClose">${T('close')}</button>`);
  $('card').querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
    const t = save.tasks.list[+b.dataset.t];
    t.claimed = true; save.coins += t.reward; persist(); Audio2.play('coin'); showTasks();
  });
  $('tClose').onclick = () => { hideOverlay(); renderMenu(); };
}

let fromRewards = false;
// ---------- экраны (DOM) ----------
function show(name, hall) {
  fromRewards = false;
  screen = name;
  $('menu').classList.toggle('hidden', name !== 'menu');
  $('gallery').classList.toggle('hidden', name !== 'gallery');
  meta.onShow(name, hall);
  if (name === 'menu') renderMenu();
  if (name === 'gallery') renderGallery();
  SDK.banner(name === 'menu');   // в игре и галерее баннер перекрыл бы кнопки
}
function overlay(html, cls) {
  $('card').className = 'card' + (cls ? ' ' + cls : '');
  $('card').innerHTML = html.replace(/●/g, '<img class="coin-i" src="assets/ui/icon_coin.png?v=2" alt="●">');
  $('overlay').classList.remove('hidden');
  fitCard();
}
// Окно всегда целиком на экране: если не помещается (вместе с лентой и крестиком) — уменьшаем шрифт карточки,
// все размеры внутри в em и сжимаются вместе с ним. Прокрутки и обрезки нет ни на одном разрешении.
function fitCard() {
  const c = $('card'), o = $('overlay'); if (!c || o.classList.contains('hidden')) return;
  const h = c.querySelector('h2'), x = c.querySelector('#rwClose');
  c.style.fontSize = ''; if (h) h.style.fontSize = '';
  const base = parseFloat(getComputedStyle(c).fontSize), pad = 5;
  const title = () => { if (!h) return; h.style.fontSize = ''; let f = parseFloat(getComputedStyle(h).fontSize); const max = c.clientWidth * 0.98; for (let i = 0; i < 16 && h.offsetWidth > max; i++) h.style.fontSize = (f *= 0.94) + 'px'; };
  const fits = () => {
    let top = 0, right = c.offsetWidth;
    for (const e of [h, x]) if (e) { top = Math.min(top, e.offsetTop + c.clientTop); right = Math.max(right, e.offsetLeft + c.clientLeft + e.offsetWidth); }
    // карточка стоит по центру, поэтому запас нужен с обеих сторон
    return c.offsetHeight / 2 - top + pad <= o.clientHeight / 2 && right - c.offsetWidth / 2 + pad <= o.clientWidth / 2
      && [...c.children].every(e => e === h || e === x || e.offsetWidth <= c.clientWidth + 2);
  };
  title();
  for (let k = 1; !fits() && k > 0.4;) { k -= 0.03; c.style.fontSize = base * k + 'px'; title(); }
}
// Текст никогда не шире кнопки: если не влезает в одну строку — уменьшаем шрифт ступенями (до 60%).
function fitButtons(root) {
  root.querySelectorAll('.btn:not(.mbtn)').forEach(b => {   // у больших кнопок меню потёки и счётчик нарочно выходят за край
    if (!b.offsetParent) return;
    b.style.fontSize = '';
    const base = parseFloat(getComputedStyle(b).fontSize);
    let k = 1;
    while (b.scrollWidth > b.clientWidth + 1 && k > 0.6) { k -= 0.06; b.style.fontSize = (base * k) + 'px'; }
  });
}
// синхронно: колбэк наблюдателя идёт микрозадачей до отрисовки — игрок не видит «прыжка» шрифта
const fitSoon = () => { fitCard(); fitButtons(stage); };
$('card').addEventListener('load', fitCard, true);   // картинка догрузилась — высота окна изменилась
new MutationObserver(fitSoon).observe(stage, { childList: true, subtree: true, characterData: true });
window.addEventListener('resize', fitSoon);
window.ResizeObserver && new ResizeObserver(fitSoon).observe(stage);
document.fonts && document.fonts.ready.then(fitSoon);
window.addEventListener('load', fitSoon);
function hideOverlay() { $('overlay').classList.add('hidden'); }
let toastTimer = 0;
function uiToast(t) {
  const el = $('toast');
  el.textContent = t;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
}
// реклама не показалась или закрыта до награды — говорим об этом, награды нет
SDK.onAdFail = () => uiToast(T('adUnavailable'));

// готовая картина показывается настоящим артом, а не пиксельной сеткой
const SMOOTH = {};
function smoothArt(id, redraw) {
  if (id in SMOOTH) return SMOOTH[id];
  SMOOTH[id] = null;
  const im = new Image();
  im.onload = () => { SMOOTH[id] = im; redraw && redraw(); };
  im.onerror = () => { SMOOTH[id] = false; };
  im.src = 'assets/arts/' + id + '.webp?v=4';
  return null;
}
const SKETCH = {};
function sketchArt(id, redraw) {
  if (id in SKETCH) return SKETCH[id];
  SKETCH[id] = null;
  const im = new Image();
  im.onload = () => { SKETCH[id] = im; redraw && redraw(); };
  im.onerror = () => { SKETCH[id] = false; };
  im.src = 'assets/arts/' + id + '_sketch.webp?v=4';
  return null;
}
function drawThumb(c, art, done) {
  if (!art) return;
  const P = parseArt(art), n = Math.max(P.w, P.h);
  const size = done ? 480 : 240;   // готовая картина — вдвое чётче
  c.width = c.height = size;
  c.classList.remove('smooth');
  const x = c.getContext('2d');
  x.fillStyle = PAPER;
  x.fillRect(0, 0, size, size);

  const pad = 12;
  const drawW = size - pad * 2, drawH = size - pad * 2;
  const cell = Math.max(2, Math.floor(Math.min(drawW / P.w, drawH / P.h)));
  const ox = Math.floor((size - P.w * cell) / 2);
  const oy = Math.floor((size - P.h * cell) / 2);
  const rRad = Math.max(2, Math.min(6, cell * 0.22));

  for (let r = 0; r < P.h; r++) for (let cc = 0; cc < P.w; cc++) {
    const v = P.grid[r][cc];
    if (v < 0) continue;
    const px = ox + cc * cell, py = oy + r * cell;
    const col = P.colors[v];
    if (done) {
      // готовая картина: чистые плоские пиксели без обводок (тёмная сетка забивала рисунок)
      x.fillStyle = col;
      x.fillRect(px, py, cell, cell);
    } else {
      x.fillStyle = 'rgba(0,0,0,0.06)';
      x.fillRect(px, py, cell, cell);
      x.strokeStyle = 'rgba(0,0,0,0.12)';
      x.lineWidth = 1;
      x.strokeRect(px + 0.5, py + 0.5, cell - 1, cell - 1);
      x.fillStyle = col;
      x.beginPath();
      x.arc(px + cell / 2, py + cell / 2, Math.max(2, cell * 0.2), 0, Math.PI * 2);
      x.fill();
    }
  }
  if (done) {   // еле заметная сетка — видно, что это пиксель-арт, но рисунок не рябит
    x.fillStyle = 'rgba(0,0,0,0.07)';
    for (let k = 1; k < P.w; k++) x.fillRect(ox + k * cell, oy, 1, P.h * cell);
    for (let k = 1; k < P.h; k++) x.fillRect(ox, oy + k * cell, P.w * cell, 1);
    const g = x.createLinearGradient(0, oy, 0, oy + P.h * cell);
    g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(0.45, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(ox, oy, P.w * cell, P.h * cell);
  }
}

function addPiggy(n = 1) {
  save.piggy = Math.min(250, (save.piggy || 0) + n);   // сохранится вместе с итогом уровня
}

function showPiggy() {
  const current = save.piggy || 0;
  const isFull = current >= 250;
  const canAd = SDK.rewardedSupported;
  const pct = Math.min(100, Math.round(current / 2.5));
  overlay(`
    <h2 class="ribbon violet">${T('piggyTitle')}</h2>
    <div class="pig-art"><img src="assets/ui/${isFull ? 'piggy_jar_full' : 'piggy_jar'}.png" alt=""></div>
    <div class="pig-bar"><i style="width:${pct}%"></i><b>${current} / 250 ●</b></div>
    <p class="pig-text">${isFull ? T('piggyFull') : T('piggyText')}</p>
    ${canAd ? adBtn('pClaim', T('piggyClaim'), 'gold') : `<button class="btn play" id="pClaim">${T('claim')}</button>`}
    <button class="btn ghost small" id="pClose">${T('close')}</button>
  `, 'piggy');
  if (current < 30 || (!canAd && !isFull)) $('pClaim').disabled = true;
  bind('pClose', hideOverlay);
  const give = () => {
    save.coins += current; save.piggy = 0; persist();
    sfx('coin'); hideOverlay(); renderMenu(); uiToast(`+${current} ●!`);
  };
  bind('pClaim', () => {
    if (current < 30) return;
    if (canAd) SDK.rewarded(give, 'piggy'); else give();
  });
}

// магазин: бустеры за монеты + монеты за рекламу (несколько раз в день)
function showShop(fromGame) {
  const fc = daily('freeCoins');
  const row = k => `<div class="shoprow">
      <img src="assets/ui/booster_${k === 'slot' ? 'well' : k === 'bomb' ? 'splat' : 'undo'}.png?v=2" alt="">
      <div class="sinfo"><b>${T(B_NAME[k])}</b><span>${T('have', { n: save.boosters[k] })}</span></div>
      <button class="btn gold small" data-buy="${k}" ${save.coins >= PRICE[k] ? '' : 'disabled'}>${PRICE[k]} ●</button>
    </div>`;
  overlay(`<h2>${T('shopTitle')}</h2>
    <div class="coins big"><img class="coin-i" src="assets/ui/icon_coin.png?v=2" alt=""> ${save.coins}</div>
    <div class="shop">${['slot', 'undo', 'bomb'].map(row).join('')}</div>
    ${fc.get() < FREE_COINS_PER_DAY ? adBtn('shAd', T('freeCoins', { c: FREE_COINS, a: FREE_COINS_PER_DAY - fc.get(), b: FREE_COINS_PER_DAY })) : ''}
    <button class="btn ghost small" id="shClose">${T('close')}</button>`);
  $('card').querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
    const k = b.dataset.buy;
    if (save.coins < PRICE[k]) return;
    save.coins -= PRICE[k]; save.boosters[k]++; persist(); sfx('coin');
    SDK.event('booster_buy', { type: k });
    showShop(fromGame);
  });
  bind('shAd', () => SDK.rewarded(() => { save.coins += FREE_COINS; fc.inc(); persist(); sfx('coin'); showShop(fromGame); }, 'shop_coins'));
  bind('shClose', () => { hideOverlay(); if (fromGame) resumeModal(); else renderMenu(); });
}

// бустер кончился прямо в игре: купить за монеты или получить за рекламу
function pauseModal() { if (G && G.state === 'play') { G.state = 'modal'; SDK.levelPause(); } }
function resumeModal() { if (G && G.state === 'modal') { G.state = 'play'; SDK.levelResume(); } }
function showBoosterOffer(k) {
  pauseModal();
  const can = save.coins >= PRICE[k];
  overlay(`<h2>${T(B_NAME[k])}</h2>
    <img class="boost-i" src="assets/ui/booster_${k === 'slot' ? 'well' : k === 'bomb' ? 'splat' : 'undo'}.png?v=2" alt="">
    <p>${T('boostDesc_' + k)}</p>
    ${adBtn('boAd', T('getForAd'))}
    <button class="btn gold" id="boBuy" ${can ? '' : 'disabled'}>${T('buyFor', { c: PRICE[k] })}</button>
    <button class="btn ghost small" id="boClose">${T('close')}</button>`, 'narrow');
  const done = () => { persist(); hideOverlay(); resumeModal(); if (G) toast(T('plusBooster')); sfx('coin'); };
  bind('boAd', () => SDK.rewarded(() => { save.boosters[k]++; done(); }, 'booster_' + k));
  bind('boBuy', () => { if (save.coins < PRICE[k]) return; save.coins -= PRICE[k]; save.boosters[k]++; done(); });
  bind('boClose', () => { hideOverlay(); resumeModal(); });
}

function showWheel() {
  const SECTORS = [
    { label: '+50 ●', type: 'coins', val: 50, col: '#ff5e7e' },
    { label: '+100 ●', type: 'coins', val: 100, col: '#ffa938' },
    { label: '+1 ' + T('bSlot'), type: 'slot', val: 1, col: '#34d399' },
    { label: '+200 ●', type: 'coins', val: 200, col: '#38bdf8' },
    { label: '+2 ' + T('bUndo'), type: 'undo', val: 2, col: '#a78bfa' },
    { label: '+1 ' + T('bBomb'), type: 'bomb', val: 1, col: '#f43f5e' },
    { label: '★ 500 ●', type: 'coins', val: 500, col: '#fbbf24' },
    { label: '+80 ●', type: 'coins', val: 80, col: '#60a5fa' },
  ];
  const canFree = save.lastWheel !== todayStr();
  const wa = daily('wheelAds');
  const adsLeft = WHEEL_ADS_PER_DAY - wa.get();
  const spinBtn = canFree ? `<button class="btn play" id="whSpin">${T('spinFree')}</button>`
    : adsLeft > 0 ? adBtn('whSpin', T('spinAd') + ` (${adsLeft})`) : `<p>${T('wheelTomorrow')}</p>`;
  overlay(`
    <h2>${T('wheelTitle')}</h2>
    <div class="wheelbox">
      <canvas id="whCv" width="480" height="480"></canvas>
      <img class="wh-ptr" id="whPtr" src="assets/ui/wheel_pointer.png?v=1" alt="">
    </div>
    ${spinBtn}
    <button class="btn ghost small" id="whClose">${T('close')}</button>
  `);
  $('whClose').onclick = () => { hideOverlay(); renderMenu(); };

  let angle = 0;
  const cvW = $('whCv');
  const wctx = cvW.getContext('2d');
  // Колесо: сектора рисуются кодом (подписи зависят от языка), обод, центр и стрелка — арт Codex.
  const wImg = src => { const im = new Image(); im.src = src; return im; };
  const W_RIM = wImg('assets/ui/wheel_rim.png?v=1'), W_HUB = wImg('assets/ui/wheel_hub.png?v=1');
  const W_ICON = {
    coins: wImg('assets/ui/icon_coin.png?v=2'), slot: wImg('assets/ui/booster_well.png'),
    undo: wImg('assets/ui/booster_undo.png'), bomb: wImg('assets/ui/booster_splat.png'),
  };
  const ptr = $('whPtr');
  let ptrKick = 0, lastSec = -1, wheelT = 0, spinning = false;
  function drawWheel(ang) {
    const S = 480, cx = S / 2, cy = S / 2, R = S / 2 - 4;   // R — внешний край обода
    const rad = R * 0.85;                                   // сектора заходят под обод
    wctx.clearRect(0, 0, S, S);
    const n = SECTORS.length, arc = Math.PI * 2 / n;
    wctx.save();
    wctx.translate(cx, cy);
    wctx.rotate(ang);
    for (let i = 0; i < n; i++) {
      const a0 = i * arc, a1 = a0 + arc, col = SECTORS[i].col;
      const g = wctx.createRadialGradient(0, 0, rad * 0.1, 0, 0, rad);
      g.addColorStop(0, mix(col, '#ffffff', 0.45));
      g.addColorStop(0.55, col);
      g.addColorStop(0.92, col);
      g.addColorStop(1, shade(col, -0.28));
      wctx.fillStyle = g;
      wctx.beginPath(); wctx.moveTo(0, 0); wctx.arc(0, 0, rad, a0, a1); wctx.closePath(); wctx.fill();
      // блик у ведущего края сектора
      wctx.save();
      wctx.clip();
      wctx.rotate(a0);
      const hg = wctx.createLinearGradient(0, 0, 0, rad * 0.22);
      hg.addColorStop(0, 'rgba(255,255,255,.32)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
      wctx.fillStyle = hg; wctx.fillRect(0, 0, rad, rad * 0.22);
      wctx.restore();
      // приз: иконка у обода, число ближе к центру; верх смотрит наружу
      const pr = SECTORS[i], big = pr.val >= 500;
      wctx.save();
      wctx.rotate(a0 + arc / 2 + Math.PI / 2);
      const ic = W_ICON[pr.type], isz = rad * (big ? 0.3 : 0.26);
      if (ic && ic.complete && ic.naturalWidth) wctx.drawImage(ic, -isz / 2, -rad * 0.9, isz, isz);
      wctx.font = `900 ${Math.round(rad * (big ? 0.17 : 0.15))}px Rubik, sans-serif`;
      wctx.textAlign = 'center'; wctx.textBaseline = 'middle';
      wctx.lineJoin = 'round'; wctx.lineWidth = rad * 0.055; wctx.strokeStyle = INK;
      const txt = (pr.type === 'coins' ? '' : '+') + pr.val;
      const ty = -rad * 0.5;
      wctx.strokeText(txt, 0, ty);
      wctx.fillStyle = big ? '#fff3a6' : '#fff';
      wctx.fillText(txt, 0, ty);
      wctx.restore();
    }
    // разделители: тёмная линия и светлая кромка рядом
    for (let i = 0; i < n; i++) {
      const a = i * arc, ca = Math.cos(a), sa = Math.sin(a);
      wctx.lineCap = 'round';
      wctx.strokeStyle = INK; wctx.lineWidth = 5;
      wctx.beginPath(); wctx.moveTo(0, 0); wctx.lineTo(ca * rad, sa * rad); wctx.stroke();
      wctx.strokeStyle = 'rgba(255,255,255,.35)'; wctx.lineWidth = 2;
      wctx.beginPath(); wctx.moveTo(-sa * 3.5, ca * 3.5); wctx.lineTo(ca * rad - sa * 3.5, sa * rad + ca * 3.5); wctx.stroke();
    }
    wctx.restore();
    // внутренняя тень под ободом — сектора «утоплены»
    const ig = wctx.createRadialGradient(cx, cy, rad * 0.78, cx, cy, rad);
    ig.addColorStop(0, 'rgba(26,18,54,0)'); ig.addColorStop(1, 'rgba(26,18,54,.45)');
    wctx.fillStyle = ig; wctx.beginPath(); wctx.arc(cx, cy, rad, 0, Math.PI * 2); wctx.fill();
    if (W_RIM.complete && W_RIM.naturalWidth) wctx.drawImage(W_RIM, cx - R, cy - R, R * 2, R * 2);
    // лампочки обода мигают через одну, при вращении бегут
    const fast = spinning ? 14 : 2.2, phase = Math.floor(wheelT * fast);
    wctx.save();
    wctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 16; k++) {
      if ((k + phase) % 2) continue;
      const a = -Math.PI / 2 + k * Math.PI / 8, br = R * 0.918;
      const x = cx + Math.cos(a) * br, y = cy + Math.sin(a) * br;
      const lg = wctx.createRadialGradient(x, y, 0, x, y, R * 0.085);
      lg.addColorStop(0, 'rgba(255,250,200,.95)'); lg.addColorStop(0.4, 'rgba(255,214,90,.5)'); lg.addColorStop(1, 'rgba(255,190,40,0)');
      wctx.fillStyle = lg; wctx.beginPath(); wctx.arc(x, y, R * 0.085, 0, Math.PI * 2); wctx.fill();
    }
    wctx.restore();
    const hs = R * 0.36;
    if (W_HUB.complete && W_HUB.naturalWidth) wctx.drawImage(W_HUB, cx - hs / 2, cy - hs / 2, hs, hs);
    // стрелка вздрагивает на каждом секторе
    const sec = Math.floor((((-Math.PI / 2 - ang) % (Math.PI * 2)) + Math.PI * 4) % (Math.PI * 2) / arc);
    if (lastSec >= 0 && sec !== lastSec) ptrKick = 1;
    lastSec = sec;
  }
  let wheelPrev = 0;
  (function wheelLoop(now) {
    if (!cvW.isConnected) return;
    const dt = wheelPrev ? Math.min(0.05, (now - wheelPrev) / 1000) : 0;
    wheelPrev = now; wheelT += dt;
    drawWheel(angle);
    ptrKick = Math.max(0, ptrKick - dt * 7);
    if (ptr) ptr.style.transform = `translateX(-50%) rotate(${(-22 * ptrKick).toFixed(1)}deg)`;
    requestAnimationFrame(wheelLoop);
  })(0);

  bind('whSpin', () => {
    if (spinning) return;
    const doSpin = () => {
      spinning = true;
      $('whSpin').disabled = true;
      const targetSec = Math.floor(Math.random() * SECTORS.length);
      const arc = Math.PI * 2 / SECTORS.length;
      const targetAng = (Math.PI * 2 * 5) - (targetSec * arc + arc / 2) - Math.PI / 2;
      const startAng = angle;
      const delta = targetAng - (startAng % (Math.PI * 2)) + (Math.PI * 2 * 4);
      const dur = 3.6;
      let t = 0;
      const anim = () => {
        t += 0.016;
        const p = Math.min(1, t / dur);
        const ease = 1 - Math.pow(1 - p, 3);
        angle = startAng + delta * ease;
        if (p < 1) requestAnimationFrame(anim);
        else {
          spinning = false;
          const prize = SECTORS[targetSec];
          if (prize.type === 'coins') save.coins += prize.val;
          else save.boosters[prize.type] = (save.boosters[prize.type] || 0) + prize.val;
          save.lastWheel = todayStr();
          persist();
          sfx('win');
          uiToast(`${T('winTitle')} ${prize.label}!`);
          setTimeout(() => { hideOverlay(); renderMenu(); }, 1200);
        }
      };
      requestAnimationFrame(anim);
    };

    if (canFree) doSpin();
    else SDK.rewarded(() => { wa.inc(); doSpin(); }, 'wheel_spin');
  });
}

// ---------- «Награды»: всё, что раньше было отдельными кнопками меню ----------
const rewardsReady = () => (save.lastWheel !== todayStr() ? 1 : 0) + tasksReady() + ((save.piggy || 0) >= 250 ? 1 : 0) + meta.dayReady() + (meta.weekLeft() ? 1 : 0);
// окно открыто из «Наград» — «Закрыть» вернёт туда же
function showRewards() {
  ensureTasks();
  const im = f => `<img src="assets/ui/${f}.png" alt="">`, day = meta.dayInfo(), week = meta.weekInfo();
  const pig = save.piggy || 0, L = save.tasks.list, claimed = L.filter(t => t.claimed).length, ready = tasksReady();
  const wheel = save.lastWheel !== todayStr(), full = pig >= 250;
  // go — можно забрать или сыграть прямо сейчас: зелёная кнопка и место наверху; wait — на сегодня всё
  const rows = [
    { id: 'rWheel', open: showWheel, icon: `<span class="rwheel">${im('wheel_rim')}${im('wheel_hub')}${im('wheel_pointer')}</span>`, name: T('wheelTitle'), text: T(wheel ? 'rwWheel' : 'rwWheelNo'), btn: T(wheel ? 'rwSpin' : 'rwOpen'), go: wheel, wait: !wheel && !SDK.rewardedSupported },
    { id: 'rTasks', open: showTasks, icon: im('streak_day_on'), name: T('tasksTitle'), text: ready ? T('rwTasksGo', { n: ready }) : T('rwTasks', { a: claimed, b: L.length }), btn: T(ready ? 'claim' : 'rwOpen'), go: ready > 0, wait: claimed === L.length },
    { id: 'rPiggy', open: showPiggy, icon: im(full ? 'piggy_jar_full' : 'piggy_jar'), name: T('piggy'), text: T(full ? 'rwPigGo' : 'rwPig'), bar: pig / 250, btn: T(full ? 'claim' : 'rwOpen'), go: full },
    { id: 'rDay', open: meta.showDay, icon: '<span class="rframe"><canvas></canvas></span>', art: day.art, name: T('memeDay'), text: day.ready ? T('rwDay', { t: day.left }) : T('rwDayNo', { t: day.left }), btn: T('rwPlay'), go: day.ready > 0, wait: !day.ready },
    { id: 'rWeek', open: meta.showWeek, icon: '<span class="rframe gold"><canvas></canvas></span>', art: week.art, name: T('rwWeekName'), text: T('rwWeek', { n: week.done }), bar: week.done / 7, btn: T(week.left ? 'rwPlay' : 'rwOpen'), go: week.left > 0 },
    { id: 'rCustom', open: () => $('file').click(), icon: im('task_win'), name: T('custom'), text: T('rwCustom'), btn: T('rwPick') },
  ];
  rows.sort((a, b) => (b.go ? 1 : 0) - (a.go ? 1 : 0));
  overlay(`<h2 class="ribbon violet">${T('rewards')}</h2><button class="rclose" id="rwClose" aria-label="${T('close')}">${im('icon_close')}</button>
    <div class="rboard">${rows.map(r => `<button class="rrow ${r.go ? 'go' : ''} ${r.wait ? 'wait' : ''}" id="${r.id}"><span class="ricon">${r.icon}</span>
      <span class="rtext"><b>${r.name}</b><small>${r.text}</small>${r.bar === undefined ? '' : `<i class="rbar"><i style="width:${Math.min(100, r.bar * 100)}%"></i></i>`}</span>
      ${r.wait ? '<span class="rdone">✓</span>' : `<span class="btn ${r.go ? 'play' : 'blue'} small">${r.btn}</span>`}</button>`).join('')}</div>`, 'rewards');
  for (const r of rows) {
    if (r.art) drawThumb($(r.id).querySelector('canvas'), r.art, true);
    $(r.id).onclick = () => { sfx('tap'); fromRewards = r.id !== 'rCustom'; r.open(); };
  }
  bind('rwClose', () => { fromRewards = false; hideOverlay(); renderMenu(); });
}
$('card').addEventListener('click', e => {
  if (!fromRewards || !e.target.closest('#whClose, #tClose, #pClose, #dNo, #wNo')) return;
  setTimeout(() => { fromRewards = false; if (screen === 'menu') showRewards(); }, 0);
});

function renderMenu() {
  ensureTasks();
  const art = levelArt(save.level);
  // большая кнопка меню: предмет слева, подпись, счётчик; снизу стекает краска цвета кнопки
  const big = (id, c, icon, label, n) => `<button class="btn ${c} mbtn" id="${id}"><span class="mico">${icon}</span><span class="mlab">${label}</span>${n ? `<i class="badge">${n}</i>` : ''}<svg class="mdrip" viewBox="0 0 200 30"><path d="M4 0H150V9a7 7 0 0 1-14 0V6a5 5 0 0 0-10 0v13a8 8 0 0 1-16 0V6a5 5 0 0 0-10 0v2a6 6 0 0 1-12 0V0H60V6a6 6 0 0 1-12 0V5a5 5 0 0 0-10 0v8a7 7 0 0 1-14 0V0z"/></svg></button>`;
  $('menu').innerHTML = `
    <div class="top">
      <button class="coins big shopbtn" id="bShop"><img class="coin-i" src="assets/ui/icon_coin.png?v=2" alt=""> ${save.coins} <i class="plus">+</i></button>
      <span class="streak">${save.streak.count > 1 ? `<img src="assets/ui/streak_day_on.png" alt=""> ${save.streak.count}` : ''}</span>
      <button class="icon gear" id="bSettings" aria-label="${T('settings')}"><svg viewBox="0 0 24 24"><path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg></button>
    </div>
    <div class="logo alive"><img class="logo-img" src="assets/ui/${LANG === 'ru' ? 'logo' : 'logo_en'}.png" alt="${T('title1')} ${T('title2')}" onerror="this.outerHTML='<span>${T('title1')}</span><b>${T('title2')}</b>'"></div>
    <div class="mbtns">
      ${big('bPlay', 'play', '<img src="assets/drops/drop_red_happy.png?v=3" alt="">', `${T('playBtn')}<small>${T('levelN', { n: save.level + 1 })}</small>`)}
      ${big('bGal', 'blue', '<img src="assets/ui/task_win.png" alt="">', T('museum'), meta.cash() ? '+' + meta.cash() : 0)}
      ${big('bRewards', 'gold', '<img src="assets/ui/chest_closed.png" alt="">', T('rewards'), rewardsReady())}
    </div>
`;
  // подпись и превью картины в меню убраны по просьбе пользователя
  $('bPlay').onclick = () => playLevel(save.level);
  // «Арт дня» вырезан из игры по просьбе пользователя (кнопки нет, режим не запускается)
  $('bShop').onclick = () => showShop(false);
  $('menu').onpointerdown = e => {   // тап по пустому месту — клякса на стене
    if (e.target !== $('menu') || !window.MenuFx) return;
    const r = cv.getBoundingClientRect(); MenuFx.tap((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H); sfx('pour');
  };
  $('bGal').onclick = () => show('museum');
  $('bRewards').onclick = showRewards;
  LiveLogo.mount($('menu').querySelector('.logo-img'));
  $('bSettings').onclick = showSettings;
}

// настройки: звук, музыка, язык, сброс уровней
function resetAllLevels() {
  meta.reset();
  save.level = 0;
  save.done = {};
  save.albums = {};
  persist();
  SDK.setScore(0);
}

function showSettings() {
  const tgl = (id, kind, on) => `<button class="tgl ${on ? '' : 'off'}" id="${id}" aria-label="${T(kind === 'music' ? 'sMusic' : 'sSound')}">
      <img src="assets/ui/icon_${kind}_${on ? 'on' : 'off'}.png" alt=""><i>${T(kind === 'music' ? 'sMusic' : 'sSound')}</i></button>`;
  overlay(`<h2>${T('settings')}</h2>
    <div class="tgls">${tgl('sMusic', 'music', save.music)}${tgl('sSound', 'sound', save.sound)}</div>
    <div class="langs"><button class="btn small gold ${LANG === 'ru' ? '' : 'dim'}" id="sRu">Русский</button><button class="btn small gold ${LANG === 'en' ? '' : 'dim'}" id="sEn">English</button></div>
    <button class="btn small pink" id="sReset" style="margin: 10px 0 6px;">${T('resetLevels')}</button>
    <button class="btn small ghost" id="sClose">${T('close')}</button>`, 'narrow');
  $('sMusic').onclick = () => { save.music = !save.music; Audio2.unlock(); Audio2.setMusic(save.music); persist(); showSettings(); };
  $('sSound').onclick = () => { save.sound = !save.sound; Audio2.setSfx(save.sound); persist(); sfx('tap'); showSettings(); };
  $('sReset').onclick = () => {
    overlay(`<h2>${T('resetLevels')}</h2>
      <p style="margin:12px 0 16px;">${T('resetConfirm')}</p>
      <button class="btn play" id="rYes">${T('yesReset')}</button>
      <button class="btn ghost" id="rNo" style="margin-top:6px;">${T('cancel')}</button>`, 'narrow');
    $('rYes').onclick = () => {
      resetAllLevels();
      hideOverlay();
      uiToast(T('resetDone'));
      if (screen === 'menu') renderMenu();
      else if (screen === 'gallery') renderGallery();
    };
    $('rNo').onclick = showSettings;
  };
  const pick = l => () => {
    if (LANG === l) return;
    save.lang = l;
    setLang(l);
    document.documentElement.lang = LANG;
    persist();
    if (screen === 'menu') renderMenu(); else if (screen === 'gallery') renderGallery();
    showSettings();
  };
  $('sRu').onclick = pick('ru');
  $('sEn').onclick = pick('en');
  $('sClose').onclick = () => { hideOverlay(); if (screen === 'menu') renderMenu(); };
}

function renderGallery() {
  const total = LEVELS.length, got = LEVELS.filter(a => save.done[a.id]).length;
  let html = `<div class="ghead"><button class="icon img" id="gBack"><img src="assets/ui/icon_back.png" alt=""></button><b>${T('gallery')}</b><span class="coins"><img class="coin-i" src="assets/ui/icon_coin.png?v=2" alt=""> ${save.coins}</span></div>
    <div class="gsub">${T('collected', { a: got, b: total })}</div><div class="gscroll">`;
  for (const al of ALBUMS) {
    const arts = LEVELS.filter(a => a.album === al.id);
    const n = arts.filter(a => save.done[a.id]).length;
    html += `<div class="album"><div class="atitle">${al.name[LANG] || al.name.ru} <span>${n}/${arts.length}</span>${save.albums[al.id] ? ' ★' : ''}</div><div class="wall">` +
      arts.map(a => `<div class="frame ${save.done[a.id] ? '' : 'locked'}" data-level="${LEVELS.indexOf(a)}"><canvas data-art="${a.id}"></canvas><div>${save.done[a.id] ? artName(a) : '???'}</div></div>`).join('') +
      '</div></div>';
  }
  $('gallery').innerHTML = html + '</div>';
  $('gallery').querySelectorAll('canvas[data-art]').forEach(c => drawThumb(c, LEVELS.find(a => a.id === c.dataset.art), !!save.done[c.dataset.art]));
  $('gallery').querySelectorAll('.frame[data-level]').forEach(f => {
    f.onclick = () => {
      const idx = +f.dataset.level;
      playLevel(idx);
    };
  });
  $('gBack').onclick = () => show('menu');
}

function onWin() {
  const o = G.opts;
  let reward = 20 + (G.used === 0 ? 10 : 0) + (G.P.hard ? 10 : 0) + (G.P.boss ? 30 : 0);
  if (o.daily && save.daily !== todayStr()) { reward += 60; save.daily = todayStr(); }
  const mw = meta.onWin(G);        // музей: редкие версии, мем дня, неделя (js/meta.js)
  reward += mw.bonus;
  let albumDone = null;
  if (!o.custom && !o.special) {
    save.done[G.art.id] = true;
    const al = G.art.album;
    if (al && !save.albums[al] && LEVELS.filter(a => a.album === al).every(a => save.done[a.id])) albumDone = albumOf(G.art);
  }
  if (o.level !== undefined && o.level === save.level) save.level++;
  if (o.level !== undefined && save.fails) delete save.fails[o.level];
  save.coins += reward;
  save.stats.wins++;
  taskProgress('win', 1);
  if (G.used === 0) taskProgress('clean', 1);
  persist();
  SDK.setScore(Object.keys(save.done).length);
  SDK.levelComplete();
  SDK.event('level_win', { level: (o.level ?? -1) + 1, sec: Math.round((Date.now() - G.started) / 1000), boosters: G.used });
  winsThisSession++;
  const hasNext = o.level !== undefined;
  // шкала множителя: стрелка бегает по ×2 ×3 ×5 ×3 ×2, кнопка забирает текущий множитель за рекламу
  const multHtml = SDK.rewardedSupported ? `<div class="mult" id="mult">${MULT.map(m => `<b class="m${m}">×${m}</b>`).join('')}<i id="needle"></i></div>
    ${adBtn('oX2', T('xN', { m: 2 }), 'gold')}` : '';
  overlay(`<h2 class="ribbon">${T('winTitle')}</h2><div class="gold-frame"><canvas id="wThumb" class="thumb big"></canvas></div>
    <div class="artname">${artName(G.art)}${G.art.cap ? `<small class="memecap">${G.art.cap[LANG] || G.art.cap.en}</small>` : ''}${mw.line}</div><div class="reward" id="wReward">+${reward} ●${G.used === 0 ? ` <small>(${T('noBoost')})</small>` : ''}</div>
    ${multHtml}
    <button class="btn play" id="oNext">${hasNext ? T('next') : T('toMenu')}</button>
    <div class="row wrow"><button class="btn blue small" id="oGal">${T('toMuseum')}</button><button class="btn pink small" id="oShare">${T('share')}</button></div>`, 'win' + (meta.rareOf(G.art) ? ' ' + meta.rareOf(G.art) : ''));
  const shareArt = G.art, shareOrder = G.order.slice(), hall = meta.hallOf(G);
  $('oShare').onclick = () => meta.share(shareArt, shareOrder);
  drawThumb($('wThumb'), G.art, true);
  countUp($('wReward'), reward, G.used === 0 ? ` <small>(${T('noBoost')})</small>` : '');
  let needleRun = false, cur = 2;
  const t0 = performance.now();
  const tick = now => {
    if (!needleRun || !$('needle')) return;
    // метка rAF бывает раньше t0 — без max() выходит отрицательная фаза и множитель undefined
    const ph = (Math.max(0, now - t0) / 1100) % 2, p = Math.min(0.999, ph < 1 ? ph : 2 - ph);      // туда-обратно
    $('needle').style.left = (p * 100) + '%';
    const m = MULT[Math.min(MULT.length - 1, Math.floor(p * MULT.length))];
    if (m !== cur) { cur = m; const b = $('oX2'); if (b && !b.disabled) b.lastChild.textContent = T('xN', { m }); }
    requestAnimationFrame(tick);
  };
  const startNeedle = () => { if ($('mult')) { needleRun = true; requestAnimationFrame(tick); } };
  startNeedle();
  bind('oX2', () => {
    needleRun = false;
    const m = cur;
    $('oX2').disabled = true;
    SDK.rewarded(() => {
      save.coins += reward * (m - 1); persist(); Audio2.play('coin');
      $('wReward').textContent = `+${reward * m} ●`;
      uiToast(`×${m}!`);
    }, 'win_multiplier', () => { if ($('oX2')) { $('oX2').disabled = false; startNeedle(); } });   // реклама не досмотрена — награды нет, можно попробовать ещё
  });
  const proceed = then => { needleRun = false; if (albumDone) showAlbumChest(albumDone, then); else then(); };
  // переход между уровнями — главная пауза для интерститиала; частоту ограничивает Bridge
  const withAd = go => (adsAllowed() ? SDK.interstitial(go, 'level_completed') : go());
  $('oNext').onclick = () => proceed(() => withAd(() => { if (hasNext) playLevel(o.level + 1); else { hideOverlay(); G = null; show('menu'); } }));
  $('oGal').onclick = () => proceed(() => withAd(() => { hideOverlay(); G = null; show('museum', hall); }));
}

// число растёт от 0 до цели с тиканьем — награда ощущается
function countUp(el, to, tail = '', dur = 700) {
  if (!el) return;
  const t0 = performance.now(); let last = -1;
  const step = now => {
    if (!el.isConnected) return;
    const p = Math.min(1, Math.max(0, now - t0) / dur), v = Math.round(to * (1 - Math.pow(1 - p, 3)));
    if (v !== last) { last = v; el.innerHTML = `+${v} <img class="coin-i" src="assets/ui/icon_coin.png?v=2" alt="●">${tail}`; if (p < 1) sfx('tick'); }
    if (p < 1) requestAnimationFrame(step); else { el.classList.add('bump'); sfx('coin'); }
  };
  requestAnimationFrame(step);
}

function showAlbumChest(al, then) {
  save.albums[al.id] = true;
  const coins = 150, boost = { slot: 1, undo: 1, bomb: 1 };
  overlay(`<img class="chest" id="chestImg" src="assets/ui/chest_closed.png" alt=""><h2>${T('albumTitle', { a: al.name[LANG] || al.name.ru })}</h2><p>${T('albumText')}</p>
    <div class="reward">${T('chestReward', { c: coins })}</div>
    ${adBtn('cX2', T('claimX2'))}<button class="btn" id="cOk">${T('claim')}</button>`);
  const give = m => {
    save.coins += coins * m;
    for (const k in boost) save.boosters[k] += boost[k] * m;
    persist(); Audio2.play('coin');
    $('chestImg').src = 'assets/ui/chest_open.png';   // сундук открывается, потом идём дальше
    $('cOk').disabled = true; if ($('cX2')) $('cX2').disabled = true;
    setTimeout(then, 800);
  };
  $('cOk').onclick = () => give(1);
  bind('cX2', () => SDK.rewarded(() => give(2), 'album_x2'));
}

// проигрыш: спасение за рекламу — один раз за попытку; за монеты — всегда;
// после 2 проигрышей подряд на уровне — пропуск уровня за рекламу (уровни 75 и 140 бот проходит 1 раз из 8)
function failCount() {
  const lv = G.opts.level;
  if (lv === undefined) return 0;
  save.fails = save.fails || {};
  return save.fails[lv] || 0;
}
function addFail() {
  const lv = G.opts.level;
  if (lv === undefined) return;
  save.fails = save.fails || {};
  save.fails[lv] = (save.fails[lv] || 0) + 1;
  persist();
}
function loseButtons(adId, adLabel) {
  const skip = G.opts.level !== undefined && failCount() >= 2;
  return `${G.recovered ? '' : adBtn(adId, adLabel)}
    ${skip ? adBtn('oSkip', T('skipLevel'), 'blue') : ''}`;
}
function bindLoseCommon() {
  const lv = G.opts.level;
  const retry = () => {
    const a = G.art, P = G.P, o = G.opts;
    const go = () => startLevel(a, P, o);
    if (adsAllowed()) SDK.interstitial(go, 'level_retry'); else go();
  };
  $('oRetry').onclick = retry;
  $('oMenu').onclick = () => { hideOverlay(); G = null; show('menu'); if (adsAllowed()) SDK.interstitial(() => {}, 'level_exit'); };
  bind('oSkip', () => SDK.rewarded(() => {
    if (lv === save.level) save.level++;
    delete save.fails[lv];
    persist();
    uiToast(T('skipped'));
    playLevel(lv + 1);
  }, 'skip_level'));
}

function onLose(s) {
  G.state = 'lose'; G.pending = s; G.shake = 0.4;
  sfx('lose');
  SDK.levelFail();
  SDK.event('level_lose', { level: (G.opts.level ?? -1) + 1, reason: 'slots' });
  addFail();
  const canCoins = save.coins >= 80;
  overlay(`<h2>${G.recovered ? T('loseTitle') : T('reviveTitle')}</h2><p>${G.recovered ? T('loseText') : T('reviveText')}</p>
    ${loseButtons('oRevAd', T('reviveAd'))}
    <button class="btn gold" id="oRevCoins" ${canCoins ? '' : 'disabled'}>${T('reviveCoins', { c: 80 })}</button>
    <button class="btn" id="oRetry">${T('retry')}</button>
    <button class="btn ghost small" id="oMenu">${T('toMenu')}</button>`);

  const revive = () => {
    G.slots.push(G.pending);
    G.slots.push(null);
    G.pending.state = 'slot';
    G.pending = null;
    G.state = 'play';
    hideOverlay();
    SDK.levelStart();
    sfx('done');
  };

  bind('oRevAd', () => SDK.rewarded(() => { G.recovered = true; revive(); }, 'revive_ad'));
  $('oRevCoins').onclick = () => {
    if (save.coins < 80) return;
    save.coins -= 80;
    persist();
    revive();
  };
  bindLoseCommon();
}

function onStuck() {
  G.state = 'lose';
  sfx('lose');
  SDK.levelFail();
  SDK.event('level_lose', { level: (G.opts.level ?? -1) + 1, reason: 'stuck' });
  addFail();
  overlay(`<h2>${T('stuckTitle')}</h2><p>${T('stuckText')}</p>
    ${loseButtons('oTube', T('contJar'))}
    <button class="btn" id="oRetry">${T('retry')}</button>
    <button class="btn ghost" id="oMenu">${T('toMenu')}</button>`);
  bind('oTube', () => SDK.rewarded(() => {
    G.recovered = true;
    G.tubes.push([]); layoutTubes();
    G.state = 'play'; hideOverlay(); SDK.levelStart();
  }, 'stuck_jar'));
  bindLoseCommon();
}

$('file').onchange = e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(img.src);
    const art = imgToArt(img);
    if (!art) { uiToast(T('badImage')); return; }
    // клеток много, красок до 8 — сложность ровная и мягкая, без льда, замков и скрытых капель, на каком бы уровне ни был игрок
    const P = { diff: 2, hard: false, boss: false, lock: false, hidden: false, slots: 5, ice: 0, tutorial: false, intro: null };
    startLevel(art, P, { custom: true, seed: Date.now() % 100000 });
  };
  img.src = URL.createObjectURL(f);
};

// ---------- промо-режим для иконки, обложки и скриншотов (?promo=icon|cover, ?shot=N) ----------
function promo(kind) {
  const sizes = { icon: [512, 512], cover: [800, 470] };
  const [pw, ph] = sizes[kind];
  const art = LEVELS.find(a => a.id === (kind === 'icon' ? 'heart' : 'apple'));
  startLevel(art, levelParams(2), { level: 2, seed: 5 });
  screen = 'promo';
  document.body.innerHTML = '';
  document.body.style.cssText = 'margin:0;background:#110d24;display:block';
  const c = document.createElement('canvas');
  c.width = pw; c.height = ph;
  document.body.appendChild(c);
  ctx = c.getContext('2d');
  pxScale = 1;
  // половина картины раскрашена — видно, что это раскраска
  for (let r = 0; r < G.h; r++) for (let cc = 0; cc < G.w; cc++) if (G.grid[r][cc] >= 0 && (r + cc) % 3 !== 0 && cc < G.w * 0.7) { G.grid[r][cc] = -1; G.gridV++; G.paintT[r][cc] = 0.001; }
  G.time = 10;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, ph);
  g.addColorStop(0, '#3a2a7a'); g.addColorStop(1, '#14102c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, pw, ph);
  ctx.globalAlpha = 0.25;
  splats.forEach((s, i) => { ctx.fillStyle = s.c; ctx.beginPath(); ctx.arc((i * 97) % pw, (i * 151) % ph, s.r, 0, Math.PI * 2); ctx.fill(); });
  ctx.globalAlpha = 1;
  const drawArt = (x0, y0, size) => {
    const cell = Math.floor(size / Math.max(G.w, G.h));
    ctx.fillStyle = INK; rr(x0 - 14, y0 - 14, cell * G.w + 28, cell * G.h + 28, 14); ctx.fill();
    ctx.fillStyle = '#b07440'; rr(x0 - 10, y0 - 10, cell * G.w + 20, cell * G.h + 20, 10); ctx.fill();
    ctx.fillStyle = CANVAS; ctx.fillRect(x0 - 3, y0 - 3, cell * G.w + 6, cell * G.h + 6);
    G.gx = x0; G.gy = y0; G.cell = cell;
    drawBoard();
  };
  const fakeDrop = (color, ammo) => ({ color, ammo, x: 0, y: 0 });
  if (kind === 'icon') {
    drawArt(118, 96, 270);
    [[96, 420, 0], [256, 440, 1], [416, 420, 0]].forEach(([x, y, col], i) => drawDrop(fakeDrop(col, 12 - i * 3), x, y, 'up', 2.3));
  } else {
    drawArt(470, 70, 290);
    ctx.save(); ctx.translate(40, 0);
    text(T('title1'), 180, 130, 92, '#ffd23f', 'center', 900);
    text(T('title2'), 190, 230, 100, '#5ad1ff', 'center', 900);
    ctx.restore();
    [0, 1, 2, 3].forEach(i => drawDrop(fakeDrop(i % G.colors.length, 9 + i), 90 + i * 95, 370, 'right', 1.9));
  }
}

function screenshotMode(n) {
  playLevel(n - 1);
  G.tut = null; G.P.tutorial = false;
  // кадр для магазина: капли разложены по цветам, часть картины уже раскрашена, две банки на мольберте
  const all = G.tubes.flat().sort((a, b) => a.color - b.color);
  all.forEach(s => { s.hidden = false; });
  const groups = [];
  all.forEach(s => { const g = groups[groups.length - 1]; if (g && g.length < CAP && g[0].color === s.color) g.push(s); else groups.push([s]); });
  if (groups.length <= G.tubes.length) G.tubes = G.tubes.map((_, i) => groups[i] || []);
  G.locks = {};
  const R = rng(n);
  for (let r = 0; r < G.h; r++) for (let c = 0; c < G.w; c++) {
    if (G.grid[r][c] >= 0 && R() < 0.35) { G.grid[r][c] = -1; G.gridV++; G.paintT[r][c] = 0.001; G.ice[r][c] = 0; }
  }
  for (let k = 0; k < 2; k++) {
    const i = G.tubes.findIndex(t => isMono(t));
    if (i >= 0) { tapTube(i); tapTube(i); }
  }
  for (let s = 0; s < 70; s++) update(1 / 60);
  G.toastT = 0;
}
// ---------- мета: музей, мем дня, неделя, ролик (js/meta.js) ----------
const meta = Meta({ $, stage, bind, overlay, hideOverlay, sfx, persist, uiToast, show, drawThumb, startLevel, playLevel, SDK, ART, get save() { return save; } });

// ---------- запуск ----------
let last = performance.now();
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  if (G && screen === 'game') update(dt * slowmo(dt));
  render(dt);
  requestAnimationFrame(frame);
}

resize();   // раскладка выбирается до первого кадра
// долгое нажатие на телефоне не открывает системное меню и не выделяет текст (чек-лист Playgama 1.5)
stage.addEventListener('contextmenu', e => e.preventDefault());
// поворот и смена размера окна на любых устройствах (некоторые webview не шлют resize)
try { new ResizeObserver(() => resize()).observe(document.documentElement); } catch (e) {}
if (QS.get('promo')) {
  document.fonts.ready.then(() => promo(QS.get('promo')));
} else {
  show('menu');
  if (QS.get('shot')) { save = defaults(); noSave = true; screenshotMode(+QS.get('shot')); }
  else if (QS.get('pix') === '1') { save = defaults(); noSave = true; playLevel(LEVELS.findIndex(l => l.id === 'cat')); G.P.tutorial = false; }
  // игра сразу начинается с геймплея (требование площадки): без меню — текущий уровень игрока
  else playLevel(Math.min(save.level, LEVELS.length - 1), true);
  const bootLevel = save.level;
  requestAnimationFrame(frame);
  SDK.init().then(() => SDK.loadCloud()).then(cloud => {
    if (cloud && (cloud.ts || 0) > (save.ts || 0)) { mergeSave(cloud); try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
    if (save.lang) setLang(save.lang);
    document.documentElement.lang = LANG;
    Audio2.setSfx(save.sound);
    updatePause();                 // площадка могла запустить игру без звука
    if (screen === 'menu') { renderMenu(); SDK.banner(true); if (checkStreak()) showStreak(); }
    // облачное сохранение оказалось дальше локального — сразу переходим на его уровень
    else if (screen === 'game' && G && G.opts.level === Math.min(bootLevel, LEVELS.length - 1) && save.level !== bootLevel && !QS.get('pix') && !QS.get('shot'))
      playLevel(Math.min(save.level, LEVELS.length - 1), true);
    SDK.ready();                   // game_ready — когда меню уже нарисовано и кнопки работают
  });
}

// отладка и бот-валидатор (tools/validate.html)
// ---------- режим разработчика: панель «◀ уровень ▶», «Победа» и переход к любому уровню ----------
// панель видна только на локальном сервере (спрятать: ?dev=0); на площадке её не открыть
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && QS.get('dev') !== '0') {
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:9999;display:flex;gap:4px;align-items:center;font:700 13px sans-serif;background:rgba(20,14,44,.85);color:#fff;padding:4px 6px;border-radius:8px';
  bar.innerHTML = '<button data-d="-1">◀</button><span id="devLv"></span><button data-d="1">▶</button><button data-d="win">Победа</button>'
    + '<input id="devGo" type="number" min="1" max="' + LEVELS.length + '" style="width:48px"><button data-d="go">Перейти</button><button data-d="all">Открыть все</button>';
  document.body.appendChild(bar);
  const cur = () => (G && G.opts && G.opts.level !== undefined) ? G.opts.level : save.level;
  const go = i => {
    i = Math.max(0, Math.min(LEVELS.length - 1, i));
    save.level = Math.max(save.level, i); persist();
    $('overlay').classList.add('hidden');
    playLevel(i, true);
  };
  setInterval(() => { const e = $('devLv'); if (e) e.textContent = 'ур. ' + (cur() + 1); }, 300);
  bar.addEventListener('click', e => {
    const d = e.target.dataset.d; if (!d) return;
    if (d === 'win') { if (G && G.state === 'play') { G.left = 0; G.proj.length = 0; G.state = 'won'; G.endT = 0.3; } return; }
    if (d === 'go') { const v = parseInt($('devGo').value, 10); if (v) go(v - 1); return; }
    if (d === 'all') {   // все картины пройдены и все уровни открыты — видно всю мастерскую
      LEVELS.forEach(a => { save.done[a.id] = true; });
      ALBUMS.forEach(a => { save.albums[a.id] = true; });
      save.level = LEVELS.length - 1; persist();
      uiToast('Открыто: ' + LEVELS.length);
      if (screen === 'menu') renderMenu();
      return;
    }
    go(cur() + +d);
  });
}
window.__game = {
  get G() { return G; }, get save() { return save; }, playLevel, isLocked: i => G && isLocked(i),
  // координаты под текущую раскладку (портрет/ландшафт) — для бота-валидатора
  get jarTapY() { return TUBE_Y + TUBE_H / 2; }, slotPos: j => slotPos(j), get field() { return { W, H, pxScale }; },
  tap: (x, y) => G && onTap(x, y), setNoSave: v => { noSave = v; },
  resetLevels: () => { resetAllLevels(); if (screen === 'menu') renderMenu(); },
  setLevel: n => { save.level = Math.max(0, n); persist(); if (screen === 'menu') renderMenu(); },
  snapshot: () => JSON.stringify(save), restore: s => { save = JSON.parse(s); },
  step(sec) { paused = false; for (let t = 0; t < sec && G; t += 1 / 60) update(1 / 60); },
  render: () => render(0),
  startLevel, show, meta,
};
})();
