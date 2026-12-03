---
name: starnet-motion-design
description: Producing STAR NET videos with the studio engine - scene configs, formats (1080x1920, 1080x1080, 1920x1080), Arabic RTL and French, backgrounds, platform/device scenes, sound effects, AI voice-over and music, rendering and verification. Use to design and render any video or motion graphic.
---
# starnet-motion-design
Engine: `studio/templates/reel.html` + `node studio/tools/render-reel.js <config.json> <out.mp4> [fps]`. Configs live in `studio/channel/` (or `studio/daily/`). Config keys: `format` (vertical|square|wide), `lang` (ar|fr), `bg` (stars|tech), `price`, `phone`, `disclaimer`, `music`, `musicVolume`, `scenes[]`.
Scene types: hook, title, photo, device (Mini + Wi-Fi sign), stage (device on glowing platform + beam), price (count-up, `badge:"CF"`), alert, list, countdown, cta. Each scene: `voice` (file, scene length = recording + 0.5 s), `minDur`/`dur`.
Rhythm: hook <= 3.5 s, 15-35 s total, one idea per scene, flash + tonal sweep + chime between scenes, price count-up with a bass hit and a ding. Vary background/scene mix between ads (see `studio/library/`), do not reuse one template for everything.
Sound: free synthesized effects are built in (no noise "tsh" whoosh - owner rejected it). Voice-over: Higgsfield `text2speech_v2` (elevenlabs, preset voice Holden) ~0.3 credit/line via `generate_audio_batch`; music: `elevenlabs_music_v2_5` ~5.5 credits per 38 s or TikTok library. Both need price + approval first. The mix ducks music under the voice.
Real product photos only (`studio/assets/`); never generate hardware from text. AI-made video/voice -> on-screen or caption label.
Verify EVERY render: extract frames with ffmpeg and look at them, check duration, measure audio (volumedetect; music contribution via subtraction), confirm text fits and the Mali number is visible. Fix, re-render, only then deliver.
