# Hook Library (10) — all move from frame 0 (`studio/engine/motions/hooks.js`, `product.js`)
| # | type | motion id | params | sound | use for |
|---|---|---|---|---|---|
| 1 | سؤال مثير | `hook.question` | text, size, accent | impact per word | "هل تحتاج إنترنت الآن" |
| 2 | كشف السعر | `hook.price` | value, badge, tag | whoosh→riser→impact+bass | approved price only (8000 CF «عرض محدود» pending CF confirmation) |
| 3 | مشكلة ثم حل | `hook.problemSolution` | problem, solution | beep→impact→whoosh | pain → STAR NET solution |
| 4 | تفكيك الجهاز | `hook.teardown` | title, left, right | impact, scan beep, whoosh | device scenes (real photo split in two) |
| 5 | انفجار بصري | `hook.explosion` | text, size | riser→cinematic+bass | launch / offer slam |
| 6 | حركة كاميرا سريعة | `hook.fastCamera` | text, sub, size | riser, whoosh, impact | speed / "انطلق" |
| 7 | مقارنة | `hook.compare` | a, b, va, vb | whoosh, impact | only with real compared facts |
| 8 | كشف غامض تدريجي | `hook.mystery` | title, reveal | riser, beeps, cinematic | product reveal |
| 9 | تحذير/تنبيه | `hook.alert` | text, sub | beeps | reminders (e.g. before expiry) — no scare claims |
| 10 | رقم ضخم متحرك | `hook.bigNumber` | value, suffix, caption | riser, impact+bass | "24 ساعة متوفرون" (approved) |
Rules: vary the hook type across consecutive ads (`check-repeat.js`); the key word/number readable within 1 s; never a static title card.
