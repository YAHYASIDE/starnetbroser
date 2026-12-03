// Anti-repetition: compare a new idea with the archive.
// usage: node studio/tools/check-repeat.js "<hook text>" "<topic, type, style tags>"
const fs = require('fs'), path = require('path');
const idx = JSON.parse(fs.readFileSync(path.join(__dirname, '../memory/content-index.json'), 'utf8')).items;
const norm = s => (s || '').toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
const STOP = new Set(['في','من','على','الى','عن','ما','هل','لا','او','ان','هذا','هذه','مع','كل','بعد','قبل','the','and','of','for','a','to']);
const toks = s => new Set(norm(s).split(/[^a-z0-9؀-ۿ]+/).filter(t => t.length > 1 && !STOP.has(t)));
const jac = (a, b) => { if (!a.size || !b.size) return 0; let i = 0; a.forEach(x => b.has(x) && i++); return i / (a.size + b.size - i); };
const [hook = '', tags = ''] = process.argv.slice(2);
const mine = toks(hook + ' ' + tags);
const hookOnly = toks(hook);
const scored = idx.map(it => {
  const all = toks([it.hook, it.topic, it.type, it.style, it.background].join(' '));
  const h = toks(it.hook);
  return { id: it.id, status: it.status, score: Math.max(jac(mine, all), jac(hookOnly, h)), hook: it.hook };
}).sort((a, b) => b.score - a.score).slice(0, 3);
scored.forEach(s => console.log(`${s.score.toFixed(2)}  ${s.id} [${s.status}]  «${s.hook}»`));
const worst = scored[0] ? scored[0].score : 0;
console.log(worst >= 0.45 ? 'SIMILAR: change the angle/hook/background/format (>=0.45)' : 'OK: no close repeat in the archive');
