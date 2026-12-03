// node import-favorites.js motion-favorites.json -> studio/memory/motion-favorites.json (merged, deduped) + log line.
const fs = require('fs'), path = require('path'); const f = process.argv[2]; if (!f) { console.error('usage: node import-favorites.js motion-favorites.json'); process.exit(1); }
const inc = JSON.parse(fs.readFileSync(f, 'utf8')); const dst = path.join(__dirname, '../memory/motion-favorites.json');
const old = fs.existsSync(dst) ? JSON.parse(fs.readFileSync(dst, 'utf8')) : { favorites: [], history: [] }; const lib = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, '../library/motion-library.json'), 'utf8')).motions.map(m => m.id));
const add = (inc.favorites || []).filter(x => lib.has(x) && !old.favorites.includes(x)); old.favorites = [...old.favorites, ...add]; old.history.push({ date: inc.exportedAt || new Date().toISOString().slice(0, 10), added: add });
fs.writeFileSync(dst, JSON.stringify(old, null, 1)); console.log('favorites now', old.favorites.length, 'added', add.length, '(single-motion favorites are hints, not permanent rules, until he confirms a pattern)');
