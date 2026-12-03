/* Product motions: real product photo (assets/mini.png, 781x282), CSS-3D, deterministic. */
(function () {
  const M = window.MOTION, { register, C } = M;
  const IMG = a => a.asset('mini') === 'mini' ? 'assets/mini.png' : a.asset('mini'); const AR = 781 / 282;
  const glowFloor = (a, parent, w, y, col) => a.$('div', '', '', `position:absolute;left:50%;top:${y}px;width:${w}px;height:${w * .22}px;margin-left:${-w / 2}px;border-radius:50%;background:radial-gradient(closest-side,${col || 'rgba(38,208,255,.55)'},transparent);filter:blur(${a.S(8)}px)`, parent);
  const product = (a, wPx, css) => { const w = a.S(wPx); return a.$('img', 'prod', '', `position:absolute;width:${w}px;height:${w / AR}px;left:50%;top:50%;margin:${-w / AR / 2}px 0 0 ${-w / 2}px;filter:drop-shadow(0 ${a.S(30)}px ${a.S(40)}px rgba(0,0,0,.55));${css || ''}`, a.R); };
  const setSrc = (a, im) => { im.src = IMG(a); return im; };

  register({ id: 'prod.floatHero', cat: 'Camera Movement', name: 'ظهور سينمائي بطيء مع ضوء جانبي', dur: 3.4, params: { width: 900, light: C.cyan } }, a => {
    const { p, tl, S, W, H } = a; const im = setSrc(a, product(a, p.width)); glowFloor(a, a.R, S(800), H / 2 + S(p.width) / AR / 2 + S(10));
    const shine = a.$('img', '', '', `position:absolute;width:${S(p.width)}px;height:${S(p.width) / AR}px;left:50%;top:50%;margin:${-S(p.width) / AR / 2}px 0 0 ${-S(p.width) / 2}px;filter:brightness(2.6) saturate(0);mix-blend-mode:screen;opacity:.75`, a.R); shine.src = IMG(a);
    const cam = { scale: .8, y: S(40), rotationY: -22, rotationX: 8 }, cam2 = { scale: 1.08, y: 0, rotationY: 8, rotationX: 2, duration: 3.4, ease: 'power2.out' };
    tl.fromTo(im, cam, cam2, 0).fromTo(shine, cam, Object.assign({}, cam2), 0);
    tl.fromTo(shine, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 100%)', duration: 1.2, ease: 'power2.inOut' }, 1.0).set(shine, { clipPath: 'inset(0 100% 0 0)' }, 2.3);
    a.R.style.perspective = S(1400) + 'px'; a.cue('riser', 0, .3); a.cue('cinematic', 1.0, .5);
  });

  register({ id: 'prod.rotate3d', cat: '3D Product Rotation', name: 'دوران ثلاثي الأبعاد على حلقة ضوء', dur: 3.2, params: { width: 860, turns: 1 } }, a => {
    const { p, tl, S, H } = a; a.R.style.perspective = S(1500) + 'px';
    const ring = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${S(980)}px;height:${S(980)}px;margin:${-S(490)}px 0 0 ${-S(490)}px;border-radius:50%;border:${S(5)}px solid ${C.cyan};box-shadow:0 0 ${S(40)}px ${C.cyan},inset 0 0 ${S(40)}px ${C.cyan};transform:rotateX(76deg)`, a.R);
    const ring2 = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${S(760)}px;height:${S(760)}px;margin:${-S(380)}px 0 0 ${-S(380)}px;border-radius:50%;border:${S(2)}px dashed rgba(255,255,255,.6);transform:rotateX(76deg)`, a.R);
    const im = setSrc(a, product(a, p.width)); const front = im;
    const back = setSrc(a, product(a, p.width, 'transform:scaleX(-1);filter:brightness(.55) drop-shadow(0 20px 30px rgba(0,0,0,.5))')); back.style.backfaceVisibility = 'hidden';
    const grp = [im, back];
    tl.fromTo(ring, { scale: .2, autoAlpha: 0, rotation: 0 }, { scale: 1, autoAlpha: 1, rotation: 120, duration: 1.2, ease: 'expo.out' }, 0).to(ring, { rotation: 360, duration: p.dur || 3.2, ease: 'none' }, 1.2);
    tl.fromTo(ring2, { scale: 1.4, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 1, ease: 'expo.out' }, .1);
    tl.fromTo(im, { rotationY: -120 * p.turns, scale: .6, autoAlpha: 0 }, { rotationY: 240 * p.turns - 120 * p.turns + 360 * (p.turns - 1), scale: 1, autoAlpha: 1, duration: 2.8, ease: 'power3.out' }, 0);
    back.remove(); // simple single-face turntable: real photo only
    a.cue('whoosh', 0, .5); a.cue('click', 2.6, .5);
  });

  const slabs = (a, n, wPx) => { // cut the photo into n horizontal bands (all from the same real image)
    const w = a.S(wPx), h = w / AR, out = []; const holder = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${w}px;height:${h}px;margin:${-h / 2}px 0 0 ${-w / 2}px;transform-style:preserve-3d`, a.R);
    for (let i = 0; i < n; i++) { const s = a.$('div', '', '', `position:absolute;left:0;top:${h * i / n}px;width:${w}px;height:${h / n + 1}px;overflow:hidden;`, holder);
      a.$('img', '', '', `position:absolute;left:0;top:${-h * i / n}px;width:${w}px;height:${h}px;filter:drop-shadow(0 ${a.S(14)}px ${a.S(18)}px rgba(0,0,0,.5))`, s).src = IMG(a); out.push(s); }
    return { holder, parts: out, w, h };
  };

  register({ id: 'prod.explode', cat: 'Exploded View', name: 'منظر مفكّك (طبقات الصورة الحقيقية)', dur: 3.4, params: { width: 780, parts: 6, labels: 'الطبق|واي فاي', hold: 1.1 } }, a => {
    const { p, tl, S, W, H, rtl } = a; a.R.style.perspective = S(1600) + 'px'; const sl = slabs(a, +p.parts, p.width);
    tl.fromTo(sl.holder, { rotationX: 0, rotationY: 0 }, { rotationX: 38, rotationY: -26, duration: 1.2, ease: 'power3.inOut' }, 0);
    sl.parts.forEach((s, i) => { const k = i - (sl.parts.length - 1) / 2; tl.fromTo(s, { z: 0, y: 0 }, { z: k * S(95), y: k * S(70), duration: .9, ease: 'expo.out' }, .35 + i * .04); });
    const labs = p.labels.split('|').filter(Boolean); labs.forEach((t, i) => {
      const y = H / 2 + (i - (labs.length - 1) / 2) * S(300) - S(30); const el = a.$('div', '', '', `position:absolute;${rtl ? 'right' : 'left'}:${S(70)}px;top:${y}px;display:flex;align-items:center;gap:${S(16)}px;flex-direction:${rtl ? 'row-reverse' : 'row'}`, a.R);
      a.$('div', '', t, `font-size:${S(48)}px;font-weight:900;background:rgba(0,20,60,.7);border:1px solid ${C.cyan};padding:${S(4)}px ${S(22)}px;border-radius:${S(14)}px`, el); a.$('div', '', '', `width:${S(90)}px;height:${S(3)}px;background:${C.cyan};box-shadow:0 0 ${S(12)}px ${C.cyan}`, el);
      tl.from(el, { autoAlpha: 0, x: (rtl ? 1 : -1) * S(-60), duration: .45, ease: 'expo.out' }, .9 + i * .18); a.cue('click', .9 + i * .18, .45);
    });
    tl.to(sl.holder, { rotationY: -8, rotationX: 30, duration: p.hold + 1.4, ease: 'sine.inOut' }, 1.3);
    a.cue('whoosh', .3, .6); a.cue('impact', .35, .6);
    tl.to(sl.parts, { z: 0, y: 0, duration: .7, ease: 'power4.inOut', stagger: .03 }, 1.6 + p.hold).to(sl.holder, { rotationX: 0, rotationY: 0, duration: .8, ease: 'power3.inOut' }, 1.7 + p.hold);
    a.cue('whoosh', 1.65 + p.hold, .5); a.cue('impact', 2.45 + p.hold, .8);
  });

  register({ id: 'prod.assemble', cat: 'Product Assembly', name: 'تجميع القطع بضربة', dur: 2.6, params: { width: 820, parts: 7, gap: .11 } }, a => {
    const { p, tl, S, W, H } = a; const sl = slabs(a, +p.parts, p.width); const rn = a.rng;
    sl.parts.forEach((s, i) => { const ang = rn() * Math.PI * 2, d = S(900 + rn() * 500);
      tl.fromTo(s, { x: Math.cos(ang) * d, y: Math.sin(ang) * d, rotation: (rn() - .5) * 70, scale: 1.6, autoAlpha: 0 }, { x: 0, y: 0, rotation: 0, scale: 1, autoAlpha: 1, duration: .55, ease: 'expo.out' }, .1 + i * p.gap); a.cue('click', .1 + i * p.gap + .45, .45); });
    const flash = a.$('div', '', '', 'position:absolute;inset:0;background:#fff;opacity:0', a.R); const t0 = .1 + p.parts * p.gap + .45;
    tl.to(flash, { opacity: .85, duration: .04 }, t0).to(flash, { opacity: 0, duration: .35 }, t0 + .04).fromTo(sl.holder, { scale: 1 }, { scale: 1.06, duration: .5, ease: 'elastic.out(1,.4)' }, t0);
    const ring = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${S(260)}px;height:${S(260)}px;margin:${-S(130)}px;border-radius:50%;border:${S(8)}px solid ${C.cyan}`, a.R); tl.fromTo(ring, { scale: .3, autoAlpha: 1 }, { scale: 5, autoAlpha: 0, duration: .8, ease: 'expo.out' }, t0);
    a.R.style.perspective = S(1500) + 'px'; tl.to(sl.holder, { rotationY: -18, rotationX: 8, duration: 1.1, ease: 'sine.inOut', yoyo: true, repeat: 3 }, t0 + .35);
    a.cue('whoosh', 0, .5); a.cue('impact', t0, 1); a.cue('bass', t0, .8);
  });

  register({ id: 'prod.parallax', cat: 'Parallax', name: 'بارالاكس: خلفية ومنتج وضوء بسرعات مختلفة', dur: 3.2, params: { width: 880, dx: 90 } }, a => {
    const { p, tl, S, W, H } = a; const L = (css, d) => { const e = a.$('div', '', '', 'position:absolute;inset:-10%;' + css, a.R); tl.fromTo(e, { x: -d }, { x: d, duration: 3.2, ease: 'none' }, 0); return e; };
    L(`background:radial-gradient(circle at 30% 40%,rgba(21,89,199,.5),transparent 55%)`, S(p.dx) * .4);
    const dots = L('', S(p.dx) * .8); for (let i = 0; i < 40; i++) a.$('div', '', '', `position:absolute;left:${a.rng() * 100}%;top:${a.rng() * 100}%;width:${S(3 + a.rng() * 5)}px;height:${S(3 + a.rng() * 5)}px;border-radius:50%;background:#9fd8ff;opacity:${.3 + a.rng() * .6}`, dots);
    const im = setSrc(a, product(a, p.width)); tl.fromTo(im, { x: S(p.dx) * 1.4, scale: .96 }, { x: -S(p.dx) * 1.4, scale: 1.05, duration: 3.2, ease: 'none' }, 0);
    const fg = L('', S(p.dx) * 2.2); a.$('div', '', '', `position:absolute;left:10%;top:62%;width:${S(520)}px;height:${S(8)}px;background:linear-gradient(90deg,transparent,${C.cyan},transparent);box-shadow:0 0 ${S(20)}px ${C.cyan}`, fg);
    a.cue('riser', 0, .25);
  });

  register({ id: 'hook.teardown', cat: 'Hook Animations', name: 'هوك: تفكيك الجهاز', dur: 3, params: { width: 860, left: 'STARLINK MINI', right: 'Wi‑Fi', title: 'شاهد من الداخل' } }, a => {
    const { p, tl, S, W, H, rtl } = a; a.R.style.perspective = S(1500) + 'px'; const sl = slabs(a, 2, p.width);
    tl.fromTo(sl.holder, { scale: 2.2, rotationZ: -8 }, { scale: 1, rotationZ: 0, duration: .55, ease: 'expo.out' }, 0);
    const scan = a.$('div', '', '', `position:absolute;left:0;right:0;height:${S(6)}px;background:${C.lime};box-shadow:0 0 ${S(30)}px ${C.lime};top:${H / 2 - sl.h}px`, a.R); tl.fromTo(scan, { y: 0 }, { y: sl.h * 2, duration: .9, ease: 'power2.inOut' }, .55).to(scan, { autoAlpha: 0, duration: .1 }, 1.45);
    const core = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${sl.w * .8}px;height:${S(14)}px;margin:${-S(7)}px 0 0 ${-sl.w * .4}px;background:${C.cyan};box-shadow:0 0 ${S(60)}px ${C.cyan};border-radius:99px`, a.R); tl.fromTo(core, { scaleX: 0, autoAlpha: 0 }, { scaleX: 1, autoAlpha: 1, duration: .4, ease: 'expo.out' }, 1.5);
    tl.to(sl.parts[0], { y: -S(140), rotationX: 12, duration: .55, ease: 'expo.out' }, 1.5).to(sl.parts[1], { y: S(140), rotationX: -12, duration: .55, ease: 'expo.out' }, 1.5);
    [[p.left, -1], [p.right, 1]].forEach(([t, s], i) => { const e = a.$('div', '', t, `position:absolute;top:${H / 2 + s * S(250)}px;${s < 0 ? 'left' : 'right'}:${S(70)}px;font-size:${S(50)}px;font-weight:900;direction:ltr;padding:${S(6)}px ${S(24)}px;border-left:${S(8)}px solid ${C.cyan};background:rgba(0,20,60,.7)`, a.R); tl.from(e, { x: s * S(120), autoAlpha: 0, duration: .45, ease: 'expo.out' }, 1.8 + i * .15); });
    const tt = a.$('div', '', p.title, `position:absolute;left:0;right:0;top:${H > W * 1.3 ? Math.max(S(310), H * .12) : S(40)}px;text-align:center;font-size:${S(100)}px;font-weight:900`, a.R); tl.from(tt, { yPercent: 60, autoAlpha: 0, duration: .5, ease: 'expo.out' }, .2);
    a.cue('impact', 0, .8); a.cue('beep', .55, .4); a.cue('whoosh', 1.45, .6); a.cue('click', 1.8, .5); a.cue('click', 1.95, .5);
  });
})();
