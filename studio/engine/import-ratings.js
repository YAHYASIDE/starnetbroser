// node import-ratings.js motion-ratings.json [--out file]  -> merges the Playground export into studio/memory/motion-ratings.json
// Keeps history; per motion {m: rating 0-10, s: sound rating 0-10, n: note, t: date}. A single rating is a HINT (status "hint");
// a pattern needs >=3 consistent ratings AND the owner's confirmation before it becomes a permanent preference (user-preferences.md).
const fs = require('fs'), path = require('path'); const a = process.argv.slice(2); const f = a[0]; if (!f) { console.error('usage: node import-ratings.js motion-ratings.json [--out path]'); process.exit(1); }
const out = a.includes('--out') ? a[a.indexOf('--out') + 1] : path.join(__dirname, '../memory/motion-ratings.json');
const inc = JSON.parse(fs.readFileSync(f, 'utf8')); const lib = new Set(Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, '../library/motion-library.json'), 'utf8')).motions.reduce((o, m) => (o[m.id] = 1, o), {})));
const db = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : { ratings: {}, favorites: [], history: [] }; let n = 0, skipped = [];
Object.entries(inc.ratings || {}).forEach(([id, r]) => { if (!lib.has(id)) { skipped.push(id); return; } const o = db.ratings[id] || { log: [] }; if (r.m != null || r.s != null || r.n) { o.log.push({ m: r.m, s: r.s, n: r.n || '', t: r.t || inc.exportedAt }); o.m = r.m != null ? r.m : o.m; o.s = r.s != null ? r.s : o.s; o.n = r.n || o.n; o.status = 'hint'; db.ratings[id] = o; n++; } });
db.favorites = [...new Set([...(db.favorites || []), ...(inc.favorites || []).filter(x => lib.has(x))])]; db.history.push({ date: inc.exportedAt, updated: n, skipped });
fs.writeFileSync(out, JSON.stringify(db, null, 1)); console.log('ratings updated', n, 'favorites', db.favorites.length, skipped.length ? 'skipped (not in library): ' + skipped.join(',') : '');
