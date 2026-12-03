/* Creative X Lab (004) part 2: mosaic ignition and healing cracks. Deterministic, original geometry. */
(function () {
  const M = window.MOTION, { register } = M; const TAU = Math.PI * 2;
  const cv = (a, draw, k) => { k = k || 1; const c = document.createElement('canvas'); c.width = Math.round(a.W * k); c.height = Math.round(a.H * k); c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; a.R.appendChild(c); const g = c.getContext('2d'); const o = { t: 0 };
    const up = () => { g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, a.W, a.H); draw(g, o.t, a.W, a.H); }; a.tl.to(o, { t: a.dur, duration: a.dur, ease: 'none', onUpdate: up }, 0); up(); return c; };
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

  // ---- tiles: a sleeping geometric (8-point star) tile grid is switched on by a travelling wave; the lit tiles inside the dish silhouette burn brightest ----
  register({ id: 'gen.tiles', cat: 'Generative (004)', name: 'زخرفة هندسية تُفعَّل بموجة وتشكّل الطبق', dur: 5, params: { cols: 9, off: '#2a2a33', on: '#ffd24a', hot: '#fff3c4', bg: '#111118', waveAt: .12, waveLen: .55, shape: 'dish', cy: .5 } }, a => {
    const { p, S, W, H } = a; const sz = W / p.cols, rows = Math.ceil(H / sz) + 1, ph = []; for (let i = 0; i < p.cols * rows; i++) ph.push(a.rng());
    a.R.style.background = p.bg; const cx = W / 2, cy = H * p.cy, R = S(480);
    const inDish = (x, y) => { const tl = -.32, X = x - cx, Y = y - cy, u = X * Math.cos(-tl) - Y * Math.sin(-tl), v = X * Math.sin(-tl) + Y * Math.cos(-tl) + R * .12; if ((u / (R * 1.0)) ** 2 + (v / (R * .36)) ** 2 < 1) return 1; if (Math.abs(X - R * .06) < R * .06 && Y > cy - R * .04 && Y < cy + R * .4) return 1; if (Math.abs(X - R * .1) < R * .3 && Math.abs(Y - (cy + R * .42)) < R * .05) return 1; return 0; };
    const star = (g, x, y, r, rot) => { g.beginPath(); for (let i = 0; i < 16; i++) { const rr = i % 2 ? r * .52 : r, th = rot + i / 16 * TAU; i ? g.lineTo(x + Math.cos(th) * rr, y + Math.sin(th) * rr) : g.moveTo(x + Math.cos(th) * rr, y + Math.sin(th) * rr); } g.closePath(); };
    cv(a, (g, t) => { const prog = t / a.dur, maxd = Math.hypot(W, H);
      for (let r = 0; r < rows; r++) for (let c = 0; c < p.cols; c++) { const x = (c + .5) * sz, y = (r + .5) * sz, d = Math.hypot(x, y) / maxd; const at = p.waveAt + d * p.waveLen + ph[r * p.cols + c] * .06; const k = Math.max(0, Math.min(1, (prog - at) / .12)); const hot = inDish(x, y) && prog > .62 ? Math.min(1, (prog - .62) / .2) : 0;
        g.save(); g.translate(x, y); g.rotate(ease(k) * Math.PI / 2); g.globalAlpha = 1; g.fillStyle = k > 0 ? (hot ? p.hot : p.on) : p.off; g.globalAlpha = k > 0 ? (prog > .62 && !hot ? Math.max(.18, .6 - (prog - .62) * 2) : .35 + .65 * (hot || k) * (hot ? 1 : .6)) : 1; g.strokeStyle = p.off; g.lineWidth = S(2);
        const rr = sz * .44 * (.82 + .18 * k); star(g, 0, 0, rr, 0); g.fill(); g.globalAlpha = 1; g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeRect(-sz / 2, -sz / 2, sz, sz); g.restore(); } });
    for (let i = 0; i < 8; i++) a.cue('click', a.dur * (p.waveAt + i * .07), .3 + i * .05); a.cue('pluck:523.3', a.dur * .62, .3); a.cue('impact', a.dur * .64, .55);
  });

  // ---- cracks: dry clay (Voronoi cracks); a light runs through the cracks, then they heal from the rim to the centre and one green point wakes ----
  register({ id: 'gen.cracks', cat: 'Generative (004)', name: 'أرض متشققة: ضوء في الشقوق ثم تلتئم', dur: 5, params: { sites: 46, clay: '#b98757', clayDark: '#6b4a2b', light: '#ffe9a8', wake: '#3ee08f', healAt: .5, res: .4 } }, a => {
    const { p, S, W, H } = a; const k = p.res, w = Math.round(W * k), h = Math.round(H * k); const pts = []; for (let i = 0; i < p.sites; i++) pts.push([a.rng() * w, a.rng() * h]);
    const edges = []; const cx = w / 2, cy = h / 2, maxd = Math.hypot(cx, cy); const ox = a.rng() * w, oy = a.rng() > .5 ? 0 : h;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { let d1 = 1e9, d2 = 1e9; for (let i = 0; i < pts.length; i++) { const d = (x - pts[i][0]) ** 2 + (y - pts[i][1]) ** 2; if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
      if (Math.sqrt(d2) - Math.sqrt(d1) < 2.2) edges.push([x, y, Math.hypot(x - ox, y - oy) / Math.hypot(w, h), 1 - Math.hypot(x - cx, y - cy) / maxd]); }
    const off = document.createElement('canvas'); off.width = w; off.height = h; const og = off.getContext('2d');
    a.R.style.background = `radial-gradient(ellipse at 50% 45%,${p.clay},${p.clayDark})`;
    cv(a, (g, t) => { const prog = t / a.dur; og.clearRect(0, 0, w, h); const img = og.createImageData(w, h), d = img.data; const lr = [255, 233, 168];
      for (let i = 0; i < edges.length; i++) { const [x, y, tt, hr] = edges[i]; const heal = p.healAt + hr * .38; const alive = prog < heal; if (!alive) continue; const front = Math.abs(prog * 1.5 - tt * 1.2) < .09; const glow = prog > .06 && prog * 1.6 > tt ? Math.max(0, 1 - (prog * 1.6 - tt) * 3.2) : 0; const o = (y * w + x) * 4; const f = front ? 1 : glow;
        d[o] = 40 + (lr[0] - 40) * f; d[o + 1] = 25 + (lr[1] - 25) * f; d[o + 2] = 15 + (lr[2] - 15) * f; d[o + 3] = 235; }
      og.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(off, 0, 0, W, H);
      const wk = Math.max(0, (prog - .86) / .14); if (wk > 0) { const r = S(70) * ease(wk), gr = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, r * 2.6); gr.addColorStop(0, p.wake); gr.addColorStop(.35, p.wake + '99'); gr.addColorStop(1, 'rgba(62,224,143,0)'); g.fillStyle = gr; g.beginPath(); g.arc(W / 2, H / 2, r * 2.6, 0, TAU); g.fill(); g.fillStyle = '#eafff4'; g.beginPath(); g.arc(W / 2, H / 2, r * .45, 0, TAU); g.fill(); } });
    for (let i = 0; i < 7; i++) a.cue('click', .1 + i * .13, .35); a.cue('riser', a.dur * .35, .35); a.cue('bell:659.3', a.dur * .87, .45); a.cue('sub', a.dur * .86, .5);
  });
})();
