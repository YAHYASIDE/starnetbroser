/* Numbers, prices, counters, charts. Numbers are always LTR digits. */
(function () {
  const M = window.MOTION, { register, C } = M;
  const bdi = (v, css) => `<bdi dir="ltr" style="unicode-bidi:isolate;${css || ''}">${v}</bdi>`;

  register({ id: 'num.counter', cat: 'Number Counters', name: 'عدّاد صاعد', dur: 2.4, params: { to: 13500, from: 0, size: 300, color: C.gold, label: '', count: 1.3, suffix: '' } }, a => {
    const { p, tl, S } = a; const c = a.ctr(); const n = a.$('div', '', '', `font-weight:900;font-size:${S(p.size)}px;line-height:1;color:${p.color};text-shadow:0 0 ${S(40)}px ${p.color}66;font-variant-numeric:tabular-nums`, c);
    const o = { v: p.from }; const set = () => { n.innerHTML = bdi(Math.round(o.v) + p.suffix); }; set();
    tl.to(o, { v: p.to, duration: p.count, ease: 'expo.out', onUpdate: set }, .1).fromTo(n, { scale: 1.18 }, { scale: 1, duration: .5, ease: 'elastic.out(1,.5)' }, .1 + p.count - .1);
    if (p.label) { const l = a.$('div', '', p.label, `font-size:${S(54)}px;font-weight:800;color:#fff;margin-top:${S(20)}px`, c); tl.from(l, { yPercent: 100, duration: .5, ease: 'expo.out' }, .1 + p.count); }
    a.cue('riser', 0, .35); a.cue('impact', .1 + p.count - .05, .8);
  });

  register({ id: 'num.rolling', cat: 'Rolling Numbers', name: 'أرقام دوّارة (عدّاد ميكانيكي)', dur: 2.6, params: { value: '8000', size: 280, color: C.gold, spins: 2 } }, a => {
    const { p, tl, S } = a; const c = a.ctr(); const row = a.$('div', '', '', 'display:flex;direction:ltr;gap:.04em;font-weight:900;line-height:1', c); row.style.fontSize = S(p.size) + 'px'; row.style.color = p.color;
    String(p.value).split('').forEach((d, i) => {
      const win = a.$('div', '', '', 'height:1em;overflow:hidden;width:.62em;text-align:center;border-radius:.08em;background:rgba(255,255,255,.06)', row);
      const col = a.$('div', '', '', 'display:flex;flex-direction:column', win); const total = p.spins * 10 + (+d);
      for (let k = 0; k <= total; k++) a.$('div', '', k % 10, 'height:1em;line-height:1em', col);
      tl.fromTo(col, { y: 0 }, { y: -total * a.S(p.size), duration: 1.3 + i * .18, ease: 'power4.out' }, .1);
      a.cue('click', .1 + 1.3 + i * .18 - .25, .45);
    });
    a.cue('impact', 1.7, .6);
  });

  register({ id: 'price.stamp', cat: 'Price Reveal', name: 'ختم السعر', dur: 2.6, params: { value: '8000', badge: 'CF', size: 340, color: C.gold, tag: 'عرض محدود', tagColor: C.red } }, a => {
    const { p, tl, S } = a; const c = a.ctr();
    const tag = a.$('div', '', p.tag, `font-size:${S(56)}px;font-weight:900;background:${p.tagColor};padding:${S(6)}px ${S(34)}px;border-radius:99px;margin-bottom:${S(34)}px;transform:rotate(-3deg)`, c);
    const row = a.$('div', '', '', `display:flex;align-items:center;gap:${S(26)}px;direction:ltr`, c);
    const n = a.$('div', '', p.value, `font-weight:900;font-size:${S(p.size)}px;line-height:1;color:${p.color};text-shadow:0 ${S(10)}px 0 #8a6a00,0 0 ${S(60)}px rgba(255,213,74,.45)`, row);
    const b = p.badge ? a.$('div', '', p.badge, `font-size:${S(90)}px;font-weight:900;background:${C.green};padding:${S(6)}px ${S(26)}px;border-radius:${S(22)}px;box-shadow:0 0 ${S(40)}px rgba(8,135,68,.7)`, row) : null;
    const ring = a.$('div', '', '', `position:absolute;left:50%;top:50%;width:${S(300)}px;height:${S(300)}px;margin:${S(-150)}px 0 0 ${S(-150)}px;border-radius:50%;border:${S(10)}px solid ${p.color}`, a.R);
    tl.from(tag, { scale: 0, rotation: -25, duration: .45, ease: 'back.out(2.5)' }, .05)
      .from(n, { scale: 3.2, rotation: -9, autoAlpha: 0, duration: .32, ease: 'power4.in' }, .35).to(n, { rotation: -2, duration: .5, ease: 'elastic.out(1,.4)' }, .67);
    if (b) tl.from(b, { x: S(-80), autoAlpha: 0, duration: .4, ease: 'back.out(3)' }, .75);
    tl.fromTo(ring, { scale: .2, autoAlpha: .9 }, { scale: 6, autoAlpha: 0, duration: .8, ease: 'expo.out' }, .66);
    a.cue('riser', 0, .3); a.cue('impact', .66, 1); a.cue('bass', .66, .8);
  });

  register({ id: 'chart.bars', cat: 'Animated Charts', name: 'أعمدة متحركة (بيانات حقيقية فقط)', dur: 2.6, params: { data: '', max: 100, color: C.cyan, unit: '' } }, a => {
    const { p, tl, S } = a; const rows = p.data.split('|').filter(Boolean).map(s => s.split(':')); if (!rows.length) { a.$('div', '', 'أضف بيانات حقيقية', `position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:${S(50)}px;color:#888`, a.R); return; }
    const wrap = a.ctr(`gap:${S(26)}px;padding:0 ${S(80)}px`);
    rows.forEach(([k, v], i) => {
      const r = a.$('div', '', '', `display:flex;align-items:center;gap:${S(20)}px;width:100%`, wrap); a.$('div', '', k, `font-size:${S(44)}px;font-weight:800;width:${S(230)}px`, r);
      const tr = a.$('div', '', '', `flex:1;height:${S(54)}px;background:rgba(255,255,255,.08);border-radius:99px;overflow:hidden;direction:ltr`, r); const bar = a.$('div', '', '', `height:100%;width:${Math.min(100, 100 * v / p.max)}%;background:linear-gradient(90deg,${p.color},${C.lime});border-radius:99px;transform-origin:0 50%`, tr);
      const val = a.$('div', '', bdi(v + p.unit), `font-size:${S(46)}px;font-weight:900;width:${S(150)}px`, r);
      tl.from(bar, { scaleX: 0, duration: .9, ease: 'power4.out' }, .15 + i * .15).from(val, { autoAlpha: 0, x: S(20), duration: .3 }, .6 + i * .15); a.cue('pop', .2 + i * .15, .5);
    });
  });
})();
