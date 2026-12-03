// Record REAL audience results given by the owner (never invent a missing metric).
// usage: node studio/tools/log-result.js --id <content id> --platform tiktok --views N --watch S --likes N --comments N --shares N --leads N --sales N [--note "..."]
const fs = require('fs'), path = require('path');
const f = path.join(__dirname, '../memory/performance-log.json'), idxf = path.join(__dirname, '../memory/content-index.json');
const a = process.argv.slice(2), get = k => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : undefined; };
const id = get('id'); if (!id) { console.error('--id required'); process.exit(1); }
const ids = JSON.parse(fs.readFileSync(idxf, 'utf8')).items.map(i => i.id);
if (!ids.includes(id)) { console.error('unknown content id. known:', ids.join(', ')); process.exit(1); }
const entry = { id, date: new Date().toISOString().slice(0, 10), platform: get('platform') || 'unknown' };
['views', 'watch', 'likes', 'comments', 'shares', 'leads', 'sales'].forEach(k => { const v = get(k); if (v !== undefined) entry[k] = Number(v); });
if (get('note')) entry.note = get('note');
const log = JSON.parse(fs.readFileSync(f, 'utf8')); log.entries.push(entry); fs.writeFileSync(f, JSON.stringify(log, null, 1)); console.log('logged', JSON.stringify(entry));
