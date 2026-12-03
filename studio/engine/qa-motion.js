// Motion Quality Inspector: node qa-motion.js <video.mp4> [spec.json]
// Checks the WHOLE video (not stills): motion energy per second, frozen stretches, hard-cut count, audio levels,
// and (if the spec has bpm) how close sound cues sit to the beat grid.
const { execFileSync, spawnSync } = require('child_process'); const fs = require('fs');
const [vid, specPath] = process.argv.slice(2); const spec = specPath ? JSON.parse(fs.readFileSync(specPath, 'utf8')) : null;
const W = 54, H = 96, fps = 15;
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', vid, '-vf', `fps=${fps},scale=${W}:${H},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
const fsz = W * H, n = Math.floor(raw.length / fsz); const e = [];
for (let i = 1; i < n; i++) { let s = 0; for (let k = 0; k < fsz; k++) s += Math.abs(raw[i * fsz + k] - raw[(i - 1) * fsz + k]); e.push(s / fsz); }
const dur = n / fps, rep = []; const bySec = []; for (let s = 0; s < Math.floor(dur); s++) { const a = e.slice(s * fps, (s + 1) * fps); bySec.push(+(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2)); }
const cuts = e.map((v, i) => [v, i]).filter(([v]) => v > 22).map(([, i]) => +(i / fps).toFixed(2));
let frozen = [], run = 0; e.forEach((v, i) => { if (v < 0.08) run++; else { if (run >= fps * 1.0) frozen.push([+((i - run) / fps).toFixed(1), +(i / fps).toFixed(1)]); run = 0; } }); if (run >= fps * 1.0) frozen.push([+((e.length - run) / fps).toFixed(1), +(e.length / fps).toFixed(1)]);
const lowSec = bySec.map((v, i) => [v, i]).filter(([v]) => v < 0.6).map(([, i]) => i);
const vol = spawnSync('ffmpeg', ['-i', vid, '-af', 'volumedetect,ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr; const mv = /max_volume: (-?[\d.]+)/.exec(vol), mean = [0, (/I:\s+(-?[\d.]+) LUFS/g.exec(vol) || [])[1]]; const all = [...vol.matchAll(/I:\s+(-?[\d.]+) LUFS/g)]; if (all.length) mean[1] = all[all.length - 1][1];
const out = { duration: +dur.toFixed(1), motionEnergyPerSecond: bySec, lowEnergySeconds: lowSec, frozenStretches: frozen, hardCutsAt: cuts, audio: { max_dB: mv && +mv[1], integrated_LUFS: mean[1] && +mean[1] } };
if (spec && spec.bpm) { const cf = vid.replace(/\.mp4$/, '.cues.json'); if (fs.existsSync(cf)) { const per = 60 / spec.bpm, cues = JSON.parse(fs.readFileSync(cf)).filter(c => ['impact', 'bass', 'click'].includes(c.type)); const d = cues.map(c => { const g = c.type === 'click' ? per / 4 : per; const r = ((c.t - (spec.beatOffset || 0)) % g + g) % g; return Math.min(r, g - r); }); out.beat = { grid: per, cues: d.length, within40ms: d.filter(x => x <= .04).length, worstOffsetMs: Math.round(Math.max(...d) * 1000), offGrid: cues.filter((c, i) => d[i] > .04).map(c => c.type + '@' + c.t) }; } }
const fl = []; if (frozen.length) fl.push('frozen: ' + JSON.stringify(frozen)); if (lowSec.length > 2) fl.push('many low-energy seconds: ' + lowSec); if (out.audio.max_dB > -0.5) fl.push('audio near clipping'); if (out.audio.integrated_LUFS < -24) fl.push('audio too quiet (' + out.audio.integrated_LUFS + ' LUFS)');
out.verdict = fl.length ? 'REVIEW: ' + fl.join(' | ') : 'PASS (automatic checks only; a human look is still required)';
console.log(JSON.stringify(out, null, 1));
