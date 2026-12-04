/* Hook library: each hook is moving from frame 0 (never static text). hook.teardown lives in product.js. */
(function () {
  const M = window.MOTION, { register, C } = M;
  const bdi = v => `<bdi dir="ltr" style="unicode-bidi:isolate">${v}</bdi>`;

  register({ id: 'hook.question', cat: 'Hook Animations', name: 'هوك: سؤال مثير', dur: 2.4, params: { text: 'هل تحتاج إنترنت الآن', size: 150, accent: 'الآن' } }, a => {
    const { p, tl, S } = a; const c = a.ctr(`padding:0 ${S(50)}px`); const row = a.$('div', '', '', `display:flex;flex-wrap:wrap;justify-content:center;gap:${S(6)}px ${S(24)}px;font-weight:900;font-size:${S(p.size)}px;line-height:1.25`, c);
    const ws = a.words(row, p.text); ws.forEach(w => { if (w.inner.textContent === p.accent) w.inner.style.color = C.gold; });
    tl.fromTo(ws.map(w => w.inner), { scale: 2.6, autoAlpha: 0, yPercent: 30 }, { scale: 1, autoAlpha: 1, yPercent: 0, duration: .3, ease: 'power4.out', stagger: .2 }, 0);
    const q = a.$('div', '', '؟', `font-size:${S(520)}px;font-weight:900;color:${C.cyan};opacity:.18;position:absolute;line-height:1`, a.R); tl.fromTo(q, { scale: .4, rotation: -20 }, { scale: 1.2, rotation: 8, duration: 2.4, ease: 'none' }, 0);
    ws.forEach((w, i) => a.cue('impact', i * .2, .55 - i * .05));
  });
  register({ id: 'hook.price', cat: 'Hook Animations', name: 'هوك: كشف السعر', dur: 2.6, params: { value: '', badge: '', tag: '' } }, a => {
    const { p, tl, S, W, H } = a; const bars = []; for (let i = 0; i < 5; i++) bars.push(a.$('div', '', '', `position:absolute;top:0;bottom:0;width:${W / 5 + 1}px;left:${i * W / 5}px;background:${i % 2 ? C.navy : C.blue}`, a.R));
    tl.to(bars, { yPercent: -101, duration: .45, ease: 'power4.in', stagger: .06 }, .05);
    const c = a.ctr(); const row = a.$('div', '', '', `display:flex;align-items:center;gap:${S(24)}px;direction:ltr`, c);
    const n = a.$('div', '', '0', `white-space:nowrap;font-size:${S(255)}px;font-weight:900;line-height:1;color:${C.gold};text-shadow:0 0 ${S(70)}px rgba(255,213,74,.5)`, row); const b = a.$('div', '', p.badge, `font-size:${S(96)}px;font-weight:900;background:${C.green};padding:${S(6)}px ${S(28)}px;border-radius:${S(22)}px`, row);
    const tag = a.$('div', '', p.tag, `margin-top:${S(40)}px;font-size:${S(60)}px;font-weight:900;background:${C.red};padding:${S(6)}px ${S(34)}px;border-radius:99px`, c);
    const o = { v: 0 }; tl.set([row, tag], { autoAlpha: 0 }, 0).set(row, { autoAlpha: 1 }, .4).to(o, { v: +p.value, duration: .9, ease: 'power3.out', onUpdate() { n.textContent = String(Math.round(o.v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); } }, .45)
      .fromTo(b, { scale: 0 }, { scale: 1, duration: .4, ease: 'back.out(3)' }, 1.2).fromTo(tag, { autoAlpha: 1, scale: 2, rotation: -10 }, { scale: 1, rotation: -3, duration: .35, ease: 'power4.out' }, 1.45);
    a.cue('whoosh', 0, .7); a.cue('riser', .3, .4); a.cue('impact', 1.3, 1); a.cue('bass', 1.3, .8);
  });
  register({ id: 'hook.problemSolution', cat: 'Hook Animations', name: 'هوك: مشكلة ثم حل', dur: 2.8, params: { problem: 'لا إنترنت؟', solution: 'نحن نشحن لك' } }, a => {
    const { p, tl, S, W, H } = a; const bg = a.$('div', '', '', `position:absolute;inset:0;background:#2a0710`, a.R); const c1 = a.ctr();
    const pr = a.$('div', '', p.problem, `font-size:${S(190)}px;font-weight:900;color:${C.red};line-height:1.2;position:relative;white-space:nowrap`, c1); const strike = a.$('div', '', '', `position:absolute;left:-4%;right:-4%;top:52%;height:${S(14)}px;background:#fff;transform-origin:${a.rtl ? '100%' : '0'} 50%`, pr);
    const sol = a.$('div', '', '', `position:absolute;inset:0;background:${C.green};clip-path:circle(0% at 50% 50%);display:flex;align-items:center;justify-content:center`, a.R); const st = a.$('div', '', p.solution, `font-size:${S(160)}px;font-weight:900;text-align:center;line-height:1.25;padding:0 ${S(40)}px`, sol);
    tl.from(pr, { x: S(-14), duration: .06, repeat: 5, yoyo: true, ease: 'none' }, 0).fromTo(pr, { scale: 1.4, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: .3, ease: 'power4.out' }, 0);
    tl.fromTo(strike, { scaleX: 0 }, { scaleX: 1, duration: .25, ease: 'power4.out' }, 1.0).to(sol, { clipPath: 'circle(150% at 50% 50%)', duration: .6, ease: 'power3.inOut' }, 1.4).from(st, { scale: .6, yPercent: 30, duration: .6, ease: 'back.out(2.4)' }, 1.7);
    a.cue('beep', 0, .5); a.cue('impact', 1.0, .6); a.cue('whoosh', 1.4, .7); a.cue('impact', 1.8, .8);
  });
  register({ id: 'hook.explosion', cat: 'Hook Animations', name: 'هوك: انفجار بصري', dur: 2.4, params: { text: 'جاهز', size: 300 } }, a => {
    const { p, tl, S, W, H } = a; const c = a.ctr(); const fl = a.$('div', '', '', 'position:absolute;inset:0;background:#fff;opacity:0', a.R);
    for (let i = 0; i < 3; i++) { const r = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${S(300)}px;height:${S(300)}px;margin:${-S(150)}px;border-radius:50%;border:${S(14 - i * 3)}px solid ${[C.gold, C.cyan, '#fff'][i]}`, a.R); tl.fromTo(r, { scale: .1, autoAlpha: 1 }, { scale: 6 + i, autoAlpha: 0, duration: .9 + i * .15, ease: 'expo.out' }, .45 + i * .06); }
    for (let i = 0; i < 40; i++) { const ang = a.rng() * 6.283, d = S(300 + a.rng() * 800), s = S(8 + a.rng() * 18); const e = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${s}px;height:${s}px;margin:${-s / 2}px;background:${[C.gold, '#fff', C.cyan][i % 3]};border-radius:${i % 2 ? '50%' : '3px'}`, a.R); tl.fromTo(e, { x: 0, y: 0, rotation: 0 }, { x: Math.cos(ang) * d, y: Math.sin(ang) * d, rotation: a.rng() * 720, autoAlpha: 0, duration: 1 + a.rng() * .6, ease: 'expo.out' }, .45); }
    const t = a.$('div', '', p.text, `font-size:${S(p.size)}px;font-weight:900;color:#fff;text-shadow:0 0 ${S(60)}px ${C.gold}`, c);
    tl.fromTo(t, { scale: .2, rotation: -12, autoAlpha: .3 }, { scale: .85, rotation: -4, autoAlpha: .7, duration: .45, ease: 'power4.in' }, 0).to(t, { scale: 1, rotation: 0, autoAlpha: 1, duration: .5, ease: 'elastic.out(1,.45)' }, .45).to(fl, { opacity: .9, duration: .04 }, .43).to(fl, { opacity: 0, duration: .3 }, .47);
    for (let i = 0; i < 18; i++) { const ang = a.rng() * 6.283, r0 = S(900 + a.rng() * 300), e = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${S(260)}px;height:${S(5)}px;margin:0;transform-origin:0 50%;background:linear-gradient(90deg,transparent,${i % 2 ? C.gold : C.cyan});border-radius:99px`, a.R); tl.fromTo(e, { x: Math.cos(ang) * r0, y: Math.sin(ang) * r0, rotation: ang * 57.3 + 180, autoAlpha: 1 }, { x: Math.cos(ang) * S(90), y: Math.sin(ang) * S(90), autoAlpha: 0, duration: .4, ease: 'power3.in' }, .02 + a.rng() * .1); }
    const core = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${S(80)}px;height:${S(80)}px;margin:${-S(40)}px;border-radius:50%;background:#fff;box-shadow:0 0 ${S(120)}px ${S(60)}px ${C.gold}`, a.R); tl.fromTo(core, { scale: 0 }, { scale: 1.4, duration: .4, ease: 'power4.in' }, 0).to(core, { scale: 0, duration: .1 }, .45);
    a.cue('riser', 0, .6); a.cue('cinematic', .45, 1); a.cue('bass', .45, 1);
  });
  register({ id: 'hook.fastCamera', cat: 'Hook Animations', name: 'هوك: حركة كاميرا سريعة', dur: 2.2, params: { text: 'انطلق', sub: 'اتصال سريع', size: 250 } }, a => {
    const { p, tl, S, W, H } = a; const world = a.$('div', '', '', 'position:absolute;inset:0;transform-style:preserve-3d', a.R); a.R.style.perspective = S(900) + 'px';
    for (let i = 0; i < 26; i++) a.$('div', '', '', `position:absolute;left:${a.rng() * 100}%;top:${a.rng() * 100}%;width:${S(6)}px;height:${S(80 + a.rng() * 160)}px;background:linear-gradient(${C.cyan},transparent);transform:translateZ(${-a.rng() * 1500}px)`, world);
    tl.fromTo(world, { z: -S(300) }, { z: S(1300), duration: .9, ease: 'power3.in' }, 0).to(world, { autoAlpha: 0, duration: .01 }, .95);
    const c = a.ctr(); const t = a.$('div', '', p.text, `font-size:${S(p.size)}px;font-weight:900;line-height:1;filter:blur(${S(40)}px)`, c); const s = a.$('div', '', p.sub, `font-size:${S(80)}px;font-weight:800;color:${C.gold};margin-top:${S(10)}px`, c);
    tl.set([t, s], { autoAlpha: 0 }, 0).set(t, { autoAlpha: 1 }, .8).fromTo(t, { scale: 2.2, filter: `blur(${S(40)}px)` }, { scale: 1, filter: 'blur(0px)', duration: .35, ease: 'expo.out' }, .8).fromTo(s, { autoAlpha: 1, yPercent: 100 }, { yPercent: 0, duration: .4, ease: 'expo.out' }, 1.1);
    // 003-R01 rework: streaks get a real speed gradient, the landing gets a flash + shockwave ring + short shake, subtitle gets an underline bar, and the text keeps breathing to the end (no dead tail)
    const fl = a.$('div', '', '', 'position:absolute;inset:0;background:#fff;opacity:0;z-index:30', a.R); tl.fromTo(fl, { opacity: .85 }, { opacity: 0, duration: .28, ease: 'power2.out', immediateRender: false }, .82);
    const ring = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${S(300)}px;height:${S(300)}px;margin:${-S(150)}px 0 0 ${-S(150)}px;border-radius:50%;border:${S(10)}px solid ${C.gold};opacity:0`, a.R); tl.fromTo(ring, { scale: .2, opacity: .9 }, { scale: 7, opacity: 0, duration: .7, ease: 'power3.out', immediateRender: false }, .82);
    const bar = a.$('div', '', '', `width:${S(420)}px;height:${S(10)}px;background:${C.gold};border-radius:99px;margin-top:${S(24)}px`, c); tl.set(bar, { autoAlpha: 0 }, 0).fromTo(bar, { autoAlpha: 1, scaleX: 0 }, { scaleX: 1, duration: .5, ease: 'expo.out' }, 1.2);
    for (let k = 0; k < 6; k++) tl.set(c, { x: (a.rng() - .5) * S(34) * (1 - k / 6), y: (a.rng() - .5) * S(26) * (1 - k / 6) }, .85 + k * .035); tl.set(c, { x: 0, y: 0 }, 1.07);
    tl.to(c, { scale: 1.05, duration: Math.max(.2, a.dur - 1.3), ease: 'sine.inOut' }, 1.25);
    a.cue('riser', 0, .6); a.cue('whoosh', .1, .8); a.cue('impact', .85, .9);
  });
  register({ id: 'hook.compare', cat: 'Hook Animations', name: 'هوك: مقارنة', dur: 2.8, params: { a: 'قبل', b: 'بعد', va: '', vb: '', ca: '#ff5a67', cb: C.lime } }, a => {
    const { p, tl, S, W, H, rtl } = a; const mk = (t, v, col, bg, side) => { const h = a.$('div', '', '', `position:absolute;top:0;bottom:0;${side}:0;width:50%;background:${bg};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${S(10)}px`, a.R); a.$('div', '', t, `font-size:${S(120)}px;font-weight:900;color:${col}`, h); if (v) a.$('div', '', bdi(v), `font-size:${S(110)}px;font-weight:900`, h); return h; };
    const A = mk(p.a, p.va, p.ca, '#2a0710', 'left'), B = mk(p.b, p.vb, p.cb, '#032a18', 'right');
    tl.from(A, { xPercent: -100, duration: .5, ease: 'expo.out' }, 0).from(B, { xPercent: 100, duration: .5, ease: 'expo.out' }, .15);
    const vs = a.$('div', '', 'VS', `position:absolute;left:50%;top:50%;margin:${-S(90)}px 0 0 ${-S(90)}px;width:${S(180)}px;height:${S(180)}px;border-radius:50%;background:#fff;color:${C.navy};display:flex;align-items:center;justify-content:center;font-size:${S(80)}px;font-weight:900;box-shadow:0 0 ${S(60)}px #fff`, a.R);
    tl.from(vs, { scale: 0, rotation: -180, duration: .55, ease: 'back.out(3)' }, .6).to(vs, { scale: 1.12, duration: .4, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 1.2); a.cue('whoosh', 0, .6); a.cue('impact', .6, .9);
  });
  register({ id: 'hook.mystery', cat: 'Hook Animations', name: 'هوك: كشف غامض تدريجي', dur: 3, params: { title: 'ما هذا', reveal: 'STARLINK MINI' } }, a => {
    const { p, tl, S, W, H } = a; a.R.style.background = '#000'; const im = a.$('img', '', '', `position:absolute;width:${S(900)}px;left:50%;top:50%;margin:${-S(900) / 2.77 / 2}px 0 0 ${-S(450)}px;filter:brightness(0) contrast(2)`, a.R); im.src = a.asset('mini') === 'mini' ? 'assets/mini.png' : a.asset('mini');
    const spot = a.$('div', '', '', `position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,transparent 0,transparent var(--r,0px),rgba(0,0,0,.96) calc(var(--r,0px) + ${S(60)}px))`, a.R); const o = { r: 0 };
    const t = a.$('div', '', p.title, `position:absolute;left:0;right:0;top:${H * .22}px;text-align:center;font-size:${S(150)}px;font-weight:900;letter-spacing:${S(10)}px`, a.R); const q = a.$('div', '', p.reveal, `position:absolute;left:0;right:0;top:${H * .7}px;text-align:center;font-size:${S(90)}px;font-weight:900;direction:ltr;color:${C.cyan}`, a.R);
    tl.set(im, { filter: 'brightness(0) contrast(2)' }, 0).to(o, { r: S(150), duration: 1.4, ease: 'power1.in', onUpdate() { spot.style.setProperty('--r', o.r + 'px'); } }, .1).to(o, { r: S(1400), duration: .45, ease: 'power4.in', onUpdate() { spot.style.setProperty('--r', o.r + 'px'); } }, 1.5)
      .to(im, { filter: 'brightness(1) contrast(1)', duration: .45, ease: 'power3.in' }, 1.5).from(t, { yPercent: -50, autoAlpha: 0, duration: .6, ease: 'expo.out' }, 0).set(t, { autoAlpha: 0 }, 1.5).from(q, { autoAlpha: 0, scale: 1.6, duration: .4, ease: 'expo.out' }, 1.95);
    // 003-R01 rework: the dark half is no longer empty - a sweeping light beam and a faint question glyph live there, and after the reveal the product keeps floating
    const beam = a.$('div', '', '', `position:absolute;left:50%;top:-10%;width:${S(520)}px;height:${H * 1.2}px;margin-left:${-S(260)}px;transform-origin:50% 0;background:linear-gradient(180deg,rgba(150,210,255,.28),transparent 85%);clip-path:polygon(42% 0,58% 0,100% 100%,0 100%);opacity:0`, a.R); tl.fromTo(beam, { rotation: -32, opacity: .9 }, { rotation: 32, opacity: .9, duration: 1.4, ease: 'sine.inOut', immediateRender: false }, 0).to(beam, { opacity: 0, duration: .3 }, 1.4);
    const qm = a.$('div', '', '?', `position:absolute;left:0;right:0;top:${H * .38}px;text-align:center;font-size:${S(700)}px;font-weight:900;color:#fff;opacity:0;line-height:1`, a.R); tl.fromTo(qm, { opacity: 0, scale: .9 }, { opacity: .1, scale: 1.05, duration: 1.3, ease: 'sine.inOut', immediateRender: false }, .1).to(qm, { opacity: 0, duration: .2 }, 1.45);
    tl.to(im, { y: -S(18), scale: 1.05, duration: Math.max(.3, a.dur - 2), ease: 'sine.inOut' }, 1.98);
    a.cue('riser', 0, .6); a.cue('beep', .5, .35); a.cue('beep', 1.0, .4); a.cue('cinematic', 1.55, 1);
  });
  register({ id: 'hook.alert', cat: 'Hook Animations', name: 'هوك: تحذير وتنبيه', dur: 2.2, params: { text: 'انتبه', sub: 'قبل انتهاء الاشتراك' } }, a => {
    const { p, tl, S, W, H } = a; const bg = a.$('div', '', '', `position:absolute;inset:0;background:repeating-linear-gradient(45deg,#ffcc00 0 ${S(60)}px,#111 ${S(60)}px ${S(120)}px)`, a.R); tl.fromTo(bg, { backgroundPositionX: 0 }, { backgroundPositionX: S(240), duration: 2.2, ease: 'none' }, 0);
    const c = a.ctr(); const card = a.$('div', '', '', `background:#b00018;padding:${S(50)}px ${S(70)}px;border-radius:${S(30)}px;box-shadow:0 0 ${S(80)}px rgba(255,0,40,.7);text-align:center;border:${S(8)}px solid #fff`, c);
    const ic = a.$('div', '', '&#9888;', `font-size:${S(220)}px;line-height:1`, card), t = a.$('div', '', p.text, `font-size:${S(190)}px;font-weight:900;line-height:1.1`, card), s = a.$('div', '', p.sub, `font-size:${S(64)}px;font-weight:800;color:#ffe2e5`, card);
    tl.from(card, { scale: 0, rotation: 12, duration: .45, ease: 'back.out(2.6)' }, 0).fromTo(card, { boxShadow: `0 0 ${S(30)}px rgba(255,0,40,.4)` }, { boxShadow: `0 0 ${S(130)}px rgba(255,0,40,1)`, duration: .25, yoyo: true, repeat: 7, ease: 'sine.inOut' }, .3).from(card, { x: S(-18), duration: .05, repeat: 7, yoyo: true, ease: 'none' }, .45);
    for (let i = 0; i < 4; i++) a.cue('beep', i * .5, .6); a.cue('impact', 0, .8);
  });
  register({ id: 'hook.bigNumber', cat: 'Hook Animations', name: 'هوك: رقم ضخم متحرك', dur: 2.4, params: { value: 24, suffix: 'h', caption: 'متوفرون', size: 520, color: '', glow: 1 } }, a => {
    const { p, tl, S } = a; const c = a.ctr(); const n = a.$('div', '', '', `font-size:${S(p.size)}px;font-weight:900;line-height:.95;color:${p.color || '#fff'};direction:ltr;${p.color ? '' : `-webkit-text-stroke:${S(3)}px ${C.cyan};`}${+p.glow ? `text-shadow:0 0 ${S(90)}px ${C.cyan}` : ''}`, c); const cap = a.$('div', '', p.caption, `font-size:${S(110)}px;font-weight:900;color:${C.gold};margin-top:${S(10)}px`, c);
    const o = { v: 0 }; const set = () => { n.textContent = Math.round(o.v) + p.suffix; }; set(); tl.to(o, { v: +p.value, duration: .9, ease: 'power4.out', onUpdate: set }, 0).fromTo(n, { scale: 2.2 }, { scale: 1, duration: .9, ease: 'expo.out' }, 0).from(cap, { yPercent: 130, duration: .5, ease: 'expo.out' }, .8).from(n, { x: S(-16), duration: .05, repeat: 7, yoyo: true, ease: 'none' }, .85);
    a.cue('riser', 0, .5); a.cue('impact', .85, 1); a.cue('bass', .85, .8);
  });
})();
