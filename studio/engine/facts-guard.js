// Facts guard: a spec may not contain a price, currency, or the unconfirmed offer phrases unless the owner approved them
// in spec.approved (copy from studio/memory/approved-facts.json). Owner rule (2026-12-03): no 8000 / «عرض محدود» / any currency
// in future ads without confirmation. Returns a list of problems (empty = ok).
const fs = require('fs'), path = require('path');
const FILE = path.join(__dirname, '../memory/approved-facts.json');
function load() { return JSON.parse(fs.readFileSync(FILE, 'utf8')); }
function check(spec) {
  const A = Object.assign({ prices: [], currencies: [], phrases: [] }, spec.approved || {}), F = load(), probs = [];
  const text = JSON.stringify(spec.scenes || []) + JSON.stringify(spec.cues || []);
  const priceMotions = new Set(['price.stamp', 'hook.price', 'num.counter', 'num.rolling']);
  (spec.scenes || []).forEach(s => { if (priceMotions.has(s.motion)) { const v = String((s.params || {}).value ?? (s.params || {}).to ?? ''); if (v && !A.prices.includes(v) && !(s.params || {}).decorative) probs.push(`scene ${s.motion}@${s.at}: number ${v} is not in approved.prices`); if ((s.params || {}).badge && !A.currencies.includes(s.params.badge)) probs.push(`scene ${s.motion}@${s.at}: currency badge «${s.params.badge}» not approved`); } });
  F.blocked.currencyTokens.forEach(t => { if (text.includes(t) && !A.currencies.includes(t)) probs.push(`currency token «${t}» used but not approved`); });
  F.blocked.phrases.forEach(t => { if (text.includes(t) && !A.phrases.includes(t)) probs.push(`phrase «${t}» used but not approved`); });
  F.blocked.prices.forEach(t => { if (new RegExp('\\b' + t + '\\b').test(text) && !A.prices.includes(t)) probs.push(`price ${t} used but not approved`); });
  return probs;
}
module.exports = { check };
if (require.main === module) { const s = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); const p = check(s); console.log(p.length ? 'BLOCKED:\n- ' + p.join('\n- ') : 'facts OK'); process.exit(p.length ? 1 : 0); }
