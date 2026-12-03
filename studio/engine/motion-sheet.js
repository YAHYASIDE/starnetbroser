// Contact sheet of motions: node motion-sheet.js <out.png> [filterPrefix] [format]
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs'); const { execFileSync } = require('child_process');
(async () => {
  const [out, prefix = '', fmt = 'square'] = process.argv.slice(2); const D = { vertical: [1080, 1920], square: [1080, 1080], wide: [1920, 1080] }[fmt];
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: D[0], height: D[1] } }); const errs = [];
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto('file://' + path.resolve(__dirname, 'stage.html')); await p.evaluate(() => Promise.all([document.fonts.load('900 40px Cairo'), document.fonts.load('700 40px Cairo')]));
  const ids = await p.evaluate(() => Object.keys(MOTION.REG)); const tmp = fs.mkdtempSync('/tmp/ms-'); const files = [];
  for (const id of ids.filter(i => prefix.split(',').some(pf => i.startsWith(pf)) && !i.startsWith('bg.') && !i.startsWith('style.') && !i.startsWith('combo.'))) {
    const meta = await p.evaluate(i => MOTION.REG[i].meta, id); const dur = Math.max(.5, meta.dur);
    await p.evaluate(([id, dur, f]) => MOTION.build({ format: f, lang: 'ar', duration: dur + .2, chrome: false, bg: { motion: 'bg.stars' }, scenes: [{ at: 0, dur: dur + .1, motion: id }] }), [id, dur, fmt]);
    await p.evaluate(() => Promise.all([...document.images].map(i => i.decode().catch(() => 0)))); await p.waitForTimeout(80);
    for (const [k, f] of [[1, .22], [2, .5], [3, .85]]) { await p.evaluate(t => setT(t), dur * f); const fn = path.join(tmp, id + '_' + k + '.png'); await p.screenshot({ path: fn }); files.push(fn); }
  }
  await b.close(); if (errs.length) console.error('ERRORS', [...new Set(errs)].slice(0, 8));
  const py = `import sys\nfrom PIL import Image,ImageDraw\nfs=sys.argv[2:];out=sys.argv[1];tw=300\nim0=Image.open(fs[0]);th=int(tw*im0.height/im0.width)\nrows=len(fs)//3;S=Image.new('RGB',(tw*3,(th+16)*rows),'#222')\nd=ImageDraw.Draw(S)\nfor i,f in enumerate(fs):\n  im=Image.open(f).convert('RGB').resize((tw,th));x=(i%3)*tw;y=(i//3)*(th+16)+16;S.paste(im,(x,y))\n  if i%3==0:d.text((x+4,y-14),f.split('/')[-1].rsplit('_',1)[0],fill='#fff')\nS.save(out)`;
  fs.writeFileSync(tmp + '/s.py', py); execFileSync('python3', ['-I', tmp + '/s.py', out, ...files]); console.log('sheet', out, files.length / 3, 'motions');
})();
