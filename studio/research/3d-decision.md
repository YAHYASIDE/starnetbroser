# 3D decision: Blender vs Three.js (2026-12-03)
Tested here (not assumed): headless WebGL works in the container (Chromium + SwiftShader flags); Blender runs headless via the free pip wheel `bpy` (Cycles CPU, slow but works); three.js needs an IIFE bundle to load under file://.
| | Blender (bpy) | Three.js |
|---|---|---|
| Role | offline hero shots, real PBR/lighting, turntables from a REAL licensed model | live, deterministic scene inside the engine (seekable per frame) |
| Cost/license | free; GPL tool, our renders are ours | free MIT; bundle must be vendored (license check) |
| Speed | minutes per shot on CPU | fast; software GL slower than GPU but OK |
| Arabic text | cannot shape Arabic natively -> text stays in the HTML layer | same: text stays in HTML |
| Determinism | yes (seeded) | yes if driven by `setT(t)` only |
**Decision:** keep the HTML/CSS-3D engine as default (real product PHOTO, never invented geometry). Add Three.js only for an abstract or licensed-model scene when a model with `commercial_ok: yes` exists. Use Blender only for approved offline hero shots of such a model. No licensed Starlink hardware model is cleared today (see `studio/intel/rights-and-3d-findings.md`): official 3D/AR page not reachable from here, no CC0/commercial Starlink model found, SpaceX marks need written permission. So: do NOT model Mini/Router geometry ourselves and present it as the product; abstract 3D (globe, orbits as a rare accent, shapes) is allowed. Re-check when starlink.com becomes reachable or the owner supplies/approves a model.
Pipeline when a model is cleared: license recorded in assets.json -> original kept untouched -> GLB loaded in Three.js scene driven by setT -> frames -> normal QA. Never remove watermarks; never distort the device.
