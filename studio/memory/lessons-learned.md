# Lessons learned (mistakes not to repeat)
1. Hardware generated from text is wrong; always start from a real product photo. (round TV dish incident)
2. Measure audio: a first music mix was inaudible (over-ducking) and cut before the end; verify with volumedetect and a stem subtraction.
3. Always look at real frames: text overlapped the logo, the device floated above its platform, long lists overflowed - found only by viewing.
4. Remove comparisons we cannot prove («بدل ما تدفعه عادة»), unverifiable durations («3 ساعات»), "guaranteed" wording.
5. Verification codes in ads look like a scam: say it only if true and add a clear safety line («لا نطلب كلمة المرور» - owner must confirm).
6. Costs seen: video ~56 credits, music ~5.5, voice line ~0.3 (7 lines ~2), face swap ~77. Higgsfield PLUS renews monthly ($49 after the first month).
7. The container cannot reach TikTok or Higgsfield media hosts unless the owner approves the environment allow-list from a computer (phone cards have no approve button).
8. Customer screenshots hold private data: never store or show them.
9. Static ads kept both phone numbers; videos use the Mali number only: do not mix.

## Motion department (2026-12-03)
10. A frame-by-frame automatic inspector finds what stills miss: dead stretches (static holds), clipped text (320 px Arabic word overflowed 1080), a blank first frame in a hook, a gap between scenes. Always run `qa-motion.js` AND view a 2 fps contact sheet of the whole video.
11. Hooks must show motion/visual interest in frame 0: a "build-up" that starts empty (explosion) fails the first-second rule - add converging streaks/scaling text from t=0.
12. Beat sync = make the DATA agree: cues come from the same timeline; `lock` shifts a scene so its first impact lands on a beat; roll clicks on 16th notes (0.125 s at 120 bpm).
13. Static holds need purposeful idle (wobble, breathing, shine) - a slow camera push alone reads as frozen.
14. CORS blocks CSS `mask-image:url(file://)`: do not rely on image masks in file:// pages; duplicate the image with a clipped filter instead.
15. GSAP license (Standard no-charge) forbids building a competing visual animation-builder product: keep the Playground internal, do not publish/redistribute it as a tool.
16. imMamdouhaboammar/motion-graphics-skills is proprietary (all rights reserved) - never copy; hyperframes' skill sends telemetry - do not install it.
17. A child element with its own `visibility:visible` overrides a hidden parent: scene roots hidden at the cut do not hide such children - set the child hidden at scene end (text.cutWords leaked its last word into the next scene).
18. Theme-driven motions (cutWords, cta) assume a dark theme: for light styles pass explicit colors in the spec or text vanishes (white on paper).
19. qa-motion measures at 54x96: slow global drift barely moves the score; calm seconds are legitimate if the rhythm plan marks them `calm` - but say so, do not claim a PASS.
20. Loudness target on effect-only mixes: SFX in silence cannot reach -16 LUFS without becoming loud clicks (crest ~70). Add a continuous quiet bed; then two-pass measure/correct with a look-ahead limiter. Default profile: -16 LUFS, <= -1 dBTP.
21. A QA metric that cannot tell stillness from calm forces fake motion. Classify (static/subtle/gentle/active/dynamic) and let the rhythm plan declare intended calm; measure on known clips before trusting a threshold; 135x240 beats 54x96 for slow motion.
22. Generators that look like a decorative background lose; every layer needs a narrative job. The strongest no-words ad came from a visual metaphor (healing ground) not from tech imagery.
23. Pre-simulate procedural motion at build time from the seeded rng and draw by progress: scrubbing/rendering stays deterministic. Cap segment length when particles snap toward targets or trails become scribbles.
24. AAC encoding can raise true peak ~0.3-0.5 dB above the WAV: leave >=1 dB of limiter margin below the -1 dBTP target.
