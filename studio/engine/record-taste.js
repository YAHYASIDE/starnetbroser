// node record-taste.js --a x1-earth-heals --b p1b-swiss-support-v2 --pick a [--why "الحركة/الإضاءة/التوقيت/زاوية الكاميرا/الكتابة"] [--tags camera,light,timing,type]
// Logs a pairwise choice of the owner into studio/memory/taste-map.json (comparisons). Rule: tags with >=3 consistent picks become a HYPOTHESIS "pattern", never confirmed without his yes.
const fs = require('fs'), path = require('path'); const f = path.join(__dirname, '../memory/taste-map.json'); const a = process.argv.slice(2); const o = (n, d) => { const i = a.indexOf(n); return i < 0 ? d : a[i + 1]; };
const A = o('--a'), B = o('--b'), pick = o('--pick'); if (!A || !B || !['a', 'b'].includes(pick)) { console.error('usage: --a X --b Y --pick a|b [--why text] [--tags t1,t2]'); process.exit(2); }
const m = JSON.parse(fs.readFileSync(f, 'utf8')); const win = pick === 'a' ? A : B; const tags = (o('--tags', '') || '').split(',').filter(Boolean);
m.comparisons.push({ date: new Date().toISOString().slice(0, 10), a: A, b: B, chosen: win, why: o('--why', ''), tags }); m.updated = new Date().toISOString().slice(0, 10);
const cnt = {}; m.comparisons.forEach(c => (c.tags || []).forEach(t => { cnt[t] = (cnt[t] || 0) + 1; })); m.patterns = Object.entries(cnt).filter(([, n]) => n >= 3).map(([t, n]) => ({ tag: t, picks: n, status: 'hypothesis - needs owner confirmation' }));
fs.writeFileSync(f, JSON.stringify(m, null, 1)); console.log('logged', win, '| comparisons', m.comparisons.length, '| patterns', m.patterns.length);
