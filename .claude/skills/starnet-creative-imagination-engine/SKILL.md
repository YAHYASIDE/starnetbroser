---
name: creative-imagination-engine
description: Invent unfamiliar ad ideas for STAR NET - visual metaphors, domain collisions, impossible rules - then make agents compete, kill clichés, and prove the top 3 with short real previews before choosing. Use before ANY important ad or when the owner says an ad looks ordinary/like slides.
---
# Creative Imagination Engine (task 004)
Goal: ideas the viewer has not seen in every Starlink ad. Output = 10 genuinely different ideas -> critic -> top 3 -> three short previews -> one chosen idea (and why).

## Process (do it, do not just plan it)
1. **Brief & hard limits first:** read `studio/memory/approved-facts.json`, `rejected-designs.md`, `external-reviews.md`. Only approved claims (شحن، تجديد، تفعيل، الدعم الفني، متوفرون 24 ساعة، +223 74646158). No price/currency/«عرض محدود», **no coverage claim** (nothing that says "works here/everywhere"), no invented device/feature.
2. **10 ideas, truly different** (not 10 wordings). Force novelty with these levers, at least one per idea: (a) *visual metaphor* (what does "renew/charge/activate" LOOK like in a non-tech object: soil healing, a pattern waking, a lamp filling), (b) *domain collision* (craft x physics, architecture x data, nature x circuit), (c) *impossible rule* (gravity flips, scale flips, time runs backwards), (d) *remove the obvious* (no dish on a roof, no orbit, no stars, no globe, no phone-with-bars), (e) *local anchor* from the Saharan/Sahel world used originally (clay, dune lines, geometric patterns, tent cloth, tea, wind) - never stereotype or fake photos.
3. **Competition:** at least two other agents propose rival ideas (e.g. `marketing-video-planner`, `motion-director`) and `marketing-critic` attacks ALL ideas: why it is ordinary/boring/like past ads, factual risk, originality /10, clarity-without-words /10. A high score from passing tests means nothing.
4. **Kill list:** drop what the critic proves is cliché or risky; never rescue an idea by adding text.
5. **Top 3 -> previews (<=6 s each)** built with the engine: generators `gen.*` (flow, gravity, shader, tiles, cracks, spiro, morph, pulse, waves), `sig.*` signature scenes, `combo.layers`, or `node studio/engine/invent.js --seed N --theme desert|signal|geo` for fresh reproducible combinations. LOOK at real frames; judge: readable metaphor, focal point, product role, not a slideshow.
6. **Choose** by: message clear without words, one surprising moment, product has a visual job, signature ending (`sig.close`), no repeated recent look (`check-variety.js`). Log all ideas, scores and the verdict in `studio/lab/`.
7. **Label stylised scenes** (impossible physics etc.) as artistic in the caption/publish text so nobody mistakes them for real footage.

## Proven in the lab (2026-12-03)
Cracked earth that heals and wakes one green point = clearest, most original no-words metaphor. Sand that rises and assembles into a dish = strong "wow" but needs the real product photo to land. A tile-mosaic ignition reads as decoration unless the product silhouette is explicit. Generators that look like "a background" lose: give every layer a narrative job.
