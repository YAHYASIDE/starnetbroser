// node new-brief.js <id> "<topic>" <style> [format]  -> studio/briefs/<id>.md + engine/specs/<id>.json skeleton (rhythm included) + variety check
const fs = require('fs'), path = require('path'); const [id, topic, style, format] = process.argv.slice(2);
if (!id || !topic || !style) { console.error('usage: node new-brief.js <id> "<topic>" <style> [vertical|square|wide]'); process.exit(2); }
const ids = ['lux', 'minimal', 'future', 'kinetic', 'swiss', 'mixed', 'brutal', 'liquid', 'geo', 'fast', 'doc', 'showcase']; if (!ids.includes(style)) { console.error('style must be one of: ' + ids.join(', ')); process.exit(2); }
const root = path.join(__dirname, '..'); const bf = path.join(root, 'briefs', id + '.md'), sf = path.join(__dirname, 'specs', id + '.json');
if (fs.existsSync(bf) || fs.existsSync(sf)) { console.error('exists: refusing to overwrite ' + id); process.exit(2); }
fs.mkdirSync(path.dirname(bf), { recursive: true });
fs.writeFileSync(bf, fs.readFileSync(path.join(root, 'briefs/_brief-template.md'), 'utf8').replace('{{ID}}', id).replace('{{TOPIC}}', topic).replace('{{STYLE}}', style));
const d = 15; const spec = { id, format: format || 'vertical', lang: 'ar', duration: d, style, chrome: true, chromeStyle: 'plain', chromeContrast: ['swiss','minimal','geo','showcase','brutal','mixed'].includes(style) ? 'auto' : undefined, bg: { motion: 'none' }, approved: {}, scenes: [{ at: 0, dur: d, motion: 'style.' + style, params: {} }],
  rhythm: [{ at: 0.3, role: 'attention', note: 'first image/sound hit' }, { at: 3, role: 'build', note: '' }, { at: 7, role: 'surprise', note: 'the turn' }, { at: 10, role: 'calm', note: 'let it breathe' }, { at: 12.5, role: 'close', note: 'memorable ending (+223 74646158 big, per owner rule)' }] };
fs.writeFileSync(sf, JSON.stringify(spec, null, 1)); console.log('brief:', bf, '\nspec:', sf);
const r = require('child_process').spawnSync('node', [path.join(__dirname, 'check-variety.js'), sf], { encoding: 'utf8' }); console.log(r.stdout.trim()); process.exit(0);
