// Engine self-test: (1) every motion builds with no page error, (2) same time => identical pixels even after seeking elsewhere.
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs'); const crypto = require('crypto');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } }); const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto('file://' + path.resolve(__dirname, 'stage.html')); await p.evaluate(() => Promise.all([document.fonts.load('900 40px Cairo'), document.fonts.load('700 40px Cairo')]));
  const ids = await p.evaluate(() => Object.keys(MOTION.REG).filter(i => !i.startsWith('bg.'))); let ok = 0;
  for (const id of ids) { await p.evaluate(i => { MOTION.build({ format: 'vertical', duration: 3, scenes: [{ at: 0, dur: 3, motion: i }] }); setT(1.1); setT(.2); setT(2); }, id); ok++; }
  const spec = JSON.parse(fs.readFileSync(path.join(__dirname, 'specs/t5-beat-synced.json'), 'utf8'));
  await p.evaluate(s => MOTION.build(s), spec); await p.evaluate(() => Promise.all([...document.images].map(i => i.decode().catch(() => 0))));
  const hash = async t => { await p.evaluate(t => setT(t), t); return crypto.createHash('md5').update(await p.screenshot({ type: 'png' })).digest('hex'); };
  const h1 = await hash(3.2), h2 = (await hash(9.1), await hash(0.4), await hash(3.2)), h3 = await hash(11.3), h4 = (await hash(5.5), await hash(11.3));
  await b.close(); const pass = !errs.length && h1 === h2 && h3 === h4;
  console.log(`${ok}/${ids.length} motions build; determinism(3.2s): ${h1 === h2 ? 'identical' : 'DIFFERENT'}; determinism(11.3s): ${h3 === h4 ? 'identical' : 'DIFFERENT'}; page errors: ${errs.length}`); if (errs.length) console.log(errs.slice(0, 5)); process.exit(pass ? 0 : 1);
})();
