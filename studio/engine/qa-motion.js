// Motion Quality Inspector v2: node qa-motion.js <video.mp4> [spec.json]
// Checks the WHOLE video (not stills): motion energy per second, frozen stretches, hard-cut count, audio levels,
// and (if the spec has bpm) how close sound cues sit to the beat grid.
const { execFileSync, spawnSync } = require('child_process'); const fs = require('fs');
const [vid, specPath] = process.argv.slice(2); const spec = specPath ? JSON.parse(fs.readFileSync(specPath, 'utf8')) : null;
// Resolution study (003-R01, tests/qa-motion-study.md): 54x96 under-reads slow motion by ~30%; 135x240 is within 12% of 270x480, so it is the default.
// Per-second CLASS (mean |frame diff| at 135x240, 15 fps; measured on known clips: static 0.001, subtle breathing 0.08, slow dolly 0.22, fast move 2.0):
//   static <0.015 | subtle <0.15 | gentle <0.6 | active <2.5 | dynamic >=2.5
// The inspector separates UNINTENDED STILLNESS (static outside a declared hold) from INTENDED CALM (subtle/gentle, or any second inside a
// rhythm `calm` window or spec.holds[]). It never asks to move something just to raise a number.
const W = 135, H = 240, fps = 15;
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', vid, '-vf', `fps=${fps},scale=${W}:${H},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
const fsz = W * H, n = Math.floor(raw.length / fsz); const e = [];
for (let i = 1; i < n; i++) { let s = 0; for (let k = 0; k < fsz; k++) s += Math.abs(raw[i * fsz + k] - raw[(i - 1) * fsz + k]); e.push(s / fsz); }
const dur = n / fps, bySec = []; for (let s = 0; s < Math.floor(dur); s++) { const a = e.slice(s * fps, (s + 1) * fps); bySec.push(+(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3)); }
const cls = v => v < 0.015 ? 'static' : v < 0.15 ? 'subtle' : v < 0.6 ? 'gentle' : v < 2.5 ? 'active' : 'dynamic';
const classes = bySec.map(cls);
const cuts = e.map((v, i) => [v, i]).filter(([v]) => v > 22).map(([, i]) => +(i / fps).toFixed(2));
// declared calm/hold windows: rhythm role 'calm' (until the next rhythm point) and spec.holds [{at,dur}]
const holds = []; if (spec) { (spec.holds || []).forEach(h => holds.push([h.at, h.at + h.dur])); const r = (spec.rhythm || []).slice().sort((a, b) => a.at - b.at); r.forEach((x, i) => { if (x.role === 'calm') holds.push([x.at, (r[i + 1] ? r[i + 1].at : spec.duration || dur)]); }); }
const inHold = s => holds.some(([a, b]) => s + .5 >= a && s + .5 <= b);
// unintended stillness: static runs >= 1 s (frame diff < 0.03) that are not inside a declared hold
let frozen = [], run = 0; const flush = (end) => { if (run >= fps) { const a = (end - run) / fps, b = end / fps; if (!inHold((a + b) / 2 - .5)) frozen.push([+a.toFixed(1), +b.toFixed(1)]); } run = 0; };
e.forEach((v, i) => { if (v < 0.015) run++; else flush(i); }); flush(e.length);
const calmSecs = classes.map((c, i) => [c, i]).filter(([c]) => c === 'static' || c === 'subtle' || c === 'gentle').map(([, i]) => i);
const unflaggedCalm = calmSecs.filter(i => !inHold(i));
const peaks = classes.filter(c => c === 'active' || c === 'dynamic').length;
const vol = spawnSync('ffmpeg', ['-i', vid, '-af', 'volumedetect,ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr; const mv = /max_volume: (-?[\d.]+)/.exec(vol); const all = [...vol.matchAll(/I:\s+(-?[\d.]+) LUFS/g)]; const tps = [...vol.matchAll(/Peak:\s+(-?[\d.]+) dBFS/g)];
const out = { duration: +dur.toFixed(1), resolution: W + 'x' + H, motionEnergyPerSecond: bySec, classPerSecond: classes, lowEnergySeconds: calmSecs, declaredCalmWindows: holds, frozenStretches: frozen, hardCutsAt: cuts, audio: { max_dB: mv ? +mv[1] : null, integrated_LUFS: all.length ? +all[all.length - 1][1] : null, true_peak_dBFS: tps.length ? +tps[tps.length - 1][1] : null } };
if (spec && spec.bpm) { const cf = vid.replace(/\.mp4$/, '.cues.json'); if (fs.existsSync(cf)) { const per = 60 / spec.bpm, cues = JSON.parse(fs.readFileSync(cf)).filter(c => ['impact', 'bass', 'click'].includes(c.type)); const d = cues.map(c => { const g = c.type === 'click' ? per / 4 : per; const r = ((c.t - (spec.beatOffset || 0)) % g + g) % g; return Math.min(r, g - r); }); out.beat = { grid: per, cues: d.length, within40ms: d.filter(x => x <= .04).length, worstOffsetMs: Math.round(Math.max(...d) * 1000), offGrid: cues.filter((c, i) => d[i] > .04).map(c => c.type + '@' + c.t) }; } }
const fl = [], notes = []; const target = (spec && spec.audio && spec.audio.lufs) || -16, tpT = (spec && spec.audio && spec.audio.tp) || -1;
if (frozen.length) fl.push('unintended stillness (static >=1s outside any declared hold): ' + JSON.stringify(frozen) + ' - add purposeful idle motion OR declare it as a hold/calm role if intended');
if (out.audio.max_dB != null && out.audio.max_dB > -0.5) fl.push('audio near clipping');
// -16 LUFS is a DEFAULT target, not a mandatory floor (owner, 003-R02): deviations are notes; only a gross miss (>6 LU) or clipping is a REVIEW
if (out.audio.integrated_LUFS != null) { const dv = Math.abs(out.audio.integrated_LUFS - target); if (dv > 6) fl.push('loudness ' + out.audio.integrated_LUFS + ' LUFS is far from the default target ' + target); else if (dv > 2) notes.push('loudness ' + out.audio.integrated_LUFS + ' LUFS differs from the default target ' + target + ' (acceptable if intentional)'); }
if (out.audio.true_peak_dBFS != null && out.audio.true_peak_dBFS > tpT + .3) fl.push('peak ' + out.audio.true_peak_dBFS + ' above ' + tpT);
if (unflaggedCalm.length > Math.max(3, dur * .5)) notes.push('over half the video is calm (' + unflaggedCalm.length + ' s) with no declared calm/hold role: fine if it is a deliberate cinematic mood, otherwise consider contrast');
if (!peaks && dur > 4) notes.push('no active/dynamic second at all: a quiet piece; make sure that is the intent (no surprise/attention moment)');
if (classes.slice(-2).every(c => c === 'static') && !inHold(dur - 1)) notes.push('ends on a dead static frame');
out.notes = notes;
out.verdict = fl.length ? 'REVIEW: ' + fl.join(' | ') : 'PASS (automatic checks only; a human look is still required)' + (notes.length ? ' | NOTES: ' + notes.length : '');
console.log(JSON.stringify(out, null, 1));
