# Motion research dossier — 2026-12-03 (Motion Research Agent)

Method: shallow read-only clones into `/home/user/research/` (outside the repo). **Nothing was installed or executed from
them**; only README/SKILL/reference text, licenses and a grep for risky patterns (`curl|sh`, `eval`, telemetry).
Hits of `child_process` etc. in VisualxIntelligence/motionboard are normal CLI tooling and were not run.

| Source | License | Verdict | Why / what we take |
|---|---|---|---|
| greensock/gsap-skills | MIT | **Adopt knowledge** | Correct GSAP timeline/ease/stagger practice. We write our own code. |
| GSAP library (npm 3.15.1) | GreenSock "Standard no-charge" (package.json; plugins incl. MorphSVG, SplitText, MotionPath, ScrambleText included free) | **Adopt (pinned 3.15.1)** | Paused master timeline + `time(t)` seeking = deterministic frames. Limit: license forbids building a *competing visual animation-builder product*; our Playground is internal, **never publish/redistribute it as a tool**. Don't use SplitText on Arabic (breaks letter joining) — we split by words. |
| heygen-com/hyperframes | Apache-2.0 | **Adopt the idea only** | Contract is exactly our need: HTML + paused GSAP timeline seeked per frame, no `Date.now()`/unseeded random/timers, no `repeat:-1`. Its skill sends a **usage note/telemetry to HeyGen** and wants a CLI plugin → NOT installed. Their registry of ~100 blocks (code-typing, camera-dolly-zoom, apple-money-count, beat-freeze-cut, shader-transitions…) is a catalog of ideas to re-create originally. |
| mos-ski/motion-video-skill | MIT | **Adopt method** | "Jitter kit" (on-twos, boil, impact shake, snap+motion blur, montage burst), beat-grid shot list, critique loop (contact sheet / 12-frame strip / phone-size), banned defaults. Uses Remotion → not adopted (Remotion deferred; our engine stays Playwright+FFmpeg). |
| krisyangdev/motionboard | MIT | **Adopt ideas** | Recipe-per-motion structure (name, when to use, code). Pattern for our library metadata. |
| VisualxIntelligence/motion-tools-and-skills | MIT (mixed upstream licenses listed in SOURCES.md; several "no licence" refs = reference-only) | **Selective ideas** | motion-design-principles, kinetic-type-vault, lower-thirds, threejs-vfx ideas, blind-review lint idea. Do not copy anything marked "None"/reference-only. |
| LottieFiles/motion-design-skill | MIT | **Adopt principles** | 12 principles (timing, easing, anticipation, follow-through) → quality rubric. Lottie runtime not needed. |
| RFTaurus/motion-skill | MIT | **Light read** | Anti-"PPT-look" rules, opener concepts. Indonesian-language docs; no code adopted. |
| frankxai/awesome-motion-design-agent-skills | CC0 | **Reference list** | Rubrics/patterns as inspiration only. |
| **imMamdouhaboammar/motion-graphics-skills** | **Proprietary, all rights reserved** (1.8 GB incl. videos) | **REJECTED** | Cannot copy, adapt or redistribute. Read nothing further from it. |
| three.js 0.187.0 | MIT | Installed, **optional** | Not needed for the first release: CSS-3D is deterministic and enough for rotation/explode. Headless WebGL to be tested before use. |
| Cairo font | SIL OFL | **Vendored** | `studio/engine/assets/fonts` — removes the Google Fonts network dependency (determinism + offline). |

Websites (motionboard.app, gsap.com/showcase, motionographer, ordinaryfolk, buck, artofthetitle, threejs examples, 24fps.dev):
the container proxy blocks most sites; they are **not reviewed** here (not claimed). Their lessons that we already know from
the repos: motion with a purpose, rhythm contrast (fast/slow), match cuts, typographic hierarchy, restraint. If the owner wants
them studied, he can send screenshots/clips and the reference analyzer will break them down.

## Decisions
1. **Keep Playwright + FFmpeg.** New engine `studio/engine/` = same renderer idea + GSAP master timeline (proved below by a determinism test: same frame rendered twice = identical bytes).
2. **One spec = one timeline**: elements, motions, camera, sound cues come from one JSON; cues are data, so audio can never drift from picture.
3. **Arabic**: animate by *word* or *line mask*, never by letter (connected glyphs). Numbers are LTR `<bdi>`.
4. **Sound**: all effects synthesized by FFmpeg (no licensing issue, no cost). Real recorded packs only if the owner approves a source with a commercial license.
5. **Banned**: fade-in/out as the main motion, same motion twice in one video, effects without purpose, invented prices/claims.
