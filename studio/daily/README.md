# Daily videos (free, ~1 minute each)
One JSON file per video (see the examples). Scenes: hook, title, photo, price, list, countdown, cta.
Render all of today's files with sound effects:

    for f in studio/daily/*.json; do node studio/tools/render-reel.js "$f" "studio/output/$(basename "$f" .json).mp4"; done

Photos live in `studio/templates/img/` (real product photos only). Currency of a price scene is the owner's call
(`cur`). Music is added in TikTok/CapCut (trending, licensed). Prices/claims come only from the owner.
