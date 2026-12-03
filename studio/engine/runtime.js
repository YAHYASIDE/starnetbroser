/* STAR NET motion engine v3 - runtime.
 * One paused GSAP master timeline = the whole video (elements, motion, camera, sound cues).
 * Deterministic: no timers, no Date, no unseeded random. setT(t) renders exactly time t.
 * Arabic rule: text is animated by WORD / LINE / clip-path, never by single letters (keeps joins).
 */
(function () {
  const DIMS = { vertical: [1080, 1920], square: [1080, 1080], wide: [1920, 1080] };
  const C = { navy: '#002657', ink: '#041334', deep: '#010616', green: '#088744', lime: '#2fe38b', blue: '#1559c7', cyan: '#26d0ff', gold: '#FFD54A', red: '#ff3b4a', white: '#fff' };
  const REG = {}; // id -> {meta, fn}
  function register(meta, fn) { REG[meta.id] = { meta, fn }; }
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const $ = (tag, cls, html, css, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (css) e.style.cssText = css; if (parent) parent.appendChild(e); return e; };

  const C0 = Object.assign({}, C); const STYLES = {};
  const API = { C, C0, REG, STYLES, register, style: (s) => { STYLES[s.id] = s; }, $, MASTER: null, CUES: [], spec: null };
  window.MOTION = API;

  // ---- text helpers (Arabic-safe: split by spaces only) ----
  API.words = function (parent, text, css, wrapCss) {
    const out = [];
    String(text).split(/\s+/).filter(Boolean).forEach(w => {
      const wrap = $('span', 'wm', '', 'display:inline-block;overflow:hidden;padding:.3em .12em .35em;margin:-.3em -.12em -.35em;vertical-align:top;' + (wrapCss || ''), parent);
      const inner = $('span', 'wi', w, 'display:inline-block;will-change:transform;' + (css || ''), wrap);
      out.push({ wrap, inner });
    });
    return out;
  };
  API.line = function (parent, text, css) { return $('div', 'ln', text, 'white-space:nowrap;' + (css || ''), parent); };

  // ---- build a video from a spec ----
  API.build = function (spec) {
    API.spec = spec; API.CUES = [];
    Object.assign(C, C0); const ST = STYLES[spec.style] || null; if (ST && ST.colors) Object.assign(C, ST.colors); API.theme = ST;
    const remap = v => { if (typeof v !== 'string') return v; let o = v; Object.keys(C0).forEach(k => { if (C[k] !== C0[k]) o = o.split(C0[k]).join(C[k]).split(C0[k].toUpperCase()).join(C[k]); }); return o; };
    const fmt = spec.format || 'vertical', [W, H] = DIMS[fmt], u = Math.min(W, H) / 1080;
    const lang = spec.lang === 'fr' ? 'fr' : 'ar', rtl = lang === 'ar';
    const stage = document.getElementById('stage'); stage.innerHTML = '';
    stage.style.cssText = `width:${W}px;height:${H}px;direction:${rtl ? 'rtl' : 'ltr'};font-family:${(ST && ST.font) || 'Cairo'},Cairo,sans-serif`;
    const cam = $('div', 'cam', '', 'position:absolute;inset:0;transform-origin:50% 50%', stage);
    const MASTER = gsap.timeline({ paused: true }); API.MASTER = MASTER;
    gsap.ticker.lagSmoothing(0);

    // persistent background layer(s)
    const bgLayer = $('div', 'bg', '', 'position:absolute;inset:0;overflow:hidden;background:' + (spec.bgColor || C.deep), cam);
    const mkApi = (root, tl, at, dur, p, seed, meta) => ({
      R: root, tl, p, W, H, u, at, dur, lang, rtl, C, $, words: API.words, line: API.line, gsap,
      rng: mulberry(seed), S: n => n * u,
      cue: (type, rel, vol) => API.CUES.push({ t: +(at + rel).toFixed(3), type, vol: vol == null ? 1 : vol }),
      ctr: (css) => $('div', 'ctr', '', 'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;' + (css || ''), root),
      beat: i => (spec.beatOffset || 0) + i * 60 / (spec.bpm || 120), asset: k => (spec.assets || {})[k] || k,
      T: k => (p.t && p.t[k]) || k
    });

    API.mkApi = mkApi;
    if (spec.bg) { // background motion lives for the whole video
      const meta = REG[spec.bg.motion]; if (meta) { const tl = gsap.timeline(); const a = mkApi(bgLayer, tl, 0, spec.duration, Object.assign({}, meta.meta.params, spec.bg.params), 7, meta.meta); meta.fn(a); MASTER.add(tl, 0); }
    }
    const layer = $('div', 'scenes', '', 'position:absolute;inset:0', cam);
    (spec.scenes || []).forEach((s, i) => {
      const R = REG[s.motion]; if (!R) throw new Error('unknown motion ' + s.motion);
      const root = $('div', 'sc', '', `position:absolute;inset:0;overflow:${s.overflow || 'hidden'};visibility:hidden;z-index:${s.z || (R.meta.cat === 'Transitions' ? 50 : 10)}`, layer);
      const tl = gsap.timeline();
      if (s.dy) { root.style.top = (s.dy * u) + 'px'; root.style.bottom = (-s.dy * u) + 'px'; }
      const p = Object.assign({}, R.meta.params, s.params || {}); if (ST) Object.keys(p).forEach(k => { if (!(s.params && k in s.params)) p[k] = remap(p[k]); });
      const a = mkApi(root, tl, s.at, s.dur, p, s.seed || (i + 1) * 977, R.meta);
      const nBefore = API.CUES.length;
      R.fn(a);
      // beat lock: shift the scene's content so its first impact/bass cue lands exactly on s.lock (absolute seconds)
      let shift = 0; if (s.lock != null) { const hit = API.CUES.slice(nBefore).find(c => c.type === 'impact' || c.type === 'bass'); if (hit) { shift = s.lock - hit.t; API.CUES.slice(nBefore).forEach(c => { c.t = +(c.t + shift).toFixed(3); }); } }
      MASTER.set(root, { visibility: 'visible' }, s.at).set(root, { visibility: 'hidden' }, s.at + s.dur - 0.0001); // hard cuts, no fades
      const isTr = R.meta.cat === 'Transitions';
      if (s.cam !== false && !isTr && s.cam !== undefined || (!isTr && s.cam === undefined)) { // continuous camera: explicit, or a slow ambient push so no frame is ever dead
        const dirn = i % 2 ? -1 : 1, c0 = s.cam || { from: { scale: 1 }, to: { scale: 1.09, rotation: .8 * dirn, x: 14 * dirn * u }, ease: 'none' };
        const f = Object.assign({ scale: 1, x: 0, y: 0, rotation: 0 }, c0.from), t = Object.assign({ scale: 1.08, x: 0, y: 0, rotation: 0 }, c0.to);
        gsap.set(root, f); tl.fromTo(root, f, Object.assign({}, t, { duration: s.dur, ease: c0.ease || 'power1.inOut', immediateRender: false }), 0);
      }
      (s.shake || []).forEach(k => { const r = mulberry(k.seed || 5), n = Math.round((k.dur || .35) * 30), amp = (k.amp || 14) * u; for (let j = 0; j < n; j++) { const f = 1 - j / n; tl.set(cam, { x: (r() - .5) * 2 * amp * f, y: (r() - .5) * 2 * amp * f, rotation: (r() - .5) * 1.2 * f }, k.t + j / 30); } tl.set(cam, { x: 0, y: 0, rotation: 0 }, k.t + n / 30); });
      MASTER.add(tl, s.at + shift);
    });
    // chrome: logo + fixed Mali number (owner rule). Variants so it does not look identical in every ad.
    if (spec.chrome !== false) {
      const v = spec.chromeStyle || (ST && ST.chrome) || 'pill', K = Object.assign({ ink: '#fff', bg: 'rgba(0,20,60,.55)', line: 'rgba(255,255,255,.18)', acc: C.green, accInk: '#fff' }, (ST && ST.chromeColors) || {});
      const logo = `<img src="${spec.assets && spec.assets.logo || 'assets/logo.png'}" style="width:${54 * u}px;height:${54 * u}px;border-radius:50%">`;
      // spec.chromeContrast='auto' (003-R02): the renderer samples the real pixels under the header strip per scene and flips the chrome text/rules between light and dark (window.setChromeTone), so the logo text never vanishes on black or on paper.
      const tx = (sz, extra) => `font-size:${sz * u}px;font-weight:900;color:${K.ink};${extra || ''}`;
      const top = (fmt === 'vertical' ? 120 : 40) * u; let ch;
      if (v === 'bar') { ch = $('div', 'chrome', `<div style="display:flex;align-items:center;gap:${14 * u}px">${logo}<b style="${tx(30, 'letter-spacing:2px')}">STAR NET</b></div><b style="${tx(30)};direction:ltr">+223 74646158</b>`, `position:absolute;left:${60 * u}px;right:${60 * u}px;top:${top}px;display:flex;justify-content:space-between;align-items:center;padding-bottom:${14 * u}px;border-bottom:${3 * u}px solid ${K.ink};z-index:30;direction:ltr`, cam); }
      else if (v === 'tag') { ch = $('div', 'chrome', `<div style="display:flex;align-items:center;gap:${12 * u}px">${logo}<b style="${tx(28)}">STAR NET</b></div><div style="${tx(26)};direction:ltr;border:${3 * u}px solid ${K.ink};padding:${2 * u}px ${12 * u}px;margin-top:${8 * u}px;background:${K.bg}">+223 74646158</div>`, `position:absolute;${rtl ? 'right' : 'left'}:${56 * u}px;top:${top}px;display:flex;flex-direction:column;align-items:${rtl ? 'flex-end' : 'flex-start'};z-index:30;direction:ltr`, cam); }
      else if (v === 'plain') { ch = $('div', 'chrome', `<div style="display:flex;align-items:center;gap:${12 * u}px">${logo}<b style="${tx(30, 'letter-spacing:3px')}">STAR <span style="color:${K.acc}">NET</span></b></div><div style="${tx(26)};opacity:.85;direction:ltr;letter-spacing:2px">+223 74646158</div>`, `position:absolute;left:0;right:0;top:${top}px;display:flex;flex-direction:column;align-items:center;gap:${6 * u}px;z-index:30;direction:ltr`, cam); }
      else { ch = $('div', 'chrome', '', `position:absolute;left:0;right:0;top:${top}px;display:flex;flex-direction:column;align-items:center;gap:${10 * u}px;z-index:30;direction:ltr`, cam);
        $('div', '', `${logo}<b style="font-size:${34 * u}px;font-weight:900;letter-spacing:1px;color:${K.ink}">STAR <span style="color:${C.lime}">NET</span></b>`, `display:flex;align-items:center;gap:${12 * u}px;padding:${8 * u}px ${24 * u}px ${8 * u}px ${10 * u}px;border-radius:99px;background:${K.bg};border:1px solid ${K.line}`, ch);
        $('div', '', `<span style="display:inline-block;width:${14 * u}px;height:${14 * u}px;border-radius:50%;background:${C.lime};margin-right:${10 * u}px"></span>+223 74646158`, `font-size:${28 * u}px;font-weight:800;padding:${4 * u}px ${22 * u}px;border-radius:99px;background:${K.acc};color:${K.accInk};box-shadow:0 0 ${24 * u}px rgba(8,135,68,.5)`, ch); }
      if (spec.chromeContrast === 'auto') { const els = [...ch.querySelectorAll('*')].filter(e => e.style.color); window.setChromeTone = dark => { const c = dark ? '#ffffff' : '#111111'; els.forEach(e => { e.style.color = c; }); if (v === 'bar') ch.style.borderBottomColor = c; }; window.__chromeEl = ch; }
      if (spec.chromeHide) spec.chromeHide.forEach(([a, b]) => { MASTER.set(ch, { autoAlpha: 0 }, a).set(ch, { autoAlpha: 1 }, b); });
    }
    MASTER.add(gsap.set({}, {}), spec.duration); // fixed length
    API.cam = cam; API.W = W; API.H = H;
    return { W, H, duration: spec.duration, cues: API.CUES.concat(spec.cues || []).sort((a, b) => a.t - b.t) };
  };
  window.setT = t => { API.MASTER.time(t, false); };
})();
