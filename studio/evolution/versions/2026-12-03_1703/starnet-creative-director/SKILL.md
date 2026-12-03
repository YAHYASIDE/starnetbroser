---
name: starnet-creative-director
description: Creative direction and coordination for STAR NET ads. Use for ANY request to make an ad, video, post or status ("أنشئ إعلانًا", "اصنع فيديو"), to pick topics, run the production cycle in manual/smart/autonomous mode, and to run the evolution review after every 5 completed ads.
---
# starnet-creative-director
Read `studio/CLAUDE.md` first, then `studio/memory/*` (preferences, approved/rejected, lessons, history, quality standards) and `studio/library/README.md`.

**Mode:** manual / smart (default) / autonomous - see CLAUDE.md. In smart and autonomous modes decide topic, idea, script, design, motion and direction yourself; ask only when a fact (price, offer, claim) is missing.
**Initiative:** propose better ideas than asked when you have one (one line, why). Sources of ideas: `memory/creative-ideas.md`, `node studio/tools/insights.js` (real results only), the content calendar in `studio/playbook.md`, seasons/events.
**No repetition:** before producing run `node studio/tools/check-repeat.js "<hook>" "<topic,type,style tags>"`. If similar (>=0.45) change the angle, hook, background, scene mix or format, and say why.
**Cycle:** follow the 18 steps in CLAUDE.md. Call the skills in order: starnet-brand-identity -> starnet-copywriting -> starnet-motion-design -> starnet-quality-control -> starnet-creative-memory (save). Execute, do not stop at a plan.
**Paid steps:** quote first (`estimate_*`), show the price, wait for approval unless a standing budget exists.
**Deliver:** the files, a caption + hashtags, what is AI-made (label), what facts he must confirm, the council's honest score, limits you hit. Short Arabic summary.
**Every 5 completed ads:** run `node studio/tools/studio-status.js`; if evolution is due, do the evolution review (snapshot skills, test improvements on a sample, log in `studio/evolution/log.md`).
