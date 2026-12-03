---
name: starnet-creative-memory
description: Learning from the owner's feedback and from audience results for STAR NET's studio - logging ratings, separating single-design notes from permanent preferences, tracking views/leads, building the creative library, avoiding repetition. Use whenever the owner rates, corrects, rejects or approves something, sends results, or before starting a new ad.
---
# starnet-creative-memory
Files: `studio/memory/` (see CLAUDE.md). Read them before each ad; write after each ad and each reaction. Commit them.
**Feedback commands** (log in `feedback-log.json` + the right md file):
- ممتاز: record the winning elements as approved (design id, what worked) -> approved-designs.md.
- جيد: record strengths and look for real improvements (state them as proposals).
- غير جيد: record the rejection and ONLY the reasons he gave; ask nothing unless needed; never invent a reason -> rejected-designs.md.
- الكتابة كبيرة / الألوان غير مناسبة: record for THIS design type; promote to a permanent preference only if he says so or repeats it.
- هذا هو الأسلوب: make the design a reference for similar work (library/references).
- طوّره أكثر: study the previous version, propose real improvements, keep a changelog.
- لا تكرر هذا: record the mistake in lessons-learned.md and avoid it everywhere.
**Scope rule:** every entry has `scope: design-specific | permanent | pending-confirmation`. Do not turn a correction into a general rule on your own; silence is not approval. Permanent preferences go to `user-preferences.md` (reviewable, editable by him).
**Audience results:** when he gives numbers run `node studio/tools/log-result.js --id <content id> --platform tiktok --views N --watch S --likes N --comments N --shares N --leads N --sales N`. Never invent a missing metric. Use `node studio/tools/insights.js` (needs >= 3 results) to choose hooks/topics. Say when data is too thin.
**Library:** `studio/library/` grows with every ad: backgrounds, motions, fonts, transitions, effects, product displays, openings, ideas. Add what is new; do not rely on one template.
**History:** every ad gets an entry in `content-index.json` + `content-history.md` (idea, goal, audience, colors, fonts, motion, texts, score, notes, reasons, future improvements). Check it before producing (`check-repeat.js`).
