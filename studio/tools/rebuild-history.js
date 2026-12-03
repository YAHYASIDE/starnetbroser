// Regenerate memory/content-history.md from content-index.json (keep the JSON as the source of truth).
const fs = require('fs'), path = require('path');
const items = JSON.parse(fs.readFileSync(path.join(__dirname, '../memory/content-index.json'), 'utf8')).items;
let md = ['# Content history (human view of content-index.json)\n', 'Check this before every new ad. `node studio/tools/check-repeat.js "<hook>" "<tags>"` compares automatically.\n'];
items.forEach(it => md.push(`## ${it.id} - ${it.date} - ${it.type} ${it.format} - ${it.status}\n- topic: ${it.topic}\n- goal: ${it.goal} | hook: «${it.hook}» (${it.hook_type})\n- style: ${it.style} | bg: ${it.background} | motion: ${it.motion}\n- texts: ${it.texts}\n- AI-made: ${(it.ai_made || []).join(', ') || 'none'}\n- owner rating: ${it.owner_rating || 'not given'} | notes: ${it.owner_notes || '-'} | internal score: ${it.internal_score ?? '-'}\n- future improvements: ${it.improvements || '-'}\n`));
fs.writeFileSync(path.join(__dirname, '../memory/content-history.md'), md.join('\n')); console.log('rebuilt', items.length, 'entries');
