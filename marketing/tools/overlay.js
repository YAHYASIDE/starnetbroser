// usage: node marketing/tools/overlay.js <overlay.html> <outPrefix>   -> <outPrefix>-hook.png / -specs.png (transparent, 720x1280)
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const [tpl, prefix] = process.argv.slice(2);
  const b = await chromium.launch();
  for (const k of ['hook', 'specs']) {
    const p = await b.newPage({ viewport: { width: 720, height: 1280 } });
    await p.goto('file://' + path.resolve(tpl) + '?p=' + k);
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
    await p.screenshot({ path: `${prefix}-${k}.png`, omitBackground: true });
  }
  await b.close();
})();
