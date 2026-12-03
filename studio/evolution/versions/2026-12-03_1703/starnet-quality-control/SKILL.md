---
name: starnet-quality-control
description: Quality review of STAR NET ads before delivery - the five-viewpoint creative council, the 100-point scoring rubric, automatic checks (frames, audio, fit, facts, privacy) and an honest report. Use before presenting ANY ad.
---
# starnet-quality-control
Run the council (agent `starnet-review-council`, or yourself with the same five viewpoints): marketing & persuasion; design & identity; editing & motion; Arabic language & facts; viewer experience & quality.
Score /100: idea 15, design 20, motion 15, attention 15, clarity 10, identity 10, facts 10, delivery 5. Target >= 90; fix flaws and re-score once; never present a lower score as high. The council is the same model, so its score is a self-check: the owner's rating is what counts - say so.
Automatic checks: (1) real frames viewed (start, middle, end) (2) duration and format (3) audio measured, voice audible over music, no clipping (4) every text fits, no clipped/overlapping lines, RTL correct (5) Mali number visible all along + at the end (6) every claim/price traced to the owner (7) no customer data (8) AI label present when AI-made (9) not a repeat (`check-repeat.js`).
Report: score table, top 3 fixes made, what remains uncertain, facts the owner must confirm. Save to `studio/reviews/<date>-<id>.md`.
