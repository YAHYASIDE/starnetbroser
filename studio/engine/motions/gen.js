/* Creative X Lab generators (task 004). Every generator is a DETERMINISTIC function of (seed, params, local time): trajectories are pre-simulated
 * at build time from the seeded rng, then drawn by progress, so scrubbing/seeking/rendering always gives identical frames.
 * They are ordinary motions: use them alone or as layers of `combo.layers` (the 003 combination system) - no second system.
 * All visuals are ORIGINAL (math, shaders written for this project); no external code or assets. */
(function () {
  const M = window.MOTION, { register, C } = M;
  const TAU = Math.PI * 2;
  const MOODS = { // sky top, sky bottom, sun, dune far, dune mid, dune near, star amount
    day: { top: [.38, .62, .92], bot: [.98, .86, .62], sun: [1, .95, .8], d1: [.86, .62, .36], d2: [.78, .5, .26], d3: [.62, .38, .18], st: 0 },
    dusk: { top: [.10, .08, .28], bot: [1, .52, .22], sun: [1, .78, .42], d1: [.45, .22, .2], d2: [.28, .12, .14], d3: [.12, .06, .09], st: .35 },
    night: { top: [.01, .02, .08], bot: [.06, .08, .2], sun: [.8, .85, 1], d1: [.07, .08, .17], d2: [.04, .05, .12], d3: [.02, .025, .06], st: 1 }
  };
  const cv = (a, draw, k) => { k = k || 1; const c = document.createElement('canvas'); c.width = Math.round(a.W * k); c.height = Math.round(a.H * k); c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; a.R.appendChild(c); const g = c.getContext('2d'); const o = { t: 0 };
    const up = () => { g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, a.W, a.H); draw(g, o.t, a.W, a.H); }; a.tl.to(o, { t: a.dur, duration: a.dur, ease: 'none', onUpdate: up }, 0); up(); return c; };
  const hex = (r, g, b) => `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

  // dish silhouette target points (tilted ellipse disc + stand + base), centred on (0,0), unit ~ size
  const dishPoints = (n, rng, size) => { const pts = [], tilt = -.32, rx = size * .52, ry = size * .2; for (let i = 0; i < n; i++) { const r = rng(); let x, y;
      if (r < .62) { const a = rng() * TAU, d = Math.sqrt(rng()); x = Math.cos(a) * d * rx; y = Math.sin(a) * d * ry - size * .12; const cx = Math.cos(tilt), sx = Math.sin(tilt); const X = x * cx - y * sx, Y = x * sx + y * cx; x = X; y = Y; }
      else if (r < .84) { const t = rng(); x = size * .02 + t * size * .08; y = size * .02 + t * size * .38; }
      else { const t = rng() * 2 - 1; x = size * .1 + t * size * .26; y = size * .4 + Math.abs(t) * size * .04 + rng() * size * .02; } pts.push([x, y]); } return pts; };

  // ---- 1. wind particles that assemble into the dish (procedural flow field -> formation) ----
  register({ id: 'gen.flow', cat: 'Generative (004)', name: 'جسيمات رياح تتجمع لتشكّل الطبق (حقل تدفق)', dur: 5, params: { n: 900, color: '#ffd9a0', bg: '', formAt: .42, size: 760, cx: .5, cy: .5, fieldScale: 1 } }, a => {
    const { p, S, W, H } = a; const rng = a.rng; const steps = Math.round(a.dur * 30), n = p.n; const pos = new Float32Array(n * (steps + 1) * 2), tg = dishPoints(n, rng, S(p.size)); const ox = W * p.cx, oy = H * p.cy;
    const ph = []; for (let i = 0; i < 6; i++) ph.push(rng() * TAU);
    const fld = (x, y, t) => { const f = .0036 / (p.fieldScale || 1) / a.u * 1; return Math.sin(x * f + ph[0] + t * .6) + Math.cos(y * f * 1.3 + ph[1] - t * .4) + Math.sin((x + y) * f * .7 + ph[2]) * .8; };
    for (let i = 0; i < n; i++) { let x = rng() * W, y = rng() * H; pos[(i * (steps + 1)) * 2] = x; pos[(i * (steps + 1)) * 2 + 1] = y;
      for (let s = 1; s <= steps; s++) { const t = s / 30, k = Math.max(0, (t / a.dur - p.formAt) / (1 - p.formAt)); const ang = fld(x, y, t) * 1.2, sp = S(7) * (1 - .85 * k);
        x += Math.cos(ang) * sp + (k ? 0 : S(2.2)); y += Math.sin(ang) * sp * .6; if (k > 0) { const ex = ox + tg[i][0], ey = oy + tg[i][1], g = Math.min(.5, .04 + k * .5); x += (ex - x) * g; y += (ey - y) * g; }
        pos[(i * (steps + 1) + s) * 2] = x; pos[(i * (steps + 1) + s) * 2 + 1] = y; } }
    if (p.bg) a.R.style.background = p.bg;
    cv(a, (g, t) => { const s = Math.min(steps, Math.floor(t * 30)); g.lineCap = 'round'; for (let i = 0; i < n; i++) { const b = (i * (steps + 1)); const k = Math.max(0, (t / a.dur - p.formAt) / (1 - p.formAt)); const tl = Math.max(0, s - (k > .85 ? 1 : 7));
        g.strokeStyle = p.color; g.fillStyle = p.color; g.globalAlpha = .25 + .55 * ((i % 7) / 7) + (k > .8 ? .2 : 0); g.lineWidth = S(2.2 + (i % 3));
        const x0 = pos[(b + tl) * 2], y0 = pos[(b + tl) * 2 + 1], x1 = pos[(b + s) * 2], y1 = pos[(b + s) * 2 + 1]; if (k > .8 || Math.hypot(x1 - x0, y1 - y0) > S(110)) { g.beginPath(); g.arc(x1, y1, k > .8 ? S(4.4) : S(2.2), 0, TAU); g.fill(); continue; } g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); } g.globalAlpha = 1; });
    a.cue('riser', 0, .35); a.cue('impact', a.dur * (p.formAt + .42), .45); a.cue('pluck:659.3', a.dur * (p.formAt + .44), .25);
  });

  // ---- 2. wave lines (superposed sines, travelling) ----
  register({ id: 'gen.waves', cat: 'Generative (004)', name: 'خطوط موجية متراكبة (إشارة / ترددات)', dur: 4, params: { lines: 11, color: '#7fe8ff', amp: 110, y: .5, speed: 1, calm: .75 } }, a => {
    const { p, S, W } = a; const ph = []; for (let i = 0; i < 4; i++) ph.push(a.rng() * TAU);
    cv(a, (g, t) => { g.lineWidth = S(3); for (let l = 0; l < p.lines; l++) { const f = l / (p.lines - 1); g.strokeStyle = p.color; g.globalAlpha = .18 + .6 * (1 - Math.abs(f - .5) * 2); g.beginPath();
        const env = Math.max(0, 1 - Math.max(0, t / a.dur - p.calm) / (1 - p.calm)); for (let x = 0; x <= W; x += 6) { const u = x / W, w = Math.sin(u * 9 + t * 2.2 * p.speed + ph[0] + f * 3) * .6 + Math.sin(u * 17 - t * 3.1 * p.speed + ph[1]) * .25 + Math.sin(u * 4 + t * p.speed + ph[2] + f * 6) * .35; const y = a.H * p.y + (f - .5) * S(160) + w * S(p.amp) * env * Math.sin(Math.PI * Math.min(1, u * 1)); x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); } g.globalAlpha = 1; });
    a.cue('riser', 0, .3);
  });

  // ---- 3. impossible physics: grains fall, gravity flips, they rise and become stars ----
  register({ id: 'gen.gravity', cat: 'Generative (004)', name: 'فيزياء مستحيلة: الرمل يسقط ثم تنقلب الجاذبية', dur: 5, params: { n: 260, flipAt: .45, floor: .8, color: '#e8b873', star: '#fff6d8', size: 9, spawnY: .1 } }, a => {
    const { p, S, W, H } = a; const rng = a.rng; const steps = Math.round(a.dur * 30), n = p.n; const P = new Float32Array(n * (steps + 1) * 3); const fy = H * p.floor;
    for (let i = 0; i < n; i++) { let x = rng() * W, y = H * p.spawnY - rng() * H * .3, vx = (rng() - .5) * S(3), vy = 0; const born = rng() * a.dur * .35 * 30, r = S(p.size) * (.5 + rng());
      for (let s = 0; s <= steps; s++) { const t = s / a.dur / 30; const flip = t > p.flipAt; const gr = flip ? -S(.5) : S(.9); if (s >= born) { vy += gr; x += vx; y += vy; if (!flip && y > fy) { y = fy; vy *= -.35; vx *= .9; if (Math.abs(vy) < S(1)) vy = 0; } if (flip && y < -r * 2) { y = -r * 2; vy = 0; } }
        const o = (i * (steps + 1) + s) * 3; P[o] = x; P[o + 1] = y; P[o + 2] = s < born ? 0 : r; } }
    cv(a, (g, t) => { const s = Math.min(steps, Math.floor(t * 30)); for (let i = 0; i < n; i++) { const o = (i * (steps + 1) + s) * 3; const r = P[o + 2]; if (!r) continue; const k = t / a.dur > p.flipAt ? Math.min(1, (t / a.dur - p.flipAt) * 3) : 0;
        g.fillStyle = k > .5 && P[o + 1] < H * .55 ? p.star : p.color; g.globalAlpha = .9; g.beginPath(); g.arc(P[o], P[o + 1], r * (1 - .4 * k * (P[o + 1] < H * .55 ? 1 : 0)), 0, TAU); g.fill(); } g.globalAlpha = 1; });
    a.cue('whoosh', a.dur * p.flipAt, .7); a.cue('sub', a.dur * p.flipAt - .02, .8);
  });

  // ---- 4. shader art: desert dunes + sun + heat shimmer (own GLSL, no external shader code) ----
  register({ id: 'gen.shader', cat: 'Generative (004)', name: 'شيدر: كثبان وشمس وسراب حراري', dur: 5, params: { mood: 'dusk', sunFrom: .02, sunTo: .34, shimmer: 1, scale: .5, drift: .06 } }, a => {
    const { p, W, H } = a; const mood = MOODS[p.mood] || MOODS.dusk; const c = document.createElement('canvas'); const k = p.scale; c.width = Math.round(W * k); c.height = Math.round(H * k); c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; a.R.appendChild(c);
    const gl = c.getContext('webgl', { preserveDrawingBuffer: true, antialias: false }); if (!gl) throw new Error('WebGL unavailable');
    const vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
    const fs = `precision highp float;uniform vec2 R;uniform float T,S0,S1,SH,SEED,DR;uniform vec3 TOP,BOT,SUN,D1,D2,D3;uniform float ST;
float h(float x){return fract(sin(x*127.1+SEED)*43758.5453);}
float n(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h(i),h(i+1.),f);}
float ridge(float x,float k,float a,float s){float v=0.,w=.5,f=k;for(int i=0;i<4;i++){v+=w*(1.-abs(2.*n(x*f+s)-1.));w*=.5;f*=2.07;}return a*v;}
void main(){vec2 uv=gl_FragCoord.xy/R;float asp=R.x/R.y;
 float hz=.42; float sh=SH*smoothstep(.0,.35,hz+.2-uv.y)*smoothstep(hz-.25,hz,uv.y)*.0;
 vec2 q=uv; q.x+=sin(uv.y*140.+T*3.)*.0022*SH*smoothstep(hz+.12,hz,uv.y);
 float sk=smoothstep(hz-.1,.95,q.y); vec3 col=mix(BOT,TOP,pow(sk,.8));
 float prog=clamp(T/${a.dur.toFixed(3)},0.,1.); float sy=mix(S0,S1,prog)+hz; vec2 sp=vec2(.5+.0,sy); float d=length((q-sp)*vec2(asp,1.));
 col+=SUN*(smoothstep(.07,.065,d)*1.3+exp(-d*7.)*.55+exp(-d*2.2)*.18);
 float tw=ST*step(.985,h(floor(q.x*R.x/5.)+floor(q.y*R.y/5.)*91.))*step(hz+.06,q.y)*(.5+.5*sin(T*3.+q.x*40.)); col+=vec3(tw);
 float x=q.x*asp+T*DR;
 float y1=hz-.015+ridge(x,1.6,.07,3.)-.03; float y2=hz-.1+ridge(x,2.3,.09,11.)-.04; float y3=hz-.22+ridge(x,3.1,.12,29.)-.06;
 col=mix(col,D1,smoothstep(.003,-.003,q.y-y1)); col=mix(col,D2,smoothstep(.003,-.003,q.y-y2)); col=mix(col,D3,smoothstep(.003,-.003,q.y-y3));
 float e=(1.-prog)*.0+1.; col*=1.-.3*pow(length(uv-.5)*1.2,2.); gl_FragColor=vec4(col,1.);}`;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr); gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = n => gl.getUniformLocation(pr, n); const seed = a.rng() * 50; const set3 = (n, v) => gl.uniform3f(U(n), v[0], v[1], v[2]);
    gl.viewport(0, 0, c.width, c.height); gl.uniform2f(U('R'), c.width, c.height); gl.uniform1f(U('SEED'), seed); gl.uniform1f(U('SH'), p.shimmer); gl.uniform1f(U('S0'), p.sunFrom); gl.uniform1f(U('S1'), p.sunTo); gl.uniform1f(U('DR'), p.drift); gl.uniform1f(U('ST'), mood.st);
    set3('TOP', mood.top); set3('BOT', mood.bot); set3('SUN', mood.sun); set3('D1', mood.d1); set3('D2', mood.d2); set3('D3', mood.d3);
    const o = { t: 0 }; const up = () => { gl.uniform1f(U('T'), o.t); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }; a.tl.to(o, { t: a.dur, duration: a.dur, ease: 'none', onUpdate: up }, 0); up();
    a.cue('riser', 0, .25);
  });

  // ---- 5. spirograph / rose curves: geometric paths that draw themselves ----
  register({ id: 'gen.spiro', cat: 'Generative (004)', name: 'مسارات هندسية ذاتية الرسم (سبيروغراف)', dur: 4, params: { k: 5, color: '#ffd24a', r: 380, loops: 3, width: 4, cy: .5 } }, a => {
    const { p, S, W, H } = a; const ph = a.rng() * TAU;
    cv(a, (g, t) => { const prog = ease(Math.min(1, t / (a.dur * .85))); const N = 900; const m = Math.floor(N * prog); g.lineWidth = S(p.width); g.lineJoin = 'round'; for (let L = 0; L < p.loops; L++) { g.strokeStyle = p.color; g.globalAlpha = .9 - L * .22; g.beginPath();
        for (let i = 0; i <= m; i++) { const th = i / N * TAU * p.loops; const rr = S(p.r) * (1 - L * .22) * (.62 + .38 * Math.cos(p.k * th + ph + L)); const x = W / 2 + Math.cos(th) * rr, y = H * p.cy + Math.sin(th) * rr; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); } g.globalAlpha = 1; });
    a.cue('click', .1, .4); a.cue('riser', 0, .25);
  });

  // ---- 6. shape morph (point-loop interpolation) ----
  const loop = (kind, n, R) => { const pts = []; for (let i = 0; i < n; i++) { const t = i / n * TAU; let r = R, x, y;
      if (kind === 'circle') { x = Math.cos(t) * r; y = Math.sin(t) * r; }
      else if (kind === 'square') { const q = Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))); x = Math.cos(t) / q * R * .86; y = Math.sin(t) / q * R * .86; }
      else if (kind === 'hex') { const s = Math.PI / 3, a0 = (t % s) - s / 2; const rr = R * .92 * Math.cos(s / 2) / Math.cos(a0); x = Math.cos(t) * rr; y = Math.sin(t) * rr; }
      else if (kind === 'star') { const rr = R * (.62 + .38 * Math.cos(8 * t)); x = Math.cos(t) * rr; y = Math.sin(t) * rr; }
      else if (kind === 'dish') { const X = Math.cos(t) * R * 1.05, Y = Math.sin(t) * R * .38, tl = -.32; x = X * Math.cos(tl) - Y * Math.sin(tl); y = X * Math.sin(tl) + Y * Math.cos(tl) - R * .1; }
      else { const rr = R * (.85 + .15 * Math.cos(3 * t)); x = Math.cos(t) * rr; y = Math.sin(t) * rr; } pts.push([x, y]); } return pts; };
  register({ id: 'gen.morph', cat: 'Generative (004)', name: 'تحوّل أشكال: دائرة ← سداسي ← طبق ← نجمة', dur: 5, params: { shapes: 'circle|hex|dish|star', color: '#9ad7ff', fill: '', r: 330, width: 7, cy: .5 } }, a => {
    const { p, S, W, H } = a; const names = p.shapes.split('|'), N = 200, sets = names.map(k => loop(k, N, S(p.r)));
    cv(a, (g, t) => { const f = t / a.dur * (names.length - 1) * .999, i = Math.floor(f), u = ease(f - i), A = sets[i], B = sets[Math.min(names.length - 1, i + 1)]; g.beginPath(); for (let k = 0; k <= N; k++) { const q = k % N, x = W / 2 + A[q][0] + (B[q][0] - A[q][0]) * u, y = H * p.cy + A[q][1] + (B[q][1] - A[q][1]) * u; k ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); if (p.fill) { g.fillStyle = p.fill; g.globalAlpha = .2; g.fill(); g.globalAlpha = 1; } g.strokeStyle = p.color; g.lineWidth = S(p.width); g.lineJoin = 'round'; g.shadowColor = p.color; g.shadowBlur = S(26); g.stroke(); g.shadowBlur = 0; });
    for (let k = 1; k < names.length; k++) a.cue('pop', a.dur * (k - .02) / (names.length - 1) , .4);
  });

  // ---- 7. audio-reactive pulse: rings + radial bars driven by this scene's own sound cues (the data that FFmpeg mixes) ----
  register({ id: 'gen.pulse', cat: 'Generative (004)', name: 'نبض تفاعلي مع الصوت (حلقات وأعمدة)', dur: 4, params: { color: '#7fe8ff', accent: '#ffd24a', r: 150, bars: 72, react: 'impact,click,pluck,bell,pop,kick', cx: .5, cy: .5 } }, a => {
    const { p, S, W, H } = a; const types = p.react.split(',');
    cv(a, (g, t) => { const abs = a.at + t; const ev = (M.CUES || []).filter(c => types.includes(c.type.split(':')[0]) && c.t >= a.at - .01 && c.t <= a.at + a.dur + .01); let env = 0; ev.forEach(c => { if (abs >= c.t) env = Math.max(env, c.vol * Math.exp(-(abs - c.t) * 7)); });
      const cx = W * p.cx, cy = H * p.cy; ev.forEach(c => { const dt = abs - c.t; if (dt >= 0 && dt < 1.3) { g.strokeStyle = p.color; g.globalAlpha = (1 - dt / 1.3) * .8 * c.vol; g.lineWidth = S(6 * (1 - dt / 1.3) + 1); g.beginPath(); g.arc(cx, cy, S(p.r) + dt * S(760), 0, TAU); g.stroke(); } });
      g.globalAlpha = 1; for (let i = 0; i < p.bars; i++) { const th = i / p.bars * TAU, wob = .5 + .5 * Math.sin(i * 1.7 + t * 5), L = S(14) + env * S(110) * (.5 + wob); g.strokeStyle = p.accent; g.lineWidth = S(5); g.lineCap = 'round'; g.beginPath(); g.moveTo(cx + Math.cos(th) * S(p.r + 30), cy + Math.sin(th) * S(p.r + 30)); g.lineTo(cx + Math.cos(th) * (S(p.r + 30) + L), cy + Math.sin(th) * (S(p.r + 30) + L)); g.stroke(); }
      g.fillStyle = p.color; g.beginPath(); g.arc(cx, cy, S(p.r) * (.55 + .25 * env), 0, TAU); g.fill(); });
    [0.2, 0.7, 1.3, 1.9, 2.5, 3.1].forEach((t, i) => { if (t < a.dur) a.cue(i % 3 === 0 ? 'impact' : 'click', t, i % 3 === 0 ? .8 : .5); });
  });
})();
