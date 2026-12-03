/* SVG morph, motion path, magnetic, speed ramp (GSAP MorphSVG + MotionPath plugins, bundled free in gsap 3.15.1). */
(function () {
  const M = window.MOTION, { register, C } = M; gsap.registerPlugin(window.MorphSVGPlugin, window.MotionPathPlugin, window.DrawSVGPlugin);

  register({ id: 'svg.morph', cat: 'SVG Morphing', name: 'تحوّل أشكال SVG', dur: 2.8, params: { label: 'STAR NET', color: C.cyan } }, a => {
    const { p, tl, S } = a; const c = a.ctr();
    const sv = a.$('div', '', `<svg viewBox="0 0 200 200" width="${S(620)}" height="${S(620)}"><path id="m" d="M100 20 A80 80 0 1 1 99.9 20Z" fill="none" stroke="${p.color}" stroke-width="5" stroke-linejoin="round" style="filter:drop-shadow(0 0 10px ${p.color})"/>
      <path id="s1" d="M100 10 L124 72 L190 76 L139 118 L156 184 L100 148 L44 184 L61 118 L10 76 L76 72Z" fill="none" stroke="none"/>
      <path id="s2" d="M30 30 H170 V170 H30Z" fill="none" stroke="none"/><path id="s3" d="M20 130 Q100 -10 180 130 M52 150 Q100 80 148 150 M80 168 Q100 150 120 168" fill="none" stroke="none"/></svg>`, '', c);
    const m = sv.querySelector('#m'); tl.from(m, { drawSVG: 0, duration: 0 }, 0);
    tl.to(m, { morphSVG: '#s2', duration: .7, ease: 'power3.inOut' }, .5).to(m, { morphSVG: '#s1', duration: .7, ease: 'power3.inOut', stroke: C.gold }, 1.3).to(m, { morphSVG: '#s3', duration: .7, ease: 'power3.inOut', stroke: C.lime }, 2.1);
    const t = a.$('div', '', p.label, `font-size:${S(90)}px;font-weight:900;letter-spacing:${S(6)}px;margin-top:${S(10)}px`, c); tl.from(t, { yPercent: 120, autoAlpha: 0, duration: .5, ease: 'expo.out' }, .1);
    [.5, 1.3, 2.1].forEach(x => a.cue('pop', x + .55, .5)); a.cue('whoosh', 0, .4);
  });

  register({ id: 'path.orbit', cat: 'Motion Path', name: 'مسار منحنٍ بأثر ضوئي', dur: 2.6, params: { color: C.gold, label: '' } }, a => {
    const { p, tl, S, W, H } = a;
    const sv = a.$('div', '', `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="position:absolute;inset:0"><path id="pth" d="M ${-100} ${H * .72} C ${W * .25} ${H * .15}, ${W * .6} ${H * .95}, ${W + 100} ${H * .28}" fill="none" stroke="${p.color}" stroke-opacity=".25" stroke-width="3" stroke-dasharray="14 12"/></svg>`, 'position:absolute;inset:0', a.R);
    const dot = a.$('div', '', '', `position:absolute;left:0;top:0;width:${S(46)}px;height:${S(46)}px;margin:${-S(23)}px;border-radius:50%;background:#fff;box-shadow:0 0 ${S(40)}px ${S(14)}px ${p.color}`, a.R);
    tl.to(dot, { motionPath: { path: sv.querySelector('#pth'), autoRotate: false }, duration: 1.8, ease: 'power2.inOut' }, .2);
    for (let i = 1; i <= 7; i++) { const g = a.$('div', '', '', `position:absolute;left:0;top:0;width:${S(46 - i * 5)}px;height:${S(46 - i * 5)}px;margin:${-S(23 - i * 2.5)}px;border-radius:50%;background:${p.color};opacity:${.55 - i * .07}`, a.R); tl.to(g, { motionPath: { path: sv.querySelector('#pth') }, duration: 1.8, ease: 'power2.inOut' }, .2 + i * .035); }
    if (p.label) { const t = a.$('div', '', p.label, `position:absolute;left:0;right:0;top:${H * .5}px;text-align:center;font-size:${S(110)}px;font-weight:900`, a.R); tl.from(t, { scale: .5, autoAlpha: 0, duration: .5, ease: 'back.out(2.5)' }, 1.5); }
    a.cue('whoosh', .2, .6); a.cue('pop', 1.9, .5);
  });

  register({ id: 'mag.attract', cat: 'Magnetic', name: 'جسيمات تنجذب لتشكّل حلقة', dur: 2.6, params: { n: 48, color: C.cyan, label: '' } }, a => {
    const { p, tl, S, W, H } = a; const c = a.ctr(); const R0 = S(260);
    for (let i = 0; i < p.n; i++) { const th = i / p.n * 6.283, sx = (a.rng() - .5) * W * 1.4, sy = (a.rng() - .5) * H * 1.2, sz = S(10 + a.rng() * 10);
      const d = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${sz}px;height:${sz}px;margin:${-sz / 2}px;border-radius:50%;background:${i % 3 ? p.color : '#fff'};box-shadow:0 0 ${S(16)}px ${p.color}`, a.R);
      tl.fromTo(d, { x: sx, y: sy, autoAlpha: .2 }, { x: Math.cos(th) * R0, y: Math.sin(th) * R0, autoAlpha: 1, duration: 1.1, ease: 'elastic.out(1,.55)' }, .1 + a.rng() * .5); }
    tl.to(a.R.querySelectorAll('div'), { rotation: 0 }, 0);
    if (p.label) { const t = a.$('div', '', p.label, `font-size:${S(120)}px;font-weight:900;text-align:center`, c); tl.from(t, { scale: .3, autoAlpha: 0, duration: .6, ease: 'back.out(3)' }, 1.5); }
    a.cue('riser', 0, .4); a.cue('impact', 1.4, .6);
  });

  register({ id: 'cam.speedRamp', cat: 'Speed Ramp', name: 'تسارع ثم تباطؤ (Speed Ramp) مع ضبابية حركة', dur: 2.4, params: { width: 860 } }, a => {
    const { p, tl, S, W } = a; const im = a.$('img', '', '', `position:absolute;width:${S(p.width)}px;left:50%;top:50%;margin:${-S(p.width) / 2.77 / 2}px 0 0 ${-S(p.width) / 2}px;filter:drop-shadow(0 ${S(30)}px ${S(40)}px rgba(0,0,0,.5))`, a.R); im.src = a.asset('mini') === 'mini' ? 'assets/mini.png' : a.asset('mini');
    const o = { b: 0 }; tl.fromTo(im, { x: -W * 1.2, scale: 1.4 }, { x: 0, scale: 1, duration: 1.5, ease: 'expo.out' }, 0);
    tl.fromTo(o, { b: S(46) }, { b: 0, duration: 1.5, ease: 'expo.out', onUpdate() { im.style.filter = `blur(${o.b}px) drop-shadow(0 ${S(30)}px ${S(40)}px rgba(0,0,0,.5))`; } }, 0);
    tl.to(im, { scale: 1.04, x: S(18), duration: 1.4, ease: 'sine.inOut' }, 1.5);
    const f = a.$('div', '', '', `position:absolute;left:0;right:0;top:50%;height:${S(5)}px;background:linear-gradient(90deg,transparent,#fff,transparent);opacity:0`, a.R); tl.fromTo(f, { opacity: 1, scaleX: 0 }, { opacity: 0, scaleX: 1.4, duration: .6, ease: 'power3.out' }, .05);
    a.cue('whoosh', 0, .8); a.cue('impact', .7, .6);
  });
})();
