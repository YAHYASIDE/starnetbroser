// Builds studio/playground/index.html: ONE self-contained file (engine + motions + assets inlined). Open it in any browser.
const fs = require('fs'), path = require('path'); const r = f => fs.readFileSync(path.join(__dirname, f));
const b64 = (f, m) => `data:${m};base64,${r(f).toString('base64')}`;
let h = r('playground-src.html').toString();
// every @font-face of stage.html (Cairo, Tajawal, Amiri, Plex, Lalezar, Kufi), inlined
const fonts = (r('stage.html').toString().match(/@font-face\{[^}]*\}/g) || []).map(f => f.replace(/url\(assets\/fonts\/([^)]+)\)/, (m, n) => `url(${b64('assets/fonts/' + n, 'font/ttf')})`)).join('');
// all synthesized effects as base64 wav (identical to the video mix)
const sfx = require('./sfx'); const SND = {}; const sd = require('os').tmpdir() + '/sn-sfx'; sfx.types.forEach(t => { SND[t] = fs.readFileSync(sfx.file(t, sd)).toString('base64'); });
// the logo is 1.8 MB: a 256px copy is plenty for a 54px badge
const lg = require('os').tmpdir() + '/sn-logo256.png'; require('child_process').execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(__dirname, 'assets/logo.png'), '-vf', 'scale=256:-1', lg]);
const scripts = ['runtime.js', 'vendor/three.bundle.js', ...fs.readdirSync(path.join(__dirname, 'motions')).filter(f => f.endsWith('.js')).sort().map(f => 'motions/' + f)].map(f => r(f).toString()).join('\n;\n');
h = h.replace('/*INLINE_FONTS*/', () => fonts).replace('/*INLINE_GSAP*/', () => ['gsap', 'MorphSVGPlugin', 'MotionPathPlugin', 'DrawSVGPlugin'].map(n => r('node_modules/gsap/dist/' + n + '.min.js').toString()).join('\n;\n')).replace('/*INLINE_SCRIPTS*/', () => scripts.replace(/<\/script>/g, '<\\/script>'))
  .replace('/*INLINE_SOUNDS*/', () => JSON.stringify(SND))
  .replace('/*INLINE_ASSETS*/', () => JSON.stringify({ mini: b64('assets/mini.png', 'image/png'), dish: b64('assets/starlink-dish.jpg', 'image/jpeg'), logo: `data:image/png;base64,${fs.readFileSync(lg).toString('base64')}` }));
const out = path.join(__dirname, '../playground/index.html'); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, h); console.log('playground', out, (h.length / 1024).toFixed(0) + 'KB');
