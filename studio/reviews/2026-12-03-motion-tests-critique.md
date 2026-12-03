# Honest critique of the 5 motion tests (self-review, 2026-12-03)

Evidence: `qa-motion.js` (energy/frozen/loudness/beat), 2 fps contact sheets of every video, the 3 stills per motion.

| # | weakness | evidence | fix (status) |
|---|---|---|---|
| 1 | **Same look in all five**: navy/cyan, same star or grid background, same top pill, same glowing price badge, same `cta.phone` ending | 5/5 sheets | Creative Styles (12) + variety checker (`check-variety.js`) + one-style-per-ad rule |
| 2 | **Weak composition**: focal content sits in the middle band, the lower 35-40% of the 1080x1920 canvas is empty | every vertical sheet | Layout grid with focal at ~42% and a secondary zone; styles define their own layouts |
| 3 | **Static holds dressed as motion**: after the landing, scenes rely on a slow ambient push (low energy seconds 5,6,9,10,14 in t1) | QA low-energy list | purposeful idle per motion + rhythm plan with explicit "calm" beats instead of accidental dead time |
| 4 | **Effects without purpose**: energy-wave rings, orbit rings and glow on almost every scene | t3, t4 | each effect must serve a beat in the rhythm plan; calm beats use no effect |
| 5 | **Sequence is a list, not a story**: hook -> feature -> price -> call, same order each time | all specs | creative brief (idea, visual metaphor, proof, rhythm map) before any spec |
| 6 | **Generic transitions**: stock whip/iris/blocks, not motivated by content | t1-t4 | transitions must be motivated (match a shape/colour/direction of the next scene) |
| 7 | **Direction/finish issues found late**: clipped 320 px Arabic word, empty first frame in a hook, scene gap, title under the logo pill | fixed during work | `qa-motion` + frame review is now mandatory; add automatic text-fit check (planned in lab QA) |
| 8 | **Sound is functional, not designed**: synthesized hits are clean but thin; no sound design arc (silence before the hit, tonal bed) | listening via LUFS only | Playground now plays the cues so the owner can rate them; sound arc in the rhythm plan |
| 9 | **Price/offer text used without confirmation** (8000, CF, «عرض محدود», «بادر بسرعة») | owner decision #10 | `facts-guard.js` blocks renders; legacy specs marked `_legacy` |
| 10 | **Library is wide but uneven**: 49 motions, several are demos (energy waves, particles, speed lines) rather than craft | catalog | tiering A/B/C and a "50 exceptional motions" target; weak ones are reworked or retired, not multiplied |

Not yet measured (needs the owner's eye): how premium the pacing feels, whether the effects feel exaggerated to him. His ratings drive the next pass.
