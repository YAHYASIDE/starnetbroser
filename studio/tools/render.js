// Render an HTML template to a PNG.
// usage: node studio/tools/render.js <template.html> "<query>" <out.png> <width> <height>
// example: node studio/tools/render.js studio/templates/product.html "?p=battery" studio/output/ad-battery.png 1080 1350
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [tpl, query = '', out, w = '1080', h = '1350'] = process.argv.slice(2);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: +w, height: +h } });
  await p.goto('file://' + path.resolve(tpl) + query);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(600);
  await p.screenshot({ path: out });
  await b.close();
})();
