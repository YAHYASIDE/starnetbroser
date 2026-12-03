// Studio health: counts, evolution due (every 5 completed ads), pending confirmations.
const fs = require('fs'), path = require('path'), r = p => JSON.parse(fs.readFileSync(path.join(__dirname, '..', p), 'utf8'));
const items = r('memory/content-index.json').items, fb = r('memory/feedback-log.json').entries, st = r('evolution/state.json'), perf = r('memory/performance-log.json').entries;
const done = items.filter(i => ['delivered', 'approved', 'published'].includes(i.status)).length;
const since = done - st.completedAtLastReview;
console.log(`content pieces: ${items.length} | completed (delivered/approved/published): ${done} | approved by the owner: ${items.filter(i => i.status === 'approved').length}`);
console.log(`feedback entries: ${fb.length} | pending confirmation: ${fb.filter(f => !f.confirmed).map(f => f.id).join(', ') || 'none'} | real results logged: ${perf.length}`);
console.log(`completed since the last evolution review: ${since} -> ` + (since >= 5 ? 'EVOLUTION REVIEW DUE (run snapshot-skills.sh, test improvements, write evolution/log.md, update evolution/state.json)' : `next review after ${5 - since} more`));
