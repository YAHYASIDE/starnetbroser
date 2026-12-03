/* CGI advertising (004-R01): real-time-style PBR scenes rendered with three.js (MIT, vendor/three.bundle.js) - deterministic: camera, lights and objects are
 * closed-form functions of the local time, rendered synchronously per frame, so seeking/rendering gives identical frames.
 * Objects here are GENERIC illustrations (a network cable, a socket) - they never depict a specific commercial device; ads must say "illustration" (see lab README). */
(function () {
  const M = window.MOTION, { register, C } = M; const T = window.THREE;
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
  // generic three.js stage: renderer + composer (RenderPass -> Bokeh depth of field -> OutputPass); update(t) positions everything; returns {scene,camera,bokeh}
  const stage = (a, opt, build, update) => {
    const q = opt.q || .6, w = Math.round(a.W * q), h = Math.round(a.H * q); const c = document.createElement('canvas'); c.width = w; c.height = h; c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; a.R.appendChild(c);
    const r = new T.WebGLRenderer({ canvas: c, antialias: true, preserveDrawingBuffer: true }); r.setSize(w, h, false); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = opt.exposure || .9;
    const scene = new T.Scene(); scene.background = new T.Color(opt.bg || 0x0a0d14); const pm = new T.PMREMGenerator(r); scene.environment = pm.fromScene(new T.RoomEnvironment(), .04).texture; scene.environmentIntensity = opt.env == null ? .55 : opt.env;
    const cam = new T.PerspectiveCamera(30, w / h, .05, 400); const comp = new T.EffectComposer(r); comp.setSize(w, h); comp.addPass(new T.RenderPass(scene, cam)); const bokeh = new T.BokehPass(scene, cam, { focus: 10, aperture: 0, maxblur: .01 }); comp.addPass(bokeh); comp.addPass(new T.OutputPass());
    build({ scene, cam, r, a }); const o = { t: 0 }; const up = () => { update(o.t, { scene, cam, bokeh, a }); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); comp.render(); }; a.tl.to(o, { t: a.dur, duration: a.dur, ease: "none", onUpdate: up }, 0); a.tl.call(up, null, 0); up(); up(); return { scene, cam, bokeh, r };
  };

  // procedural textures (canvas, deterministic): braided jacket weave bump + brushed-metal streaks
  const weave = (rep) => { const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128); for (let i = -128; i < 256; i += 16) { g.strokeStyle = '#f0f0f0'; g.lineWidth = 5; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke(); g.strokeStyle = '#202020'; g.beginPath(); g.moveTo(i + 8, 128); g.lineTo(i + 136, 0); g.stroke(); } const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1, rep); return t; };
  const brushed = () => { const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#909090'; g.fillRect(0, 0, 256, 256); let sd = 7; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 900; i++) { const y = r() * 256, l = 30 + r() * 200, x = r() * 256, v = 100 + r() * 100 | 0; g.strokeStyle = `rgba(${v},${v},${v},.35)`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y); g.stroke(); } const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; return t; };

  // ---- cg.cable: macro on a (generic, illustrative) network-cable plug with gold contacts -> pull-back to a Penrose-triangle illusion that closes when the camera aligns ----
  register({ id: 'cg.cable', cat: 'CGI (004-R01)', name: 'كابل شبكة: ماكرو ← وهم المثلث المستحيل (CGI)', dur: 12, params: { L: 7, jacket: '#1a56d6', macroEnd: .4, alignAt: .8, q: .6 } }, a => {
    const p = a.p, Lg = p.L, rc = .34; const V = (x, y, z) => new T.Vector3(x, y, z); const S = V(0, 0, 0), P1 = V(Lg, 0, 0), P2 = V(Lg, Lg, 0), P3 = V(Lg, Lg, Lg); const ctr = V(Lg / 2 + .3, Lg / 2, Lg / 2 + .3);
    stage(a, { q: p.q, bg: 0x070a12, env: .42, exposure: .95 }, ({ scene }) => {
      scene.add(new T.HemisphereLight(0x8fb8ff, 0x140e08, .25));
      const key = new T.SpotLight(0xfff1de, 620, 160, .38, 1, 1.5); key.position.set(20, 30, 16); key.target.position.copy(ctr); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0003; key.shadow.radius = 5; scene.add(key, key.target);
      const rim = new T.DirectionalLight(0x6fb6ff, 2.0); rim.position.set(-14, 9, -16); scene.add(rim); const kick = new T.PointLight(0xffb870, 16, 24, 1.5); kick.position.set(Lg + 3, Lg + 2, Lg + 3.5); scene.add(kick);
      const jm = new T.MeshPhysicalMaterial({ color: new T.Color(p.jacket), roughness: .46, metalness: 0, sheen: 1, sheenRoughness: .5, sheenColor: new T.Color(0x9dc2ff), clearcoat: .35, clearcoatRoughness: .5, bumpMap: weave(Lg * 5), bumpScale: 1.4 });
      const cyl = (a1, b1) => { const d = b1.clone().sub(a1), len = d.length(); const m = new T.Mesh(new T.CylinderGeometry(rc, rc, len, 40, 1), jm); m.position.copy(a1).add(b1).multiplyScalar(.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
      const zc = Lg - 2.55; cyl(S, P1); cyl(P1, P2); cyl(P2, V(Lg, Lg, zc)); [P1, P2].forEach(q => { const s = new T.Mesh(new T.SphereGeometry(rc, 40, 28), jm); s.position.copy(q); s.castShadow = true; scene.add(s); });
      // plug (generic RJ45-style): boot, clear body with visible gold contacts, latch
      const plug = new T.Group(); plug.position.set(Lg, Lg, zc); scene.add(plug);
      const boot = new T.Mesh(new T.RoundedBoxGeometry(.95, .95, 1.0, 5, .12), new T.MeshPhysicalMaterial({ color: 0x0d3fae, roughness: .28, clearcoat: 1, clearcoatRoughness: .12 })); boot.position.z = .5; boot.castShadow = true; plug.add(boot);
      const clear = new T.Mesh(new T.RoundedBoxGeometry(1.22, .88, 1.6, 4, .05), new T.MeshPhysicalMaterial({ color: 0xbcd7ee, roughness: .04, transparent: true, opacity: .36, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: 1.5 })); clear.position.z = 1.0 + .8; clear.castShadow = true; plug.add(clear);
      const gold = new T.MeshStandardMaterial({ color: 0xe2ac40, metalness: 1, roughness: .2 }); for (let i = 0; i < 8; i++) { const pin = new T.Mesh(new T.RoundedBoxGeometry(.075, .045, 1.15, 2, .02), gold); pin.position.set(-.44 + i * .126, -.04, 1.0 + .6); pin.castShadow = true; plug.add(pin); }
      const latch = new T.Mesh(new T.RoundedBoxGeometry(.52, .09, 1.05, 3, .04), new T.MeshPhysicalMaterial({ color: 0xbcd7ee, roughness: .06, transparent: true, opacity: .5 })); latch.position.set(0, .49, 1.0 + .75); latch.rotation.x = -.14; plug.add(latch);
      // socket block at the start of beam 1, opening toward the aligned camera
      const bt = brushed(); const sock = new T.Group(); sock.position.copy(S); sock.lookAt(S.clone().add(V(1, 1, 1))); scene.add(sock);
      const blk = new T.Mesh(new T.RoundedBoxGeometry(2.0, 1.6, .9, 5, .1), new T.MeshStandardMaterial({ color: 0xaeb4bd, metalness: .95, roughness: .34, roughnessMap: bt, bumpMap: bt, bumpScale: .5 })); blk.position.z = -.35; blk.castShadow = blk.receiveShadow = true; sock.add(blk);
      const slot = new T.Mesh(new T.BoxGeometry(1.32, .98, .3), new T.MeshStandardMaterial({ color: 0x030303, roughness: .95 })); slot.position.z = .12; sock.add(slot);
      const floor = new T.Mesh(new T.PlaneGeometry(300, 300), new T.MeshStandardMaterial({ color: 0x080b12, roughness: .7, metalness: .15 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -3.4; floor.receiveShadow = true; scene.add(floor); scene.fog = new T.Fog(0x070a12, 45, 150);
    }, (t, { cam, bokeh, scene }) => {
      const k = t / a.dur, A = p.macroEnd, B = p.alignAt;
      const m0 = { pos: P3.clone().add(V(1.9, 1.5, 3.9)), tgt: P3.clone().add(V(-.1, -.1, -1.0)), fov: 24, ap: .0045 };
      const m1 = { pos: P3.clone().add(V(3.4, 1.0, -.2)), tgt: P3.clone().add(V(0, -.1, -1.5)), fov: 26, ap: .004 };
      const dirA = V(1, 1, 1).normalize(); const al = { pos: ctr.clone().add(dirA.clone().multiplyScalar(92)), tgt: ctr.clone(), fov: 8.6, ap: 0 }; const mid = { pos: ctr.clone().add(V(1.2, .5, 1.5).normalize().multiplyScalar(36)), tgt: ctr.clone(), fov: 30, ap: .0008 };
      let s0, s1, u; if (k < A) { s0 = m0; s1 = m1; u = ease(k / A); } else if (k < (A + B) / 2) { s0 = m1; s1 = mid; u = ease((k - A) / ((B - A) / 2)); } else if (k < B) { s0 = mid; s1 = al; u = ease((k - (A + B) / 2) / ((B - A) / 2)); } else { s0 = al; s1 = { pos: al.pos.clone().add(V(-3.2, 1.8, -2).normalize().multiplyScalar(10)), tgt: al.tgt, fov: 8.8, ap: 0 }; u = ease((k - B) / (1 - B)) * .4; }
      cam.position.lerpVectors(s0.pos, s1.pos, u); const tg = V(0, 0, 0).lerpVectors(s0.tgt, s1.tgt, u); cam.lookAt(tg); cam.fov = lerp(s0.fov, s1.fov, u); bokeh.uniforms['focus'].value = cam.position.distanceTo(tg); bokeh.uniforms['aperture'].value = lerp(s0.ap, s1.ap, u); bokeh.uniforms['maxblur'].value = .012;
      scene.traverse(o => { if (o.isPointLight) { o.intensity = 16 + 5 * Math.sin(t * 2.2); o.position.x = Lg + 3 + 1.2 * Math.sin(t * .9); } });
    });
    a.cue('riser', 0, .3); a.cue('click', a.dur * p.macroEnd - .2, .4); a.cue('bell:587.3', a.dur * p.alignAt - .35, .35); a.cue('impact', a.dur * p.alignAt - .1, .55); a.cue('bell:784', a.dur * p.alignAt, .4);
  });
})();
