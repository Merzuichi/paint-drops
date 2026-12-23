'use strict';
// Живой фон главного меню: чистая яркая стена с мягкими лучами, несколько неброских клякс в тон стены.
// Тап по пустому месту меню — своя яркая клякса.
// Рисуется в общем холсте игры (координаты W×H поля).
window.MenuFx = (() => {
  const COL = ['#ffd21f', '#ff3d8b', '#22c8ff', '#5be04a', '#ff8a1f', '#a45bff'];
  const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a);
  const splats = [], bits = [];
  let slow = 0, lite = false, t = 0, key = '', wall = null, still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16), f = v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
    return `rgb(${f(n >> 16)},${f(n >> 8 & 255)},${f(n & 255)})`;
  }
  function setup(W, H, land) {
    key = W + 'x' + H;
    wall = document.createElement('canvas'); wall.width = Math.round(W / 2); wall.height = Math.round(H / 2);
    const x = wall.getContext('2d'), cx = wall.width * (land ? 0.3 : 0.5), cy = wall.height * 0.4;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, Math.max(wall.width, wall.height) * 0.75);
    g.addColorStop(0, '#ff7ad0'); g.addColorStop(0.28, '#c948ea'); g.addColorStop(0.62, '#7a3df0'); g.addColorStop(1, '#3a2bc4');
    x.fillStyle = g; x.fillRect(0, 0, wall.width, wall.height);
    splats.length = 0;
    const spots = land ? [[0.09, 0.2], [0.42, 0.13], [0.55, 0.72], [0.93, 0.42]] : [[0.14, 0.2], [0.84, 0.13], [0.1, 0.6], [0.9, 0.74]];
    for (const [u, v] of spots) splat(W * u, H * v, rnd(1.3, 1.9), '#ffffff', -3, true);
  }
  function splat(x, y, k, c, at = 0, soft = false) {
    const lobes = [], n = 9 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) lobes.push([i / n * TAU + rnd(-0.2, 0.2), rnd(0.75, 1.5), rnd(0.2, 0.38)]);
    const runs = []; for (let i = 0; i < 3; i++) runs.push([rnd(-0.6, 0.6), rnd(0.8, 2.6), rnd(0.1, 0.17)]);
    splats.push({ x, y, r: 46 * k, c, t0: t + at, lobes, runs, soft });
    if (splats.length > 10) splats.splice(4, 1);   // первые четыре — фоновые, они остаются
  }
  function burst(x, y, c, n) { for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(80, 420); bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160, r: rnd(4, 12), c, life: rnd(0.5, 1) }); } }
  function drawSplat(ctx, s) {
    const a = t - s.t0; if (a < 0 || (!s.soft && a > 9)) return;
    const pop = a < 0.35 ? 1 + 0.35 * Math.sin(a / 0.35 * Math.PI) - 0.9 * Math.pow(1 - a / 0.35, 3) : 1, r = s.r * Math.max(0.05, pop), run = s.soft ? 0.7 : 1 - Math.exp(-a * 0.55);
    ctx.save(); ctx.globalAlpha = s.soft ? 1 : Math.max(0, Math.min(1, (9 - a) / 2)); ctx.translate(s.x, s.y);
    const body = (dx, dy, col, grow) => {
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(dx, dy, r * 0.82 + grow, 0, TAU); ctx.fill();
      for (const [q, d, w] of s.lobes) { const X = Math.cos(q) * r * d + dx, Y = Math.sin(q) * r * d + dy;
        ctx.beginPath(); ctx.arc(X, Y, r * w + grow, 0, TAU); ctx.fill();
        ctx.lineWidth = r * w * 0.9 + grow * 2; ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(X, Y); ctx.stroke(); }
      for (const [q, l, w] of s.runs) { ctx.lineCap = 'round'; ctx.lineWidth = r * w * 2 + grow * 2; ctx.beginPath(); ctx.moveTo(dx + q * r, dy); ctx.lineTo(dx + q * r, dy + r * (0.6 + l * run)); ctx.stroke();
        ctx.beginPath(); ctx.arc(dx + q * r, dy + r * (0.6 + l * run), r * w * 1.5 + grow, 0, TAU); ctx.fill(); }
    };
    if (s.soft) { ctx.globalAlpha = 1; body(0, 0, '#c45cf0', 0); ctx.restore(); return; }
    body(0, 7, 'rgba(40,10,90,0.35)', 2); body(0, 0, shade(s.c, -0.28), 3); body(-1, -3, s.c, 0);
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.ellipse(-r * 0.32, -r * 0.42, r * 0.26, r * 0.13, -0.5, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function draw(ctx, W, H, dt, land) {
    if (key !== W + 'x' + H) setup(W, H, land);
    slow += ((dt > 0.027 && dt < 0.09 ? 1 : 0) - slow) * 0.01; if (slow > 0.6) lite = true;   // слабый телефон: без лучей и с меньшим числом клякс
    t += still ? 0 : dt;
    ctx.drawImage(wall, 0, 0, W, H);
    const cx = W * (land ? 0.3 : 0.5), cy = H * 0.4, R = Math.hypot(W, H);
    if (!lite) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.07); ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.beginPath();
    for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); ctx.lineTo(Math.cos(a + 0.21) * R, Math.sin(a + 0.21) * R); }
    ctx.fill(); ctx.restore(); }
    for (const s of splats) drawSplat(ctx, s);
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]; b.life -= dt; b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; if (b.life <= 0) { bits.splice(i, 1); continue; }
      ctx.fillStyle = '#1a1236'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 2, 0, TAU); ctx.fill(); ctx.fillStyle = b.c; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill();
    }
  }
  return { draw, tap(x, y) { const c = COL[Math.floor(Math.random() * 6)]; splat(x, y, rnd(0.9, 1.3), c); burst(x, y, c, 14); } };
})();
