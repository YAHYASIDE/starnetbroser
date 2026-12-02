// Render a config-driven reel (templates/reel.html) with sound effects to an MP4.
// usage: node marketing/tools/render-reel.js <config.json> <out.mp4> [fps=24]
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs'); const os = require('os');
const { execFileSync } = require('child_process');
(async () => {
  const [cfgPath, out, fpsArg] = process.argv.slice(2); const fps = +(fpsArg || 24);
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); const total = cfg.total;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-'));
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  await p.addInitScript(c => { window.CFG = c; }, cfg);
  await p.goto('file://' + path.resolve(__dirname, '../templates/reel.html')); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
  const n = Math.round(total * fps);
  for (let i = 0; i < n; i++) { await p.evaluate(t => window.setT(t), i / fps); await p.screenshot({ path: path.join(dir, `f${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 90 }); }
  await b.close();
  // sound effects (synthesized, free)
  const fx = path.join(os.tmpdir(), 'reel-fx'); fs.mkdirSync(fx, { recursive: true });
  const mk = (name, args) => { const f = path.join(fx, name + '.wav'); if (!fs.existsSync(f)) execFileSync('ffmpeg', ['-v', 'error', '-y', ...args, f]); return f; };
  const whoosh = mk('whoosh', ['-f', 'lavfi', '-i', 'anoisesrc=d=0.7:c=pink:a=0.5', '-af', 'highpass=f=400,lowpass=f=6000,afade=t=in:d=0.3,afade=t=out:st=0.3:d=0.4']);
  const tick = mk('tick', ['-f', 'lavfi', '-i', 'sine=f=1600:d=0.07', '-af', 'afade=t=out:d=0.06']);
  const ding = mk('ding', ['-f', 'lavfi', '-i', 'sine=f=1046:d=1.4', '-af', 'afade=t=out:st=0.05:d=1.35']);
  const bass = mk('bass', ['-f', 'lavfi', '-i', 'sine=f=55:d=0.6', '-af', 'afade=t=out:st=0.05:d=0.55,volume=2.2']);
  const cues = [[bass, 0.05, 1.0]];
  cfg.scenes.forEach((s, i) => {
    const [a, e] = s.t; if (i > 0) cues.push([whoosh, Math.max(0, a - 0.08), 0.55]);
    if (s.type === 'price') { cues.push([bass, a + 1.4, 0.9]); cues.push([ding, a + 1.45, 0.8]); }
    if (s.type === 'countdown') for (let k = Math.ceil(a + 0.5); k < e - 0.3; k++) cues.push([tick, k, 0.6]);
    if (s.type === 'cta') cues.push([ding, a + 0.15, 0.5]);
  });
  const args = ['-v', 'error', '-y', '-framerate', String(fps), '-i', path.join(dir, 'f%04d.jpg')];
  cues.forEach(c => args.push('-i', c[0]));
  const fc = cues.map((c, i) => `[${i + 1}:a]adelay=${Math.round(c[1] * 1000)}|${Math.round(c[1] * 1000)},volume=${c[2]}[a${i}]`).join(';') + ';' + cues.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${cues.length}:normalize=0,volume=1.9,alimiter=limit=0.9,apad,atrim=0:${total},afade=t=out:st=${total - 0.6}:d=0.6[aout]`;
  args.push('-filter_complex', fc, '-map', '0:v', '-map', '[aout]', '-c:v', 'libx264', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', out);
  execFileSync('ffmpeg', args); fs.rmSync(dir, { recursive: true, force: true });
})();
