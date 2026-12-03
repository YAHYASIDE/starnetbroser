/* Combination system (task 003, reused by the Creative X Lab, task 004): run several REGISTERED motions inside ONE scene.
 * combo.layers params.layers = [{motion, params?, at?, dur?, seed?, z?, blend?, opacity?, mask?, from?, to?, ease?, dx?, dy?}]
 *  - at/dur are relative to the scene; every layer is a normal motion (own timeline + audio cues) so nothing is duplicated.
 *  - seed makes a layer's random choices reproducible; y = static vertical offset (design px); blend = CSS mix-blend-mode; mask = CSS clip-path at start (animate with from/to on 'clipPath').
 *  - from/to = GSAP vars on the layer root (scale/x/y/rotation/opacity/clipPath) for a controllable move of the whole layer.
 * Deterministic: only timeline seeks, seeded rng. */
(function () {
  const M = window.MOTION, { register } = M;
  register({ id: 'combo.layers', cat: 'Combination', name: 'دمج حركات (طبقات متعددة في مشهد واحد)', dur: 4, params: { layers: [
    { motion: 'prod.floatHero', at: 0, dur: 4, params: { width: 900 } },
    { motion: 'text.wordRise', at: .6, dur: 3.4, params: { text: 'اتصال بلا حدود', size: 130 }, z: 5, y: -430 }
  ] } }, a => {
    const { p, tl, S } = a;
    (p.layers || []).forEach((L, i) => {
      const R = M.REG[L.motion]; if (!R) throw new Error('combo: unknown motion ' + L.motion);
      const at = L.at || 0, dur = L.dur || (a.dur - at);
      const root = a.$('div', 'cl', '', `position:absolute;inset:0;overflow:visible;visibility:hidden;z-index:${L.z != null ? L.z : i + 1};${L.blend ? 'mix-blend-mode:' + L.blend + ';' : ''}${L.mask ? 'clip-path:' + L.mask + ';' : ''}${L.opacity != null ? 'opacity:' + L.opacity + ';' : ''}`, a.R);
      if (L.y) { root.style.top = S(L.y) + 'px'; root.style.bottom = (-S(L.y)) + 'px'; }
      const sub = a.gsap.timeline(); const params = Object.assign({}, R.meta.params, L.params || {});
      R.fn(M.mkApi(root, sub, a.at + at, dur, params, L.seed || (i + 1) * 313, R.meta));
      tl.set(root, { visibility: 'visible' }, at).set(root, { visibility: 'hidden' }, at + dur - 0.0001).add(sub, at);
      if (L.from || L.to) { const f = Object.assign({}, L.from || {}), t = Object.assign({}, L.to || {}); if (L.dx) { f.x = (f.x || 0) - S(L.dx); t.x = t.x || 0; } if (L.dy) { f.y = (f.y || 0) - S(L.dy); t.y = t.y || 0; }
        tl.fromTo(root, f, Object.assign({}, t, { duration: dur, ease: L.ease || 'none', immediateRender: false }), at); }
    });
  });
})();
