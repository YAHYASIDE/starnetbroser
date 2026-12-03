// Render a motion spec (JSON) to MP4 with synced sound. Deterministic: every frame = setT(i/fps).
// usage: node studio/engine/render-motion.js <spec.json> <out.mp4> [--fps 30] [--stills 0.5,1.2] [--keep]
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs'); const os = require('os');
const { execFileSync } = require('child_process'); const sfx = require('./sfx');
const GAIN = { whoosh: 2.2, transition: 2.4, beep: 1.2, riser: 1.1, hat: 1.2 }; // per-type loudness trim
(async () => {
  const args = process.argv.slice(2); const [specPath, out] = args; const opt = n => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; };
  const fps = +(opt('--fps') || 30); const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
  { const legacy = spec.approved && spec.approved._legacy; const probs = require('./facts-guard').check(spec); if (probs.length && !(legacy && process.env.ALLOW_LEGACY === '1')) { console.error('BLOCKED by facts-guard (owner rule: no price/currency/offer phrase without his confirmation):\n- ' + probs.join('\n- ')); process.exit(3); } }
  const DIMS = { vertical: [1080, 1920], square: [1080, 1080], wide: [1920, 1080] }; const [W, H] = DIMS[spec.format || 'vertical'];
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: W, height: H } });
  const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + path.resolve(__dirname, 'stage.html')); await p.evaluate(() => Promise.all([document.fonts.load('900 40px Cairo'), document.fonts.load('700 40px Cairo')]));
  const res = await p.evaluate(s => window.MOTION.build(s), spec);
  await p.evaluate(() => Promise.all([...document.images].map(i => i.decode().catch(() => 0)))); await p.waitForTimeout(200);
  if (errs.length) { console.error('PAGE ERRORS:\n' + errs.join('\n')); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mo-')); const n = Math.round(spec.duration * fps);
  const stills = (opt('--stills') || '').split(',').filter(Boolean).map(Number);
  for (let i = 0; i < n; i++) { await p.evaluate(t => window.setT(t), i / fps); await p.screenshot({ path: path.join(dir, `f${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 }); }
  for (const t of stills) { await p.evaluate(t => window.setT(t), t); await p.screenshot({ path: out.replace(/\.mp4$/, '') + `_t${t}.png` }); }
  await b.close();
  // ---- audio: cues are data produced by the same timeline ----
  const cues = res.cues.slice(); const cache = path.join(os.tmpdir(), 'mo-sfx');
  if (spec.beatTrack) { const bt = spec.beatTrack, per = 60 / bt.bpm, root = bt.root || [55, 55, 65.4, 49], arp = bt.arp || [220, 261.6, 329.6, 261.6];
    for (let t = bt.from || 0, k = 0; t < spec.duration - .01; t += per / 2, k++) { const beat = k / 2;
      if (k % 2 === 0) { if (beat % 4 !== 1 && beat % 4 !== 3 || bt.dense) cues.push({ t, type: 'kick', vol: .9 }); if (beat % 2 === 1) cues.push({ t, type: 'clap', vol: .6 }); cues.push({ t, type: 'bassn:' + root[Math.floor(beat / 4) % root.length], vol: .55 }); }
      else cues.push({ t, type: 'hat', vol: .5 }); if (bt.arp !== false && k % 2 === 0 || k % 2 === 1) cues.push({ t, type: 'pluck:' + arp[k % arp.length], vol: .22 }); } }
  const ins = [], flt = []; cues.filter(c => c.t < spec.duration).forEach((c, i) => { ins.push('-i', sfx.file(c.type, cache)); const ms = Math.max(0, Math.round(c.t * 1000)); flt.push(`[${i}:a]volume=${(c.vol * (GAIN[c.type.split(':')[0]] || 1)).toFixed(3)},adelay=${ms}|${ms}[a${i}]`); });
  const wav = path.join(dir, 'audio.wav'); const m = flt.length;
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...ins, '-f', 'lavfi', '-t', String(spec.duration), '-i', 'anullsrc=r=44100:cl=mono', '-filter_complex', flt.join(';') + `;${flt.map((_, i) => `[a${i}]`).join('')}[${m}:a]amix=inputs=${m + 1}:normalize=0:duration=first,loudnorm=I=-17:TP=-2:LRA=9,alimiter=limit=0.9,apad=whole_dur=${spec.duration},atrim=0:${spec.duration}[o]`, '-map', '[o]', '-ac', '2', wav], { maxBuffer: 1 << 28 });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(fps), '-i', path.join(dir, 'f%05d.jpg'), '-i', wav, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out]);
  fs.writeFileSync(out.replace(/\.mp4$/, '.cues.json'), JSON.stringify(cues, null, 1));
  if (!args.includes('--keep')) fs.rmSync(dir, { recursive: true, force: true });
  console.log('OK', out, spec.duration + 's', n + ' frames', cues.length + ' sound cues', errs.length ? errs.length + ' page errors' : 'no page errors');
})().catch(e => { console.error(e); process.exit(1); });
