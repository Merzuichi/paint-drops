'use strict';
// Живой логотип в меню: капли прыгают, моргают и следят за курсором, по буквам бежит волна и блик.
// Картинка та же (assets/ui/logo*.png), шейдер мягко изгибает её. Нет WebGL — остаётся обычная картинка.
window.LiveLogo = (() => {
  const W = 1400, H = 654, PAD = 0.1;
  // капли: центр x,y; два глаза x,y; радиус глаза; цвет века. Координаты сняты с картинки шириной 1400
  const DROPS = {
    ru: [[215, 235, 199, 250, 275, 222, 29, 0.97, 0.80, 0.10], [140, 455, 117, 474, 196, 443, 30, 0.29, 0.74, 0.97], [1270, 385, 1219, 368, 1288, 391, 25, 0.98, 0.27, 0.58]],
    en: [[265, 215, 239, 227, 318, 200, 26, 0.97, 0.80, 0.10], [993, 140, 954, 132, 1035, 149, 26, 0.22, 0.68, 0.94], [1145, 405, 1094, 407, 1169, 431, 26, 0.98, 0.38, 0.58]],
  };
  const FS = `precision highp float;
  uniform sampler2D tex; uniform vec2 res; uniform float t, wave, shine;
  uniform vec2 c[3], e1[3], e2[3], mv[3], look[3]; uniform vec4 lid[3]; uniform vec3 st[3];   // st: наклон, сплющивание, веко
  void eye(inout vec2 q, vec2 e, float r, vec2 l) { float d = length(q - e) / r; if (d < 1.0) q -= l * (1.0 - d * d) * (1.0 - d * d) * 1.5; }
  void main() {
    vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) / res;
    p = (p * (1.0 + 2.0 * ${PAD}) - ${PAD}) * vec2(${W}.0, ${H}.0);
    float g = (p.x - wave) / 95.0, hop = exp(-g * g);
    vec2 q = p + vec2(2.5 * sin(p.y / 90.0 + t * 1.7), 3.5 * sin(p.x / 130.0 - t * 2.1) + 20.0 * hop);
    q.y += (p.y - 330.0) * 0.03 * hop;
    vec3 lidCol = vec3(0.0); float lidA = 0.0, line = 0.0;
    for (int i = 0; i < 3; i++) {
      float d = length((p - c[i]) / vec2(1.0, 1.12)) / 150.0, w = 1.0 - smoothstep(0.62, 1.0, d);
      if (w <= 0.0) continue;
      vec2 b = c[i] + vec2(0.0, 95.0), v = p - b - mv[i];
      float s = sin(-st[i].x), k = cos(st[i].x);
      v = vec2(v.x * k - v.y * s, v.x * s + v.y * k); v /= vec2(1.0 + st[i].y, 1.0 - st[i].y);
      vec2 z = b + v; float r = lid[i].w;
      if (w > 0.9) for (int j = 0; j < 2; j++) {
        vec2 e = j == 0 ? e1[i] : e2[i], h = z - e; float R = r + 4.0, edge = -R + 2.0 * R * st[i].z + 5.0 * (1.0 - h.x * h.x / (R * R)) * st[i].z - 6.0 * step(0.9, st[i].z);
        if (st[i].z > 0.02 && length(h) < R) {
          if (h.y < edge || st[i].z > 0.9) { lidA = 1.0; lidCol = lid[i].rgb; }
          line = max(line, 1.0 - smoothstep(2.5, 4.5, abs(h.y - min(edge, R * 0.02 + 9.0 * (1.0 - h.x * h.x / (R * R)))))) * step(abs(h.x), R * 0.86);
        }
      }
      eye(z, e1[i], r, look[i]); eye(z, e2[i], r, look[i]);
      q = mix(q, z, w);
    }
    vec2 uv = q / vec2(${W}.0, ${H}.0);
    vec4 o = (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? vec4(0.0) : texture2D(tex, uv);
    float lum = max(o.r, max(o.g, o.b)), sg = (p.x + p.y * 0.5 - shine) / 45.0;
    o.rgb += vec3(0.32) * exp(-sg * sg) * smoothstep(0.55, 0.8, lum) * o.a;
    o.rgb = mix(o.rgb, lidCol, lidA); o.rgb = mix(o.rgb, vec3(0.09, 0.02, 0.2), line); o.a = max(o.a, max(lidA, line));
    gl_FragColor = o;
  }`;
  let cv = null, gl = null, U = null, tex = {}, lang = '', raf = 0, dead = false, ptr = null, t0 = performance.now();
  const S = [0, 1, 2].map(i => ({ hop: -9, next: 1 + i * 0.9, blink: 2 + i * 1.3, lx: 0, ly: 0 }));
  function init() {
    cv = document.createElement('canvas'); cv.className = 'logo-live'; cv.width = 960; cv.height = Math.round(960 * H / W);
    gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) throw 0;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    U = n => gl.getUniformLocation(pr, n);
    cv.addEventListener('webglcontextlost', () => { dead = true; if (cv.parentNode) { cv.parentNode.classList.remove('live'); cv.remove(); } });
    window.addEventListener('pointermove', e => { ptr = [e.clientX, e.clientY, performance.now()]; });
    cv.addEventListener('pointerdown', e => {                       // тап по капле — прыжок
      const [x, y] = local(e.clientX, e.clientY), D = DROPS[lang];
      D.forEach((d, i) => { if (Math.hypot(x - d[0], y - d[1]) < 130) { S[i].hop = (performance.now() - t0) / 1000; window.Audio2 && Audio2.play('praise', 1 + i); } });
    });
  }
  function local(X, Y) { const r = cv.getBoundingClientRect(); return [((X - r.left) / r.width * (1 + 2 * PAD) - PAD) * W, ((Y - r.top) / r.height * (1 + 2 * PAD) - PAD) * H]; }
  function frame() {
    cancelAnimationFrame(raf);
    if (!cv.isConnected || dead) return;
    raf = requestAnimationFrame(frame);
    if (!cv.offsetParent || document.hidden) return;
    const img = cv.parentNode.querySelector('.logo-img'), w = Math.round(img.offsetWidth * (1 + 2 * PAD));   // холст чуть больше картинки — запас на прыжок
    if (cv._w !== w) { cv._w = w; cv.style.width = w + 'px'; }
    const now = performance.now(), t = (now - t0) / 1000, D = DROPS[lang], p = ptr && now - ptr[2] < 2500 ? local(ptr[0], ptr[1]) : null;
    const mv = [], st = [], look = [];
    S.forEach((s, i) => {
      if (t > s.next) { s.hop = t; s.next = t + 3 + Math.random() * 3.5; }
      if (t > s.blink + 0.2) s.blink = t + 1.6 + Math.random() * 3;
      const h = t - s.hop, b = t - s.blink;
      let y = 0, sq = 0.018 * Math.sin(t * 2.4 + i * 2);
      if (h < 0.12) sq += h / 0.12 * 0.1; else if (h < 0.55) { const u = (h - 0.12) / 0.43; y = -26 * Math.sin(u * Math.PI); sq -= 0.07 * Math.sin(u * Math.PI); } else if (h < 1.3) sq += 0.1 * Math.exp(-(h - 0.55) * 6) * Math.cos((h - 0.55) * 20);
      mv.push(0, y); st.push(0.05 * Math.sin(t * 1.3 + i * 2.1), sq, b > 0 && b < 0.2 ? Math.sin(b / 0.2 * Math.PI) : 0);
      const [dx, dy] = p ? [p[0] - D[i][0], p[1] - D[i][1]] : [Math.sin(t * 0.7 + i) * 200, Math.sin(t * 0.5 + i * 2) * 120], L = Math.max(160, Math.hypot(dx, dy));
      s.lx += (dx / L * 8 - s.lx) * 0.12; s.ly += (dy / L * 7 - s.ly) * 0.12; look.push(s.lx, s.ly);
    });
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U('res'), cv.width, cv.height); gl.uniform1f(U('t'), t);
    gl.uniform1f(U('wave'), -300 + (t % 4.2) * 1000); gl.uniform1f(U('shine'), -300 + ((t + 2) % 5) * 1300);
    gl.uniform2fv(U('c[0]'), D.flatMap(d => d.slice(0, 2))); gl.uniform2fv(U('e1[0]'), D.flatMap(d => d.slice(2, 4))); gl.uniform2fv(U('e2[0]'), D.flatMap(d => d.slice(4, 6)));
    gl.uniform4fv(U('lid[0]'), D.flatMap(d => [d[7], d[8], d[9], d[6]]));
    gl.uniform2fv(U('mv[0]'), mv); gl.uniform3fv(U('st[0]'), st); gl.uniform2fv(U('look[0]'), look);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function mount(img) {
    if (!img || dead || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!img.complete || !img.naturalWidth) { img.addEventListener('load', () => img.isConnected && mount(img), { once: true }); return; }
    try {
      if (!cv) init();
      lang = LANG === 'ru' ? 'ru' : 'en';
      if (!tex[lang]) {
        gl.bindTexture(gl.TEXTURE_2D, tex[lang] = gl.createTexture()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      }
      gl.bindTexture(gl.TEXTURE_2D, tex[lang]);
      img.parentNode.classList.add('live'); img.parentNode.appendChild(cv);
      frame();
    } catch (e) { console.warn('logo', e && e.message); dead = true; img.parentNode.classList.remove('live'); if (cv) cv.remove(); }
  }
  return { mount };
})();
