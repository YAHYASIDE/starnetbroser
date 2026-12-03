// Learn from real results: averages per hook type / topic / format / background. Needs >= 3 results.
const fs = require('fs'), path = require('path');
const perf = JSON.parse(fs.readFileSync(path.join(__dirname, '../memory/performance-log.json'), 'utf8')).entries;
const idx = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(__dirname, '../memory/content-index.json'), 'utf8')).items.map(i => [i.id, i]));
if (perf.length < 3) { console.log(`Not enough real results yet (${perf.length}/3). Do not draw conclusions.`); process.exit(0); }
for (const key of ['hook_type', 'topic', 'format', 'background']) {
  const g = {};
  perf.forEach(p => { const it = idx[p.id]; if (!it) return; const k = it[key] || '?'; (g[k] = g[k] || []).push(p); });
  console.log(`\nBy ${key}:`);
  Object.entries(g).sort((x, y) => avg(y[1], 'views') - avg(x[1], 'views')).forEach(([k, v]) => console.log(`  ${k}: n=${v.length} views~${Math.round(avg(v, 'views'))} watch~${avg(v, 'watch').toFixed(1)}s leads=${sum(v, 'leads')} sales=${sum(v, 'sales')}`));
}
function avg(a, k) { const v = a.filter(x => typeof x[k] === 'number'); return v.length ? v.reduce((s, x) => s + x[k], 0) / v.length : 0; }
function sum(a, k) { return a.reduce((s, x) => s + (typeof x[k] === 'number' ? x[k] : 0), 0); }
console.log('\nSmall samples mislead: treat these as hints, confirm with more posts.');
