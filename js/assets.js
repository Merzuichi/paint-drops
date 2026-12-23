'use strict';
// Графика из комплекта по ART_SPEC.md (импорт: tools/import_art.py → assets/).
// Если картинка не загрузилась, игра рисует запасной вариант кодом — поэтому все вызовы ниже безопасны.
window.ART = (() => {
  const LIST = {
    drop_idle: 'drops/drop_red_idle.png?v=3', drop_happy: 'drops/drop_red_happy.png?v=3', drop_focus: 'drops/drop_red_focus.png?v=3',
    drop_surprised: 'drops/drop_red_surprised.png?v=3', drop_sleep: 'drops/drop_red_sleep.png?v=3', drop_hidden: 'drops/drop_hidden.png?v=2', trail: 'drops/trail_tile.png?v=1',
    booster_slot: 'ui/booster_well.png?v=4', booster_undo: 'ui/booster_undo.png?v=3', booster_bomb: 'ui/booster_splat.png?v=3',
    back: 'ui/icon_back.png?v=2', coin: 'ui/icon_coin.png?v=3', jar: 'ui/jar_empty.png?v=7', lid: 'ui/jar_lid.png?v=5', lid_sel: 'ui/jar_lid_selected.png?v=5',
    well: 'ui/palette_well.png?v=5', palette_bar: 'ui/palette_bar.png?v=2', ice: 'ui/ice_crack.png', easel: 'ui/easel_frame.png?v=17',
    hand: 'ui/hand_pointer.png?v=3',   // рука-подсказка (Codex): тыльная сторона, палец вверх, кончик в (120, 10) на 256×256
    // фоны уровней по темам (Codex, art/bg/): чередуются группами по 5 уровней, см. levelTheme() в game.js
    bg_t0: 'bg/bg_studio.jpg?v=2', bg_t0_wide: 'bg/bg_studio_desktop.jpg?v=2', bg_t1: 'bg/bg_attic.jpg?v=2', bg_t1_wide: 'bg/bg_attic_desktop.jpg?v=2',
    bg_t2: 'bg/bg_greenhouse.jpg?v=2', bg_t2_wide: 'bg/bg_greenhouse_desktop.jpg?v=2', bg_t3: 'bg/bg_seaside.jpg?v=2', bg_t3_wide: 'bg/bg_seaside_desktop.jpg?v=2',
    bg_t4: 'bg/bg_winter.jpg?v=2', bg_t4_wide: 'bg/bg_winter_desktop.jpg?v=2',
    // эффекты (белые спрайты, перекрашиваются кодом через ART.fx): из Epic Toon FX, assets/fx/
    fx_splat: 'fx/splat.png', fx_splash: 'fx/splash_3x3.png', fx_blobs: 'fx/blobs_3x3.png', fx_star: 'fx/star.png', fx_sparkle: 'fx/sparkle.png',
    fx_confetti: 'fx/confetti_3x3.png', fx_nova: 'fx/nova_3x3.png', fx_puff: 'fx/puff_2x2.png',
    bg_game: 'bg/bg_game.jpg',
    bg_game_wide: 'bg/bg_game_desktop.jpg',
  };
  const img = {}, fxCache = {};
  let loaded = 0;
  const total = Object.keys(LIST).length;
  for (const k in LIST) {
    const im = new Image();
    im.onload = () => { img[k] = im; loaded++; };
    im.onerror = () => { loaded++; };
    im.src = 'assets/' + LIST[k];
  }

  // ---------- перекраска капли ----------
  // Источник — красный Каплик. Пиксели «тела» (насыщенные, красного оттенка) перекрашиваются в нужный цвет
  // с сохранением светотени; глаза, рот и обводка (ненасыщенные) остаются как есть.
  const cache = {};
  const lum = (r, g, b) => r * 0.299 + g * 0.587 + b * 0.114;
  function hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    if (mx === mn) return [0, 0, l];
    const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  }
  let base = null;   // средний цвет тела исходника
  function baseOf(data) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;
      const [h, s, l] = hsl(data[i], data[i + 1], data[i + 2]);
      if (s > 0.5 && l > 0.3 && l < 0.65 && (h < 20 || h > 330)) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
    }
    return n ? [r / n, g / n, b / n] : [232, 54, 79];
  }
  // Цвета с краёв диапазона яркости ломают каплю: почти чёрное тело сливается с тёмной обводкой
  // (и с фоном поля), почти белое — с белками глаз. Поэтому тон тела держим в безопасном коридоре
  // (тон двигается, оттенок и насыщенность остаются) и дополнительно ужимаем светотень с той
  // стороны, которая упирается в край: у чёрной капли тени, у белой — блики.
  // Цвета из середины (65 из 78 в палитрах уровней) проходят насквозь без изменений.
  const SAFE_LO = 0.22, SAFE_HI = 0.84, SQUEEZE = 0.5;
  function safeBody(r, g, b) {
    const [h, s, l] = hsl(r, g, b);
    if (l >= SAFE_LO && l <= SAFE_HI) return [r, g, b, 1, 1];
    const lo = l < SAFE_LO, l2 = lo ? SAFE_LO : SAFE_HI;
    const over = Math.min(1, lo ? (SAFE_LO - l) / SAFE_LO : (l - SAFE_HI) / (1 - SAFE_HI));
    const sq = 1 - SQUEEZE * over;
    const [r2, g2, b2] = rgbOf(h, s, l2);
    return [r2, g2, b2, lo ? sq : 1, lo ? 1 : sq];
  }
  function rgbOf(h, s, l) {
    if (!s) { const v = Math.round(l * 255); return [v, v, v]; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => {
      t = (t + 360) % 360;
      if (t < 60) return p + (q - p) * t / 60;
      if (t < 180) return q;
      if (t < 240) return p + (q - p) * (240 - t) / 60;
      return p;
    };
    return [f(h + 120) * 255, f(h) * 255, f(h - 120) * 255];
  }

  function tinted(emotion, hex) {
    const key = emotion + hex;
    if (cache[key]) return cache[key];
    const src = img[emotion === 'trail' ? 'trail' : 'drop_' + emotion];   // лента следа красится так же, как капля
    if (!src) return null;
    const c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    const x = c.getContext('2d');
    x.drawImage(src, 0, 0);
    const id = x.getImageData(0, 0, c.width, c.height), d = id.data;
    if (!base && emotion !== 'trail') base = baseOf(d);
    if (!base) return null;
    const bl = lum(...base);
    const n = parseInt(hex.slice(1), 16);
    const [tr, tg, tb, shLo, shHi] = safeBody(n >> 16, (n >> 8) & 255, n & 255);
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const [h, s] = hsl(d[i], d[i + 1], d[i + 2]);
      if (s < 0.28 || (h > 25 && h < 320)) continue;          // не тело: глаза, обводка, белки
      let k = lum(d[i], d[i + 1], d[i + 2]) / bl;
      k = 1 + (k - 1) * (k < 1 ? shLo : shHi);                // ужать светотень с той стороны, где цвет упирается в край
      if (k <= 1) { d[i] = tr * k; d[i + 1] = tg * k; d[i + 2] = tb * k; }
      else { const t = Math.min(1, (k - 1) / (255 / bl - 1)); d[i] = tr + (255 - tr) * t; d[i + 1] = tg + (255 - tg) * t; d[i + 2] = tb + (255 - tb) * t; }
    }
    x.putImageData(id, 0, 0);
    return cache[key] = c;
  }

  // ---------- 9-slice: растянуть рамку, не искажая углы ----------
  // На дробном масштабе (DPR 1.25, 1.5…) края кусков попадали между пикселями экрана —
  // на стыках просвечивали тонкие полосы. Поэтому границы привязываются к пикселям экрана,
  // а каждый кусок заходит на соседа на 1 экранный пиксель.
  function nine(ctx, im, x, y, w, h, s, d) {
    const iw = im.width, ih = im.height;
    const m = ctx.getTransform(), k = m.a || 1;                 // логические единицы → пиксели экрана
    const snapX = v => (Math.round(v * k + m.e) - m.e) / k, snapY = v => (Math.round(v * k + m.f) - m.f) / k;
    const ov = 1 / k;
    const sx = [0, s, iw - s, iw], sy = [0, s, ih - s, ih];
    const dx = [x, x + d, x + w - d, x + w].map(snapX), dy = [y, y + d, y + h - d, y + h].map(snapY);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      if (i === 1 && j === 1) continue;    // середину не рисуем — там холст
      const ex = i < 2 ? ov : 0, ey = j < 2 ? ov : 0;
      ctx.drawImage(im, sx[i], sy[j], sx[i + 1] - sx[i], sy[j + 1] - sy[j], dx[i], dy[j], dx[i + 1] - dx[i] + ex, dy[j + 1] - dy[j] + ey);
    }
  }

  return {
    img: k => img[k] || null,
    // белый спрайт эффекта, перекрашенный в цвет (умножение с сохранением светотени); кэш по ключу и цвету
    fx: (k, col) => {
      const im = img[k]; if (!im) return null;
      const key = k + col; if (fxCache[key]) return fxCache[key];
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      const g = c.getContext('2d'); g.drawImage(im, 0, 0);
      g.globalCompositeOperation = 'multiply'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'destination-in'; g.drawImage(im, 0, 0);
      return (fxCache[key] = c);
    },
    get ready() { return loaded >= total; },
    drop: tinted,
    nine,
  };
})();
