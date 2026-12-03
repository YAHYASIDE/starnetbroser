/* Infinite zoom (004-R01): a chain of REAL licensed photos nested through "portals" - each next photo sits inside a rectangle of the previous one and the camera dives
 * into it (closed-form camera: pan to the portal, then exponential zoom about its centre). Photos stay sharp because the next photo already covers the portal
 * before magnification gets large. Sources: studio/intel/library/licensed (attribution list goes in the post caption, see lab/README). */
(function () {
  const M = window.MOTION, { register } = M;
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, lerp = (a, b, t) => a + (b - a) * t, cl = (x, a, b) => Math.max(a, Math.min(b, x));
  const L = '../intel/library/licensed/';
  const CHAIN = [
    { src: L + 'starlink-satellites/starlink-v1-5-satellite-california-science-center.jpg', ar: 1280 / 555, px: .5, py: .47, pw: .12, label: 'من السماء…' },
    { src: L + 'starlink-dish/starlink-dish-20250111-101122.jpg', ar: 1280 / 720, px: .5, py: .48, pw: .12, label: '…إلى الطبق' },
    { src: L + 'starlink-kit/starlink-lieferumfang-51227435151.jpg', ar: 1280 / 853, px: .58, py: .86, pw: .16, label: 'ثم الكابلات والمعدات' },
    { src: L + 'starlink-router/starlink-router-51228513015.jpg', ar: 1280 / 1760, px: .5, py: .5, pw: .2, label: 'وصولاً إلى الراوتر' }
  ];
  register({ id: 'zoom.chain', cat: 'تكبير لانهائي (004-R01)', name: 'تكبير لانهائي عبر صور حقيقية مرخّصة (بوابات متداخلة)', dur: 11, params: { hold0: .8, holdEnd: 1.6, chain: CHAIN, cardW: .94 } }, a => {
    const p = a.p, ch = p.chain, n = ch.length, W = a.W, H = a.H, cw0 = W * p.cardW;
    const root = a.$('div', '', '', `position:absolute;inset:0;overflow:hidden;background:radial-gradient(120% 90% at 50% 40%,#0c1424,#04060b)`, a.R);
    const world = a.$('div', '', '', `position:absolute;left:0;top:0;transform-origin:0 0`, root);
    // geometry in photo-0 coordinates
    const g = []; let parent = null;
    ch.forEach((c, i) => {
      const w = i === 0 ? cw0 : g[i - 1].w * ch[i - 1].pw, h = w / c.ar; const o = {};
      if (i === 0) { o.cx = 0; o.cy = 0; } else { const q = g[i - 1]; o.cx = q.cx + (ch[i - 1].px - .5) * q.w; o.cy = q.cy + (ch[i - 1].py - .5) * q.h; }
      o.w = w; o.h = h; g.push(o);
      const d = a.$('div', '', '', `position:absolute;left:${o.cx - w / 2}px;top:${o.cy - h / 2}px;width:${w}px;height:${h}px;background:#000 url(${c.src}) center/cover;box-shadow:0 0 ${w * .05}px rgba(0,0,0,.6);outline:${Math.max(1, w * .004)}px solid rgba(255,255,255,.85)`, world);
      d.id = 'zc' + i;
    });
    const labels = ch.map((c, i) => a.$('div', '', c.label, `position:absolute;left:0;right:0;top:${H * .17}px;text-align:center;font-weight:800;font-size:${64 * a.u}px;color:#fff;text-shadow:0 4px 24px #000;opacity:0;z-index:5;margin:0 auto;width:max-content;max-width:90%;padding:${10*a.u}px ${28*a.u}px;border-radius:${40*a.u}px;background:rgba(5,9,18,.62);left:50%;right:auto;transform:translateX(-50%)`, root));
    const tag = a.$('div', '', 'صور حقيقية مرخّصة — الإسناد في الوصف', `position:absolute;left:0;right:0;bottom:${H * .05}px;text-align:center;font-size:${26 * a.u}px;color:rgba(255,255,255,.75);z-index:5`, root);
    const T = a.dur, h0 = p.hold0, h1 = p.holdEnd, seg = (T - h0 - h1) / (n - 1);
    const o = { t: 0 };
    const cam = t => {
      let j = Math.floor(cl((t - h0) / seg, 0, n - 1 - 1e-6)); if (t < h0) j = 0; const u = cl((t - h0) / seg - j, 0, 1); if (t >= T - h1) { j = n - 2; }
      const uu = t >= T - h1 ? 1 : (t < h0 ? 0 : u);
      const A = g[j], B = g[j + 1]; const pan = .3, sA = cw0 / A.w, sB = cw0 / B.w;
      if (uu < pan) { const k = ease(uu / pan); const px = ch[j].px, py = ch[j].py; const tx = A.cx + (px - .5) * A.w, ty = A.cy + (py - .5) * A.h; return { cx: lerp(A.cx, tx, k * .0 + k), cy: lerp(A.cy, ty, k), s: sA * lerp(1, 1.15, k), j }; }
      const k = ease((uu - pan) / (1 - pan)); const s0 = sA * 1.15; return { cx: B.cx, cy: B.cy, s: Math.exp(lerp(Math.log(s0), Math.log(sB), k)), j: k > .5 ? j + 1 : j };
    };
    const up = () => { const c = cam(o.t); world.style.transform = `translate(${W / 2}px,${H / 2}px) scale(${c.s}) translate(${-c.cx}px,${-c.cy}px)`; labels.forEach((l, i) => { const T0 = i === 0 ? 0 : h0 + (i - 1) * seg + seg * .55, T1 = i === n - 1 ? T : h0 + i * seg + seg * .35; l.style.opacity = o.t >= T0 && o.t <= T1 ? Math.min(1, (o.t - T0) / .4, (T1 - o.t) / .3 + .0) : 0; }); };
    a.tl.to(o, { t: T, duration: T, ease: 'none', onUpdate: up }, 0); up();
    for (let i = 0; i < n - 1; i++) { const t0 = h0 + i * seg; a.cue('riser', t0 + seg * .25, .25); a.cue('impact', t0 + seg - .1, .35); a.cue('bell:' + [392, 587.3, 784][i % 3], t0 + seg, .3); }
  });
})();
