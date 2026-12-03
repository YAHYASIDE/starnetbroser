/* Transitions: overlay scenes (z above content). Peak coverage = middle of the scene; put the cut there. */
(function () {
  const M = window.MOTION, { register, C } = M;
  const full = (a, css) => a.$('div', '', '', 'position:absolute;' + (css || 'inset:0'), a.R);

  register({ id: 'tr.whip', cat: 'Transitions', name: 'Whip Pan (سحب كاميرا سريع)', dur: .5, params: { color: C.blue, dir: 1 } }, a => {
    const { p, tl, W, H, S } = a; const d = p.dir, panel = a.$('div', '', '', `position:absolute;top:-10%;bottom:-10%;width:${W * 1.9}px;left:${-W * .45}px;background:linear-gradient(90deg,transparent,${p.color} 25%,#fff 50%,${p.color} 75%,transparent);filter:blur(${S(22)}px);transform:skewX(${-14 * d}deg)`, a.R);
    tl.fromTo(panel, { x: -W * 1.9 * d }, { x: W * 1.9 * d, duration: .5, ease: 'power3.inOut' }, 0);
    for (let i = 0; i < 8; i++) { const l = a.$('div', '', '', `position:absolute;left:0;top:${a.rng() * 100}%;width:${W * .8}px;height:${S(3)}px;background:#fff;opacity:.8`, a.R); tl.fromTo(l, { x: -W * d }, { x: W * 1.2 * d, duration: .35, ease: 'power2.in' }, .05 + a.rng() * .1); }
    a.cue('whoosh', 0, .8);
  });
  register({ id: 'tr.iris', cat: 'Seamless Transitions', name: 'قزحية دائرية', dur: .6, params: { color: C.green, ox: .5, oy: .5 } }, a => {
    const { p, tl, W, H } = a; const r = Math.hypot(W, H); const c = a.$('div', '', '', `position:absolute;left:${p.ox * W}px;top:${p.oy * H}px;width:${r * 2}px;height:${r * 2}px;margin:${-r}px;border-radius:50%;background:${p.color}`, a.R);
    tl.fromTo(c, { scale: 0 }, { scale: 1, duration: .3, ease: 'power3.in' }, 0).to(c, { scale: 0, duration: .3, ease: 'power3.out' }, .3); a.cue('transition', 0, .7);
  });
  register({ id: 'tr.zoom', cat: 'Zoom Transitions', name: 'عبور بالتكبير مع وميض', dur: .5, params: { color: '#bfe9ff' } }, a => {
    const { p, tl, W, H } = a; const f = full(a, `inset:0;background:radial-gradient(circle,#fff,${p.color} 35%,transparent 70%);opacity:0`);
    tl.fromTo(f, { scale: .2, opacity: 0 }, { scale: 3.4, opacity: 1, duration: .25, ease: 'power3.in' }, 0).to(f, { opacity: 0, scale: 5, duration: .25, ease: 'power2.out' }, .25); a.cue('whoosh', 0, .6); a.cue('impact', .25, .5);
  });
  register({ id: 'tr.blocks', cat: 'Seamless Transitions', name: 'مربعات تغطّي وتكشف', dur: .7, params: { cols: 6, color: C.navy, accent: C.cyan } }, a => {
    const { p, tl, W, H } = a; const rows = Math.round(p.cols * H / W), bw = W / p.cols, bh = H / rows, bl = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < p.cols; c++) bl.push(a.$('div', '', '', `position:absolute;left:${c * bw}px;top:${r * bh}px;width:${bw + 1}px;height:${bh + 1}px;background:${(r + c) % 5 === 0 ? p.accent : p.color}`, a.R));
    tl.fromTo(bl, { scale: 0 }, { scale: 1, duration: .22, ease: 'power2.in', stagger: { amount: .2, from: 'random' } }, 0).to(bl, { scale: 0, duration: .22, ease: 'power2.out', stagger: { amount: .2, from: 'random' } }, .36); a.cue('transition', 0, .6);
  });
  register({ id: 'tr.glitch', cat: 'Glitch', name: 'قطع بتشويش', dur: .45, params: {} }, a => {
    const { tl, W, H, S } = a; for (let i = 0; i < 13; i++) { const t = i / 30; const n = 3 + Math.floor(a.rng() * 4);
      for (let k = 0; k < n; k++) { const e = a.$('div', '', '', `position:absolute;left:${a.rng() * 20 - 10}%;width:${60 + a.rng() * 60}%;top:${a.rng() * 100}%;height:${S(20 + a.rng() * 120)}px;background:${['#ff2a55', '#00e5ff', '#fff', '#111'][k % 4]};visibility:hidden;mix-blend-mode:${k % 4 === 3 ? 'normal' : 'screen'}`, a.R); tl.set(e, { visibility: 'visible' }, t).set(e, { visibility: 'hidden' }, t + 1 / 30); } }
    const f = full(a, 'inset:0;background:#fff;visibility:hidden'); tl.set(f, { visibility: 'visible' }, 6 / 30).set(f, { visibility: 'hidden' }, 8 / 30); a.cue('beep', 0, .5); a.cue('click', .2, .6);
  });
  register({ id: 'tr.shutter', cat: 'Seamless Transitions', name: 'مصراع أفقي', dur: .6, params: { color: C.navy, n: 6 } }, a => {
    const { p, tl, H } = a; const hh = H / p.n; for (let i = 0; i < p.n; i++) { const b = a.$('div', '', '', `position:absolute;left:0;right:0;top:${i * hh}px;height:${hh + 1}px;background:${i % 2 ? p.color : C.green};transform-origin:${i % 2 ? '0' : '100%'} 50%`, a.R);
      tl.fromTo(b, { scaleX: 0 }, { scaleX: 1, duration: .22, ease: 'power3.in' }, i * .02).to(b, { scaleX: 0, transformOrigin: i % 2 ? '100% 50%' : '0% 50%', duration: .22, ease: 'power3.out' }, .32 + i * .02); } a.cue('transition', 0, .6);
  });
  register({ id: 'tr.flash', cat: 'Seamless Transitions', name: 'وميض أبيض على الإيقاع', dur: .2, params: {} }, a => { const f = full(a, 'inset:0;background:#fff;opacity:0'); a.tl.set(f, { opacity: 1 }, .04).to(f, { opacity: 0, duration: .14, ease: 'power2.out' }, .08); a.cue('click', .04, .7); });
  register({ id: 'tr.matchCircle', cat: 'Match Cut', name: 'قطع مطابق: دائرة تتحول إلى المشهد التالي', dur: .7, params: { color: C.lime, from: '.5|.5', to: '.5|.5' } }, a => {
    const { p, tl, W, H } = a; const [fx, fy] = p.from.split('|').map(Number), [tx, ty] = p.to.split('|').map(Number), r = Math.hypot(W, H);
    const c = a.$('div', '', '', `position:absolute;left:0;top:0;width:${r * 2}px;height:${r * 2}px;margin:${-r}px;border-radius:50%;background:${p.color}`, a.R);
    tl.set(c, { x: fx * W, y: fy * H }, 0).fromTo(c, { scale: .04 }, { scale: 1, duration: .33, ease: 'power3.in' }, 0).set(c, { x: tx * W, y: ty * H }, .35).to(c, { scale: .04, duration: .33, ease: 'power3.out' }, .35); a.cue('transition', 0, .6); a.cue('pop', .67, .6);
  });
})();
