# Rights and 3D findings (checked 2026-12-03)

Method limit: this container could not fetch pages (WebFetch failed DNS for starlink.com, science.nasa.gov, commons.wikimedia.org, sketchfab.com). Everything below comes from WebSearch result text only, so every record in `data/assets.json` has access `search-snippet` or `title-only`. No page was read in full. Licence labels must be re-confirmed on the item page before any real use.

## Official Starlink site: 3D models / AR
- Search found NO official Starlink or SpaceX 3D model download, AR viewer, or press kit. Whether starlink.com has a product 3D/AR viewer is UNKNOWN (page unreachable, nothing surfaced in search). Do not assume either way.
- What was found: a Starlink legal document (starlink.com/legal/documents/DOC-1004-25903-60) saying the SpaceX/Starlink name and logo should not be used to endorse any product, entity or idea without express written permission, unless trademark law allows it (e.g. fair use). Contact named: media@spacex.com. A specifications page exists but it is a service description, not an asset page.
- Consequence: Starlink logo and product imagery are reference-only (`commercial_ok: no/unknown`). STAR NET is a reseller; ads must not imply official endorsement. Ask media@spacex.com if official assets are wanted.

## Free 3D sources that look usable (to verify)
- Poly Haven (HDRIs, textures): all assets CC0, commercial use allowed, per its own FAQ/licence snippets. Best fit for backgrounds and lighting.
- ambientCG: CC0 1.0 per its licence docs. Textures/materials.
- NASA 3D Resources (generic satellites such as Satellite Kit, Terra, Aqua): described as free to use under NASA media guidelines; one data.gov record says no licence info provided. Treated as `unknown` until the guidelines are read. Not Starlink-specific. NASA logos are not public domain.
- Sketchfab Starlink models exist but none is cleanly commercial:
  - Malacodart "Starlink Satellite Dish": CC Attribution per snippet, 344 triangles. Kept `unknown` because CC-BY does not clear SpaceX trademarks and download availability was not confirmed.
  - Salvado_3Dali "Starlink Mini Dish": CC-BY label but description limits to personal/educational use, unofficial: `no`.
  - Acidance "Starlink Dish 2022": CC BY-NC-SA: `no`.
- CGTrader/TurboSquid have many Starlink dish/router/kit models, mostly paid, "royalty free" terms; not read, `unknown`, and they do not remove the trademark question.

## Photos, footage, diagrams
- Wikimedia Commons: several Starlink dish photos labelled CC BY-SA 4.0 or CC BY 4.0 (attribution required; share-alike on derivatives for BY-SA). One (Tony Webster truck dish) shows a licence conflict (CC BY 2.0 vs "All Rights Reserved" metadata) so it is `unknown`. Many launch/satellite files were seen by title only.
- US Space Force galleries and NASA Earth imagery are described as public-release/public-domain, but item terms were not read; marked `unknown`.
- Pexels and Pixabay: licence pages say commercial use without attribution is OK, with limits (no implied endorsement, no standalone resale, no commercial use of recognisable trademarks/brands per Pixabay). No specific stock image of a dish was located, so none is indexed.
- MikroTik: brand guidelines say many uses need a licence; no product-photo press kit found. Reference only. Ruijie, Ubiquiti, TP-Link, Openverse, Unsplash, ESA: not reached in this run (searches did not surface them); no records.

## Honest limits
- 57 records, not 100 images/10 models: only items that appeared in search results were indexed. 16 are 3D entries (4 usable-looking CC0/NASA references are generic, not Starlink).
- Watermark status is `unknown` for nearly all items.
- Resolution is almost never known.
- A copyright licence on a photo or model never clears the Starlink/SpaceX/MikroTik trademark. No watermark removal is ever recommended.
- Copyright of third-party pages (e.g. PetaPixel article about the ISS Starlink train) is not the NASA file; the original NASA file was not located.
