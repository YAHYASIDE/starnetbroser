/* STAR NET signature (004): a visual + sonic language that is recognisable before the logo appears, without freezing every ad into one template.
 * Parts: sig.open (horizon + three signal arcs + 3-note bell motif G4-D5-G5), sig.reveal (product rises out of a dune, sand slides off), sig.close (arcs lock around the
 * number + approved claims), tr.dune (a dune silhouette sweeps the frame), sig.price (price display style - ships WITHOUT numbers; facts-guard blocks any value not confirmed by the owner).
 * Palettes adapt to the style theme (C.gold/C.cyan) so the signature stays recognisable in dark and light ads. */
(function () {
  const M = window.MOTION, { register, C } = M;
  const MOTIF = [['bell:392', 0], ['bell:587.3', .32], ['bell:784', .64]];
  const dunePath = (W, H, y0, amp, seed, rng) => { const ph = [rng() * 6.28, rng() * 6.28, rng() * 6.28]; let d = `M0 ${H}`; for (let x = 0; x <= W; x += 24) d += ` L${x} ${y0 - (Math.sin(x / W * 3.2 + ph[0]) * .5 + Math.sin(x / W * 7.1 + ph[1]) * .22 + Math.sin(x / W * 13 + ph[2]) * .08) * amp}`; return d + ` L${W} ${H} Z`; };
  const arcs = (a, parent, cx, cy, r0, gap, n, col, w) => { const svg = a.$('div', '', '', `position:absolute;inset:0`, parent); const NS = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(NS, 'svg'); s.setAttribute('width', a.W); s.setAttribute('height', a.H); s.setAttribute('viewBox', `0 0 ${a.W} ${a.H}`); svg.appendChild(s); const out = [];
    for (let i = 0; i < n; i++) { const r = r0 + i * gap, p = document.createElementNS(NS, 'path'); const x1 = cx + r * Math.cos(Math.PI * 1.22), y1 = cy + r * Math.sin(Math.PI * 1.22), x2 = cx + r * Math.cos(Math.PI * 1.78), y2 = cy + r * Math.sin(Math.PI * 1.78); p.setAttribute('d', `M${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2}`); p.setAttribute('fill', 'none'); p.setAttribute('stroke', col); p.setAttribute('stroke-width', w); p.setAttribute('stroke-linecap', 'round'); s.appendChild(p); const L = p.getTotalLength(); p.style.strokeDasharray = L; p.style.strokeDashoffset = L; out.push([p, L]); } return out; };

  register({ id: 'sig.open', cat: 'STAR NET Signature', name: 'افتتاحية STAR NET: أفق + ثلاثة أقواس إشارة + نغمة جرس', dur: 2, params: { bg: '#07090f', ink: '', sun: '#ffd24a' } }, a => {
    const { p, tl, S, W, H } = a; const col = p.ink || C.gold; a.R.style.background = p.bg;
    const hz = block(a, `left:0;right:0;top:${H * .6}px;height:${S(4)}px;background:${col};transform-origin:50% 50%`); tl.from(hz, { scaleX: 0, duration: .5, ease: 'expo.out' }, 0);
    const sunDot = block(a, `left:50%;top:${H * .6}px;width:${S(46)}px;height:${S(46)}px;margin:${-S(23)}px;border-radius:50%;background:${p.sun};box-shadow:0 0 ${S(60)}px ${p.sun}`); tl.from(sunDot, { scale: 0, duration: .35, ease: 'back.out(3)' }, .28);
    const A = arcs(a, a.R, W / 2, H * .6 - S(8), S(120), S(100), 3, col, S(14)); A.forEach(([pa, L], i) => tl.to(pa, { strokeDashoffset: 0, duration: .5, ease: 'power3.out' }, .32 + i * .32));
    MOTIF.forEach(([t, d]) => a.cue(t, .3 + d, .5)); a.cue('sand', 0, .25);
    tl.to(sunDot, { scale: 1.25, duration: .5, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 1.1);
  });
  const block = (a, css, parent) => a.$('div', '', '', 'position:absolute;' + css, parent || a.R);

  register({ id: 'sig.reveal', cat: 'STAR NET Signature', name: 'ظهور المنتج من كثيب: الرمل ينزلق عنه', dur: 3, params: { img: 'mini', w: 900, sand: '#c98f55', sandDark: '#8a5a30' } }, a => {
    const { p, tl, S, W, H, rng } = a; const AR = 781 / 282; const w = S(p.w); const img = a.$('img', '', '', `position:absolute;width:${w}px;height:${w / AR}px;left:50%;top:${H * .3}px;margin-left:${-w / 2}px;filter:drop-shadow(0 ${S(30)}px ${S(40)}px rgba(0,0,0,.45))`, a.R); img.src = a.asset(p.img) === p.img ? (p.img === 'mini' ? 'assets/mini.png' : 'assets/starlink-dish.jpg') : a.asset(p.img);
    tl.fromTo(img, { y: H * .32, rotation: -6 }, { y: 0, rotation: 0, duration: 1.7, ease: 'expo.out' }, .15);
    const dune = a.$('div', '', '', `position:absolute;left:0;right:0;bottom:0;height:${H * .42}px;z-index:5`, a.R); dune.innerHTML = `<svg width="${W}" height="${H * .42}" viewBox="0 0 ${W} ${H * .42}"><defs><linearGradient id="dg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sand}"/><stop offset="1" stop-color="${p.sandDark}"/></linearGradient></defs><path d="${dunePath(W, H * .42, H * .1, S(80), 1, rng)}" fill="url(#dg)"/></svg>`; tl.to(dune, { y: H * .12, duration: 1.8, ease: 'power2.inOut' }, .5);
    for (let i = 0; i < 70; i++) { const gx = W * (.2 + rng() * .6), s = S(4 + rng() * 6); const gr = block(a, `left:${gx}px;top:${H * .42 + S(60)}px;width:${s}px;height:${s}px;border-radius:50%;background:${p.sand}`); tl.fromTo(gr, { y: 0, autoAlpha: 0 }, { y: H * (.14 + rng() * .3), autoAlpha: 1, duration: .9 + rng() * .6, ease: 'power2.in' }, .35 + rng() * 1.1).to(gr, { autoAlpha: 0, duration: .2 }, '>'); }
    const sweep = block(a, `top:${H * .3}px;height:${H * .3}px;width:${S(160)}px;left:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);transform:skewX(-20deg);mix-blend-mode:screen;z-index:6`); tl.fromTo(sweep, { x: -S(300) }, { x: W + S(200), duration: .8, ease: 'power2.inOut' }, 1.5);
    tl.to(img, { y: -S(14), duration: Math.max(.3, a.dur - 2), ease: 'sine.inOut' }, 1.9);
    a.cue('sand', .2, .4); a.cue('riser', 0, .3); a.cue('impact', 1.6, .6); a.cue('bell:784', 1.65, .35);
  });

  register({ id: 'sig.close', cat: 'STAR NET Signature', name: 'خاتمة STAR NET: الأقواس تُقفل حول الرقم', dur: 3, params: { claims: 'شحن · تجديد · تفعيل', number: '+223 74646158', ink: '', bg: '' } }, a => {
    const { p, tl, S, W, H } = a; const col = p.ink || C.gold; if (p.bg) a.R.style.background = p.bg;
    const A = arcs(a, a.R, W / 2, H * .42, S(230), S(120), 3, col, S(16)); A.forEach(([pa, L], i) => tl.to(pa, { strokeDashoffset: 0, duration: .55, ease: 'power3.out' }, .1 + i * .18));
    const c = a.ctr(`gap:${S(36)}px;padding-top:${H * .1}px`); const cl = a.$('div', '', p.claims, `font-size:${S(70)}px;font-weight:900;color:${col}`, c); const num = a.$('div', '', p.number, `font-size:${S(112)}px;font-weight:900;direction:ltr;letter-spacing:${S(2)}px`, c);
    tl.from(cl, { y: S(40), autoAlpha: 0, duration: .6, ease: 'expo.out' }, .5).from(num, { scale: .7, autoAlpha: 0, duration: .7, ease: 'back.out(2.2)' }, .8).to(num, { scale: 1.04, duration: Math.max(.3, a.dur - 1.6), ease: 'sine.inOut', yoyo: true, repeat: 1 }, 1.5);
    tl.fromTo(A.map(x => x[0]), { opacity: 1 }, { opacity: .45, duration: .5, yoyo: true, repeat: 3, ease: 'sine.inOut', stagger: .1 }, 1.2);
    MOTIF.forEach(([t, d]) => a.cue(t, .2 + d * .7, .45)); a.cue('bell:1174.7', 1.0, .4); a.cue('impact', .85, .5);
  });

  register({ id: 'tr.dune', cat: 'STAR NET Signature', name: 'انتقال كثيب: ظل كثيب يكنس الشاشة', dur: .7, params: { color: '#c98f55', shade: '#6a4222' } }, a => {
    const { p, tl, S, W, H, rng } = a; const d = a.$('div', '', '', `position:absolute;left:${-W * .2}px;top:0;width:${W * 1.4}px;height:${H}px;z-index:40`, a.R); d.innerHTML = `<svg width="${W * 1.4}" height="${H}" viewBox="0 0 ${W * 1.4} ${H}"><path d="${dunePath(W * 1.4, H * 2.4, H * 1.35, S(180), 2, rng)}" fill="${p.color}"/><path d="${dunePath(W * 1.4, H * 2.4, H * 1.43, S(120), 3, rng)}" fill="${p.shade}" opacity=".7"/></svg>`;
    tl.fromTo(d, { y: H * 1.1 }, { y: -H * 1.55, duration: .62, ease: 'power2.inOut' }, 0); a.cue('sand', 0, .55);
  });

  register({ id: 'sig.price', cat: 'STAR NET Signature', name: 'أسلوب عرض السعر: قيمة تنبثق من الرمل (بلا أرقام جاهزة)', dur: 2.4, params: { value: '— — —', unit: '', label: 'السعر', ink: '' } }, a => {
    const { p, tl, S, W, H, rng } = a; const col = p.ink || C.gold; const c = a.ctr(`gap:${S(18)}px`); const lb = a.$('div', '', p.label, `font-size:${S(60)}px;font-weight:800;opacity:.85`, c); const v = a.$('div', '', p.value + (p.unit ? ' ' + p.unit : ''), `font-size:${S(220)}px;font-weight:900;color:${col};direction:ltr;line-height:1`, c);
    tl.from(lb, { autoAlpha: 0, y: S(20), duration: .4, ease: 'expo.out' }, 0).from(v, { autoAlpha: 0, scale: 1.4, filter: 'blur(' + S(24) + 'px)', duration: .6, ease: 'expo.out' }, .15);
    for (let i = 0; i < 40; i++) { const g = block(a, `left:${W * (.2 + rng() * .6)}px;top:${H * .5}px;width:${S(5)}px;height:${S(5)}px;border-radius:50%;background:${col}`); tl.fromTo(g, { y: S(90), autoAlpha: 0 }, { y: -S(120 + rng() * 140), autoAlpha: 1, x: (rng() - .5) * S(260), duration: .8 + rng() * .5, ease: 'power2.out' }, .1 + rng() * .3).to(g, { autoAlpha: 0, duration: .3 }, '>'); }
    a.cue('sand', 0, .35); a.cue('bell:880', .25, .35); a.cue('click', .2, .4);
  });
})();
