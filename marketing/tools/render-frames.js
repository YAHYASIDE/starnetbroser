// Render transparent PNG frames of an animated template (window.setT) for compositing over a clip.
// usage: node marketing/tools/render-frames.js <template.html> "<query>" <seconds> <fps> <outDir>
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
(async () => {
  const [tpl, query, secs, fps, dir] = process.argv.slice(2); fs.mkdirSync(dir, { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  await p.goto('file://' + path.resolve(tpl) + query); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
  const n = Math.round(+secs * +fps);
  for (let i = 0; i < n; i++) { await p.evaluate(t => window.setT(t), i / +fps); await p.screenshot({ path: path.join(dir, `f${String(i).padStart(4, '0')}.png`), omitBackground: true }); }
  await b.close();
})();
