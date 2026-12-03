/* Text motions. Arabic-safe: words / lines / clip-path only. */
(function () {
  const M = window.MOTION, { register, C } = M;
  const box = (a, css) => a.$('div', '', '', `display:flex;flex-wrap:wrap;justify-content:center;gap:${a.S(8)}px ${a.S(24)}px;font-weight:900;line-height:1.28;${css || ''}`, a.ctr('padding:0 ' + a.S(60) + 'px'));
  const accentize = (ws, p) => { const acc = (p.accent || '').split('|').filter(Boolean); ws.forEach(w => { if (acc.includes(w.inner.textContent)) w.inner.style.color = p.accentColor; }); };

  register({ id: 'text.wordRise', cat: 'Text Reveal', name: 'صعود الكلمات من قناع', dur: 2.2, params: { text: 'شحن ستار لينك بسرعة', size: 120, color: '#fff', accent: 'بسرعة', accentColor: C.gold, stagger: .13 } }, a => {
    const { p, tl, S } = a; const b = box(a, `font-size:${S(p.size)}px;color:${p.color}`); const ws = a.words(b, p.text); accentize(ws, p);
    tl.from(ws.map(w => w.inner), { yPercent: 125, rotation: 7, duration: .75, ease: 'expo.out', stagger: p.stagger }, .08);
    a.cue('whoosh', .05, .45);
  });

  register({ id: 'text.kineticStack', cat: 'Kinetic Typography', name: 'تكديس حركي بأحجام متباينة', dur: 2.6, params: { lines: 'اتصال|بلا|حدود', size: 190, colors: '#fff|' + C.gold + '|' + C.cyan } }, a => {
    const { p, tl, S, rtl } = a; const c = a.ctr(`gap:${S(0)}px`); const ls = p.lines.split('|'), cols = p.colors.split('|');
    ls.forEach((t, i) => {
      const w = a.$('div', '', '', 'overflow:hidden;padding:.15em .3em;', c); const inner = a.$('div', '', t, `font-weight:900;font-size:${S(p.size * (i % 2 ? .8 : 1.05))}px;line-height:1;color:${cols[i % cols.length]};white-space:nowrap`, w);
      const dir = (i % 2 ? 1 : -1) * (rtl ? -1 : 1);
      tl.from(inner, { xPercent: 130 * dir, skewX: -18 * dir, duration: .6, ease: 'expo.out' }, .1 + i * .22);
      tl.from(inner, { scale: 1.12, duration: .35, ease: 'back.out(3)' }, .1 + i * .22 + .45);
      a.cue('click', .1 + i * .22 + .12, .5);
    });
    a.cue('impact', .1 + (ls.length - 1) * .22 + .3, .6);
  });

  register({ id: 'text.maskWipe', cat: 'Mask Reveal', name: 'كشف بشريط ملوّن', dur: 2, params: { text: 'شحن ستار لينك', size: 112, color: '#fff', bar: C.green } }, a => {
    const { p, tl, S, rtl } = a; const c = a.ctr(); const w = a.$('div', '', '', 'position:relative;overflow:hidden;padding:.12em .3em', c);
    const t = a.$('div', '', p.text, `font-weight:900;font-size:${S(p.size)}px;color:${p.color};white-space:nowrap;line-height:1.2`, w);
    const bar = a.$('div', '', '', `position:absolute;inset:0;background:${p.bar};transform-origin:${rtl ? '100% 50%' : '0% 50%'}`, w);
    tl.from(t, { clipPath: rtl ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)', duration: .01 }, 0).set(t, { clipPath: 'inset(0 0 0 0)' }, .45);
    tl.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: .32, ease: 'power4.inOut' }, 0).set(t, { opacity: 1 }, .32)
      .to(bar, { scaleX: 0, transformOrigin: rtl ? '0% 50%' : '100% 50%', duration: .4, ease: 'power4.inOut' }, .34);
    a.cue('whoosh', 0, .5);
  });

  register({ id: 'text.cutWords', cat: 'Word Animation', name: 'كلمة لكل ضربة (قطع حاد)', dur: 2.4, params: { words: 'سرعة|ثبات|أمان|دعم', step: .5, size: 230, colors: C.white + '|' + C.gold + '|' + C.cyan + '|' + C.lime, flash: 1 } }, a => {
    const { p, tl, S } = a; const ws = p.words.split('|'), cols = p.colors.split('|'), bgs = [C.navy, C.deep, C.blue, C.ink];
    ws.forEach((w, i) => {
      const f = a.$('div', '', '', `position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:${bgs[i % bgs.length]};visibility:hidden`, a.R);
      const t = a.$('div', '', w, `font-weight:900;font-size:${S(p.size)}px;color:${cols[i % cols.length]};white-space:nowrap;line-height:1.2`, f);
      const at = i * p.step; tl.set(f, { visibility: 'visible' }, at); if (i < ws.length - 1) tl.set(f, { visibility: 'hidden' }, at + p.step - .001); else tl.set(f, { visibility: 'hidden' }, Math.max(at + .01, a.dur - .0002)); // the last word stays to the end of the scene, then hides (a visible child would otherwise leak into the next scene)
      tl.fromTo(t, { scale: 1.45, rotation: i % 2 ? 4 : -4 }, { scale: 1, rotation: 0, duration: .22, ease: 'expo.out' }, at);
      a.cue('click', at, .7);
    });
  });

  register({ id: 'text.glitch', cat: 'Glitch', name: 'تشويش رقمي RGB', dur: 2, params: { text: 'تنبيه مهم', size: 170, color: '#fff' } }, a => {
    const { p, tl, S } = a; const c = a.ctr(); const wrap = a.$('div', '', '', 'position:relative', c);
    const mk = (col, mix) => a.$('div', '', p.text, `position:${mix ? 'absolute' : 'relative'};inset:0;display:flex;justify-content:center;align-items:center;font-weight:900;font-size:${S(p.size)}px;color:${col};white-space:nowrap;line-height:1.2;${mix ? 'mix-blend-mode:screen;' : ''}`, wrap);
    const main = mk(p.color, 0), r = mk('#ff2a55', 1), cy = mk('#00e5ff', 1); const rn = a.rng;
    for (let i = 0; i < 24; i++) { const t = i / 30, k = i < 14 ? 1 : (i < 18 ? .35 : 0); const o = (rn() - .5) * S(60) * k, y = (rn() - .5) * S(12) * k;
      tl.set(r, { x: o, y }, t).set(cy, { x: -o, y: -y }, t).set(main, { x: o * .2, clipPath: k && rn() > .5 ? `inset(${rn() * 40}% 0 ${rn() * 40}% 0)` : 'inset(0)' }, t); }
    tl.set([r, cy], { x: 0, y: 0 }, .8).set(main, { x: 0, clipPath: 'inset(0)' }, .8);
    a.cue('beep', 0, .5); a.cue('click', .15, .6);
  });

  register({ id: 'text.neon', cat: 'Neon Glow', name: 'نيون متوهج', dur: 2, params: { text: 'STAR NET', size: 190, color: C.cyan } }, a => {
    const { p, tl, S } = a; const c = a.ctr();
    const t = a.$('div', '', p.text, `font-weight:900;font-size:${S(p.size)}px;color:#fff;white-space:nowrap;line-height:1.2;letter-spacing:${S(4)}px;text-shadow:0 0 ${S(10)}px ${p.color},0 0 ${S(30)}px ${p.color},0 0 ${S(70)}px ${p.color}`, c);
    const rn = a.rng; let on = true; for (let i = 0; i < 9; i++) { on = !on; tl.set(t, { opacity: on ? 1 : .15 }, .1 + i * .06 + rn() * .03); } tl.set(t, { opacity: 1 }, .75);
    tl.fromTo(t, { scale: .96 }, { scale: 1.03, duration: .9, yoyo: true, repeat: 1, ease: 'sine.inOut' }, .75);
    a.cue('beep', .1, .45); a.cue('riser', 0, .25);
  });

  register({ id: 'text.clipReveal', cat: 'Text Reveal', name: 'كتابة بقطع القناع (آمنة للعربية)', dur: 2.2, params: { text: 'نشحن لك الآن', size: 120, color: '#fff', cursor: C.gold } }, a => {
    const { p, tl, S, rtl } = a; const c = a.ctr(); const w = a.$('div', '', '', 'position:relative;padding:.1em .2em', c);
    const t = a.$('div', '', p.text, `font-weight:900;font-size:${S(p.size)}px;color:${p.color};white-space:nowrap;line-height:1.3`, w);
    const cur = a.$('div', '', '', `position:absolute;top:10%;bottom:10%;width:${S(8)}px;background:${p.cursor};box-shadow:0 0 ${S(16)}px ${p.cursor};${rtl ? 'right' : 'left'}:0`, w);
    const steps = 'steps(' + Math.max(8, p.text.length) + ')';
    tl.fromTo(t, { clipPath: rtl ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0%)', duration: 1.1, ease: steps }, .1);
    tl.fromTo(cur, { [rtl ? 'right' : 'left']: '0%' }, { [rtl ? 'right' : 'left']: '100%', duration: 1.1, ease: steps }, .1).to(cur, { opacity: 0, duration: .01 }, 1.5);
    for (let i = 0; i < 6; i++) a.cue('click', .15 + i * .18, .35);
  });

  register({ id: 'text.lowerThird', cat: 'Text Reveal', name: 'شريط عنوان سفلي', dur: 2.4, params: { title: 'شحن ستارلينك', sub: 'نساعدك خطوة بخطوة', accent: C.green } }, a => {
    const { p, tl, S, rtl, H } = a; const bar = a.$('div', '', '', `position:absolute;${rtl ? 'right' : 'left'}:${S(60)}px;bottom:${H * .16}px;overflow:hidden;border-radius:${S(18)}px`, a.R);
    const in1 = a.$('div', '', '', `display:flex;flex-direction:column;padding:${S(22)}px ${S(44)}px;background:linear-gradient(90deg,rgba(0,38,87,.92),rgba(21,89,199,.85));border-${rtl ? 'right' : 'left'}:${S(12)}px solid ${p.accent}`, bar);
    const t1 = a.$('div', '', p.title, `font-size:${S(64)}px;font-weight:900;line-height:1.2`, in1), t2 = a.$('div', '', p.sub, `font-size:${S(36)}px;font-weight:700;color:#cfe0ff`, in1);
    tl.from(bar, { clipPath: rtl ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)', duration: .55, ease: 'expo.out' }, 0).from([t1, t2], { yPercent: 90, duration: .5, ease: 'expo.out', stagger: .1 }, .15);
    a.cue('whoosh', 0, .4);
  });
})();
