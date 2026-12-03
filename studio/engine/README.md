# STAR NET Motion Engine v3 (`studio/engine/`)

Playwright + FFmpeg stay the renderer (proved: deterministic). v3 adds a **GSAP 3.15.1 master timeline** so elements, motion, camera and **sound cues come from one spec**. The older `templates/reel.html` + `tools/render-reel.js` keep working (voice-over/music flow); v3 is for motion-first ads.

## Use
```
cd studio/engine && npm ci                       # once (gsap + three, pinned; license notes in studio/research)
node render-motion.js specs/<spec>.json out.mp4  # [--fps 30] [--stills 1.2,3.4] [--keep]
node qa-motion.js out.mp4 specs/<spec>.json      # inspector: energy/dead stretches/loudness/beat alignment
./sheet-video.sh out.mp4 sheet.png 2 8           # contact sheet of the WHOLE video (look at it!)
node motion-sheet.js sheet.png [prefix] [format] # contact sheet of library motions
node build-playground.js                         # -> studio/playground/index.html (single file, open in a browser)
node catalog.js                                  # -> studio/library/motion-library.{json,md}
node test-determinism.js                         # every motion builds + same time = same pixels
python3 -I analyze-reference.py video.mp4 out.json   # reference-video analysis (cuts, color, light, bpm, onsets)
node import-favorites.js motion-favorites.json   # owner's favorites from the Playground -> memory
```
## Spec
`{format: vertical|square|wide, lang: ar|fr, duration, bg:{motion,params}, chrome:true (logo pill + Mali number), bpm, beatTrack:{bpm}, scenes:[{at, dur, motion, params, cam:{from,to,ease}, shake:[{t,amp,dur}], dy, lock, z}]}`.
Scenes are hard cuts (no fades). Transitions (`tr.*`) are overlay scenes: put `at = cut - dur/2`. `lock` = absolute second where the scene's first impact/bass must land (beat sync). Every scene gets a slow ambient camera push so no frame is dead (`cam:false` is not needed; override with `cam`).
## Contract (determinism)
No timers, no `Date`, no unseeded random (`a.rng` is seeded per scene), finite repeats only, all motion is GSAP on the paused master. `setT(t)` renders exactly t. Cues (`a.cue(type, rel, vol)`) are data -> FFmpeg mix; audio can't drift.
## Sound (`sfx.js`)
Synthesized by FFmpeg, royalty-free, zero cost: whoosh, impact, bass, riser, click, pop, beep, transition, cinematic, drop, kick, hat, clap, sub, `pluck:<Hz>`, `bassn:<Hz>`. Mixed with loudnorm (-17 LUFS target) + limiter.
## Rules
Arabic by word/line/clip-path only; numbers LTR; only approved facts/prices; real product photos only; label AI media; no publishing without approval.
## Limits (honest)
CSS-3D pseudo-3D (no real mesh); headless WebGL not yet validated, so three.js is installed but unused; Playground previews picture only (sound is mixed at render); fonts: Cairo (OFL) vendored in `assets/fonts`.
