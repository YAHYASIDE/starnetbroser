// Builds studio/playground/index.html: ONE self-contained file (engine + motions + assets inlined). Open it in any browser.
const fs = require('fs'), path = require('path'); const r = f => fs.readFileSync(path.join(__dirname, f));
const b64 = (f, m) => `data:${m};base64,${r(f).toString('base64')}`;
let h = r('playground-src.html').toString();
const fonts = `@font-face{font-family:Cairo;font-weight:700;src:url(${b64('assets/fonts/Cairo-700.ttf', 'font/ttf')})}@font-face{font-family:Cairo;font-weight:900;src:url(${b64('assets/fonts/Cairo-900.ttf', 'font/ttf')})}@font-face{font-family:Cairo;font-weight:800;src:url(${b64('assets/fonts/Cairo-900.ttf', 'font/ttf')})}`;
const scripts = ['runtime.js', ...fs.readdirSync(path.join(__dirname, 'motions')).filter(f => f.endsWith('.js')).sort().map(f => 'motions/' + f)].map(f => r(f).toString()).join('\n;\n');
h = h.replace('/*INLINE_FONTS*/', () => fonts).replace('/*INLINE_GSAP*/', () => ['gsap', 'MorphSVGPlugin', 'MotionPathPlugin', 'DrawSVGPlugin'].map(n => r('node_modules/gsap/dist/' + n + '.min.js').toString()).join('\n;\n')).replace('/*INLINE_SCRIPTS*/', () => scripts.replace(/<\/script>/g, '<\\/script>'))
  .replace('/*INLINE_ASSETS*/', () => JSON.stringify({ mini: b64('assets/mini.png', 'image/png'), logo: b64('assets/logo.png', 'image/png') }));
const out = path.join(__dirname, '../playground/index.html'); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, h); console.log('playground', out, (h.length / 1024).toFixed(0) + 'KB');
