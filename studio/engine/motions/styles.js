/* Creative Styles: 12 radically different visual languages. Each = theme (palette, font, chrome) + one SIGNATURE scene
 * (style.<id>) that shows the language at its best. Principles are learned (typography, grid, light, rhythm) - no brand identity is copied.
 * Every signature scene paints its own background, so a style never inherits the tech grid / stars / orbit look. */
(function () {
  const M = window.MOTION, { register, C } = M;
  const MINI = a => a.asset('mini') === 'mini' ? 'assets/mini.png' : a.asset('mini'); const AR = 781 / 282;
  const noise = (seed, f, op) => { const s = `<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${f}' numOctaves='2' seed='${seed}'/><feColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 ${op} 0'/></filter><rect width='300' height='300' filter='url(%23n)'/></svg>`; return `url("data:image/svg+xml;utf8,${s}")`; };
  const grain = (a, op, steps) => { const el = a.$('div', '', '', `position:absolute;inset:-6%;z-index:60;pointer-events:none;mix-blend-mode:overlay;opacity:${op};background-image:${noise(3, .85, 1)};background-size:${a.S(260)}px`, a.R); for (let t = 0; t < a.dur; t += 1 / (steps || 12)) a.tl.set(el, { x: (a.rng() - .5) * a.S(90), y: (a.rng() - .5) * a.S(90) }, t); return el; };
  const img = (a, w, css) => { const e = a.$('img', '', '', `position:absolute;width:${w}px;height:${w / AR}px;left:50%;top:50%;margin:${-w / AR / 2}px 0 0 ${-w / 2}px;${css || ''}`, a.R); e.src = MINI(a); return e; };
  const block = (a, css, parent) => a.$('div', '', '', 'position:absolute;' + css, parent || a.R);
  const P = { title: 'شحن ستار لينك', sub: 'اتصال يبدأ من هنا', brand: 'STAR NET' };

  M.style({ id: 'lux', name: 'Luxury Cinematic', font: 'Amiri', colors: { gold: '#c9a45c', cyan: '#e9dcc0', navy: '#0b0b10', deep: '#050507', ink: '#0b0b10', green: '#8a6d2b', lime: '#e9dcc0', blue: '#3a3226', red: '#8c2a2a' }, chrome: 'plain', chromeColors: { ink: '#e9dcc0', acc: '#c9a45c' } });
  M.style({ id: 'minimal', name: 'Apple-Inspired Minimalism', font: 'Tajawal', colors: { gold: '#2f6bff', cyan: '#2f6bff', navy: '#f5f5f7', deep: '#f5f5f7', ink: '#1d1d1f', green: '#1d1d1f', lime: '#2f6bff', blue: '#6e6e73', red: '#d93025' }, chrome: 'plain', chromeColors: { ink: '#1d1d1f', acc: '#2f6bff' } });
  M.style({ id: 'future', name: 'Futuristic Technology', font: 'Cairo', colors: {}, chrome: 'tag', chromeColors: { ink: '#7fe8ff', bg: 'rgba(0,20,40,.7)' } });
  M.style({ id: 'kinetic', name: 'Kinetic Typography', font: 'Kufi', colors: { gold: '#ffd400', cyan: '#ffffff', navy: '#0a0a0a', deep: '#0a0a0a', ink: '#0a0a0a', green: '#ffd400', lime: '#ffd400', blue: '#ff3b30', red: '#ff3b30' }, chrome: 'bar', chromeColors: { ink: '#ffd400' } });
  M.style({ id: 'swiss', name: 'Swiss Design', font: 'Plex', colors: { gold: '#e3001b', cyan: '#e3001b', navy: '#f1efe8', deep: '#f1efe8', ink: '#111111', green: '#111111', lime: '#e3001b', blue: '#111111', red: '#e3001b' }, chrome: 'bar', chromeColors: { ink: '#111' } });
  M.style({ id: 'mixed', name: 'Mixed Media', font: 'Lalezar', colors: { gold: '#ff6b2c', cyan: '#0e8a8a', navy: '#eadfca', deep: '#eadfca', ink: '#1b1b1b', green: '#0e8a8a', lime: '#ff6b2c', blue: '#1b1b1b', red: '#d9381e' }, chrome: 'tag', chromeColors: { ink: '#1b1b1b', bg: '#fff3c4' } });
  M.style({ id: 'brutal', name: 'Brutalist Motion', font: 'Lalezar', colors: { gold: '#ffe500', cyan: '#ffe500', navy: '#e6e6e0', deep: '#e6e6e0', ink: '#000000', green: '#000000', lime: '#ffe500', blue: '#000000', red: '#ff2a00' }, chrome: 'tag', chromeColors: { ink: '#000', bg: '#ffe500' } });
  M.style({ id: 'liquid', name: 'Liquid Glass', font: 'Tajawal', colors: { gold: '#ffffff', cyan: '#9ad7ff', navy: '#1a1040', deep: '#120a30', ink: '#1a1040', green: '#6ef0d1', lime: '#6ef0d1', blue: '#7aa7ff', red: '#ff7ab8' }, chrome: 'pill', chromeColors: { bg: 'rgba(255,255,255,.18)', line: 'rgba(255,255,255,.5)', acc: 'rgba(110,240,209,.35)' } });
  M.style({ id: 'geo', name: 'Abstract Geometry', font: 'Kufi', colors: { gold: '#ff6a2b', cyan: '#1f4fd8', navy: '#f2e8cf', deep: '#f2e8cf', ink: '#111111', green: '#1f4fd8', lime: '#ff6a2b', blue: '#1f4fd8', red: '#ff6a2b' }, chrome: 'bar', chromeColors: { ink: '#111' } });
  M.style({ id: 'fast', name: 'Fast-Paced Commercial', font: 'Cairo', colors: { gold: '#ffe500', cyan: '#ffffff', navy: '#0050ff', deep: '#003bd1', ink: '#0a0a0a', green: '#0a0a0a', lime: '#ffe500', blue: '#0050ff', red: '#ff2a2a' }, chrome: 'pill', chromeColors: { bg: 'rgba(0,0,0,.6)', acc: '#ffe500', accInk: '#000' } });
  M.style({ id: 'doc', name: 'Documentary Style', font: 'Tajawal', colors: { gold: '#e8c98f', cyan: '#e8c98f', navy: '#1a1612', deep: '#0e0c0a', ink: '#1a1612', green: '#8a7550', lime: '#e8c98f', blue: '#3a3226', red: '#a33' }, chrome: 'plain', chromeColors: { ink: '#f2e6cf', acc: '#e8c98f' } });
  M.style({ id: 'showcase', name: 'Premium Product Showcase', font: 'Plex', colors: { gold: '#111111', cyan: '#4a6fa5', navy: '#eef0f3', deep: '#e3e6ea', ink: '#14171c', green: '#14171c', lime: '#4a6fa5', blue: '#4a6fa5', red: '#b3261e' }, chrome: 'plain', chromeColors: { ink: '#14171c', acc: '#4a6fa5' } });

  // slow camera drift for calm styles so the hold seconds are never frozen (QA: low-energy seconds); alternating direction per style
  const DRIFT = { lux: 1, minimal: -1, swiss: 1, geo: -1, doc: 1, showcase: -1 };
  const STY = (id, name, fn, dur) => register({ id: 'style.' + id, cat: 'Creative Styles', name: name + ' — مشهد التوقيع', dur: dur || 6, params: Object.assign({}, P) }, a => {
    fn(a);
    const d = DRIFT[id]; if (d) { const { tl, S } = a; tl.set(a.R, { transformOrigin: '50% 55%' }, 0).fromTo(a.R, { scale: 1, x: 0 }, { scale: 1.08, x: d * S(36), duration: a.dur, ease: 'sine.inOut' }, 0); }
  });

  // 1 ---------------------------------------------------------------- Luxury Cinematic: darkness, gold, slow dolly, letterbox, reflection
  STY('lux', 'Luxury Cinematic', a => {
    const { p, tl, S, W, H, rng } = a; a.R.style.background = `radial-gradient(ellipse at 50% 64%,#201e19,#050507 72%)`; a.R.style.perspective = S(1600) + 'px';
    const shaft = block(a, `left:50%;top:0;width:${W * .9}px;height:${H * .8}px;margin-left:${-W * .45}px;background:linear-gradient(180deg,rgba(233,220,192,.22),transparent);clip-path:polygon(40% 0,60% 0,100% 100%,0 100%);opacity:0`); tl.to(shaft, { opacity: 1, duration: 2.4, ease: 'sine.inOut' }, 0).to(shaft, { opacity: .55, duration: 2.6, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 2.4);
    const pw = S(820), py = H * .6; const refl = img(a, pw, `transform:scaleY(-1);top:${py + pw / AR * .95}px;opacity:.28;-webkit-mask-image:linear-gradient(transparent 40%,#000);filter:brightness(.7)`);
    const pr = img(a, pw, `top:${py}px;filter:brightness(0)`);
    tl.to(pr, { filter: 'brightness(1)', duration: 2.4, ease: 'power2.inOut' }, .5).fromTo([pr, refl], { scale: .9 }, { scale: 1.04, duration: 5.8, ease: 'sine.inOut' }, 0).from(refl, { autoAlpha: 0, duration: 2, ease: 'sine.inOut' }, 1);
    const rim = img(a, pw, `top:${py}px;filter:brightness(3) saturate(0);mix-blend-mode:screen;opacity:.8;clip-path:inset(0 100% 0 0)`); tl.fromTo(rim, { clipPath: 'inset(0 100% 0 0)', scale: .9 }, { clipPath: 'inset(0 0% 0 100%)', scale: 1.04, duration: 1.5, ease: 'power2.inOut' }, 2.4).set(rim, { autoAlpha: 0 }, 4);
    const t = a.$('div', '', '', `position:absolute;left:0;right:0;top:${H * .27}px;display:flex;justify-content:center;flex-wrap:wrap;gap:0 ${S(26)}px;font-size:${S(132)}px;font-weight:700;color:${C.gold};line-height:1.25;text-shadow:0 ${S(4)}px ${S(30)}px rgba(0,0,0,.6)`, a.R); const ws = a.words(t, p.title);
    tl.from(ws.map(w => w.inner), { yPercent: 110, duration: 1.5, ease: 'power3.out', stagger: .45 }, 1.6);
    const ln = block(a, `left:50%;top:${H * .27 + S(190)}px;width:${S(360)}px;height:${S(3)}px;margin-left:${-S(180)}px;background:linear-gradient(90deg,transparent,${C.gold},transparent)`); tl.from(ln, { scaleX: 0, duration: 1.6, ease: 'power3.inOut' }, 2.4);
    const s2 = a.$('div', '', p.sub, `position:absolute;left:0;right:0;top:${H * .27 + S(230)}px;text-align:center;font-size:${S(48)}px;font-weight:700;color:#e9dcc0;opacity:.85`, a.R); tl.from(s2, { autoAlpha: 0, y: S(20), duration: 1.4, ease: 'power2.out' }, 3.2);
    const bt = block(a, `left:0;right:0;top:0;height:${H * .1}px;background:#000;z-index:50`), bb = block(a, `left:0;right:0;bottom:0;height:${H * .1}px;background:#000;z-index:50`); tl.from(bt, { yPercent: -100, duration: 1.4, ease: 'power3.inOut' }, 0).from(bb, { yPercent: 100, duration: 1.4, ease: 'power3.inOut' }, 0);
    grain(a, .35, 12); a.cue('riser', 0, .18); a.cue('cinematic', 2.4, .45); a.cue('click', 1.6, .25);
  });

  // 2 ---------------------------------------------------------------- Apple-inspired minimalism: white space, one object, precision
  STY('minimal', 'Apple-Inspired Minimalism', a => {
    const { p, tl, S, W, H } = a; a.R.style.background = 'linear-gradient(180deg,#fbfbfd,#f0f0f3)';
    const lines = [p.title.split(' ').slice(0, 2).join(' '), p.title.split(' ').slice(2).join(' ') || p.sub]; const wrap = block(a, `left:0;right:0;top:${H * .22}px;text-align:center`);
    lines.forEach((l, i) => { const w = a.$('div', '', '', 'overflow:hidden;padding:.08em .2em .22em;', wrap); const t = a.$('div', '', l, `font-size:${S(i ? 124 : 150)}px;font-weight:900;line-height:1.1;${i ? 'background:linear-gradient(90deg,#2f6bff,#8a4dff 55%,#00c2a8);-webkit-background-clip:text;background-clip:text;color:transparent' : 'color:#1d1d1f'}`, w); tl.from(t, { yPercent: 115, duration: 1.2, ease: 'expo.out' }, .3 + i * .22); });
    const pw = S(820), py = H * .62; const sh = block(a, `left:50%;top:${py + pw / AR * .62}px;width:${pw * .8}px;height:${S(60)}px;margin-left:${-pw * .4}px;border-radius:50%;background:radial-gradient(closest-side,rgba(0,0,0,.28),transparent);filter:blur(${S(10)}px)`);
    const pr = img(a, pw, `top:${py}px;filter:drop-shadow(0 ${S(26)}px ${S(30)}px rgba(0,0,0,.18))`); tl.from(pr, { y: S(90), autoAlpha: 0, scale: .94, duration: 1.5, ease: 'expo.out' }, .9).from(sh, { autoAlpha: 0, scaleX: .4, duration: 1.5, ease: 'expo.out' }, .9);
    tl.to([pr], { y: -S(14), duration: 2.2, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 2.4).to(sh, { scaleX: .88, opacity: .7, duration: 2.2, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 2.4);
    const s2 = a.$('div', '', p.sub, `position:absolute;left:0;right:0;top:${H * .86}px;text-align:center;font-size:${S(46)}px;font-weight:500;color:#6e6e73`, a.R); tl.from(s2, { autoAlpha: 0, y: S(16), duration: 1, ease: 'expo.out' }, 1.8);
    a.cue('pop', .9, .3); a.cue('click', 1.8, .2);
  });

  // 3 ---------------------------------------------------------------- Futuristic technology: instrument-like, scan, dial
  STY('future', 'Futuristic Technology', a => {
    const { p, tl, S, W, H } = a; a.R.style.background = '#02060f';
    const grid = block(a, `inset:0;background-image:linear-gradient(rgba(38,208,255,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(38,208,255,.08) 1px,transparent 1px);background-size:${S(60)}px ${S(60)}px`); tl.fromTo(grid, { backgroundPositionY: 0 }, { backgroundPositionY: S(60) * 3, duration: a.dur, ease: 'none' }, 0);
    const cx = W / 2, cy = H * .55, R = S(430);
    const dial = a.$('div', '', `<svg viewBox="0 0 200 200" width="${R * 2}" height="${R * 2}" fill="none"><circle cx="100" cy="100" r="96" stroke="#26d0ff" stroke-width=".8" stroke-dasharray="2 3" opacity=".8"/><circle cx="100" cy="100" r="82" stroke="#26d0ff" stroke-width="2.4" stroke-dasharray="120 400" stroke-linecap="round" class="a1"/><circle cx="100" cy="100" r="70" stroke="#7fe8ff" stroke-width="1.2" stroke-dasharray="40 20" class="a2" opacity=".7"/></svg>`, `position:absolute;left:${cx - R}px;top:${cy - R}px`, a.R);
    tl.from(dial, { scale: .6, autoAlpha: 0, duration: 1, ease: 'expo.out' }, 0).to(dial.querySelector('.a1'), { rotation: 360, transformOrigin: '100px 100px', duration: 6, ease: 'none' }, 0).to(dial.querySelector('.a2'), { rotation: -360, transformOrigin: '100px 100px', duration: 6, ease: 'none' }, 0);
    const pw = S(720); const dim = img(a, pw, `top:${cy}px;opacity:.28;filter:grayscale(1) brightness(.8)`), full = img(a, pw, `top:${cy}px;clip-path:inset(0 0 100% 0)`);
    tl.fromTo(full, { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 1.3, ease: 'power1.inOut' }, .8); const sc = block(a, `left:${cx - pw / 2 - S(40)}px;width:${pw + S(80)}px;height:${S(4)}px;background:#7fe8ff;box-shadow:0 0 ${S(24)}px #26d0ff`); tl.fromTo(sc, { top: cy - pw / AR / 2 }, { top: cy + pw / AR / 2, duration: 1.3, ease: 'power1.inOut' }, .8).to(sc, { autoAlpha: 0, duration: .1 }, 2.1);
    const t = a.$('div', '', p.title, `position:absolute;left:0;right:0;top:${H * .25}px;text-align:center;font-size:${S(112)}px;font-weight:900;color:#e8fbff;text-shadow:0 0 ${S(30)}px rgba(38,208,255,.8)`, a.R); tl.from(t, { clipPath: 'inset(0 0 0 100%)', duration: .9, ease: 'steps(14)' }, .5);
    const lab = a.$('div', '', '', `position:absolute;left:${S(70)}px;bottom:${H * .12}px;font:700 ${S(30)}px monospace;color:#26d0ff;letter-spacing:${S(6)}px;direction:ltr`, a.R); const o = { n: 0 }, txt = 'SCAN > READY'; tl.to(o, { n: txt.length, duration: 1.2, ease: 'none', onUpdate() { lab.textContent = txt.slice(0, Math.round(o.n)); } }, 1);
    const s2 = a.$('div', '', p.sub, `position:absolute;left:0;right:0;top:${H * .25 + S(150)}px;text-align:center;font-size:${S(44)}px;font-weight:700;color:#7fe8ff`, a.R); tl.from(s2, { autoAlpha: 0, duration: .5 }, 1.8);
    a.cue('beep', .8, .35); a.cue('click', 1.3, .3); a.cue('pop', 2.1, .3);
  });

  // 4 ---------------------------------------------------------------- Kinetic typography: type is the picture
  STY('kinetic', 'Kinetic Typography', a => {
    const { p, tl, S, W, H } = a; a.R.style.background = '#0a0a0a'; const ws = p.title.split(' '); const cols = [['#ffd400', '#0a0a0a'], ['#ffffff', '#0a0a0a'], ['#ff3b30', '#ffffff']];
    ws.slice(0, 3).forEach((w, i) => { const f = block(a, `inset:0;background:${cols[i][0]};display:flex;align-items:center;justify-content:center;visibility:hidden;z-index:20`); const t = a.$('div', '', w, `font-size:${S(460)}px;font-weight:800;line-height:1;color:${cols[i][1]};white-space:nowrap`, f); const at = i * .42; tl.set(f, { visibility: 'visible' }, at).set(f, { visibility: 'hidden' }, at + .42); tl.fromTo(t, { scale: 2.3, rotation: i % 2 ? 6 : -6 }, { scale: 1, rotation: 0, duration: .3, ease: 'expo.out' }, at); a.cue('click', at, .7); a.cue('impact', at, .4); });
    const T0 = 1.3; const lines = [[ws[0], '#ffd400', 270], [ws[1] || '', '#ffffff', 230], [ws[2] || '', '#ff3b30', 270]]; const col = block(a, `left:0;right:0;top:${H * .22}px;display:flex;flex-direction:column;align-items:center;gap:0`);
    lines.forEach(([w, c, sz], i) => { const wrap = a.$('div', '', '', 'overflow:hidden;padding:.05em .3em .12em', col); const t = a.$('div', '', w, `font-size:${S(sz)}px;font-weight:800;line-height:1.02;color:${c};white-space:nowrap`, wrap); tl.from(t, { xPercent: (i % 2 ? 1 : -1) * 120, skewX: i % 2 ? 14 : -14, duration: .5, ease: 'expo.out' }, T0 + i * .2); a.cue('click', T0 + i * .2, .5); });
    const tk = a.$('div', '', ('STAR NET · ').repeat(14), `position:absolute;left:0;bottom:${H * .12}px;font-size:${S(70)}px;font-weight:800;white-space:nowrap;color:#0a0a0a;background:#ffd400;padding:${S(10)}px 0;direction:ltr;transform:rotate(-4deg);width:${W * 3}px;margin-left:${-W * .5}px`, a.R); tl.fromTo(tk, { x: 0 }, { x: -S(900), duration: a.dur - T0, ease: 'none' }, T0);
    const sb = a.$('div', '', p.sub, `position:absolute;left:0;right:0;top:${H * .22 + S(870)}px;text-align:center;font-size:${S(56)}px;font-weight:800;color:#fff`, a.R); tl.from(sb, { clipPath: 'inset(0 0 0 100%)', duration: .6, ease: 'power3.out' }, T0 + .9);
  });

  // 5 ---------------------------------------------------------------- Swiss: grid, asymmetry, one signal colour, no decoration
  STY('swiss', 'Swiss Design', a => {
    const { p, tl, S, W, H, rtl } = a; a.R.style.background = '#f1efe8'; const m = S(60), side = rtl ? 'right' : 'left';
    for (let i = 0; i <= 4; i++) { const g = block(a, `top:0;bottom:0;width:1px;left:${m + (W - 2 * m) * i / 4}px;background:rgba(0,0,0,.14)`); tl.from(g, { scaleY: 0, transformOrigin: '50% 0', duration: 1, ease: 'power3.inOut' }, i * .08); }
    const disc = block(a, `${rtl ? 'left' : 'right'}:${-S(180)}px;top:${H * .1}px;width:${S(560)}px;height:${S(560)}px;border-radius:50%;background:#e3001b`); tl.from(disc, { scale: 0, duration: 1.1, ease: 'power3.inOut' }, .2);
    const num = a.$('div', '', '01', `position:absolute;${side}:${m}px;top:${H * .2}px;font-size:${S(40)}px;font-weight:700;color:#111;direction:ltr;letter-spacing:${S(4)}px`, a.R); tl.from(num, { autoAlpha: 0, duration: .4 }, .8);
    const h = a.$('div', '', '', `position:absolute;${side}:${m}px;${rtl ? 'left' : 'right'}:${m}px;top:${H * .25}px;text-align:${rtl ? 'right' : 'left'};font-size:${S(190)}px;font-weight:700;line-height:.98;color:#111`, a.R); const ws = p.title.split(' ');
    ws.forEach((w, i) => { const wr = a.$('div', '', '', 'overflow:hidden;padding:.06em 0 .14em', h); const t = a.$('div', '', w, '', wr); tl.from(t, { yPercent: 105, duration: .8, ease: 'power3.inOut' }, .9 + i * .14); });
    const rule = block(a, `${side}:${m}px;${rtl ? 'left' : 'right'}:${m}px;top:${H * .25 + S(190) * ws.length * .98 + S(40)}px;height:${S(8)}px;background:#111`); tl.from(rule, { scaleX: 0, transformOrigin: rtl ? '100% 50%' : '0 50%', duration: 1, ease: 'power3.inOut' }, 1.5);
    const cell = block(a, `${side}:${m}px;bottom:${H * .12}px;width:${S(520)}px;height:${S(300)}px;border:${S(4)}px solid #111;background:#fff;overflow:hidden`); const pi = a.$('img', '', '', `position:absolute;width:${S(480)}px;left:${S(20)}px;top:${S(60)}px`, cell); pi.src = MINI(a); tl.from(cell, { clipPath: 'inset(100% 0 0 0)', duration: .9, ease: 'power3.inOut' }, 1.8).from(pi, { yPercent: 40, duration: .9, ease: 'power3.out' }, 2);
    ['شحن', 'تجديد', 'تفعيل'].forEach((t, i) => { const c = a.$('div', '', `<div style="height:${S(3)}px;background:#111;margin-bottom:${S(10)}px"></div><div style="font-size:${S(44)}px;font-weight:700;color:#111">${t}</div><div style="font-size:${S(26)}px;font-weight:500;color:#555;direction:ltr">0${i + 1}</div>`, `position:absolute;${rtl ? 'left' : 'right'}:${m}px;bottom:${H * .12 + (2 - i) * S(105)}px;width:${S(300)}px;text-align:${rtl ? 'right' : 'left'}`, a.R); tl.from(c, { autoAlpha: 0, x: (rtl ? -1 : 1) * S(40), duration: .6, ease: 'power3.out' }, 2.4 + i * .18); });
    a.cue('click', .9, .3); a.cue('click', 1.5, .3); a.cue('pop', 2.4, .3);
  });

  // 6 ---------------------------------------------------------------- Mixed media: paper, tape, halftone, stop-motion boil
  STY('mixed', 'Mixed Media', a => {
    const { p, tl, S, W, H, rng } = a; a.R.style.background = `${noise(7, .6, .5)},#eadfca`; a.R.style.backgroundSize = `${S(260)}px,auto`; const st = 'steps(5)';
    const ht = block(a, `${a.rtl ? 'left' : 'right'}:0;top:${H * .08}px;width:${S(560)}px;height:${S(560)}px;background-image:radial-gradient(#0e8a8a 28%,transparent 30%);background-size:${S(28)}px ${S(28)}px;-webkit-mask-image:radial-gradient(closest-side,#000,transparent);opacity:.55`); tl.from(ht, { scale: 0, duration: .6, ease: st }, 0);
    const strip = block(a, `left:${S(40)}px;right:${S(40)}px;top:${H * .26}px;height:${S(330)}px;background:#ff6b2c;clip-path:polygon(0 8%,6% 0,15% 6%,26% 0,38% 7%,50% 1%,63% 6%,76% 0,88% 7%,100% 2%,99% 92%,90% 100%,78% 94%,64% 100%,52% 95%,38% 100%,24% 94%,12% 100%,3% 93%);transform:rotate(-3deg)`); tl.from(strip, { xPercent: 110, duration: .5, ease: st }, .4);
    const t = a.$('div', '', p.title, `position:absolute;left:${S(40)}px;right:${S(40)}px;top:${H * .26}px;height:${S(330)}px;display:flex;align-items:center;justify-content:center;transform:rotate(-3deg);font-size:${S(125)}px;color:#fff;line-height:1;text-shadow:${S(5)}px ${S(6)}px 0 #1b1b1b;white-space:nowrap`, a.R); tl.from(t, { autoAlpha: 0, scale: 1.3, duration: .4, ease: st }, .9);
    [[.2, 4, -12], [.74, 4, 10]].forEach(([x, y, r], i) => { const tp = block(a, `left:${W * x}px;top:${H * .26 - S(40) + i * S(10)}px;width:${S(190)}px;height:${S(62)}px;background:rgba(255,224,102,.8);transform:rotate(${r}deg)`); tl.from(tp, { scale: 0, duration: .3, ease: st }, 1.1 + i * .1); });
    const pw = S(760); const stick = img(a, pw, `top:${H * .62}px;filter:drop-shadow(${S(7)}px 0 0 #fff) drop-shadow(${-S(7)}px 0 0 #fff) drop-shadow(0 ${S(7)}px 0 #fff) drop-shadow(0 ${-S(7)}px 0 #fff) drop-shadow(${S(10)}px ${S(16)}px ${S(14)}px rgba(0,0,0,.35));transform:rotate(-4deg)`); tl.from(stick, { scale: 0, rotation: 30, duration: .5, ease: st }, 1.5);
    const sv = a.$('div', '', `<svg viewBox="0 0 400 40" width="${S(640)}" height="${S(64)}" fill="none" stroke="#0e8a8a" stroke-width="7" stroke-linecap="round"><path class="sq" d="M6 26 C60 6 110 38 160 20 S270 8 330 26 S380 24 394 14"/></svg>`, `position:absolute;left:50%;margin-left:${-S(320)}px;top:${H * .26 + S(350)}px`, a.R); tl.from(sv.querySelector('.sq'), { drawSVG: 0, duration: .7, ease: 'power1.inOut' }, 1.9);
    const s2 = a.$('div', '', p.sub, `position:absolute;left:0;right:0;top:${H * .87}px;text-align:center;font-size:${S(70)}px;color:#1b1b1b;transform:rotate(2deg)`, a.R); tl.from(s2, { autoAlpha: 0, duration: .3, ease: st }, 2.5);
    for (let k = 0; k < a.dur * 8; k++) { const tt = k / 8; [strip, t, stick, s2].forEach((e, j) => tl.set(e, { rotation: [-3, -3, -4, 2][j] + (rng() - .5) * 2.2, x: (rng() - .5) * S(8), y: (rng() - .5) * S(8) }, tt)); }
    a.cue('pop', .4, .4); a.cue('click', .9, .4); a.cue('pop', 1.5, .4); a.cue('click', 1.9, .3);
  });

  // 7 ---------------------------------------------------------------- Brutalist: raw blocks, hard shadows, cropped giant type, jump cuts
  STY('brutal', 'Brutalist Motion', a => {
    const { p, tl, S, W, H, rng } = a; a.R.style.background = '#e6e6e0'; const jump = at => at; const ws = p.title.split(' ');
    const big = a.$('div', '', ws[0] || 'شحن', `position:absolute;${a.rtl ? 'right' : 'left'}:${-S(40)}px;top:${H * .1}px;font-size:${S(620)}px;line-height:.9;color:#000;white-space:nowrap`, a.R); tl.set(big, { autoAlpha: 0 }, 0).set(big, { autoAlpha: 1 }, .15);
    const box = a.$('div', '', ws.slice(1).join(' ') || p.sub, `position:absolute;left:${S(80)}px;top:${H * .5}px;padding:${S(24)}px ${S(44)}px;font-size:${S(150)}px;line-height:1.1;background:#ffe500;border:${S(10)}px solid #000;box-shadow:${S(22)}px ${S(22)}px 0 #000;color:#000;white-space:nowrap`, a.R); tl.set(box, { autoAlpha: 0 }, 0).set(box, { autoAlpha: 1 }, .5).from(box, { x: -S(30), duration: .08, ease: 'steps(1)' }, .5);
    const ph = block(a, `${a.rtl ? 'left' : 'right'}:${S(60)}px;top:${H * .66}px;width:${S(640)}px;height:${S(320)}px;border:${S(10)}px solid #000;background:#fff;box-shadow:${S(16)}px ${S(16)}px 0 #ff2a00;transform:rotate(-3deg);overflow:hidden`); a.$('img', '', '', `position:absolute;width:${S(600)}px;left:${S(10)}px;top:${S(50)}px`, ph).src = MINI(a); tl.set(ph, { autoAlpha: 0 }, 0).set(ph, { autoAlpha: 1 }, 1.0);
    const lab = a.$('div', '', 'NO.01 / STAR NET', `position:absolute;left:${S(80)}px;top:${H * .5 - S(70)}px;font:900 ${S(36)}px monospace;background:#000;color:#ffe500;padding:${S(4)}px ${S(16)}px;direction:ltr`, a.R); tl.set(lab, { autoAlpha: 0 }, 0).set(lab, { autoAlpha: 1 }, .75);
    const bar = block(a, `left:0;right:0;bottom:${H * .09}px;height:${S(70)}px;background:repeating-linear-gradient(90deg,#000 0 ${S(40)}px,#ffe500 ${S(40)}px ${S(80)}px)`); tl.set(bar, { autoAlpha: 0 }, 0).set(bar, { autoAlpha: 1 }, 1.4); tl.fromTo(bar, { backgroundPositionX: 0 }, { backgroundPositionX: S(160), duration: 1, ease: 'steps(8)', repeat: 4 }, 1.4);
    const s2 = a.$('div', '', p.sub, `position:absolute;left:${S(80)}px;top:${H * .5 + S(250)}px;font-size:${S(64)}px;color:#000;background:#fff;padding:0 ${S(18)}px;border:${S(6)}px solid #000`, a.R); tl.set(s2, { autoAlpha: 0 }, 0).set(s2, { autoAlpha: 1 }, 1.8);
    for (let k = 0; k < 40; k++) { const t = 2.2 + k * .12; tl.set([big, ph], { x: (rng() - .5) * S(14), y: (rng() - .5) * S(10) }, t); } tl.set([big, ph], { x: 0, y: 0 }, 2.2 + 40 * .12);
    [.15, .5, .75, 1.0, 1.4, 1.8].forEach((t, i) => { a.cue(i % 2 ? 'click' : 'impact', t, .6); });
  });

  // 8 ---------------------------------------------------------------- Liquid glass: soft gradients, gooey blobs, refractive card, jelly springs
  STY('liquid', 'Liquid Glass', a => {
    const { p, tl, S, W, H } = a; a.R.style.background = 'linear-gradient(160deg,#2a1a6e,#120a30 60%,#0a2b4a)'; a.R.style.perspective = S(1600) + 'px';
    const goo = a.$('div', '', `<svg width="0" height="0"><filter id="goo"><feGaussianBlur in="SourceGraphic" stdDeviation="${S(26)}"/><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 26 -10"/></filter></svg>`, '', a.R); const fl = block(a, 'inset:0;filter:url(#goo)');
    [['#ff9ad5', .25, .25, 520], ['#7aa7ff', .8, .4, 600], ['#6ef0d1', .3, .78, 560], ['#b69cff', .75, .85, 480]].forEach(([c, x, y, r], i) => { const b = block(a, `left:${W * x}px;top:${H * y}px;width:${S(r)}px;height:${S(r)}px;margin:${-S(r) / 2}px;border-radius:50%;background:${c};opacity:.85`, fl); tl.to(b, { x: S(120) * (i % 2 ? -1 : 1), y: S(160) * (i < 2 ? 1 : -1), duration: a.dur, ease: 'sine.inOut' }, 0); tl.from(b, { scale: 0, duration: 1.2, ease: 'elastic.out(1,.5)' }, i * .15); });
    const card = block(a, `left:${S(70)}px;right:${S(70)}px;top:${H * .3}px;height:${S(760)}px;border-radius:${S(80)}px;background:linear-gradient(135deg,rgba(255,255,255,.34),rgba(255,255,255,.08));backdrop-filter:blur(${S(30)}px);-webkit-backdrop-filter:blur(${S(30)}px);border:${S(2)}px solid rgba(255,255,255,.55);box-shadow:0 ${S(50)}px ${S(90)}px rgba(10,5,40,.5),inset 0 ${S(3)}px 0 rgba(255,255,255,.7),inset 0 ${-S(24)}px ${S(40)}px rgba(255,255,255,.12);overflow:hidden`);
    const sp = block(a, 'inset:0;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.5) 50%,transparent 65%)', card); tl.fromTo(sp, { xPercent: -130 }, { xPercent: 130, duration: 1.8, ease: 'power2.inOut' }, 1.5);
    tl.from(card, { scale: .5, rotationX: 40, autoAlpha: 0, duration: 1.4, ease: 'elastic.out(1,.55)' }, .5);
    const t = a.$('div', '', p.title, `position:absolute;left:0;right:0;top:${S(80)}px;text-align:center;font-size:${S(120)}px;font-weight:800;color:#fff;text-shadow:0 ${S(6)}px ${S(30)}px rgba(40,20,120,.5)`, card); tl.from(t, { y: S(40), autoAlpha: 0, duration: 1, ease: 'elastic.out(1,.6)' }, 1.1);
    const pr = a.$('img', '', '', `position:absolute;width:${S(780)}px;left:50%;margin-left:${-S(390)}px;top:${S(300)}px;filter:drop-shadow(0 ${S(34)}px ${S(34)}px rgba(10,5,50,.5))`, card); pr.src = MINI(a); tl.from(pr, { y: S(120), scale: .6, autoAlpha: 0, duration: 1.4, ease: 'elastic.out(1,.6)' }, 1.3).to(pr, { y: -S(16), duration: 1.4, yoyo: true, repeat: 2, ease: 'sine.inOut' }, 2.7);
    const s2 = a.$('div', '', p.sub, `position:absolute;left:0;right:0;bottom:${S(60)}px;text-align:center;font-size:${S(48)}px;font-weight:500;color:#eaf2ff`, card); tl.from(s2, { autoAlpha: 0, duration: .8 }, 2);
    a.cue('pop', .5, .35); a.cue('pop', 1.1, .3); a.cue('whoosh', 1.5, .25);
  });

  // 9 ---------------------------------------------------------------- Abstract geometry: flat shapes compose, product inside a circle
  STY('geo', 'Abstract Geometry', a => {
    const { p, tl, S, W, H, rtl } = a; a.R.style.background = '#f2e8cf'; const ease = 'power3.inOut';
    const c1 = block(a, `left:${-S(120)}px;top:${H * .5}px;width:${S(900)}px;height:${S(900)}px;border-radius:50%;background:#1f4fd8;overflow:hidden`); const pi = a.$('img', '', '', `position:absolute;width:${S(760)}px;left:${S(70)}px;top:${S(170)}px;filter:drop-shadow(0 ${S(20)}px ${S(20)}px rgba(0,0,30,.4))`, c1); pi.src = MINI(a);
    tl.from(c1, { x: -S(1000), duration: 1.1, ease }, 0).from(pi, { x: S(500), duration: 1.2, ease: 'power3.out' }, .5);
    const hc = block(a, `right:${-S(60)}px;top:${H * .08}px;width:${S(620)}px;height:${S(310)}px;background:#ff6a2b;border-radius:${S(310)}px ${S(310)}px 0 0`); tl.from(hc, { y: -S(500), duration: 1, ease }, .2).to(hc, { rotation: 180, transformOrigin: '50% 100%', duration: 1.4, ease }, 1.6);
    const tri = block(a, `right:${S(110)}px;top:${H * .5 + S(40)}px;width:0;height:0;border-left:${S(150)}px solid transparent;border-right:${S(150)}px solid transparent;border-bottom:${S(260)}px solid #111`); tl.from(tri, { y: S(700), rotation: 90, duration: 1, ease }, .4).to(tri, { rotation: 12, duration: 3, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 1.6);
    const sq = block(a, `right:${S(60)}px;bottom:${H * .12}px;width:${S(190)}px;height:${S(190)}px;background:#f2c200`); tl.from(sq, { scale: 0, rotation: 90, duration: .8, ease }, .7).to(sq, { rotation: 45, duration: 2, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 1.5);
    [0, 1, 2].forEach(i => { const b = block(a, `left:${S(70)}px;top:${H * .17 + i * S(26)}px;width:${S(700 - i * 160)}px;height:${S(10)}px;background:#111`); tl.from(b, { scaleX: 0, transformOrigin: rtl ? '100% 50%' : '0 50%', duration: .8, ease }, .6 + i * .12); });
    const t = a.$('div', '', '', `position:absolute;left:${S(70)}px;right:${S(70)}px;top:${H * .17 + S(70)}px;font-size:${S(120)}px;font-weight:800;line-height:1.08;width:${W*.62}px;color:#111`, a.R); a.words(t, p.title).forEach((w, i) => { tl.from(w.inner, { yPercent: 110, duration: .8, ease, delay: 0 }, 1 + i * .15); });
    const s2 = a.$('div', '', p.sub, `position:absolute;left:${S(70)}px;top:${H * .17 + S(560)}px;font-size:${S(48)}px;font-weight:800;color:#1f4fd8`, a.R); tl.from(s2, { autoAlpha: 0, x: S(-30), duration: .6 }, 1.8);
    a.cue('whoosh', 0, .4); a.cue('impact', 1.0, .5); a.cue('pop', 1.5, .4);
  });

  // 10 --------------------------------------------------------------- Fast-paced commercial: punch cuts, slams, speed, shake
  STY('fast', 'Fast-Paced Commercial', a => {
    const { p, tl, S, W, H, rng } = a; a.R.style.background = '#0050ff'; const ws = p.title.split(' '); const shots = [
      { k: 'p', z: 3.2, bg: '#0050ff' }, { k: 't', t: ws[0] || 'شحن', bg: '#ffe500', c: '#000' }, { k: 'p', z: 2, bg: '#ff2a2a', r: -8 }, { k: 't', t: ws[1] || 'ستار', bg: '#ffffff', c: '#0050ff' }, { k: 't', t: ws[2] || 'لينك', bg: '#000', c: '#ffe500' }, { k: 'p', z: 1, bg: '#0050ff', r: 0 }, { k: 'f' }];
    const step = .5; shots.forEach((s, i) => { const at = i * step; const f = block(a, `inset:0;background:${s.bg || '#0050ff'};visibility:hidden;overflow:hidden;z-index:${10 + i}`); tl.set(f, { visibility: 'visible' }, at); if (i < shots.length - 1) tl.set(f, { visibility: 'hidden' }, at + step - .001);
      if (s.k === 'p') { const im = a.$('img', '', '', `position:absolute;width:${S(900)}px;left:50%;top:50%;margin:${-S(900) / AR / 2}px 0 0 ${-S(450)}px`, f); im.src = MINI(a); tl.fromTo(im, { scale: s.z * 1.5, rotation: s.r || 0, x: (rng() - .5) * S(200) }, { scale: s.z, duration: step, ease: 'power4.out' }, at); }
      if (s.k === 't') { const t = a.$('div', '', s.t, `position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:${S(440)}px;font-weight:900;color:${s.c};line-height:1`, f); tl.fromTo(t, { scale: 2.4, rotation: i % 2 ? 8 : -8 }, { scale: 1, rotation: 0, duration: .22, ease: 'expo.out' }, at); }
      if (s.k === 'f') { const t = a.$('div', '', p.brand, `position:absolute;left:0;right:0;top:${H * .38}px;text-align:center;font-size:${S(200)}px;font-weight:900;color:#ffe500;direction:ltr;-webkit-text-stroke:${S(6)}px #000;text-shadow:${S(14)}px ${S(14)}px 0 #000`, f); const s2 = a.$('div', '', p.sub, `position:absolute;left:0;right:0;top:${H * .38 + S(230)}px;text-align:center;font-size:${S(76)}px;font-weight:900;color:#fff;text-shadow:${S(6)}px ${S(6)}px 0 #000`, f); tl.fromTo(t, { scale: 3, rotation: -6 }, { scale: 1, rotation: -2, duration: .3, ease: 'expo.out' }, at).from(s2, { yPercent: 150, duration: .3, ease: 'expo.out' }, at + .2);
        for (let i = 0; i < 30; i++) { const ang = rng() * 6.283, l = block(a, `left:50%;top:50%;width:${S(300)}px;height:${S(5)}px;background:#fff;transform-origin:0 50%;border-radius:9px`, f); tl.fromTo(l, { x: Math.cos(ang) * S(200), y: Math.sin(ang) * S(200), rotation: ang * 57.3, autoAlpha: 1 }, { x: Math.cos(ang) * S(1200), y: Math.sin(ang) * S(1200), autoAlpha: 0, duration: .5, ease: 'power2.in' }, at); } }
      const fl = block(a, 'inset:0;background:#fff;opacity:0;z-index:99', f); tl.fromTo(fl, { opacity: .85 }, { opacity: 0, duration: .09 }, at); a.cue(i % 2 ? 'click' : 'impact', at, .7); });
    tl.set(a.R, { x: 0 }, 0); a.cue('whoosh', 0, .5);
  }, 4);

  // 11 --------------------------------------------------------------- Documentary: real photo, handheld drift, grade, grain, lower-third (dissolves allowed in this style)
  STY('doc', 'Documentary Style', a => {
    const { p, tl, S, W, H, rng } = a; a.R.style.background = '#0e0c0a'; const ph = a.$('img', '', '', `position:absolute;height:${H * 1.25}px;left:50%;top:50%;transform-origin:50% 50%;margin-left:${-H * 1.25 * 872 / 532 * .5}px;margin-top:${-H * .625}px;filter:sepia(.25) contrast(1.08) saturate(.9)`, a.R); ph.src = a.asset('dish') === 'dish' ? 'assets/starlink-dish.jpg' : a.asset('dish');
    const wob = (x, y, d1, d2) => { tl.to(ph, { x, duration: d1, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 0); tl.to(ph, { y, duration: d2, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 0); };
    tl.fromTo(ph, { scale: 1.0 }, { scale: 1.16, duration: a.dur, ease: 'none' }, 0); wob(S(26), S(18), 3, 2.4);
    const warm = block(a, 'inset:0;background:#ffcf9a;mix-blend-mode:multiply;opacity:.22;z-index:30'), vig = block(a, 'inset:0;background:radial-gradient(ellipse at 50% 50%,transparent 45%,rgba(0,0,0,.65));z-index:31');
    const bl = block(a, 'inset:0;background:#000;z-index:70'); tl.fromTo(bl, { opacity: 1 }, { opacity: 0, duration: 1.2, ease: 'sine.out' }, 0); // intentional dissolve from black (documentary language)
    const lt = a.$('div', '', '', `position:absolute;${a.rtl ? 'right' : 'left'}:${S(70)}px;bottom:${H * .14}px;z-index:40;border-${a.rtl ? 'right' : 'left'}:${S(5)}px solid #e8c98f;padding:0 ${S(26)}px`, a.R);
    const t1 = a.$('div', '', p.title, `font-size:${S(76)}px;font-weight:500;color:#f2e6cf;line-height:1.2;overflow:hidden`, lt), t2 = a.$('div', '', p.sub, `font-size:${S(40)}px;font-weight:500;color:#e8c98f;margin-top:${S(4)}px`, lt);
    tl.from(lt, { autoAlpha: 0, duration: .5 }, 1.8).from(t1, { clipPath: a.rtl ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)', duration: 1.1, ease: 'power2.out' }, 1.8).from(t2, { autoAlpha: 0, y: S(10), duration: .8 }, 2.6);
    grain(a, .5, 12); a.cue('riser', 0, .12); a.cue('click', 1.8, .2);
  });

  // 12 --------------------------------------------------------------- Premium showcase: infinite cyclorama, soft shadow, precise callouts
  STY('showcase', 'Premium Product Showcase', a => {
    const { p, tl, S, W, H, rtl } = a; a.R.style.background = 'linear-gradient(180deg,#f7f8fa 0%,#e9ecf0 58%,#cfd5dc 58.2%,#e6e9ee 100%)'; a.R.style.perspective = S(1800) + 'px';
    const pw = S(860), py = H * .5; const floorSh = block(a, `left:50%;top:${py + pw / AR * .5}px;width:${pw * .86}px;height:${S(80)}px;margin-left:${-pw * .43}px;border-radius:50%;background:radial-gradient(closest-side,rgba(20,23,28,.38),transparent);filter:blur(${S(14)}px)`);
    const refl = img(a, pw, `transform:scaleY(-1);top:${py + pw / AR * .98}px;opacity:.2;-webkit-mask-image:linear-gradient(transparent 55%,#000)`); const pr = img(a, pw, `top:${py}px;filter:drop-shadow(0 ${S(20)}px ${S(24)}px rgba(20,23,28,.22))`);
    tl.fromTo([pr, refl], { rotationY: -22, scale: .92, autoAlpha: 0 }, { rotationY: 6, scale: 1, autoAlpha: 1, duration: 1.8, ease: 'power3.out' }, 0).to([pr, refl], { rotationY: -6, duration: 3.6, ease: 'sine.inOut' }, 1.8).from(floorSh, { scaleX: .3, autoAlpha: 0, duration: 1.8, ease: 'power3.out' }, 0);
    const sweep = block(a, `top:0;bottom:0;width:${S(260)}px;left:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.65),transparent);transform:skewX(-14deg)`); tl.fromTo(sweep, { x: -S(300) }, { x: W + S(300), duration: 1.6, ease: 'power2.inOut' }, 1.2);
    const t = a.$('div', '', p.title, `position:absolute;left:0;right:0;top:${H * .2}px;text-align:center;font-size:${S(96)}px;font-weight:700;color:#14171c`, a.R); const s2 = a.$('div', '', p.sub, `position:absolute;left:0;right:0;top:${H * .2 + S(130)}px;text-align:center;font-size:${S(44)}px;font-weight:500;color:#5b6573;letter-spacing:${S(1)}px`, a.R);
    tl.from(t, { autoAlpha: 0, y: S(26), duration: 1.1, ease: 'power3.out' }, .5).from(s2, { autoAlpha: 0, y: S(20), duration: 1, ease: 'power3.out' }, .8);
    [['واي فاي', .66, rtl ? .3 : .66, .39], ['الدعم الفني', .78, rtl ? .7 : .3, .72]].forEach(([txt, ty, ex, ey], i) => { const x0 = W * ex, y0 = H * ey, x1 = W * .5 + (ex > .5 ? S(150) : -S(150)), y1 = H * .5; const L = a.$('div', '', `<svg width="${W}" height="${H}" style="position:absolute;inset:0"><line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="#14171c" stroke-width="2"/><circle cx="${x1}" cy="${y1}" r="${S(9)}" fill="#14171c"/></svg>`, 'position:absolute;inset:0', a.R); const ln = L.querySelector('line'); tl.from(ln, { attr: { x2: x0, y2: y0 }, duration: .9, ease: 'power3.inOut' }, 2.4 + i * .3).from(L.querySelector('circle'), { scale: 0, transformOrigin: 'center', duration: .4, ease: 'back.out(3)' }, 3.1 + i * .3);
      const chip = a.$('div', '', txt, `position:absolute;left:${x0}px;top:${y0}px;transform:translate(${ex > .5 ? '0' : '-100%'},-50%);padding:${S(10)}px ${S(28)}px;border-radius:99px;background:#fff;border:${S(2)}px solid #14171c;font-size:${S(40)}px;font-weight:700;color:#14171c;box-shadow:0 ${S(10)}px ${S(24)}px rgba(20,23,28,.12)`, a.R); tl.from(chip, { autoAlpha: 0, scale: .8, duration: .5, ease: 'back.out(2)' }, 2.6 + i * .3); a.cue('click', 2.6 + i * .3, .3); });
    a.cue('whoosh', 1.2, .22); a.cue('pop', .5, .2);
  });
})();
