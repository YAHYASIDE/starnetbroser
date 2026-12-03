/* Mixed media (004-R01): paper collage + stop-motion (8 fps stepped time) + halftone + a REAL licensed router photo cut out with multiply on paper.
 * mix.tea: paper-cut tea glass pours, steam wiggles up and turns into signal arcs over the router. Tea is a trial idea (owner allowed trying it), not a brand identity. */
(function () {
  const M = window.MOTION, { register } = M;
  const cl = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const NS = 'http://www.w3.org/2000/svg';
  register({ id: 'mix.tea', cat: 'ميكسد ميديا (004-R01)', name: 'كولاج ورق + ستوب موشن: كوب الشاي وبخاره يصير إشارة فوق الراوتر', dur: 11, params: { fps: 8, router: '../intel/library/licensed/starlink-router/starlink-router-51228513015.jpg', paper: '#eadfc6', ink: '#1a2a52', tea: '#c8691a', sig: '#1f6fd6' } }, a => {
    const p = a.p, W = a.W, H = a.H, u = a.u, rng = a.rng;
    const root = a.$('div', '', '', `position:absolute;inset:0;overflow:hidden;background:${p.paper}`, a.R);
    // paper grain + halftone
    const svg = (parent, vb, css) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', vb); s.setAttribute('width', W); s.setAttribute('height', H); s.style.cssText = 'position:absolute;left:0;top:0;' + (css || ''); parent.appendChild(s); return s; };
    const el = (par, tag, at) => { const e = document.createElementNS(NS, tag); Object.entries(at || {}).forEach(([k, v]) => e.setAttribute(k, v)); par.appendChild(e); return e; };
    const grain = svg(root, `0 0 ${W} ${H}`, 'mix-blend-mode:multiply;opacity:.5'); const defs = el(grain, 'defs'); const f = el(defs, 'filter', { id: 'gr', x: 0, y: 0, width: '100%', height: '100%' }); el(f, 'feTurbulence', { type: 'fractalNoise', baseFrequency: '.9', numOctaves: 2, seed: 4 }); el(f, 'feColorMatrix', { values: '0 0 0 0 .45  0 0 0 0 .38  0 0 0 0 .28  0 0 0 .55 0' }); el(grain, 'rect', { width: W, height: H, filter: 'url(#gr)' });
    const halfD = a.$('div', '', '', `position:absolute;left:${-W * .1}px;top:${H * .06}px;width:${W * 1.2}px;height:${H * .5}px;background-image:radial-gradient(${p.sig} 32%,transparent 36%);background-size:${26 * u}px ${26 * u}px;opacity:.42;-webkit-mask-image:radial-gradient(60% 70% at 70% 30%,#000,transparent 75%);mask-image:radial-gradient(60% 70% at 70% 30%,#000,transparent 75%)`, root);
    // torn paper strips
    const strips = []; const mk = (y, h, col, rot, z) => { const d = a.$('div', '', '', `position:absolute;left:${-W * .2}px;width:${W * 1.4}px;top:${y}px;height:${h}px;background:${col};transform:rotate(${rot}deg);z-index:${z};filter:drop-shadow(0 ${8 * u}px ${10 * u}px rgba(40,25,10,.35))`, root); let pts = ['0% 0%']; for (let i = 0; i <= 40; i++) pts.push(`${i * 2.5}% ${100 - 6 * rng()}%`); pts.push('100% 0%'); d.style.clipPath = `polygon(${pts.join(',')})`; strips.push(d); return d; };
    const sA = mk(H * .62, H * .46, '#d9c79f', -3, 2), sB = mk(H * .74, H * .4, p.ink, 2, 3);
    // router cutout (white photo background removed by multiply) on a paper card
    const rw = W * .52, rh = rw * 1760 / 1280; const card = a.$('div', '', '', `position:absolute;left:${W * .5 - rw / 2}px;top:${H * .5 - rh * .55}px;width:${rw}px;height:${rh}px;z-index:4;mix-blend-mode:multiply`, root);
    const shadow = a.$('div', '', '', `position:absolute;left:${rw * .12}px;bottom:${-rh * .01}px;width:${rw * .8}px;height:${rh * .05}px;border-radius:50%;background:rgba(30,20,10,.45);filter:blur(${14 * u}px);z-index:-1`, card);
    const rimg = a.$('div', '', '', `position:absolute;inset:0;background:url(${p.router}) center/cover;mix-blend-mode:multiply`, card);
    // glass + pour layer (svg paper-cut)
    const art = svg(root, `0 0 ${W} ${H}`, 'z-index:6;overflow:visible'); const gx = W * .2, gy = H * .66, gw = W * .2, gh = gw * 1.15;
    const glassP = `M${gx} ${gy} L${gx + gw} ${gy} L${gx + gw * .85} ${gy + gh} L${gx + gw * .15} ${gy + gh} Z`;
    const cp = el(defs, 'clipPath', { id: 'gcl' }); el(cp, 'path', { d: glassP });
    el(art, 'path', { d: glassP, fill: 'rgba(255,255,255,.55)', stroke: p.ink, 'stroke-width': 5 * u, 'stroke-linejoin': 'round' });
    const fillG = el(art, 'g', { 'clip-path': 'url(#gcl)' }); const tea = el(fillG, 'rect', { x: gx, width: gw, fill: p.tea }); const foam = el(fillG, 'rect', { x: gx, width: gw, height: 16 * u, fill: '#f3d9a8' });
    el(art, 'path', { d: `M${gx + gw * .22} ${gy + gh * .12} L${gx + gw * .3} ${gy + gh * .82}`, stroke: 'rgba(255,255,255,.8)', 'stroke-width': 7 * u, 'stroke-linecap': 'round', fill: 'none' });
    el(art, 'rect', { x: gx - 30 * u, y: gy + gh, width: gw + 60 * u, height: 14 * u, rx: 6 * u, fill: p.ink });
    const pour = el(art, 'path', { d: `M${gx + gw * .5} ${gy - H * .24} L${gx + gw * .5} ${gy + gh * .6}`, stroke: p.tea, 'stroke-width': 16 * u, 'stroke-linecap': 'round', fill: 'none' });
    const kettle = el(art, 'path', { d: `M${gx - 10 * u} ${gy - H * .33} q${gw * .6} ${-H * .06} ${gw * 1.2} 0 l-${gw * .1} ${H * .1} q-${gw * .5} ${H * .03} -${gw} 0 Z`, fill: p.ink });
    // steam wiggles -> signal arcs
    const steam = [0, 1, 2].map(i => el(art, 'path', { fill: 'none', stroke: i === 1 ? p.sig : p.ink, 'stroke-width': 8 * u, 'stroke-linecap': 'round', opacity: 0 }));
    const sx = gx + gw / 2, sy = gy - 14 * u, tx = W * .5 + rw * .08, ty = H * .5 - rh * .55 - 20 * u; // arcs sit above the router top
    const arcs = [0, 1, 2].map(i => el(art, 'path', { fill: 'none', stroke: p.sig, 'stroke-width': 14 * u, 'stroke-linecap': 'round', opacity: 0 }));
    const T = a.dur, q = 1 / p.fps;
    const upd = t0 => {
      const t = Math.floor(t0 / q) * q; const jit = (s) => Math.sin(t * 40 + s) * 1.2 * u;
      halfD.style.opacity = .42 * ease(cl(t / 1.4, 0, 1)); sA.style.transform = `translateY(${(1 - ease(cl(t / 1.1, 0, 1))) * H * .5}px) rotate(-3deg)`; sB.style.transform = `translateY(${(1 - ease(cl((t - .3) / 1.1, 0, 1))) * H * .5}px) rotate(2deg)`;
      const ri = ease(cl((t - 1.2) / 1.2, 0, 1)); card.style.transform = `translate(${jit(1)}px,${(1 - ri) * H * .6 + jit(2)}px) rotate(${(1 - ri) * 6 + Math.sin(t * 7) * .6}deg)`; card.style.opacity = ri > 0 ? 1 : 0;
      const k = cl((t - 2.8) / 3.4, 0, 1); const fh = gh * ease(k); tea.setAttribute('y', gy + gh - fh); tea.setAttribute('height', fh); foam.setAttribute('y', gy + gh - fh - 8 * u);
      const pv = t > 2.6 && t < 6.4 ? 1 : 0; pour.setAttribute('opacity', pv); pour.setAttribute('stroke-width', (14 + Math.sin(t * 30) * 2) * u); kettle.setAttribute('opacity', t > 2 && t < 6.6 ? 1 : 0); kettle.setAttribute('transform', `translate(0,${(1 - ease(cl((t - 2) / .6, 0, 1))) * -H * .1}) rotate(${t > 2 ? -14 : 0} ${gx + gw / 2} ${gy - H * .3})`);
      steam.forEach((s, i) => { const st = 6.2 + i * .25; const v = cl((t - st) / 1.6, 0, 1), fade = 1 - cl((t - 8.2) / .8, 0, 1); const x0 = sx + (i - 1) * gw * .22; let d = `M${x0} ${sy}`; const hh = H * .24 * v; for (let y = 1; y <= 8; y++) d += ` L${x0 + Math.sin(y * 1.4 + t * 6 + i) * 14 * u} ${sy - hh * y / 8}`; s.setAttribute('d', d); s.setAttribute('opacity', v > 0 ? fade : 0); });
      arcs.forEach((s, i) => { const r = (90 + i * 70) * u, v = ease(cl((t - 7.8 - i * .45) / .6, 0, 1)); const cxx = W * .5, cyy = ty + 6 * u; const x1 = cxx + r * Math.cos(Math.PI * 1.25), y1 = cyy + r * Math.sin(Math.PI * 1.25), x2 = cxx + r * Math.cos(Math.PI * 1.75), y2 = cyy + r * Math.sin(Math.PI * 1.75); s.setAttribute('d', `M${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2}`); s.setAttribute('opacity', v); s.setAttribute('stroke-dasharray', 1000); s.setAttribute('stroke-dashoffset', (1 - v) * 1000); });
    };
    const o = { t: 0 }; a.tl.to(o, { t: T, duration: T, ease: 'none', onUpdate: () => upd(o.t) }, 0); upd(0);
    a.cue('click', .3, .3); a.cue('click', 1.5, .3); a.cue('sand', 2.8, .35); a.cue('pluck:392', 6.3, .3); [7.8, 8.25, 8.7].forEach((x, i) => a.cue('bell:' + [392, 587.3, 784][i], x, .35));
  });
})();
