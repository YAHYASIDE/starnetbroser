// Render a config-driven reel (templates/reel.html) with sound to an MP4.
// usage: node studio/tools/render-reel.js <config.json> <out.mp4> [fps=24]
// A scene may have fixed time "t":[a,b], or be timed by the owner's recording: "voice":"studio/voice/x.m4a"
// (scene length = recording length + 0.5 s, scenes without "t" follow each other). Voices are loudness-normalized.
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs'); const os = require('os');
const { execFileSync } = require('child_process');
const dur = f => parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', f]).toString());
(async () => {
  const [cfgPath, out, fpsArg] = process.argv.slice(2); const fps = +(fpsArg || 24);
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); let cursor = 0, hasVoice = false;
  cfg.scenes.forEach(s => {
    if (s.voice && !fs.existsSync(path.resolve(s.voice))) s.voice = null; // recording not delivered yet: scene uses its default length
    if (s.voice) { s.voice = path.resolve(s.voice); hasVoice = true; }
    if (!s.t) { const d = s.voice ? Math.max(s.minDur || 2.2, dur(s.voice) + 0.5) : (s.dur || 3); s.t = [cursor, cursor + d]; }
    cursor = Math.max(cursor, s.t[1]);
  });
  const total = cfg.total && !hasVoice ? cfg.total : cursor; cfg.total = total;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-'));
  const DIMS = { vertical: [1080, 1920], square: [1080, 1080], wide: [1920, 1080] }; const [VW, VH] = DIMS[cfg.format || 'vertical'];
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: VW, height: VH } });
  await p.addInitScript(c => { window.CFG = c; }, cfg);
  await p.goto('file://' + path.resolve(__dirname, '../templates/reel.html')); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
  const n = Math.round(total * fps);
  for (let i = 0; i < n; i++) { await p.evaluate(t => window.setT(t), i / fps); await p.screenshot({ path: path.join(dir, `f${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 90 }); }
  await b.close();
  const fx = path.join(os.tmpdir(), 'reel-fx'); fs.mkdirSync(fx, { recursive: true });
  const mk = (name, args) => { const f = path.join(fx, name + '.wav'); if (!fs.existsSync(f)) execFileSync('ffmpeg', ['-v', 'error', '-y', ...args, f]); return f; };
  const sweep = mk('sweep2', ['-f', 'lavfi', '-i', 'aevalsrc=0.55*sin(2*PI*(320*t+1700*t*t))*exp(-2.2*t):d=0.42:s=44100', '-af', 'afade=t=out:st=0.3:d=0.12']); // smooth rising tone, not noise
  const bell = mk('bell2', ['-f', 'lavfi', '-i', 'aevalsrc=0.5*sin(2*PI*1568*t)*exp(-7*t)+0.25*sin(2*PI*2349*t)*exp(-9*t)+0.12*sin(2*PI*3136*t)*exp(-12*t):d=0.8:s=44100']); // soft glassy chime
  const tick = mk('tick', ['-f', 'lavfi', '-i', 'sine=f=1600:d=0.07', '-af', 'afade=t=out:d=0.06']);
  const ding = mk('ding', ['-f', 'lavfi', '-i', 'sine=f=1046:d=1.4', '-af', 'afade=t=out:st=0.05:d=1.35']);
  const bass = mk('bass', ['-f', 'lavfi', '-i', 'sine=f=55:d=0.6', '-af', 'afade=t=out:st=0.05:d=0.55,volume=2.2']);
  const q = hasVoice ? 0.45 : 1; // keep effects under the voice
  const cues = [[bass, 0.05, 1.0 * q, '']];
  cfg.scenes.forEach((s, i) => {
    const [a, e] = s.t; if (i > 0) { cues.push([sweep, Math.max(0, a - 0.2), 0.6 * q, '']); cues.push([bell, Math.max(0, a + 0.1), 0.55 * q, '']); }
    if (s.type === 'price') { cues.push([bass, a + 1.4, 0.9 * q, '']); cues.push([ding, a + 1.45, 0.8 * q, '']); }
    if (s.type === 'countdown') for (let k = Math.ceil(a + 0.5); k < e - 0.3; k++) cues.push([tick, k, 0.6 * q, '']);
    if (s.type === 'cta') cues.push([ding, a + 0.15, 0.5 * q, '']);
    if (s.voice) cues.push([s.voice, a + 0.2, 1.0, 'highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11,']);
  });
  const args = ['-v', 'error', '-y', '-framerate', String(fps), '-i', path.join(dir, 'f%04d.jpg')];
  cues.forEach(c => args.push('-i', c[0]));
  // optional background music (cfg.music): normalized, ducked under the voice, faded out
  const musicPath = cfg.music && fs.existsSync(path.resolve(cfg.music)) ? path.resolve(cfg.music) : null;
  if (musicPath) args.push('-i', musicPath);
  const mi = cues.length + 1; // input index of the music
  const voiceIdx = cues.map((c, i) => (c[3] ? i : -1)).filter(i => i >= 0);
  const parts = cues.map((c, i) => {
    const base = `[${i + 1}:a]${c[3]}adelay=${Math.round(c[1] * 1000)}|${Math.round(c[1] * 1000)},volume=${c[2]}`;
    return (musicPath && c[3]) ? `${base},asplit=2[a${i}][v${i}]` : `${base}[a${i}]`;
  });
  let labels = cues.map((_, i) => `[a${i}]`).join('');
  let nIn = cues.length;
  if (musicPath) {
    const vb = voiceIdx.length ? voiceIdx.map(i => `[v${i}]`).join('') + `amix=inputs=${voiceIdx.length}:normalize=0,apad=whole_dur=${total}[vb]` : null;
    parts.push(`[${mi}:a]loudnorm=I=-27:TP=-2:LRA=11,volume=${cfg.musicVolume || 1},atrim=0:${total},afade=t=in:d=0.8,afade=t=out:st=${total - 2}:d=2[m1]`);
    if (vb) { parts.push(vb); parts.push('[m1][vb]sidechaincompress=threshold=0.05:ratio=3:attack=40:release=700[md]'); }
    else parts.push('[m1]anull[md]');
    labels += '[md]'; nIn += 1;
  }
  const fc = parts.join(';') + ';' + labels + `amix=inputs=${nIn}:normalize=0,volume=${hasVoice ? 1.2 : 1.9},alimiter=limit=0.9,apad,atrim=0:${total},afade=t=out:st=${total - 0.6}:d=0.6[aout]`;
  if (process.env.DEBUG_FC) { console.log(fc); console.log(args.filter(a => /mp3|wav/.test(a)).length, 'audio inputs'); }
  args.push('-filter_complex', fc, '-map', '0:v', '-map', '[aout]', '-c:v', 'libx264', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', out);
  execFileSync('ffmpeg', args); fs.rmSync(dir, { recursive: true, force: true });
  console.log('done', out, total.toFixed(1) + 's');
})();
