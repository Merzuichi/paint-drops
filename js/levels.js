'use strict';
// =====================================================================
// Контент «Капли Красок»: 11 альбомов × 15 картин = 165 уровней (~2–3 часа).
//
// У каждого уровня есть id. Готовый арт по ART_SPEC.md кладётся в
// js/arts_pack.js (window.ART_PACK[id] = { palette, rows }) скриптом
// tools/png2level.py и заменяет процедурную заглушку с тем же id.
// Пока арта нет — уровень собирается из силуэта (shape) и узора (pattern).
// '.' — пустая клетка, буквы — ключи палитры.
// =====================================================================

// ---------- нарисованные вручную ----------
const HAND = {
  heart: { palette: { r: '#e8364f', p: '#ff8fa3' }, rows: [
    '..rrr.rrr..', '.rpprrrrrr.', 'rrpprrrrrrr', 'rrprrrrrrrr', 'rrrrrrrrrrr',
    '.rrrrrrrrr.', '..rrrrrrr..', '...rrrrr...', '....rrr....', '.....r.....'] },
  smiley: { palette: { y: '#ffd23f', k: '#3b2a1a' }, rows: [
    '....yyyy....', '..yyyyyyyy..', '.yyyyyyyyyy.', '.yykkyykkyy.', 'yyykkyykkyyy', 'yyyyyyyyyyyy',
    'yyyyyyyyyyyy', 'yykyyyyyykyy', '.yykkkkkkyy.', '.yyykkkkyyy.', '..yyyyyyyy..', '....yyyy....'] },
  apple: { palette: { b: '#7a4a2a', g: '#4cc552', r: '#e53935', w: '#ffffff' }, rows: [
    '......b.....', '.....bgg....', '.....bggg...', '..rrrbrrr...', '.rrrrrrrrrr.', 'rrwrrrrrrrrr',
    'rwwrrrrrrrrr', 'rwrrrrrrrrrr', 'rrrrrrrrrrrr', '.rrrrrrrrrr.', '..rrrrrrrr..', '...rrrrrr...'] },
  chick: { palette: { y: '#ffd23f', l: '#fff385', w: '#fffde7', o: '#ff8412', r: '#ff5376', k: '#1f1830' }, rows: [
    '......ll....',
    '.....lyy....',
    '....llyyy...',
    '..lllkyyky..',
    '..lyykyyky..',
    '.rlyyooooyr.',
    '.yyyyyyyyyy.',
    'yyywwwwwwyyy',
    'yyyyyyyyyyyy',
    '.yyyyyyyyyy.',
    '..yyyyyyyy..',
    '...ooo..ooo.'
  ] },
  strawberry: { palette: { g: '#3fae4a', r: '#e8304a', y: '#ffe066' }, rows: [
    '...g.g.g...', '....ggg....', '..rrgggrr..', '.rrrrrrrrr.', 'rryrrryrrrr', 'rrrrrrrrryr',
    'rryrryrrrrr', '.rrrrrrryr.', '.ryrrryrrr.', '..rrrrrrr..', '...ryrrr...', '....rrr....'] },
  cat: { palette: { o: '#ff9f1c', k: '#222222', w: '#fff4e0', p: '#ff6b9a' }, rows: [
    'o...........o', 'oo.........oo', 'ooo.......ooo', 'ooooooooooooo', 'ooooooooooooo', 'ookkooooookko',
    'ookkooooookko', 'ooooooooooooo', 'oowwwwpwwwwoo', '.oowwwwwwwoo.', '...ooooooo...'] },
  mushroom: { palette: { r: '#e53935', w: '#ffffff', s: '#f3d9b1' }, rows: [
    '....rrrr....', '..rrwwrrrr..', '.rrwwwwrrrr.', '.rrrwwrrwwr.', 'rrrrrrrwwwwr', 'rwwrrrrrwwrr',
    'rwwwrrrrrrrr', '.rrrrrrrrrr.', '....ssss....', '....ssss....', '...ssssss...', '...ssssss...'] },
  fish: { palette: { b: '#3a8dde', y: '#ffc93c', w: '#ffffff', k: '#1d1d1d' }, rows: [
    '....bbbbb.....', '..bbbbbbbbb..y', '.bwwbbbbbbbbyy', 'bbwkbbbbbbbyyy',
    'bbbbbbbbbbbyyy', '.bbbbbbbbbbbyy', '..bbbbbbbbb..y', '....yyy.......'] },
  frog: { palette: { w: '#ffffff', k: '#1d1d1d', g: '#5ccf4a', d: '#2f7d32' }, rows: [
    '.ww......ww.', 'wkkw....wkkw', 'wkkwggggwkkw', '.wwggggggww.', 'gggggggggggg',
    'gdggggggggdg', 'ggdddddddggg', '.gggggggggg.', '..gg....gg..', '.ggg....ggg.'] },
  watermelon: { palette: { r: '#ff4d5e', s: '#2b2b2b', g: '#c8f08f', k: '#2e8b3a' }, rows: [
    'rrrrrrrrrrrrrr', 'rrsrrrrrsrrrrr', '.rrrrsrrrrrsr.', '.rrrrrrrrrrrr.',
    '..rrsrrrrsrr..', '..gggggggggg..', '...kkkkkkkk...', '....kkkkkk....'] },
  house: { palette: { r: '#d64545', w: '#f5e6c8', b: '#5aa9e6', d: '#8b5a2b', g: '#52b84a' }, rows: [
    '......r......', '.....rrr.....', '....rrrrr....', '...rrrrrrr...', '..rrrrrrrrr..', '.rrrrrrrrrrr.',
    '..wwwwwwwww..', '..wbbwwwbbw..', '..wbbwwwbbw..', '..wwwwdwwww..', '..wwwwdwwww..', 'ggggggggggggg'] },
};

// ---------- многослойные: цвет зависит от расстояния до края ----------
function depthMap(mask) {
  const h = mask.length, w = mask[0].length;
  const filled = (r, c) => r >= 0 && c >= 0 && r < h && c < w && mask[r][c] !== '.';
  const D = mask.map(row => [...row].map(() => -1));
  const q = [];
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    if (!filled(r, c)) continue;
    if (!filled(r - 1, c) || !filled(r + 1, c) || !filled(r, c - 1) || !filled(r, c + 1)) { D[r][c] = 0; q.push([r, c]); }
  }
  for (let i = 0; i < q.length; i++) {
    const [r, c] = q[i];
    for (const [nr, nc] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) {
      if (filled(nr, nc) && D[nr][nc] < 0) { D[nr][nc] = D[r][c] + 1; q.push([nr, nc]); }
    }
  }
  return D;
}
function layered(mask, keys) {
  const D = depthMap(mask);
  return mask.map((row, r) => [...row].map((ch, c) => ch === '.' ? '.' : keys[Math.min(D[r][c], keys.length - 1)]).join(''));
}
function discMask(n, hole = 0) {
  const c = (n - 1) / 2, rows = [];
  for (let y = 0; y < n; y++) {
    let s = '';
    for (let x = 0; x < n; x++) { const d = Math.hypot(x - c, y - c); s += d <= n / 2 - 0.3 && d >= hole ? '#' : '.'; }
    rows.push(s);
  }
  return rows;
}
const HEART_MASK = ['..###.###..', '.#########.', '###########', '###########', '###########',
  '.#########.', '..#######..', '...#####...', '....###....', '.....#.....'];
const GEM_MASK = ['...#######...', '..#########..', '.###########.', '#############', '.###########.',
  '..#########..', '...#######...', '....#####....', '.....###.....', '......#......'];
const full = n => Array.from({ length: n }, () => '#'.repeat(n));

Object.assign(HAND, {
  target: { palette: { a: '#e8364f', b: '#ffffff', c: '#3a8dde', d: '#ffd23f' }, rows: layered(discMask(11), 'aabbccd') },
  rainbow_heart: { palette: { a: '#e8364f', b: '#ff9f1c', c: '#ffd23f' }, rows: layered(HEART_MASK, 'abc') },
  donut: { palette: { a: '#c98a4b', b: '#ff7eb6', c: '#ffd6e8' }, rows: layered(discMask(13, 2.2), 'abbc') },
  gem: { palette: { a: '#1b6fa8', b: '#3a8dde', c: '#6fd3ff', d: '#d9f6ff' }, rows: layered(GEM_MASK, 'abcd') },
  planet: { palette: { a: '#3b2a8a', b: '#6a4bd6', c: '#9b5de5', d: '#e07bff', e: '#ffd6ff' }, rows: layered(discMask(13), 'abcde') },
  rainbow: { palette: { a: '#e8364f', b: '#ff9f1c', c: '#ffd23f', d: '#5ccf4a', e: '#3a8dde', f: '#9b5de5' }, rows: layered(full(12), 'abcdef') },
});

// ---------- силуэты: функции от u,v ∈ [-1,1] (v вниз) ----------
const C = (u, v, x, y, r) => (u - x) ** 2 + (v - y) ** 2 <= r * r;
const tri = (u, v, top, bot, hw) => v >= top && v <= bot && Math.abs(u) <= (v - top) / (bot - top) * hw;
function starPoly(u, v, n = 5, R = 0.98, r = 0.45) {
  const a = Math.atan2(v, u) + Math.PI / 2, d = Math.hypot(u, v);
  const seg = (2 * Math.PI) / n, t = ((a % seg) + seg) % seg / seg;   // 0..1 внутри сектора
  const lim = t < 0.5 ? R + (r - R) * (t / 0.5) : r + (R - r) * ((t - 0.5) / 0.5);
  return d <= lim;
}
const SHAPES = {
  circle: (u, v) => u * u + v * v <= 0.92,
  ring: (u, v) => { const d = u * u + v * v; return d <= 0.92 && d >= 0.2; },
  heart: (u, v) => { const x = u * 1.22, y = -v * 1.22 + 0.28, a = x * x + y * y - 1; return a * a * a - x * x * y * y * y <= 0; },
  star: (u, v) => starPoly(u, v),
  drop: (u, v) => C(u, v, 0, 0.3, 0.65) || (v <= 0.3 && v >= -0.98 && Math.abs(u) <= (v + 0.98) * 0.5),
  dropInv: (u, v) => SHAPES.drop(u, -v),
  gem: (u, v) => v < -0.35 ? (v >= -0.85 && Math.abs(u) <= 0.95 - (-0.35 - v) * 0.9) : Math.abs(u) <= 0.95 * (1 - (v + 0.35) / 1.3),
  square: (u, v) => {
    const a = Math.abs(u), b = Math.abs(v);
    if (a > 0.86 || b > 0.86) return false;
    return !(a > 0.6 && b > 0.6 && (a - 0.6) ** 2 + (b - 0.6) ** 2 > 0.07);
  },
  triangle: (u, v) => tri(u, v, -0.92, 0.88, 0.95),
  tree: (u, v) => tri(u, v, -0.95, -0.2, 0.55) || tri(u, v, -0.55, 0.3, 0.75) || tri(u, v, -0.15, 0.68, 0.95) || (Math.abs(u) <= 0.17 && v > 0.6 && v <= 0.96),
  moon: (u, v) => C(u, v, 0, 0, 0.95) && !C(u, v, 0.42, -0.22, 0.74),
  cloud: (u, v) => C(u, v, -0.48, 0.15, 0.45) || C(u, v, 0.08, -0.2, 0.56) || C(u, v, 0.52, 0.18, 0.42) || (Math.abs(u) <= 0.6 && v >= 0.1 && v <= 0.58),
  flower: (u, v) => {
    if (C(u, v, 0, 0, 0.34)) return true;
    for (let k = 0; k < 5; k++) { const a = k * 2 * Math.PI / 5 - Math.PI / 2; if (C(u, v, 0.56 * Math.cos(a), 0.56 * Math.sin(a), 0.4)) return true; }
    return false;
  },
  sun: (u, v) => {
    const d = Math.hypot(u, v);
    if (d <= 0.6) return true;
    const t = (((Math.atan2(v, u) / (Math.PI / 4)) % 1) + 1) % 1;
    return d > 0.72 && d <= 0.98 && Math.abs(t - 0.5) > 0.3;
  },
  leaf: (u, v) => { const x = (u + v) / Math.SQRT2, y = (v - u) / Math.SQRT2; return x * x / 0.95 + y * y / 0.2 <= 1; },
  egg: (u, v) => (u / (0.7 * (1 + 0.2 * v))) ** 2 + (v / 0.95) ** 2 <= 1,
  mushroom: (u, v) => (v <= 0.1 && v >= -0.88 && u * u / 0.95 + (v - 0.1) ** 2 / 0.95 <= 1) || (Math.abs(u) <= 0.3 && v > 0.05 && v <= 0.94),
  house: (u, v) => (Math.abs(u) <= 0.68 && v >= -0.05 && v <= 0.93) || (v < 0 && v >= -0.93 && Math.abs(u) <= (v + 0.93) * 1.02),
  bell: (u, v) => (v >= -0.85 && v <= 0.62 && Math.abs(u) <= 0.3 + 0.62 * Math.pow((v + 0.85) / 1.47, 1.6)) || C(u, v, 0, 0.8, 0.17),
  umbrella: (u, v) => (v <= 0.02 && u * u + (v - 0.02) ** 2 <= 0.93) || (Math.abs(u) <= 0.09 && v > 0 && v <= 0.78) ||
    (v >= 0.72 && C(u, v, -0.17, 0.74, 0.22) && !C(u, v, -0.17, 0.74, 0.09)),
  fish: (u, v) => ((u + 0.15) ** 2 / 0.5 + v * v / 0.28 <= 1) || (u >= 0.42 && u <= 0.96 && Math.abs(v) <= (u - 0.42) * 1.1),
  cup: (u, v) => (u >= -0.78 && u <= 0.42 && v >= -0.62 && v <= 0.86) || (C(u, v, 0.56, 0.1, 0.38) && !C(u, v, 0.56, 0.1, 0.18)),
  butterfly: (u, v) => C(u, v, -0.45, -0.3, 0.46) || C(u, v, 0.45, -0.3, 0.46) || C(u, v, -0.38, 0.4, 0.35) || C(u, v, 0.38, 0.4, 0.35) || (Math.abs(u) <= 0.1 && Math.abs(v) <= 0.82),
  cross: (u, v) => (Math.abs(u) <= 0.27 && Math.abs(v) <= 0.95) || (Math.abs(v) <= 0.27 && Math.abs(u) <= 0.95),
  snow: (u, v) => SHAPES.cross(u, v) || (Math.abs(u - v) <= 0.32 && Math.abs(u) <= 0.72 && Math.abs(v) <= 0.72) || (Math.abs(u + v) <= 0.32 && Math.abs(u) <= 0.72 && Math.abs(v) <= 0.72),
  boat: (u, v) => (v >= 0.35 && v <= 0.82 && Math.abs(u) <= 0.96 - (v - 0.35) * 0.9) ||
    (u >= 0 && v >= -0.94 && v <= 0.28 && u <= (v + 0.94) * 0.66) || (u < 0 && v >= -0.55 && v <= 0.28 && -u <= (v + 0.55) * 0.7),
  dome: (u, v) => (v <= 0.45 && u * u + (v - 0.45) ** 2 <= 0.95) || (Math.abs(u) <= 0.96 && v > 0.45 && v <= 0.72),
  rect: (u, v) => Math.abs(u) <= 0.42 && v >= -0.92 && v <= 0.96,
  candle: (u, v) => (Math.abs(u) <= 0.32 && v >= -0.35 && v <= 0.96) || C(u, v, 0, -0.62, 0.2) || tri(u, v, -0.98, -0.62, 0.2),
  icecream: (u, v) => C(u, v, 0, -0.38, 0.57) || (v >= -0.12 && v <= 0.96 && Math.abs(u) <= (0.96 - v) * 0.46),
  crown: (u, v) => (v >= -0.2 && v <= 0.8 && Math.abs(u) <= 0.88) ||
    (v < -0.2 && v >= -0.92 && [-0.7, 0, 0.7].some(p => Math.abs(u - p) <= ((v + 0.92) / 0.72) * 0.3)),
  mountain: (u, v) => v <= 0.88 && (Math.abs(u + 0.3) <= (v + 0.92) * 0.72 || Math.abs(u - 0.45) <= (v + 0.35) * 0.9),
  rocket: (u, v) => (Math.abs(u) <= 0.34 && v >= -0.45 && v <= 0.62) || tri(u, v, -0.97, -0.45, 0.34) ||
    (v >= 0.25 && v <= 0.9 && Math.abs(u) <= 0.34 + (v - 0.25) * 0.85) || C(u, v, 0, 0.86, 0.14),
  ufo: (u, v) => (u * u / 0.92 + (v - 0.15) ** 2 / 0.1 <= 1) || (C(u, v, 0, -0.12, 0.45) && v <= 0.15) || (Math.abs(u) <= 0.5 && v > 0.15 && v <= 0.5 && Math.abs(u) <= 0.5 - (v - 0.15)),
  planet: (u, v) => C(u, v, 0, 0, 0.58) || (Math.abs(v - u * 0.28) <= 0.13 && Math.abs(u) <= 0.98),
};

function shapeMask(name, n) {
  const f = SHAPES[name], rows = [];
  for (let r = 0; r < n; r++) {
    let s = '';
    for (let c = 0; c < n; c++) s += f(((c + 0.5) / n) * 2 - 1, ((r + 0.5) / n) * 2 - 1) ? '#' : '.';
    rows.push(s);
  }
  // обрезаем пустые строки и столбцы по краям
  while (rows.length && !rows[0].includes('#')) rows.shift();
  while (rows.length && !rows[rows.length - 1].includes('#')) rows.pop();
  let l = 0, rr = rows[0].length - 1;
  while (rows.every(x => x[l] === '.')) l++;
  while (rows.every(x => x[rr] === '.')) rr--;
  return rows.map(x => x.slice(l, rr + 1));
}

// ---------- узоры: как раскрасить силуэт в k цветов ----------
// лёгкие (все цвета видны с края): hstripes, vstripes, diag, quarters
// средние: outline, spots   ·   сложные (цвета вложены): center, rings
function patternize(mask, k, pattern, seed) {
  const h = mask.length, w = mask[0].length, keys = 'abcdef';
  const D = depthMap(mask);
  let maxD = 0;
  D.forEach(row => row.forEach(d => { maxD = Math.max(maxD, d); }));
  const cy = (h - 1) / 2, cx = (w - 1) / 2, R = Math.max(cx, cy) + 0.5;
  const pick = (r, c) => {
    const d = D[r][c];
    switch (pattern) {
      case 'hstripes': return Math.floor(r / h * k);
      case 'vstripes': return Math.floor(c / w * k);
      case 'diag': return Math.floor((r + c) / (h + w - 1) * k);
      case 'quarters': return Math.floor(((Math.atan2(r - cy, c - cx) + Math.PI) / (2 * Math.PI) * k + seed) % k);
      case 'outline': return d === 0 ? 0 : 1 + Math.floor(r / h * (k - 1));
      case 'spots': {
        if (d === 0) return 0;
        if (k > 3 && Math.hypot(r - cy, c - cx) < R * 0.3) return 3;
        return ((r * 3 + c * 5 + seed) % 7 === 0 && k > 2) ? 2 : 1;
      }
      case 'center': return Math.min(k - 1, Math.floor((1 - Math.hypot(r - cy, c - cx) / R) * k));
      default: return Math.min(k - 1, Math.floor(d * k / (maxD + 1)));   // rings
    }
  };
  return mask.map((row, r) => [...row].map((ch, c) => ch === '.' ? '.' : keys[Math.max(0, Math.min(k - 1, pick(r, c)))]).join(''));
}

// ---------- альбомы ----------
// size — сторона сетки, k — число цветов (растёт к концу альбома), palette — цвета от внешнего слоя к внутреннему
const ALBUM_DEFS = [
  { id: 'memes', ru: 'Мемы', en: 'Memes' },                    // арт — js/memes_pack.js (tools/make_memes.py)
  { id: 'first', ru: 'Первые картины', en: 'First Paintings' },
  { id: 'garden', ru: 'Сад', en: 'Garden', size: 12, k: 3, palette: ['#2f9e44', '#ff6b9a', '#ffd23f', '#7048e8', '#ffffff', '#8b5a2b'] },
  { id: 'sea', ru: 'Море', en: 'Sea', size: 13, k: 3, palette: ['#1c7ed6', '#22b8cf', '#ffffff', '#ff922b', '#ffd43b', '#f06595'] },
  { id: 'sweets', ru: 'Сладости', en: 'Sweets', size: 13, k: 4, palette: ['#ff8fab', '#8d5524', '#f7b27a', '#e64980', '#74c0fc', '#ffd43b'] },
  { id: 'autumn', ru: 'Осенний лес', en: 'Autumn Forest', size: 14, k: 4, palette: ['#d9480f', '#f59f00', '#8d5524', '#5c940d', '#e9c46a', '#c92a2a'] },
  { id: 'winter', ru: 'Зима', en: 'Winter', size: 14, k: 4, palette: ['#1864ab', '#74c0fc', '#ffffff', '#a5d8ff', '#e64980', '#5f3dc4'] },
  { id: 'holidays', ru: 'Праздники', en: 'Holidays', size: 15, k: 5, palette: ['#c92a2a', '#fcc419', '#2b8a3e', '#ffffff', '#1971c2', '#e64980'] },
  { id: 'jungle', ru: 'Джунгли', en: 'Jungle', size: 15, k: 5, palette: ['#2b8a3e', '#fab005', '#e8590c', '#82c91e', '#1098ad', '#c2255c'] },
  { id: 'travel', ru: 'Путешествия', en: 'Travel', size: 16, k: 5, palette: ['#f76707', '#7048e8', '#fcc419', '#1c7ed6', '#e64980', '#2f9e44'] },
  { id: 'space', ru: 'Космос', en: 'Space', size: 16, k: 6, palette: ['#3b2a8a', '#9b5de5', '#4dabf7', '#ffd23f', '#f783ac', '#e9ecef'] },
];

// [id, ru, en, силуэт, узор]; силуэт 'hand' — арт из HAND
const PLAN = {
  // последнее поле — подпись-шутка на экране победы
  memes: [
    ['m_shades', 'Утка, которой всё равно', 'Unbothered Duck', 'Проблемы? Не слышала.', 'Problems? Never heard of them.'],
    ['m_popcat', 'Кот «ПОП»', 'The Pop Cat', 'Когда открыл холодильник, а там торт', 'When you open the fridge and there is cake'],
    ['m_capybara', 'Капибара на релаксе', 'Chill Capybara', 'Уровень спокойствия: апельсин на голове', 'Calmness level: orange on head'],
    ['m_shiba', 'Очень подозрительно', 'Very Suspicious', 'Кто съел мою вкусняшку?', 'Who ate my treat?'],
    ['m_loaf', 'Котобуханка', 'Cat Loaf', 'Свежая. Ещё тёплая. Мурчит.', 'Fresh. Still warm. Purring.'],
    ['m_hamster', 'Грустный хомяк', 'Sad Hamster', 'Последняя семечка...', 'The very last seed...'],
    ['m_raccoon', 'Енот пойман', 'Raccoon Caught', 'Это не то, что вы подумали', 'It is not what it looks like'],
    ['m_fine', 'Всё под контролем', 'Under Control', 'Просто сегодня тепло', 'Just a bit warm today'],
    ['m_seagull', 'Чайка-грабитель', 'Fry Thief', 'Была ваша картошка — стала наша', 'Your fries? Our fries.'],
    ['m_stonks', 'Пингвин-инвестор', 'Investor Penguin', 'Вложил рыбу. Получил две.', 'Invested a fish. Got two.'],
    ['m_salad', 'Кот и салат', 'Cat vs Salad', 'Я заказывал курицу.', 'I ordered chicken.'],
    ['m_vibe', 'Кот на вайбе', 'Vibing Cat', 'Не трогать: играет любимый трек', 'Do not disturb: favourite track on'],
    ['m_goat', 'Коза кричит', 'Screaming Goat', 'ААААААААААА!', 'AAAAAAAAAAAA!'],
    ['m_monday', 'Понедельник', 'Monday', 'Поговорим после третьей кружки', 'Talk to me after the third mug'],
    ['m_brain', 'Мегамозг', 'Mega Brain', 'Переложил каплю на три хода вперёд', 'Sorted drops three moves ahead'],
  ].map(([id, ru, en, cru, cen]) => [id, ru, en, 'pack', { ru: cru, en: cen }]),
  first: [
    ['chick', 'Цыплёнок', 'Chick'], ['heart', 'Сердце', 'Heart'], ['smiley', 'Смайлик', 'Smiley'], ['apple', 'Яблоко', 'Apple'],
    ['target', 'Мишень', 'Target'], ['strawberry', 'Клубника', 'Strawberry'],
    ['cat', 'Котик', 'Kitty'], ['mushroom', 'Мухомор', 'Toadstool'], ['fish', 'Рыбка', 'Fish'],
    ['rainbow_heart', 'Радужное сердце', 'Rainbow Heart'], ['donut', 'Пончик', 'Donut'], ['frog', 'Лягушка', 'Frog'],
    ['gem', 'Кристалл', 'Crystal'], ['watermelon', 'Арбуз', 'Watermelon'], ['house', 'Домик', 'Little House'],
  ].map(x => [...x, 'hand']),
  garden: [
    ['tulip', 'Тюльпан', 'Tulip', 'flower', 'vstripes'], ['sunflower', 'Подсолнух', 'Sunflower', 'sun', 'center'],
    ['leaf', 'Листик', 'Leaf', 'leaf', 'diag'], ['ladybug', 'Божья коровка', 'Ladybug', 'circle', 'spots'],
    ['butterfly', 'Бабочка', 'Butterfly', 'butterfly', 'quarters'], ['bee', 'Пчёлка', 'Bee', 'egg', 'hstripes'],
    ['snail', 'Улитка', 'Snail', 'ring', 'outline'], ['watering_can', 'Лейка', 'Watering Can', 'cup', 'hstripes'],
    ['apple_tree', 'Яблоня', 'Apple Tree', 'tree', 'spots'], ['carrot', 'Морковка', 'Carrot', 'dropInv', 'diag'],
    ['birdhouse', 'Скворечник', 'Birdhouse', 'house', 'outline'], ['boletus', 'Боровик', 'Boletus', 'mushroom', 'hstripes'],
    ['rose', 'Роза', 'Rose', 'flower', 'center'], ['gnome_hat', 'Колпак гнома', 'Gnome Hat', 'triangle', 'spots'],
    ['flowerbed', 'Клумба', 'Flowerbed', 'circle', 'rings'],
  ],
  sea: [
    ['clownfish', 'Рыбка-клоун', 'Clownfish', 'fish', 'vstripes'], ['seashell', 'Ракушка', 'Seashell', 'dome', 'quarters'],
    ['starfish', 'Морская звезда', 'Starfish', 'star', 'outline'], ['jellyfish', 'Медуза', 'Jellyfish', 'umbrella', 'hstripes'],
    ['whale', 'Кит', 'Whale', 'fish', 'spots'], ['octopus', 'Осьминог', 'Octopus', 'mushroom', 'center'],
    ['sailboat', 'Кораблик', 'Sailboat', 'boat', 'hstripes'], ['anchor', 'Якорь', 'Anchor', 'cross', 'outline'],
    ['lifebuoy', 'Спасательный круг', 'Lifebuoy', 'ring', 'quarters'], ['droplet', 'Капля', 'Droplet', 'drop', 'center'],
    ['turtle', 'Черепаха', 'Turtle', 'egg', 'spots'], ['crab', 'Краб', 'Crab', 'circle', 'diag'],
    ['lighthouse', 'Маяк', 'Lighthouse', 'rect', 'hstripes'], ['bubble', 'Пузырь', 'Bubble', 'circle', 'outline'],
    ['big_wave', 'Большая волна', 'Big Wave', 'square', 'rings'],
  ],
  sweets: [
    ['sprinkle_donut', 'Пончик с посыпкой', 'Sprinkled Donut', 'ring', 'spots'], ['cupcake', 'Капкейк', 'Cupcake', 'mushroom', 'hstripes'],
    ['lollipop', 'Леденец', 'Lollipop', 'circle', 'quarters'], ['icecream', 'Мороженое', 'Ice Cream', 'icecream', 'hstripes'],
    ['cake', 'Торт', 'Cake', 'square', 'hstripes'], ['candy', 'Конфета', 'Candy', 'egg', 'diag'],
    ['cookie', 'Печенье', 'Cookie', 'circle', 'spots'], ['chocolate', 'Шоколадка', 'Chocolate Bar', 'square', 'outline'],
    ['macaron', 'Макарон', 'Macaron', 'dome', 'vstripes'], ['muffin', 'Кекс', 'Muffin', 'cup', 'outline'],
    ['popsicle', 'Эскимо', 'Popsicle', 'rect', 'diag'], ['gingerbread', 'Пряник', 'Gingerbread', 'heart', 'center'],
    ['jelly', 'Желе', 'Jelly', 'bell', 'hstripes'], ['cherry', 'Вишня', 'Cherry', 'circle', 'center'],
    ['candy_castle', 'Сладкий замок', 'Candy Castle', 'crown', 'rings'],
  ],
  autumn: [
    ['maple', 'Кленовый лист', 'Maple Leaf', 'star', 'diag'], ['acorn', 'Жёлудь', 'Acorn', 'egg', 'hstripes'],
    ['hedgehog', 'Ёжик', 'Hedgehog', 'dome', 'spots'], ['chanterelle', 'Лисичка', 'Chanterelle', 'mushroom', 'center'],
    ['fir', 'Ель', 'Fir Tree', 'tree', 'hstripes'], ['squirrel', 'Белка', 'Squirrel', 'egg', 'quarters'],
    ['owl', 'Сова', 'Owl', 'egg', 'outline'], ['pumpkin', 'Тыква', 'Pumpkin', 'circle', 'vstripes'],
    ['umbrella', 'Зонтик', 'Umbrella', 'umbrella', 'quarters'], ['raincloud', 'Тучка', 'Rain Cloud', 'cloud', 'hstripes'],
    ['autumn_moon', 'Осенняя луна', 'Autumn Moon', 'moon', 'center'], ['forest_hut', 'Домик лесника', 'Forest Hut', 'house', 'spots'],
    ['pinecone', 'Шишка', 'Pinecone', 'dropInv', 'diag'], ['rowan', 'Рябина', 'Rowan', 'circle', 'spots'],
    ['leaf_fall', 'Листопад', 'Leaf Fall', 'leaf', 'rings'],
  ],
  winter: [
    ['snowflake', 'Снежинка', 'Snowflake', 'snow', 'center'], ['snowman', 'Снеговик', 'Snowman', 'egg', 'hstripes'],
    ['mitten', 'Варежка', 'Mitten', 'cup', 'vstripes'], ['xmas_tree', 'Ёлочка', 'Christmas Tree', 'tree', 'spots'],
    ['icicle', 'Сосулька', 'Icicle', 'dropInv', 'center'], ['winter_hat', 'Шапка', 'Winter Hat', 'dome', 'hstripes'],
    ['penguin', 'Пингвин', 'Penguin', 'egg', 'outline'], ['cocoa', 'Какао', 'Hot Cocoa', 'cup', 'hstripes'],
    ['snowglobe', 'Снежный шар', 'Snow Globe', 'circle', 'spots'], ['igloo', 'Иглу', 'Igloo', 'dome', 'diag'],
    ['north_star', 'Полярная звезда', 'North Star', 'star', 'center'], ['ice_crystal', 'Кристалл льда', 'Ice Crystal', 'gem', 'outline'],
    ['sled', 'Санки', 'Sled', 'square', 'quarters'], ['aurora', 'Северное сияние', 'Aurora', 'square', 'hstripes'],
    ['winter_night', 'Зимняя ночь', 'Winter Night', 'moon', 'rings'],
  ],
  holidays: [
    ['gift', 'Подарок', 'Gift', 'square', 'quarters'], ['balloon', 'Воздушный шарик', 'Balloon', 'dropInv', 'center'],
    ['bell', 'Колокольчик', 'Bell', 'bell', 'hstripes'], ['candle', 'Свеча', 'Candle', 'candle', 'outline'],
    ['party_cake', 'Праздничный торт', 'Party Cake', 'square', 'hstripes'], ['crown', 'Корона', 'Crown', 'crown', 'spots'],
    ['sparkle', 'Звёздочка', 'Sparkle', 'star', 'quarters'], ['valentine', 'Валентинка', 'Valentine', 'heart', 'center'],
    ['easter_egg', 'Пасхальное яйцо', 'Easter Egg', 'egg', 'hstripes'], ['ornament', 'Ёлочный шар', 'Ornament', 'circle', 'spots'],
    ['salute', 'Салют', 'Salute', 'sun', 'center'], ['party_popper', 'Хлопушка', 'Party Popper', 'triangle', 'diag'],
    ['carnival_mask', 'Карнавальная маска', 'Carnival Mask', 'butterfly', 'outline'], ['medal', 'Медаль', 'Medal', 'circle', 'outline'],
    ['fireworks', 'Фейерверк', 'Fireworks', 'snow', 'rings'],
  ],
  jungle: [
    ['parrot', 'Попугай', 'Parrot', 'egg', 'diag'], ['banana', 'Банан', 'Banana', 'moon', 'hstripes'],
    ['palm', 'Пальма', 'Palm Tree', 'tree', 'center'], ['coconut', 'Кокос', 'Coconut', 'circle', 'outline'],
    ['pineapple', 'Ананас', 'Pineapple', 'egg', 'spots'], ['monkey', 'Обезьянка', 'Monkey', 'circle', 'center'],
    ['toucan', 'Тукан', 'Toucan', 'egg', 'quarters'], ['dart_frog', 'Лягушка-древолаз', 'Dart Frog', 'dome', 'spots'],
    ['chameleon', 'Хамелеон', 'Chameleon', 'leaf', 'hstripes'], ['hibiscus', 'Гибискус', 'Hibiscus', 'flower', 'center'],
    ['morpho', 'Бабочка морфо', 'Morpho Butterfly', 'butterfly', 'center'], ['monstera', 'Монстера', 'Monstera', 'leaf', 'outline'],
    ['elephant', 'Слонёнок', 'Baby Elephant', 'dome', 'quarters'], ['tiger', 'Тигрёнок', 'Tiger Cub', 'circle', 'vstripes'],
    ['jungle_night', 'Ночь в джунглях', 'Jungle Night', 'sun', 'rings'],
  ],
  travel: [
    ['sun', 'Солнце', 'Sun', 'sun', 'center'], ['hot_air', 'Воздушный шар', 'Hot-Air Balloon', 'dropInv', 'vstripes'],
    ['yacht', 'Яхта', 'Yacht', 'boat', 'outline'], ['suitcase', 'Чемодан', 'Suitcase', 'square', 'spots'],
    ['tent', 'Палатка', 'Tent', 'triangle', 'vstripes'], ['mountains', 'Горы', 'Mountains', 'mountain', 'hstripes'],
    ['tower', 'Башня', 'Tower', 'rect', 'spots'], ['plane', 'Самолётик', 'Plane', 'cross', 'diag'],
    ['compass', 'Компас', 'Compass', 'circle', 'quarters'], ['cactus', 'Кактус', 'Cactus', 'cross', 'center'],
    ['pyramid', 'Пирамида', 'Pyramid', 'triangle', 'hstripes'], ['beach', 'Пляжный зонт', 'Beach Umbrella', 'umbrella', 'vstripes'],
    ['camera', 'Фотоаппарат', 'Camera', 'square', 'outline'], ['sea_sunset', 'Закат над морем', 'Sea Sunset', 'square', 'hstripes'],
    ['road_home', 'Дорога домой', 'Road Home', 'house', 'rings'],
  ],
  space: [
    ['planet_blue', 'Голубая планета', 'Blue Planet', 'planet', 'center'], ['saturn', 'Сатурн', 'Saturn', 'planet', 'hstripes'],
    ['rocket', 'Ракета', 'Rocket', 'rocket', 'outline'], ['moon', 'Луна', 'Moon', 'moon', 'spots'],
    ['star', 'Звезда', 'Star', 'star', 'center'], ['comet', 'Комета', 'Comet', 'drop', 'diag'],
    ['ufo', 'НЛО', 'UFO', 'ufo', 'hstripes'], ['astronaut', 'Космонавт', 'Astronaut', 'egg', 'center'],
    ['satellite', 'Спутник', 'Satellite', 'cross', 'quarters'], ['meteor', 'Метеорит', 'Meteor', 'gem', 'spots'],
    ['galaxy', 'Галактика', 'Galaxy', 'circle', 'rings'], ['black_hole', 'Чёрная дыра', 'Black Hole', 'ring', 'center'],
    ['space_crystal', 'Космический кристалл', 'Space Crystal', 'gem', 'rings'], ['planet', 'Планета-мечта', 'Dream Planet', 'hand'],
    ['rainbow', 'Радуга', 'Rainbow', 'hand'],
  ],
};

// пустые строки и столбцы по краям картины сбивают центровку — срезаем
function trimRows(rows) {
  rows = rows.slice();
  while (rows.length && !/[^.]/.test(rows[0])) rows.shift();
  while (rows.length && !/[^.]/.test(rows[rows.length - 1])) rows.pop();
  const w = Math.max(...rows.map(r => r.length));
  rows = rows.map(r => r.padEnd(w, '.'));
  let l = 0, r = w - 1;
  while (l < r && rows.every(x => x[l] === '.')) l++;
  while (r > l && rows.every(x => x[r] === '.')) r--;
  return rows.map(x => x.slice(l, r + 1));
}

// ---------- сборка списка уровней ----------
const LEVELS = [];
ALBUM_DEFS.forEach((al, ai) => {
  const list = PLAN[al.id];
  if (list.length !== 15) console.warn('В альбоме', al.id, list.length, 'картин вместо 15');
  list.forEach((e, idx) => {
    const [id, ru, en, shape, pattern] = e;
    const art = { id, album: al.id, name: { ru, en }, shape, pattern };
    const pack = window.ART_PACK && window.ART_PACK[id];
    if (shape === 'pack') { art.cap = pattern; art.eyes = pack && pack.eyes; }
    if (pack) { art.palette = pack.palette; art.rows = trimRows(pack.rows); art.fromPack = true; }
    else if (shape === 'hand') { art.palette = HAND[id].palette; art.rows = HAND[id].rows; }
    else {
      const boss = idx === 14, hard = (idx + 1) % 5 === 0;
      const k = Math.min(6, boss ? al.k + 2 : al.k + (idx >= 8 ? 1 : 0) + (hard ? 1 : 0));
      const n = al.size + (boss ? 1 : 0);
      const off = idx % 3;
      const pal = al.palette.slice(off).concat(al.palette.slice(0, off));
      art.rows = patternize(shapeMask(shape, n), k, pattern, idx);
      art.palette = {};
      'abcdef'.slice(0, k).split('').forEach((key, j) => { art.palette[key] = pal[j]; });
    }
    LEVELS.push(art);
  });
});

// ---------- кривая сложности («пила»): каждый 5-й уровень сложный, после него — передышка ----------
const EASE = { black_hole: 1, maple: 1 };   // лишняя лунка там, где кольца прячут почти все цвета и бот не проходит
function levelParams(i) {
  const inAlbum = i % 15;
  const q = i * 149 / (LEVELS.length - 1);          // кривая настроена на 150 уровней — растягиваем её на весь список
  let diff = 1 + q * 0.09;
  const hard = (i + 1) % 5 === 0;
  if (hard) diff += 3.5;
  else if (i % 5 === 0 && i > 0) diff -= 1;
  const boss = inAlbum === 14;
  const lock = i >= 39 && i % 3 === 0 && inAlbum !== 0;   // с 40-го — банка под замком (не на первом уровне альбома)
  return {
    diff, hard, boss, lock,
    hidden: i >= 7,                                   // с 8-го уровня нижние капли скрыты
    slots: (hard && !boss && i >= 14 && !lock ? 3 : 4) + (EASE[LEVELS[i] && LEVELS[i].id] || 0), // на сложных уровнях — 3 лунки, но не на финале и не вместе с замком
    ice: i >= 19 ? Math.min(0.12, 0.05 + (q - 17) * 0.0006) : 0,   // с 20-го — лёд
    tutorial: i === 0,
    intro: i === 7 ? 'introHidden' : i === 14 ? 'introSlots' : i === 19 ? 'introIce' : i === 39 ? 'introLock' : null,
  };
}

window.ALBUMS = ALBUM_DEFS.map(a => ({ id: a.id, name: { ru: a.ru, en: a.en } }));
window.LEVELS = LEVELS;
window.ARTS = LEVELS;          // совместимость: галерея и инструменты
window.levelParams = levelParams;
window.LevelGen = { shapeMask, patternize, SHAPES, layered };
