# STAR NET image library (licensed, web-size) - 2026-12-03

Status: PARTIAL. 16 licensed files, 3.1 MB. Every licence below was read from the file's own Wikimedia Commons metadata (API `extmetadata`: LicenseShortName/UsageTerms/Artist/Credit), not from search snippets. Full details (sha256, source page, file URL, quality, angle) are in `manifest.json`. Run `asset-rights-inspector` before using any file in an ad.

## Rules
- Only CC0 / PD / CC-BY / CC-BY-SA files are stored in `licensed/`. CC-BY and CC-BY-SA require showing the attribution line below; CC-BY-SA also requires derivatives to stay CC-BY-SA (share-alike).
- A photo licence does NOT clear the SpaceX/Starlink trademark or the MikroTik brand. Never imply official endorsement; STAR NET is a reseller.
- Originals are the first downloaded file and are never edited. `processed/<topic>/*.report.json` are prep-asset.py reports (the .proc.png copies were deleted to save space; regenerate with `tools/prep-asset.py`). No watermark removal, no rembg.
- Files are Commons server-side scaled copies (1280 px wide steps, <=400 KB), not the full originals; full originals are at `file_url`'s parent `source_page`. Watermark text was not visually checked on any file (recorded as unknown).
- Quality (prep-asset: long side >=1600 ok, >=800 usable, else low-res): none reaches 1600 because of the 400 KB cap; `a-bright-new-day...` is low-res (500 px) and should not be used full-screen. Angles are 'unknown' except where the title says in-use or contents list (top).

## Attribution list (licensed/)
| file | licence | attribution |
|---|---|---|
| licensed/starlink-dish/starlink-antenna-on-the-ground.jpg | CC BY-SA 4.0 | Odapresste / Wikimedia Commons / CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0) |
| licensed/starlink-dish/starlink-antenna-at-st-albans-bugwarp.jpg | CC BY-SA 4.0 | BugWarp / Wikimedia Commons / CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0) |
| licensed/starlink-dish/starlink-dish-20250111-101122.jpg | CC BY 4.0 | Ka23 13 / Wikimedia Commons / CC BY 4.0 (https://creativecommons.org/licenses/by/4.0) |
| licensed/starlink-dish/spacex-starlink-user-terminal-v2-51740775162.jpg | CC BY 2.0 | jurvetson / Wikimedia Commons / CC BY 2.0 (https://creativecommons.org/licenses/by/2.0) |
| licensed/starlink-dish/steve-jurvetson-with-starlink-user-terminal.jpg | CC BY 2.0 | Steve Jurvetson from Los Altos, USA / Wikimedia Commons / CC BY 2.0 (https://creativecommons.org/licenses/by/2.0) |
| licensed/starlink-dish/a-bright-new-day-for-broadband-starlink-51016637753.jpg | CC BY 2.0 | Steve Jurvetson from Los Altos, USA / Wikimedia Commons / CC BY 2.0 (https://creativecommons.org/licenses/by/2.0) |
| licensed/starlink-dish/terminal-de-usuario-starlink-en-capiov-provincia-de-misiones.jpg | CC BY 4.0 | Horacio Cambeiro / Wikimedia Commons / CC BY 4.0 (https://creativecommons.org/licenses/by/4.0) |
| licensed/starlink-kit/starlink-karton-51227433576.jpg | CC BY 2.0 | Tim Reckmann from Hamm, Deutschland / Wikimedia Commons / CC BY 2.0 (https://creativecommons.org/licenses/by/2.0) |
| licensed/starlink-kit/starlink-karton-51227432941.jpg | CC BY 2.0 | Tim Reckmann from Hamm, Deutschland / Wikimedia Commons / CC BY 2.0 (https://creativecommons.org/licenses/by/2.0) |
| licensed/starlink-kit/starlink-lieferumfang-51227435151.jpg | CC BY 2.0 | Tim Reckmann from Hamm, Deutschland / Wikimedia Commons / CC BY 2.0 (https://creativecommons.org/licenses/by/2.0) |
| licensed/starlink-kit/starlink-bedienungsanleitung-51228511365.jpg | CC BY 2.0 | Tim Reckmann from Hamm, Deutschland / Wikimedia Commons / CC BY 2.0 (https://creativecommons.org/licenses/by/2.0) |
| licensed/starlink-router/starlink-router-51228513015.jpg | CC BY 2.0 | Tim Reckmann from Hamm, Deutschland / Wikimedia Commons / CC BY 2.0 (https://creativecommons.org/licenses/by/2.0) |
| licensed/starlink-router/starlink-router.jpg | CC BY-SA 3.0 | Xynorath / Wikimedia Commons / CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0) |
| licensed/starlink-satellites/starlink-v1-5-satellite-california-science-center.jpg | CC0 | Blervis / Wikimedia Commons / CC0 (http://creativecommons.org/publicdomain/zero/1.0/deed.en) |
| licensed/starlink-dish/merrallan-wisconsin-star-link.jpg | CC0 | Wikideas1 / Wikimedia Commons / CC0 (http://creativecommons.org/publicdomain/zero/1.0/deed.en) |
| licensed/starlink-satellites/starlink-6-satellites.jpg | CC BY-SA 4.0 | Jud McCranie / Wikimedia Commons / CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0) |

## Limits / not done
- Only 16 of ~29 selected licensed files and 0 of 3 reference-only thumbnails could be downloaded: upload.wikimedia.org throttled (HTTP 429) after ~16 files and stayed throttled despite 8 s pacing and backoff. Not downloaded (licences are already recorded in data/assets.json from the API): STARLINK.jpg, Gen2 constellation, two Gonnet CC0 star-trail photos, three launch photos (PD), 7 MikroTik photos (CC BY / BY-SA), two Tony Webster flat-panel photos (CC BY 2.0 per API, kept reference-only because an embedded-metadata conflict was reported earlier), Starlink logo (trademark). Re-run later to fill them.
- Thumbnails must use Commons standard widths (120/250/330/500/960/1280); non-standard widths return HTTP 400. thumb.wikimedia.org is not allowed by the network; use the same path on upload.wikimedia.org.
- Openverse: HTTP 429 on every try (throttled), nothing indexed from it. Pexels skipped (403 for bots).
- Sketchfab: api.sketchfab.com is blocked (403 proxy). Model pages are readable but the site intermittently returns an empty bot-challenge page; licences of all 7 sf-* records were read from the pages. No model was downloaded (download needs login/API). CC BY pages: Malacodart Starlink dish (CC BY 4.0, unofficial model), Starlink S101 sci-fi terminal, two generic satellites, Of Planes and Satellites. Not usable: Acidance dish (CC BY-NC-SA), Salvado Mini dish (CC BY label but description says personal/educational use only).
- starlink.com / spacex.com: pages are JS shells (identical 25,992-byte page for /, /press, legal URLs), so no text, no 3D/AR/press page could be read; robots asks for a 10 s crawl delay (respected: only 3 requests). Status of an official 3D/AR/press-kit page: UNKNOWN. Terms found only earlier via search: name/logo not to be used to endorse without written permission (media@spacex.com). spacex.com/media returned a 3 KB shell.
