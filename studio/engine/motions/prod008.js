/* Production scenes for order 008 (STAR NET Tips 001/002, Products 001). These are one-off edits of three real videos built on the existing engine,
 * NOT a motion library: each registers a single whole-video body scene (the signature close is a separate scene in the spec).
 * Facts come only from Starlink Help Center pages (see studio/research/008-official-sources.md). Photos: licensed, credited on screen. */
(function () {
  const M = window.MOTION, { register } = M; const L = '../intel/library/licensed/';
  const SVGNS = 'http://www.w3.org/2000/svg';
  const kit = a => {
    const u = a.u, W = a.W, H = a.H, R = a.R, tl = a.tl, gs = window.gsap;
    const T = (t, css, par) => a.$('div', '', t, `position:absolute;left:0;right:0;text-align:center;direction:rtl;font-family:Cairo,sans-serif;font-weight:800;line-height:1.3;${css}`, par || R);
    const sec = (css, t0, t1) => { const d = a.$('div', '', '', `position:absolute;inset:0;overflow:hidden;visibility:hidden;${css || ''}`, R); tl.set(d, { visibility: 'visible' }, t0); tl.set(d, { visibility: 'hidden' }, t1); return d; };
    const photo = (par, src, css, kb, t0, dur) => { const d = a.$('div', '', '', `position:absolute;background:#000 url(${src}) center/cover no-repeat;${css}`, par); if (kb) tl.fromTo(d, { scale: kb[0] }, { scale: kb[1], duration: dur, ease: 'none', transformOrigin: kb[2] || '50% 50%' }, t0); return d; };
    const cr = (par, txt, col) => a.$('div', '', txt, `position:absolute;left:${24 * u}px;right:${24 * u}px;bottom:${22 * u}px;text-align:center;direction:rtl;font-family:Cairo,sans-serif;font-size:${23 * u}px;color:${col || 'rgba(255,255,255,.82)'};text-shadow:0 2px 8px rgba(0,0,0,.85);z-index:40;line-height:1.35`, par);
    const pop = (el, t, o) => tl.fromTo(el, Object.assign({ y: 50 * u, opacity: 0 }, o && o.from), Object.assign({ y: 0, opacity: 1, duration: .5, ease: 'power3.out' }, o && o.to), t);
    const svg = (par, vb, css) => { const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', vb); s.style.cssText = `position:absolute;${css}`; par.appendChild(s); return s; };
    const el = (par, tag, at) => { const e = document.createElementNS(SVGNS, tag); Object.entries(at || {}).forEach(([k, v]) => e.setAttribute(k, v)); par.appendChild(e); return e; };
    return { u, W, H, R, tl, gs, T, sec, photo, cr, pop, svg, el };
  };
  // shared sky/dish/tree/satellite diagram (T1 step 3, T2 obstructions). blocked: 0..1 how much of the view is covered by the tree
  const skyDiagram = (a, K, par, x, y, w, h, opt) => {
    const { u, tl, svg, el } = K; const s = svg(par, '0 0 600 520', `left:${x}px;top:${y}px;width:${w}px;height:${h}px;overflow:visible`);
    const ink = opt.ink || '#fff', cone = opt.cone || '#26d0ff', bad = opt.bad || '#ff5a67';
    el(s, 'path', { d: 'M20 470 H580', stroke: ink, 'stroke-width': 6, 'stroke-linecap': 'round', opacity: .7 });
    el(s, 'path', { d: 'M300 470 V380', stroke: ink, 'stroke-width': 8, 'stroke-linecap': 'round' });
    const cn = el(s, 'path', { d: 'M300 372 L90 40 Q300 -30 510 40 Z', fill: cone, opacity: 0 }); // field of view
    const dish = el(s, 'ellipse', { cx: 300, cy: 372, rx: 52, ry: 12, fill: ink, transform: 'rotate(-12 300 372)' });
    const treeG = el(s, 'g', { opacity: 0 }); el(treeG, 'rect', { x: 128, y: 330, width: 18, height: 140, rx: 6, fill: '#7a5a3a' }); el(treeG, 'circle', { cx: 137, cy: 290, r: 78, fill: '#2f8f4e' }); el(treeG, 'circle', { cx: 100, cy: 330, r: 52, fill: '#27783f' }); el(treeG, 'circle', { cx: 175, cy: 322, r: 56, fill: '#27783f' });
    const blockPoly = el(s, 'path', { d: 'M90 40 L300 372 L170 190 Z', fill: bad, opacity: 0 });
    const sat = [0, 1, 2].map(i => el(s, 'circle', { r: 9, fill: '#ffd24a', opacity: 0 }));
    const o = { v: 0 }; const ap = () => { sat.forEach((c, i) => { const k = ((o.v * 1.0 + i / 3) % 1); const ang = Math.PI * (1.04 - k * 1.08); const cx = 300 + Math.cos(ang) * 255, cy = 372 - Math.sin(ang) * 330; c.setAttribute('cx', cx); c.setAttribute('cy', cy); }); };
    tl.fromTo(cn, { opacity: 0 }, { opacity: opt.coneOp || .26, duration: .5 }, opt.t0);
    tl.fromTo(sat.map(c => c), { opacity: 0 }, { opacity: 1, duration: .3 }, opt.t0 + .2);
    tl.to(o, { v: 1, duration: opt.dur, ease: 'none', onUpdate: ap }, opt.t0); ap();
    if (opt.tree) { tl.fromTo(treeG, { opacity: 0, scale: .6, transformOrigin: '137px 470px' }, { opacity: 1, scale: 1, duration: .6, ease: 'back.out(1.6)' }, opt.tree); tl.fromTo(blockPoly, { opacity: 0 }, { opacity: .55, duration: .4 }, opt.tree + .5); }
    return s;
  };

  /* ===== STAR NET Tips 001: suddenly offline - check 3 things (dark navy / cyan, stacked step cards) ===== */
  register({ id: 'prod8.tips001', cat: 'إنتاج 008', name: 'STAR NET Tips 001: جهاز ستارلينك متوقف؟ (جسم الفيديو)', dur: 16.4, params: {} }, a => {
    const K = kit(a), { u, W, H, R, tl, T, sec, photo, cr, pop } = K; const NAVY = '#07101f', CY = '#26d0ff', GOLD = '#ffd24a';
    R.style.background = NAVY; a.$('div', '', '', `position:absolute;inset:0;background:radial-gradient(90% 60% at 50% 30%,#10264a,${NAVY})`, R);
    // 1 hook 0-3.2
    const s1 = sec('', 0, 3.2); photo(s1, L + 'starlink-dish/spacex-starlink-user-terminal-v2-51740775162.jpg', `inset:0;filter:saturate(.9) brightness(.68)`, [1.25, 1.05, '50% 30%'], 0, 3.2);
    a.$('div', '', '', `position:absolute;inset:0;background:linear-gradient(180deg,rgba(7,16,31,.2),rgba(7,16,31,.88) 60%)`, s1);
    const dot = a.$('div', '', '', `position:absolute;left:${W / 2 - 34 * u}px;top:${H * .30}px;width:${68 * u}px;height:${68 * u}px;border-radius:50%;background:#ff4d5e;box-shadow:0 0 ${50 * u}px #ff4d5e`, s1); tl.fromTo(dot, { scale: .3, opacity: 0 }, { scale: 1, opacity: 1, duration: .35, ease: 'back.out(3)' }, .05); tl.to(dot, { opacity: .25, duration: .22, repeat: 5, yoyo: true, ease: 'none' }, .5);
    const h1 = T('جهاز ستارلينك', `top:${H * .41}px;font-size:${112 * u}px;color:#fff`, s1), h2 = T('متوقف؟', `top:${H * .48}px;font-size:${230 * u}px;color:${GOLD};text-shadow:0 0 ${60 * u}px rgba(255,210,74,.45)`, s1);
    pop(h1, .15); tl.fromTo(h2, { scale: 2.2, opacity: 0 }, { scale: 1, opacity: 1, duration: .45, ease: 'power4.out' }, .35);
    const chip = T('افحص 3 أشياء فقط', `top:${H * .70}px;font-size:${66 * u}px;color:#07101f`, s1); chip.style.cssText += `left:${W * .18}px;right:${W * .18}px;background:${CY};border-radius:${60 * u}px;padding:${8 * u}px 0`; pop(chip, 1.5);
    cr(s1, 'صورة: jurvetson · Wikimedia Commons · CC BY 2.0 · تعتيم وقصّ'); a.cue('impact', .1, .5); a.cue('riser', 0, .25); a.cue('pop', 1.55, .4);
    // progress dots
    const prog = sec('z-index:30', 3.2, 16.4); const dots = [0, 1, 2].map(i => { const d = a.$('div', '', String(i + 1), `position:absolute;top:${H * .152}px;left:${W / 2 + (i - 1) * 120 * u - 30 * u}px;width:${60 * u}px;height:${60 * u}px;border-radius:50%;border:${4 * u}px solid ${CY};color:#fff;font:800 ${34 * u}px/${52 * u}px Cairo;text-align:center`, prog); return d; });
    const stepAt = [3.2, 7.8, 12.2]; dots.forEach((d, i) => { tl.set(d, { background: 'rgba(38,208,255,0)' }, 3.2); tl.to(d, { background: CY, color: '#07101f', duration: .25 }, stepAt[i]); });
    const card = (t0, t1, src, kb, num, title, sub, credit) => {
      const s = sec('', t0, t1 + .01); const w = W * .88;
      const p = a.$('div', '', '', `position:absolute;left:${(W - w) / 2}px;top:${H * .222}px;width:${w}px;height:${H * .27}px;border-radius:${36 * u}px;overflow:hidden;box-shadow:0 ${20 * u}px ${60 * u}px rgba(0,0,0,.55);border:${3 * u}px solid rgba(38,208,255,.55)`, s);
      photo(p, src, 'inset:0', kb, t0, t1 - t0); cr(p, credit);
      tl.fromTo(p, { y: H * .6, opacity: 0 }, { y: 0, opacity: 1, duration: .55, ease: 'power3.out' }, t0);
      const nb = T(String(num), `top:${H * .52}px;left:auto;right:${W * .06}px;width:${130 * u}px;height:${130 * u}px;border-radius:50%;background:${GOLD};color:#07101f;font-size:${96 * u}px;line-height:${128 * u}px`, s); pop(nb, t0 + .25, { from: { scale: .2 }, to: { scale: 1, ease: 'back.out(2.5)' } });
      const tt = T(title, `top:${H * .525}px;left:${W * .06}px;right:${W * .06 + 150 * u}px;text-align:right;font-size:${86 * u}px;color:#fff`, s); pop(tt, t0 + .3);
      const sb = T(sub, `top:${H * .595}px;left:${W * .07}px;right:${W * .07}px;font-size:${50 * u}px;color:#cfe3ff;font-weight:600`, s); pop(sb, t0 + .5);
      return s;
    };
    const FOOT = 'المصدر: مركز مساعدة Starlink الرسمي';
    // step 1 power 3.2-7.8
    const c1 = card(3.2, 7.8, L + 'starlink-kit/starlink-lieferumfang-51227435151.jpg', [1.0, 1.18, '30% 60%'], 1, 'الطاقة', 'افصل السلك من الطرفين 10 ثوانٍ على الأقل، ثم أعد التوصيل. جرّب مقبساً آخر.', 'صورة: Tim Reckmann · Wikimedia Commons · CC BY 2.0 · قصّ وتكبير');
    { const pl = a.$('div', '', '', `position:absolute;left:0;right:0;top:${H * .70}px;height:${H * .18}px`, c1); const mk = (side) => a.$('div', '', '', `position:absolute;top:${50 * u}px;${side}:${W * .26}px;width:${W * .20}px;height:${96 * u}px;border-radius:${20 * u}px;background:${side === 'left' ? '#dfe9f7' : GOLD}`, pl); const A = mk('left'), B = mk('right');
      const num = T('10', `top:${-10 * u}px;font-size:${170 * u}px;color:${CY}`, pl); const o = { n: 0 }; tl.fromTo(A, { x: 0 }, { x: -W * .12, duration: .35, ease: 'power2.out' }, 4.5); tl.fromTo(B, { x: 0 }, { x: W * .12, duration: .35, ease: 'power2.out' }, 4.5); tl.to(o, { n: 10, duration: 1.8, ease: 'none', onUpdate: () => { num.textContent = String(10 - Math.round(o.n)); } }, 4.7); tl.to(A, { x: 0, duration: .3, ease: 'power2.in' }, 6.6); tl.to(B, { x: 0, duration: .3, ease: 'power2.in' }, 6.6); tl.fromTo(num, { opacity: 0 }, { opacity: 1, duration: .2 }, 4.6); tl.to(num, { opacity: 0, duration: .2 }, 6.5); }
    cr(c1, FOOT, 'rgba(255,255,255,.6)').style.bottom = `${150 * u}px`;
    a.cue('click', 4.5, .35); a.cue('click', 6.7, .45); a.cue('whoosh', 3.2, .3);
    // step 2 alerts 7.8-12.2
    const c2 = card(7.8, 12.2, L + 'starlink-kit/starlink-bedienungsanleitung-51228511365.jpg', [1.0, 1.15, '70% 40%'], 2, 'تنبيهات التطبيق', 'افتح تطبيق Starlink واقرأ التنبيهات، ثم اتبع الإجراء المقترح لكل تنبيه.', 'صورة: Tim Reckmann · Wikimedia Commons · CC BY 2.0 · قصّ وتكبير');
    { const ph = a.$('div', '', '', `position:absolute;left:${W / 2 - 230 * u}px;top:${H * .675}px;width:${460 * u}px;height:${H * .30}px;border-radius:${44 * u}px ${44 * u}px 0 0;background:#0c1830;border:${5 * u}px solid #5b86c9;border-bottom:none`, c2); const rows = [['تنبيه: عوائق', '#ff9f43'], ['تنبيه: كابل ضعيف', '#ff5a67'], ['تنبيه: تحديث', CY]]; rows.forEach((r, i) => { const d = T(r[0], `top:${(36 + i * 112) * u}px;left:${24 * u}px;right:${24 * u}px;font-size:${40 * u}px;color:#fff;background:${r[1]}33;border:${3 * u}px solid ${r[1]};border-radius:${18 * u}px;padding:${14 * u}px 0`, ph); pop(d, 8.6 + i * .5, { from: { x: 60 * u, y: 0 }, to: { x: 0, y: 0 } }); a.cue('pop', 8.6 + i * .5, .3); }); }
    cr(c2, 'أمثلة توضيحية على شكل التنبيهات — ' + FOOT, 'rgba(255,255,255,.6)').style.bottom = `${150 * u}px`;
    // step 3 obstructions 12.2-16.4
    const c3 = card(12.2, 16.4, L + 'starlink-dish/starlink-dish-20250111-101122.jpg', [1.15, 1.0, '40% 40%'], 3, 'السماء', 'تأكد أن لا شجرة أو مبنى أو عمود يحجب مجال رؤية الطبق.', 'صورة: Ka23 13 · Wikimedia Commons · CC BY 4.0 · قصّ وتكبير');
    skyDiagram(a, K, c3, W / 2 - 250 * u, H * .64, 500 * u, 433 * u, { t0: 13.0, dur: 3.2, tree: 14.0, ink: '#fff' });
    cr(c3, FOOT, 'rgba(255,255,255,.6)').style.bottom = `${150 * u}px`;
    a.cue('pop', 12.5, .3); a.cue('bell:587.3', 14.05, .3);
  });

  /* ===== STAR NET Tips 002: why does the internet drop while the plan is active (cream paper / diagram, side-by-side) ===== */
  register({ id: 'prod8.tips002', cat: 'إنتاج 008', name: 'STAR NET Tips 002: لماذا ينقطع الإنترنت؟ (جسم الفيديو)', dur: 19.0, params: {} }, a => {
    const K = kit(a), { u, W, H, R, tl, T, sec, photo, cr, pop, svg, el } = K; const PAPER = '#f4eddd', INK = '#12284a', AMB = '#e88a1a', RED = '#d6384a', GRN = '#1f9d63';
    R.style.background = PAPER; a.$('div', '', '', `position:absolute;inset:0;background:radial-gradient(80% 50% at 50% 0%,#fff8e8,${PAPER})`, R);
    const band = (t, col) => { const b = a.$('div', '', '', `position:absolute;top:0;bottom:0;left:0;width:${W * 1.3}px;background:${col};z-index:60;visibility:hidden;transform:skewX(-12deg)`, R); tl.set(b, { visibility: 'visible' }, t); tl.fromTo(b, { x: -W * 1.5 }, { x: W * 1.5, duration: .55, ease: 'power2.inOut' }, t); tl.set(b, { visibility: 'hidden' }, t + .56); a.cue('whoosh', t, .3); };
    // 1 hook 0-3.6: half-bleed photo + question
    const s1 = sec('', 0, 3.9); const ph = a.$('div', '', '', `position:absolute;left:0;right:0;top:0;height:${H * .57}px;overflow:hidden;border-radius:0 0 ${60 * u}px ${60 * u}px`, s1); photo(ph, L + 'starlink-dish/a-bright-new-day-for-broadband-starlink-51016637753.jpg', 'inset:0', [1.35, 1.08, '50% 25%'], 0, 3.9); cr(ph, 'صورة: Steve Jurvetson · Wikimedia Commons · CC BY 2.0 · قصّ وتكبير'); tl.fromTo(ph, { y: -H * .3 }, { y: 0, duration: .6, ease: 'power3.out' }, 0);
    const q1 = T('الاشتراك نشط…', `top:${H * .60}px;font-size:${108 * u}px;color:${INK}`, s1), q2 = T('والإنترنت يقطع؟', `top:${H * .675}px;font-size:${134 * u}px;color:${RED}`, s1); pop(q1, .4); tl.fromTo(q2, { scale: 1.6, opacity: 0 }, { scale: 1, opacity: 1, duration: .45, ease: 'power4.out' }, .7);
    const wf = svg(s1, '0 0 120 100', `left:${W / 2 - 70 * u}px;top:${H * .80}px;width:${160 * u}px;height:${132 * u}px`); [[18, 30, .95], [34, 50, .95], [50, 70, .95]].forEach(([r, y, o], i) => { const p = el(wf, 'path', { d: `M${60 - r * 1.2} ${70 - r * .55} A ${r * 1.5} ${r * 1.5} 0 0 1 ${60 + r * 1.2} ${70 - r * .55}`, fill: 'none', stroke: INK, 'stroke-width': 8, 'stroke-linecap': 'round' }); tl.fromTo(p, { opacity: 0 }, { opacity: 1, duration: .08, repeat: 7, yoyo: true, ease: 'none' }, 1.2 + i * .18); }); el(wf, 'circle', { cx: 60, cy: 76, r: 7, fill: INK });
    a.cue('impact', .1, .4); a.cue('pluck:330', 1.0, .3); a.cue('pluck:262', 1.25, .3);
    band(3.55, INK);
    // 2 obstruction diagram 3.9-9.4
    const s2 = sec('', 3.9, 9.6); const t2 = T('السبب الأول: العوائق', `top:${H * .14}px;font-size:${84 * u}px;color:${INK}`, s2); pop(t2, 4.2);
    const bx = a.$('div', '', '', `position:absolute;left:${W * .06}px;right:${W * .06}px;top:${H * .22}px;height:${H * .47}px;border-radius:${40 * u}px;background:linear-gradient(180deg,#7bbcf2,#cfe9fb);box-shadow:0 ${14 * u}px ${40 * u}px rgba(18,40,74,.25);overflow:hidden`, s2); tl.fromTo(bx, { scale: .85, opacity: 0 }, { scale: 1, opacity: 1, duration: .5, ease: 'back.out(1.4)' }, 4.2);
    skyDiagram(a, K, bx, W * .06 + 20 * u, 30 * u, W * .88 - 40 * u, H * .43, { t0: 4.7, dur: 4.5, tree: 5.8, ink: INK, cone: '#ffffff', coneOp: .35, bad: RED });
    const note = T('عائق مستمر في مجال الرؤية = انقطاعات متكررة', `top:${H * .715}px;left:${W * .08}px;right:${W * .08}px;font-size:${56 * u}px;color:${INK}`, s2); pop(note, 6.6);
    const note2 = T('أما العائق الصغير العابر فلا يُلاحَظ عادةً', `top:${H * .81}px;left:${W * .08}px;right:${W * .08}px;font-size:${46 * u}px;color:#46618b;font-weight:600`, s2); pop(note2, 7.4);
    cr(s2, 'المصدر: مركز مساعدة Starlink — «How to fix obstructions» · رسم توضيحي مبسّط', 'rgba(18,40,74,.7)');
    a.cue('pop', 4.2, .3); a.cue('bell:392', 6.0, .3); a.cue('click', 6.6, .3);
    band(9.4, AMB);
    // 3 placement 9.8-14.4: compare real open place vs bad
    const s3 = sec('', 9.8, 14.6); const t3 = T('مكان التركيب يصنع الفرق', `top:${H * .14}px;font-size:${84 * u}px;color:${INK}`, s3); pop(t3, 10.1);
    const mk = (x, srcCss, tag, col, t) => { const w = W * .43; const c = a.$('div', '', '', `position:absolute;left:${x}px;top:${H * .23}px;width:${w}px;height:${H * .41}px;border-radius:${32 * u}px;overflow:hidden;background:#dfe7f2;box-shadow:0 ${14 * u}px ${36 * u}px rgba(18,40,74,.25)`, s3); tl.fromTo(c, { y: 120 * u, opacity: 0 }, { y: 0, opacity: 1, duration: .5, ease: 'power3.out' }, t); const g = T(tag, `bottom:${0}px;top:auto;font-size:${46 * u}px;color:#fff;background:${col};padding:${12 * u}px 0`, c); return c; };
    const good = mk(W * .05, '', '✔ مكان مفتوح', GRN, 10.4); photo(good, L + 'starlink-dish/starlink-dish-20250111-101122.jpg', `inset:0;bottom:${80 * u}px`, [1.25, 1.0, '40% 40%'], 10.4, 4); good.appendChild((() => { const c = document.createElement('div'); c.style.cssText = 'display:none'; return c; })());
    const bad = mk(W * .52, '', '✘ حجب جزئي', RED, 10.7); { const sv = svg(bad, '0 0 300 300', `inset:0;width:100%;height:${H * .41 - 80 * u}px`); el(sv, 'rect', { width: 300, height: 300, fill: '#bcd7ef' }); el(sv, 'rect', { x: 150, y: 70, width: 150, height: 230, fill: '#b9a089' }); el(sv, 'rect', { x: 165, y: 90, width: 28, height: 40, fill: '#7d6a58' }); el(sv, 'rect', { x: 205, y: 90, width: 28, height: 40, fill: '#7d6a58' }); el(sv, 'ellipse', { cx: 110, cy: 255, rx: 38, ry: 9, fill: INK, transform: 'rotate(-12 110 255)' }); el(sv, 'path', { d: 'M110 262 V300', stroke: INK, 'stroke-width': 6 }); el(sv, 'path', { d: 'M110 245 L35 20 L200 20 Z', fill: '#fff', opacity: .35 }); el(sv, 'path', { d: 'M110 245 L200 20 L150 70 Z', fill: RED, opacity: .55 }); }
    cr(good, 'صورة: Ka23 13 · Wikimedia Commons · CC BY 4.0 · قصّ وتكبير').style.bottom = `${92 * u}px`;
    const acts = [['انقل الطبق إلى مكان مفتوح', .0], ['ارفعه فوق العائق بحامل مناسب', .5], ['أزل الفرع إذا أمكن بأمان', 1.0]]; acts.forEach(([t, d], i) => { const r = T('•  ' + t, `top:${H * .68 + i * 100 * u}px;left:${W * .1}px;right:${W * .1}px;font-size:${54 * u}px;color:${INK};text-align:right`, s3); pop(r, 11.4 + d + i * .3, { from: { x: 70 * u, y: 0 }, to: { x: 0, y: 0 } }); a.cue('pop', 11.4 + d + i * .3, .25); });
    cr(s3, 'المصدر: مركز مساعدة Starlink — إن لم تستطع التركيب بأمان فاطلب مساعدة مختصّ', 'rgba(18,40,74,.7)');
    band(14.4, GRN);
    // 4 not only obstructions 14.8-19
    const s4 = sec('', 14.8, 19.0); const t4 = T('وليست العوائق وحدها!', `top:${H * .14}px;font-size:${88 * u}px;color:${INK}`, s4); pop(t4, 15.1);
    const chips = [['⛈', 'طقس قوي', 'مطر غزير أو رياح قوية قد تقطع الاتصال لحظات'], ['🔌', 'كابل متضرر', 'ثني حاد أو تلف أو منفذ مرتخٍ'], ['📶', 'واي فاي الراوتر', 'مكان الراوتر والحواجز والأجهزة الكثيرة'], ['📱', 'تنبيهات التطبيق', 'ابدأ منها لمعرفة السبب']];
    chips.forEach((c, i) => { const y = H * .23 + i * H * .155; const d = a.$('div', '', '', `position:absolute;left:${W * .07}px;right:${W * .07}px;top:${y}px;height:${H * .135}px;border-radius:${34 * u}px;background:#fff;box-shadow:0 ${10 * u}px ${30 * u}px rgba(18,40,74,.16);direction:rtl;display:flex;align-items:center;gap:${24 * u}px;padding:0 ${30 * u}px;border-right:${14 * u}px solid ${[AMB, RED, '#2d79d8', GRN][i]}`, s4); a.$('div', '', c[0], `font-size:${70 * u}px;line-height:1`, d); const tx = a.$('div', '', `<div style="font:800 ${50 * u}px Cairo;color:${INK}">${c[1]}</div><div style="font:600 ${34 * u}px/1.3 Cairo;color:#46618b">${c[2]}</div>`, 'flex:1', d); pop(d, 15.4 + i * .5, { from: { x: 120 * u, y: 0 }, to: { x: 0, y: 0 } }); a.cue('pop', 15.4 + i * .5, .3); });
    cr(s4, 'المصدر: مركز مساعدة Starlink — «Intermittent Internet»', 'rgba(18,40,74,.7)');
  });

  /* ===== STAR NET Products 001: can Starlink Mini run on a portable battery? (graphite / amber spec cards, big numbers) ===== */
  register({ id: 'prod8.products001', cat: 'إنتاج 008', name: 'STAR NET Products 001: ميني ببطارية محمولة؟ (جسم الفيديو)', dur: 20.0, params: {} }, a => {
    const K = kit(a), { u, W, H, R, tl, T, sec, photo, cr, pop, svg, el } = K; const BG = '#0d0f14', AM = '#ffb020', WH = '#f4f6fb', GRN = '#35d07f', RED = '#ff5a67';
    R.style.background = BG; photo(R, L + 'starlink-kit/starlink-karton-51227433576.jpg', 'inset:0;filter:brightness(.28) saturate(.6);opacity:.65', [1.1, 1.0, '60% 40%'], 0, 20); a.$('div', '', '', `position:absolute;inset:0;background:linear-gradient(180deg,rgba(13,15,20,.55),rgba(13,15,20,.92))`, R); cr(R, '', ''); 
    const credit = a.$('div', '', 'خلفية: Tim Reckmann · Wikimedia Commons · CC BY 2.0 · تعتيم وقصّ', `position:absolute;left:${24 * u}px;right:${24 * u}px;bottom:${22 * u}px;text-align:center;direction:rtl;font:${22 * u}px Cairo;color:rgba(255,255,255,.55);z-index:60`, R);
    const disc = a.$('div', '', 'معلومات عامة من Starlink — لا نعرض أي منتج للبيع هنا', `position:absolute;left:${24 * u}px;right:${24 * u}px;bottom:${64 * u}px;text-align:center;direction:rtl;font:700 ${27 * u}px Cairo;color:${AM};z-index:60;opacity:0`, R); tl.to(disc, { opacity: 1, duration: .4 }, 3.8);
    // 1 hook 0-3.6
    const s1 = sec('', 0, 3.8); const mini = a.$('div', '', '', `position:absolute;left:${W * .1}px;right:${W * .1}px;top:${H * .17}px;height:${H * .30}px;background:url(assets/starlink-mini.png) center/contain no-repeat;filter:drop-shadow(0 ${30 * u}px ${50 * u}px rgba(0,0,0,.7))`, s1); tl.fromTo(mini, { scale: .6, rotation: -8, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: .8, ease: 'back.out(1.6)' }, 0);
    const q1 = T('هل يعمل Starlink Mini', `top:${H * .50}px;font-size:${82 * u}px;color:${WH};direction:ltr`, s1); q1.style.direction = 'rtl'; q1.innerHTML = 'هل يعمل <bdi dir="ltr">Starlink Mini</bdi>'; const q2 = T('ببطارية محمولة؟', `top:${H * .575}px;font-size:${136 * u}px;color:${AM}`, s1); pop(q1, .5); tl.fromTo(q2, { scale: 1.8, opacity: 0 }, { scale: 1, opacity: 1, duration: .45, ease: 'power4.out' }, .8);
    const bat = svg(s1, '0 0 200 100', `left:${W / 2 - 110 * u}px;top:${H * .74}px;width:${220 * u}px;height:${110 * u}px`); el(bat, 'rect', { x: 8, y: 14, width: 164, height: 72, rx: 12, fill: 'none', stroke: WH, 'stroke-width': 7 }); el(bat, 'rect', { x: 176, y: 36, width: 16, height: 28, rx: 5, fill: WH }); const lv = [0, 1, 2].map(i => el(bat, 'rect', { x: 22 + i * 50, y: 26, width: 40, height: 48, rx: 6, fill: AM, opacity: 0 })); lv.forEach((r, i) => tl.to(r, { opacity: 1, duration: .1 }, 1.4 + i * .35));
    a.cue('impact', .2, .45); a.cue('pluck:262', 1.4, .3); a.cue('pluck:330', 1.75, .3); a.cue('pluck:392', 2.1, .3);
    // transition: vertical panels
    const panel = (t, col) => { [0, 1, 2, 3].forEach(i => { const p = a.$('div', '', '', `position:absolute;top:0;bottom:0;left:${i * W / 4}px;width:${W / 4 + 2}px;background:${col};z-index:50;visibility:hidden`, R); tl.set(p, { visibility: 'visible' }, t); tl.fromTo(p, { scaleY: 0, transformOrigin: i % 2 ? '50% 0' : '50% 100%' }, { scaleY: 1, duration: .25, ease: 'power2.in' }, t + i * .05); tl.to(p, { scaleY: 0, duration: .25, ease: 'power2.out', transformOrigin: i % 2 ? '50% 100%' : '50% 0' }, t + .32 + i * .05); tl.set(p, { visibility: 'hidden' }, t + .7); }); a.cue('whoosh', t, .3); };
    panel(3.5, AM);
    // 2 three official power paths 4.0-9.4
    const s2 = sec('', 3.85, 9.6); const t2 = T('نعم… بشروط', `top:${H * .14}px;font-size:${100 * u}px;color:${AM}`, s2); pop(t2, 4.1);
    const paths = [['🔌', 'مصدر Starlink الأصلي', 'الكابل والمزوّد المرفقان بالجهاز'], ['🔋', 'كابل USB-C + مصدر 100 واط', 'مصدر USB-C بقدرة 100 واط (20 فولت / 5 أمبير)'], ['🚗', 'محوّل السيارة الرسمي', 'Mini Car Adapter من Starlink']];
    paths.forEach((p, i) => { const y = H * .25 + i * H * .165; const d = a.$('div', '', '', `position:absolute;left:${W * .07}px;right:${W * .07}px;top:${y}px;height:${H * .145}px;border-radius:${30 * u}px;background:rgba(255,255,255,.07);border:${3 * u}px solid rgba(255,176,32,.55);direction:rtl;display:flex;align-items:center;gap:${24 * u}px;padding:0 ${28 * u}px;backdrop-filter:blur(6px)`, s2); a.$('div', '', p[0], `font-size:${74 * u}px;line-height:1`, d); a.$('div', '', `<div style="font:800 ${48 * u}px Cairo;color:${WH}">${p[1]}</div><div style="font:600 ${32 * u}px/1.3 Cairo;color:#b8c2d6">${p[2]}</div>`, 'flex:1', d); pop(d, 4.5 + i * .55, { from: { x: -130 * u, y: 0 }, to: { x: 0, y: 0 } }); a.cue('pop', 4.5 + i * .55, .3); });
    const sp = T('مدخل الطاقة: 12–48 فولت DC، 60 واط', `top:${H * .765}px;left:${W * .07}px;right:${W * .07}px;font-size:${44 * u}px;color:${WH};font-weight:600`, s2); sp.style.direction = 'rtl'; pop(sp, 6.4);
    const src = T('المصدر: مركز مساعدة Starlink — «supported power sources on Starlink Mini»', `top:${H * .84}px;left:${W * .07}px;right:${W * .07}px;font-size:${28 * u}px;color:rgba(255,255,255,.6);font-weight:500`, s2); pop(src, 6.6);
    panel(9.3, WH);
    // 3 the 100W rule 9.7-15.3
    const s3 = sec('', 9.65, 15.4); const t3 = T('القاعدة المهمة', `top:${H * .13}px;font-size:${70 * u}px;color:${WH}`, s3); pop(t3, 9.9);
    const big = T('100W', `top:${H * .19}px;font-size:${330 * u}px;color:${AM};text-shadow:0 0 ${80 * u}px rgba(255,176,32,.5);direction:ltr`, s3); tl.fromTo(big, { scale: 2.2, opacity: 0 }, { scale: 1, opacity: 1, duration: .55, ease: 'power4.out' }, 10.0);
    const sub = T('مصدر USB-C PD · 20 فولت / 5 أمبير', `top:${H * .385}px;font-size:${52 * u}px;color:${WH};font-weight:700`, s3); pop(sub, 10.6);
    const rows = [['65 واط', 'لا يعمل', RED, '✘'], ['من 66 إلى 99 واط', 'لا يعمل', RED, '✘'], ['100 واط فأكثر', 'القدرة المطلوبة', GRN, '✔']];
    rows.forEach((r, i) => { const y = H * .48 + i * H * .105; const d = a.$('div', '', '', `position:absolute;left:${W * .08}px;right:${W * .08}px;top:${y}px;height:${H * .09}px;border-radius:${24 * u}px;background:${r[2]}22;border:${3 * u}px solid ${r[2]};direction:rtl;display:flex;align-items:center;justify-content:space-between;padding:0 ${30 * u}px`, s3); a.$('div', '', `<span style="font:800 ${46 * u}px Cairo;color:#fff">${r[0]}</span>`, '', d); a.$('div', '', `<span style="font:800 ${40 * u}px Cairo;color:${r[2]}">${r[3]} ${r[1]}</span>`, '', d); pop(d, 11.2 + i * .55, { from: { x: 100 * u, y: 0 }, to: { x: 0, y: 0 } }); a.cue(i < 2 ? 'click' : 'bell:784', 11.2 + i * .55, .35); });
    const w = T('يعني: قدرة المخرج هي الشرط، لا حجم البطارية فقط', `top:${H * .80}px;left:${W * .07}px;right:${W * .07}px;font-size:${42 * u}px;color:${AM};font-weight:700`, s3); pop(w, 13.2);
    const src3 = T('المصدر: مركز مساعدة Starlink — «What USB power rating do I need to power my Starlink Mini?»', `top:${H * .87}px;left:${W * .07}px;right:${W * .07}px;font-size:${26 * u}px;color:rgba(255,255,255,.6);font-weight:500`, s3); pop(src3, 13.4);
    panel(15.1, AM);
    // 4 Wh vs W 15.5-20
    const s4 = sec('', 15.45, 20.0); const t4 = T('واط ≠ واط‑ساعة', `top:${H * .13}px;font-size:${96 * u}px;color:${WH}`, s4); pop(t4, 15.7);
    const two = [['W', 'واط', 'قدرة الإخراج: هل يعمل الجهاز أصلاً؟', AM], ['Wh', 'واط‑ساعة', 'السعة: كم تدوم البطارية؟', '#7fd0ff']];
    two.forEach((c, i) => { const d = a.$('div', '', '', `position:absolute;left:${W * .07 + i * W * .47}px;width:${W * .39}px;top:${H * .23}px;height:${H * .30}px;border-radius:${34 * u}px;background:rgba(255,255,255,.07);border:${4 * u}px solid ${c[3]};text-align:center;direction:rtl`, s4); a.$('div', '', `<div style="font:800 ${130 * u}px/1.1 Cairo;color:${c[3]};direction:ltr">${c[0]}</div><div style="font:800 ${46 * u}px Cairo;color:#fff">${c[1]}</div><div style="font:600 ${32 * u}px/1.35 Cairo;color:#c5cee0;padding:${6 * u}px ${18 * u}px">${c[2]}</div>`, '', d); pop(d, 16.0 + i * .5, { from: { y: 90 * u, scale: .9 }, to: { y: 0, scale: 1 } }); a.cue('pop', 16.0 + i * .5, .35); });
    const use = T('استهلاك الميني المعتاد 20–40 واط (متوسط) و15 واط في الخمول', `top:${H * .575}px;left:${W * .07}px;right:${W * .07}px;font-size:${44 * u}px;color:${WH};font-weight:700`, s4); pop(use, 17.0);
    const est = T('مثال حسابي تقريبي: بطارية 99 واط‑ساعة ÷ 40 واط ≈ ساعتان ونصف قبل أي خسائر', `top:${H * .665}px;left:${W * .07}px;right:${W * .07}px;font-size:${38 * u}px;color:${AM};font-weight:600`, s4); pop(est, 17.6);
    const chk = T('تحقّق دائماً من قدرة المخرج المكتوبة على البطارية', `top:${H * .755}px;left:${W * .07}px;right:${W * .07}px;font-size:${42 * u}px;color:${GRN};font-weight:800`, s4); pop(chk, 18.3); a.cue('bell:587.3', 18.3, .3);
    const src4 = T('المصدر: مركز مساعدة Starlink — «How much power does my Starlink need?» (الأرقام متوسطات تقريبية؛ المثال حساب منا وليس رقماً رسمياً)', `top:${H * .835}px;left:${W * .07}px;right:${W * .07}px;font-size:${25 * u}px;color:rgba(255,255,255,.6);font-weight:500`, s4); pop(src4, 18.5);
  });
  /* Order 009 follow-up: two cropped Starlink notice cards (no emails/ids) as proof of the problems we handle. Layer motion, one-off. */
  register({ id: 'prod8.proofCards', cat: 'إنتاج 008', name: 'بطاقتان من تنبيهات ستارلينك (إثبات المشاكل)', dur: 5, params: { imgs: '../assets/proof-warning-1.png|../assets/proof-restricted-2.png', ar: '355|477', width: 900, gap: 44, stagger: 1.0 } }, a => {
    const { p, tl } = a, u = a.S(1), c = a.ctr(), srcs = String(p.imgs).split('|'), hs = String(p.ar).split('|').map(Number);
    const w = p.width * u, els = srcs.map((src, i) => { const h = w * hs[i] / 965; const d = a.$('div', '', '', `width:${w}px;height:${h}px;border-radius:${26 * u}px;background:#000 url(${src}) center/cover no-repeat;border:${3 * u}px solid #FFD54A;box-shadow:0 ${20 * u}px ${60 * u}px rgba(0,0,0,.65),0 0 ${40 * u}px rgba(255,213,74,.28);margin-top:${i ? p.gap * u : 0}px`, c); return d; });
    els.forEach((d, i) => { tl.fromTo(d, { y: 120 * u, opacity: 0, rotation: i ? 2.5 : -2.5, scale: .92 }, { y: 0, opacity: 1, rotation: i ? 1 : -1, scale: 1, duration: .6, ease: 'back.out(1.4)' }, .1 + i * p.stagger); tl.to(d, { opacity: 0, duration: .3 }, a.dur - .35); });
  });
  /* Order 009 how-to: real app screenshots (private, not committed) as a phone card with a pulsing tap ring. Layer motion, one-off. */
  register({ id: 'prod8.stepShot', cat: 'إنتاج 008', name: 'لقطة تطبيق مع حلقة ضغط', dur: 4, params: { imgs: '../assets/howto-private/app.jpg', taps: '-', width: 560, ratio: 2.024 } }, a => {
    const { p, tl } = a, u = a.S(1), c = a.ctr(), srcs = String(p.imgs).split('|'), taps = String(p.taps).split('|');
    const w = p.width * u, h = w * p.ratio, n = srcs.length, seg = a.dur / n;
    const box = a.$('div', '', '', `width:${w}px;height:${h}px;border-radius:${44 * u}px;overflow:hidden;position:relative;background:#000;border:${5 * u}px solid #FFD54A;box-shadow:0 ${24 * u}px ${70 * u}px rgba(0,0,0,.7),0 0 ${46 * u}px rgba(255,213,74,.3)`, c);
    tl.fromTo(box, { y: 140 * u, opacity: 0, scale: .92, rotation: -1.5 }, { y: 0, opacity: 1, scale: 1, rotation: 0, duration: .6, ease: 'back.out(1.3)' }, .05);
    tl.to(box, { opacity: 0, duration: .3 }, a.dur - .3);
    srcs.forEach((src, i) => {
      const im = a.$('div', '', '', `position:absolute;inset:0;background:url(${src}) center/cover no-repeat;opacity:${i ? 0 : 1}`, box);
      if (i) tl.to(im, { opacity: 1, duration: .25 }, i * seg);
      const list = taps[i] && taps[i] !== '-' ? taps[i].split(';').map(q => q.split(',').map(Number)) : []; const sub = seg / Math.max(1, list.length);
      list.forEach((t, j) => {
        const r = 78 * u, x = t[0] * w, y = t[1] * h, t0 = i * seg + j * sub + .5, t1 = i * seg + (j + 1) * sub - .05;
        const ring = a.$('div', '', '', `position:absolute;left:${x - r / 2}px;top:${y - r / 2}px;width:${r}px;height:${r}px;border-radius:50%;border:${7 * u}px solid #FFD54A;background:rgba(255,213,74,.22);opacity:0`, box);
        const ar = a.$('div', '', '▼', `position:absolute;left:${x - 60 * u}px;top:${y - r / 2 - 120 * u}px;width:${120 * u}px;text-align:center;font-size:${110 * u}px;line-height:1;color:#FFD54A;text-shadow:0 0 ${24 * u}px rgba(255,213,74,.9),0 ${6 * u}px ${14 * u}px #000;opacity:0`, box);
        tl.fromTo(ring, { opacity: 0, scale: 1.9 }, { opacity: 1, scale: 1, duration: .35, ease: 'power3.out' }, t0);
        tl.fromTo(ar, { opacity: 0 }, { opacity: 1, duration: .2 }, t0);
        tl.fromTo(ar, { y: -18 * u }, { y: 14 * u, duration: .35, yoyo: true, repeat: Math.max(1, Math.round((t1 - t0 - .3) / .35)), ease: 'sine.inOut' }, t0);
        tl.to(ring, { scale: 1.35, opacity: .55, duration: .5, yoyo: true, repeat: Math.max(1, Math.round((t1 - t0 - .4) / .5)), ease: 'sine.inOut' }, t0 + .35);
        tl.to([ring, ar], { opacity: 0, duration: .2 }, t1);
      });
    });
  });
})();
