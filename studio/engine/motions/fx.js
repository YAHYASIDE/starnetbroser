/* Effects, backgrounds, brand motions. */
(function () {
  const M = window.MOTION, { register, C } = M;

  // ---------- backgrounds (whole-video layers) ----------
  register({ id: 'bg.stars', cat: 'Parallax', name: 'نجوم عميقة', dur: 10, params: { n: 90, c1: '#0a2a66', c2: C.deep } }, a => {
    const { p, tl, S, W, H } = a; a.R.style.background = `radial-gradient(ellipse at 50% 30%,${p.c1},${p.c2} 70%)`;
    for (let i = 0; i < p.n; i++) { const s = S(2 + a.rng() * 5), d = a.$('div', '', '', `position:absolute;left:${a.rng() * 100}%;top:${a.rng() * 100}%;width:${s}px;height:${s}px;border-radius:50%;background:#cfe6ff;opacity:${.25 + a.rng() * .6}`, a.R);
      tl.to(d, { y: -S(60 + a.rng() * 240), duration: a.dur, ease: 'none' }, 0); }
  });
  register({ id: 'bg.grid', cat: 'HUD', name: 'شبكة منظورية متحركة', dur: 10, params: { color: C.cyan, speed: 1 } }, a => {
    const { p, tl, S, W, H } = a; a.R.style.background = `linear-gradient(180deg,${C.deep},#06204f 60%,${C.ink})`;
    const g = a.$('div', '', '', `position:absolute;left:-50%;width:200%;top:48%;bottom:-20%;background-image:linear-gradient(${p.color}55 2px,transparent 2px),linear-gradient(90deg,${p.color}55 2px,transparent 2px);background-size:${S(120)}px ${S(120)}px;transform:perspective(${S(700)}px) rotateX(62deg);transform-origin:50% 0`, a.R);
    tl.fromTo(g, { backgroundPositionY: 0 }, { backgroundPositionY: S(120) * 10 * p.speed, duration: a.dur, ease: 'none' }, 0);
    a.$('div', '', '', `position:absolute;left:0;right:0;top:48%;height:${S(260)}px;margin-top:${-S(130)}px;background:radial-gradient(closest-side,${p.color}66,transparent)`, a.R);
  });
  register({ id: 'bg.aurora', cat: 'Liquid Glass', name: 'شفق ناعم (فاخر)', dur: 10, params: { a: '#0a3d91', b: '#088744', c: '#26d0ff' } }, a => {
    const { p, tl, S, W, H } = a; a.R.style.background = '#02081c';
    [[p.a, 20, 25], [p.b, 70, 70], [p.c, 55, 15]].forEach(([c, x, y], i) => { const e = a.$('div', '', '', `position:absolute;left:${x}%;top:${y}%;width:${S(900)}px;height:${S(900)}px;margin:${-S(450)}px;border-radius:50%;background:radial-gradient(closest-side,${c}aa,transparent);filter:blur(${S(40)}px)`, a.R);
      tl.to(e, { x: S(160) * (i % 2 ? -1 : 1), y: S(120) * (i ? 1 : -1), duration: a.dur, ease: 'sine.inOut' }, 0); });
  });

  // ---------- fx ----------
  register({ id: 'fx.particles', cat: 'Particle Effects', name: 'انفجار شرارات', dur: 1.8, params: { n: 46, color: C.gold, power: 700, size: 22 } }, a => {
    const { p, tl, S, W, H } = a; for (let i = 0; i < p.n; i++) { const ang = a.rng() * 6.283, d = S(p.power) * (.3 + a.rng() * .8), s = S(p.size) * (.4 + a.rng());
      const e = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${s}px;height:${s * 2.6}px;margin:${-s}px;border-radius:99px;background:${a.rng() > .5 ? p.color : '#fff'};box-shadow:0 0 ${S(12)}px ${p.color};rotate:${ang + 1.57}rad`, a.R);
      const du = .9 + a.rng() * .7; tl.fromTo(e, { x: 0, y: 0, scale: 1 }, { x: Math.cos(ang) * d, y: Math.sin(ang) * d + S(80), duration: du, ease: 'expo.out' }, 0).to(e, { scale: 0, duration: du * .6, ease: 'power2.in' }, du * .4); }
    a.cue('impact', 0, .6);
  });
  register({ id: 'fx.lightTrails', cat: 'Light Trails', name: 'مسارات ضوء سريعة', dur: 2, params: { n: 14, color: C.cyan } }, a => {
    const { p, tl, S, W, H } = a; for (let i = 0; i < p.n; i++) { const y = a.rng() * 100, len = S(300 + a.rng() * 700), th = S(3 + a.rng() * 6), t0 = a.rng() * .8;
      const e = a.$('div', '', '', `position:absolute;left:0;top:${y}%;width:${len}px;height:${th}px;border-radius:99px;background:linear-gradient(90deg,transparent,${a.rng() > .4 ? p.color : '#fff'});box-shadow:0 0 ${S(18)}px ${p.color}`, a.R);
      tl.fromTo(e, { x: -len }, { x: W + len, duration: .5 + a.rng() * .4, ease: 'power2.in' }, t0); } a.cue('whoosh', 0, .5);
  });
  register({ id: 'fx.energyWaves', cat: 'Energy Waves', name: 'موجات طاقة متتالية', dur: 2.2, params: { color: C.cyan, rings: 5 } }, a => {
    const { p, tl, S } = a; for (let i = 0; i < p.rings; i++) { const e = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${S(300)}px;height:${S(300)}px;margin:${-S(150)}px;border-radius:50%;border:${S(6)}px solid ${p.color};box-shadow:0 0 ${S(30)}px ${p.color},inset 0 0 ${S(30)}px ${p.color}`, a.R);
      tl.fromTo(e, { scale: .2, autoAlpha: .9 }, { scale: 4.2, autoAlpha: 0, duration: 1.3, ease: 'power2.out' }, i * .22); a.cue('pop', i * .22, .35); }
  });
  register({ id: 'fx.glassCard', cat: 'Liquid Glass', name: 'بطاقة زجاج سائل', dur: 2.6, params: { title: 'شحن سريع', sub: 'خطوات واضحة', w: 860 } }, a => {
    const { p, tl, S } = a; const c = a.ctr(); const card = a.$('div', '', '', `position:relative;width:${S(p.w)}px;padding:${S(60)}px;border-radius:${S(56)}px;background:linear-gradient(135deg,rgba(255,255,255,.22),rgba(255,255,255,.05));backdrop-filter:blur(${S(26)}px);-webkit-backdrop-filter:blur(${S(26)}px);border:1.5px solid rgba(255,255,255,.4);box-shadow:0 ${S(40)}px ${S(80)}px rgba(0,0,0,.4),inset 0 2px 0 rgba(255,255,255,.5);overflow:hidden;text-align:center`, c);
    a.$('div', '', p.title, `font-size:${S(110)}px;font-weight:900`, card); a.$('div', '', p.sub, `font-size:${S(52)}px;font-weight:700;color:#d6e6ff;margin-top:${S(10)}px`, card);
    const sp = a.$('div', '', '', 'position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,rgba(255,255,255,.55) 50%,transparent 65%)', card);
    tl.from(card, { scale: .7, rotationX: 40, autoAlpha: 0, duration: .9, ease: 'expo.out' }, 0).fromTo(sp, { xPercent: -120 }, { xPercent: 120, duration: 1.1, ease: 'power2.inOut' }, .5); a.cue('whoosh', 0, .4); a.cue('pop', .6, .4);
  });
  register({ id: 'fx.hud', cat: 'HUD', name: 'واجهة HUD رقمية', dur: 3, params: { color: C.cyan, label: 'LINK ACTIVE' } }, a => {
    const { p, tl, S, W, H } = a; const m = S(50);
    [[0, 0, 'top', 'left'], [0, 1, 'top', 'right'], [1, 0, 'bottom', 'left'], [1, 1, 'bottom', 'right']].forEach(([v, h, vs, hs], i) => {
      const e = a.$('div', '', '', `position:absolute;${vs}:${m}px;${hs}:${m}px;width:${S(110)}px;height:${S(110)}px;border-${vs}:${S(6)}px solid ${p.color};border-${hs}:${S(6)}px solid ${p.color};box-shadow:0 0 ${S(20)}px ${p.color}77`, a.R); tl.from(e, { scale: 2.5, autoAlpha: 0, duration: .45, ease: 'expo.out' }, i * .06); });
    const sc = a.$('div', '', '', `position:absolute;left:${m}px;right:${m}px;height:${S(4)}px;background:${p.color};box-shadow:0 0 ${S(24)}px ${p.color}`, a.R); tl.fromTo(sc, { top: m * 2 }, { top: H - m * 2, duration: 1.6, ease: 'sine.inOut', repeat: 1, yoyo: true }, .3);
    const lab = a.$('div', '', p.label, `position:absolute;left:${m * 2}px;bottom:${m * 2.4}px;font:700 ${S(34)}px monospace;color:${p.color};letter-spacing:${S(6)}px;direction:ltr`, a.R); const o = { n: 0 }; tl.to(o, { n: p.label.length, duration: .8, ease: 'none', onUpdate() { lab.textContent = p.label.slice(0, Math.round(o.n)); } }, .5);
    for (let i = 0; i < 12; i++) { const e = a.$('div', '', '', `position:absolute;right:${m * 1.4}px;top:${H * .3 + i * S(34)}px;height:${S(10)}px;width:${S(30 + a.rng() * 120)}px;background:${p.color};opacity:.7;transform-origin:100% 50%`, a.R); tl.from(e, { scaleX: 0, duration: .5, ease: 'expo.out' }, .4 + i * .05); }
    a.cue('beep', .1, .35); a.cue('click', .5, .3);
  });
  register({ id: 'fx.speedLines', cat: 'Speed Ramp', name: 'خطوط سرعة', dur: 1.6, params: { n: 36, color: '#ffffff' } }, a => {
    const { p, tl, S, W, H } = a; for (let i = 0; i < p.n; i++) { const ang = a.rng() * 6.283, r0 = S(160 + a.rng() * 200), len = S(300 + a.rng() * 500);
      const e = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${len}px;height:${S(3 + a.rng() * 4)}px;margin:0;transform-origin:0 50%;border-radius:99px;background:linear-gradient(90deg,${p.color},transparent);opacity:0`, a.R);
      tl.fromTo(e, { x: Math.cos(ang) * r0, y: Math.sin(ang) * r0, rotation: ang * 57.3, autoAlpha: .9, scaleX: .1 }, { x: Math.cos(ang) * S(1300), y: Math.sin(ang) * S(1300), autoAlpha: 0, scaleX: 1, duration: .5 + a.rng() * .3, ease: 'power2.in' }, a.rng() * .6); }
    a.cue('whoosh', 0, .6);
  });
  register({ id: 'beat.pulse', cat: 'Beat Synchronization', name: 'نبض على إيقاع الموسيقى', dur: 4, params: { bpm: 120, color: C.cyan, label: '' } }, a => {
    const { p, tl, S } = a; const c = a.ctr(); const dot = a.$('div', '', '', `width:${S(380)}px;height:${S(380)}px;border-radius:50%;background:radial-gradient(circle,${p.color},${C.blue});box-shadow:0 0 ${S(80)}px ${p.color}`, c);
    if (p.label) a.$('div', '', p.label, `position:absolute;font-size:${S(90)}px;font-weight:900;color:#fff`, c);
    const per = 60 / p.bpm; for (let t = 0; t < a.dur; t += per) { tl.fromTo(dot, { scale: 1.35 }, { scale: 1, duration: per * .9, ease: 'power3.out' }, t); a.cue('click', t, .35); }
  });

  // ---------- brand ----------
  register({ id: 'wifi.waves', cat: 'Energy Waves', name: 'إشارة Wi‑Fi نابضة', dur: 2, params: { color: C.lime, size: 520 } }, a => {
    const { p, tl, S } = a; const c = a.ctr(); const sv = a.$('div', '', `<svg viewBox="0 0 100 80" width="${S(p.size)}" height="${S(p.size * .8)}" fill="none" stroke="${p.color}" stroke-width="7" stroke-linecap="round"><path class="w3" d="M8 30 Q50 -8 92 30"/><path class="w2" d="M24 46 Q50 22 76 46"/><path class="w1" d="M38 60 Q50 50 62 60"/><circle cx="50" cy="72" r="5" fill="${p.color}"/></svg>`, `filter:drop-shadow(0 0 ${S(30)}px ${p.color})`, c);
    ['.w1', '.w2', '.w3'].forEach((s, i) => tl.fromTo(sv.querySelector(s), { opacity: 0, scale: .6, transformOrigin: '50px 72px' }, { opacity: 1, scale: 1, duration: .35, ease: 'back.out(3)' }, .15 + i * .18)); a.cue('pop', .15, .4); a.cue('pop', .33, .4); a.cue('pop', .51, .4);
  });
  register({ id: 'logo.reveal', cat: 'Logo Reveal', name: 'كشف الشعار بحلقة وضوء', dur: 2.6, params: { size: 560 } }, a => {
    const { p, tl, S } = a; const c = a.ctr(); const wrap = a.$('div', '', '', `position:relative;width:${S(p.size)}px;height:${S(p.size)}px`, c);
    const img = a.$('img', '', '', `width:100%;height:100%;border-radius:50%;box-shadow:0 0 ${S(80)}px rgba(21,89,199,.7)`, wrap); img.src = a.asset('logo') === 'logo' ? 'assets/logo.png' : a.asset('logo');
    const ring = a.$('div', '', `<svg viewBox="0 0 100 100" width="100%" height="100%"><circle cx="50" cy="50" r="48" fill="none" stroke="${C.lime}" stroke-width="1.5" stroke-dasharray="302" stroke-dashoffset="302"/></svg>`, 'position:absolute;inset:' + -S(24) + 'px', wrap);
    const circ = ring.querySelector('circle'); tl.fromTo(circ, { strokeDashoffset: 302 }, { strokeDashoffset: 0, duration: .9, ease: 'power3.inOut' }, 0);
    tl.fromTo(img, { scale: .3, rotation: -140, autoAlpha: 0 }, { scale: 1, rotation: 0, autoAlpha: 1, duration: .9, ease: 'expo.out' }, .35);
    const name = a.$('div', '', 'STAR <span style="color:' + C.lime + '">NET</span>', `margin-top:${S(40)}px;font-size:${S(120)}px;font-weight:900;letter-spacing:${S(6)}px;overflow:hidden;line-height:1.1`, c); tl.from(name, { clipPath: 'inset(0 100% 0 0)', duration: .6, ease: 'power3.inOut' }, 1);
    a.cue('whoosh', 0, .5); a.cue('impact', .5, .8); a.cue('riser', 0, .3);
  });
  register({ id: 'cta.phone', cat: 'Hook Animations', name: 'رقم واتساب نابض', dur: 3, params: { number: '+223 74646158', line: 'اطلب الآن على واتساب', color: '' } }, a => {
    const { p, tl, S } = a; const c = a.ctr(`gap:${S(30)}px`);
    const t = a.$('div', '', p.line, `font-size:${S(76)}px;font-weight:900${p.color ? ';color:' + p.color : ''}`, c);
    const pill = a.$('div', '', `<span style="font-size:${S(70)}px">&#9742;</span> ${p.number}`, `direction:ltr;font-size:${S(100)}px;font-weight:900;background:${C.green};padding:${S(20)}px ${S(60)}px;border-radius:99px;box-shadow:0 0 ${S(60)}px rgba(8,135,68,.7)`, c);
    for (let i = 0; i < 3; i++) { const r = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${S(700)}px;height:${S(180)}px;margin:${-S(90)}px 0 0 ${-S(350)}px;border-radius:99px;border:${S(5)}px solid ${C.lime}`, a.R); tl.fromTo(r, { scale: 1, autoAlpha: .8 }, { scale: 1.9, autoAlpha: 0, duration: 1.2, ease: 'power2.out' }, .6 + i * .35); }
    tl.from(t, { yPercent: 120, autoAlpha: 0, duration: .5, ease: 'expo.out' }, 0).from(pill, { scale: .4, autoAlpha: 0, duration: .6, ease: 'back.out(2.4)' }, .25).to(pill, { scale: 1.05, duration: .5, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 1);
    a.cue('pop', .25, .6); a.cue('impact', .3, .5);
  });
})();
