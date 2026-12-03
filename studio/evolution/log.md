# Skill evolution log (what was learned, what changed, why)
## v1.0 - 2026-12-03 - baseline review (11 pieces delivered before the studio existed)
Learned: free animated videos + real product photos work; AI-from-text hardware fails; music/voice mixes must be measured; the owner iterates fast on sound, numbers, scenes.
Changed: created the six skills + review council + memory + library; engine now supports vertical/square/wide, Arabic RTL and French, two backgrounds, a platform scene, voice per scene, ducked music; added tools check-repeat, log-result, insights, studio-status, snapshot-skills.
Why: owner asked for a lasting creative system that learns from feedback and audience results.
Next review: after 5 more completed ads (`node studio/tools/studio-status.js`).

## v1.1 - 2026-12-03 - Motion department (engine v3)
Learned: GSAP paused-timeline + Playwright seeking is deterministic (test-determinism.js proves identical pixels); effects synthesized by FFmpeg are enough for a first sound library; automatic whole-video QA catches dead stretches and overflow that stills miss.
Changed: `studio/engine/` (runtime, 49 motions in 35 categories, hook library 10, sound library 10+, spec renderer with synced audio, QA inspector, reference analyzer, Playground, catalog, favorites importer), 11 `motion-*` agents, research dossier `studio/research/2026-12-03-motion-sources.md`, five test videos (specs in `engine/specs/`).
Why: owner asked for world-class motion graphics, a reusable motion library, hooks, sound engineering and learning from his ratings.
Not done / honest limits: 49 motions, not 200 (grow by variants after he rates); pseudo-3D only; websites in the list were not reachable; sound is synthesized (no real recorded packs); his ratings of the 5 tests are pending.
