# verify-news-log (Order 005-R01, 2026-12-03)

UA studio-research/1.0, curl -L, 2s pause. Format: name url => HTTP size final-url. 000 = blocked (proxy/DNS refused).

```
sl-updates https://www.starlink.com/updates => 200 25992 https://starlink.com/updates
sl-legal https://www.starlink.com/legal => 200 25992 https://starlink.com/legal
sl-map https://www.starlink.com/map => 200 25992 https://starlink.com/map
sx-updates https://www.spacex.com/updates => 200 3134 https://www.spacex.com/updates
sli-home https://starlinkinsider.com/ => 200 312533 https://starlinkinsider.com/
sli-news https://starlinkinsider.com/category/news/ => 200 245745 https://starlinkinsider.com/category/news/
sl-home https://www.starlink.com/ => 200 25992 https://starlink.com/
sl-robots https://www.starlink.com/robots.txt => 200 652 https://starlink.com/robots.txt
sl-sitemap https://www.starlink.com/sitemap.xml => 200 25992 https://starlink.com/sitemap.xml
sx-rss https://www.spacex.com/updates/rss.xml => 404 321 https://www.spacex.com/updates/rss.xml
sx-home https://www.spacex.com/ => 200 3134 https://www.spacex.com/
sl-ml https://www.starlink.com/ml => 200 25992 https://starlink.com/ml
sl-mr https://www.starlink.com/mr => 200 25992 https://starlink.com/mr
sl-sn https://www.starlink.com/sn => 200 25992 https://starlink.com/sn
sl-sitemapidx https://starlink.com/sitemaps/marketing/sitemap-index.xml => 200 16683 https://starlink.com/sitemaps/marketing/sitemap-index.xml
sm-fr-ML https://starlink.com/sitemaps/marketing/fr-ML.xml => 200 393490 https://starlink.com/sitemaps/marketing/fr-ML.xml
sm-ar-MR https://starlink.com/sitemaps/marketing/ar-MR.xml => 200 393490 https://starlink.com/sitemaps/marketing/ar-MR.xml
sli-feed https://starlinkinsider.com/feed/ => 200 10008 https://starlinkinsider.com/feed/
sli-hw https://starlinkinsider.com/category/hardware/ => 200 168186 https://starlinkinsider.com/category/hardware/
sli-info https://starlinkinsider.com/category/information/ => 200 219269 https://starlinkinsider.com/category/information/
sli-biz https://starlinkinsider.com/category/business/ => 200 167634 https://starlinkinsider.com/category/business/
sli-articles https://starlinkinsider.com/articles/ => 200 254342 https://starlinkinsider.com/articles/
sli-starlink-13-6-million-consumer-subscribers-q3-2026 https://starlinkinsider.com/starlink-13-6-million-consumer-subscribers-q3-2026/ => 200 184296 https://starlinkinsider.com/starlink-13-6-million-consumer-subscribers-q3-2026/
sli-is-starlink-available-in-my-area https://starlinkinsider.com/is-starlink-available-in-my-area/ => 200 749564 https://starlinkinsider.com/is-starlink-available-in-my-area/
sli-starlink-price https://starlinkinsider.com/starlink-price/ => 200 5207456 https://starlinkinsider.com/starlink-price/
sli-starlink-direct-to-cell https://starlinkinsider.com/starlink-direct-to-cell/ => 200 200681 https://starlinkinsider.com/starlink-direct-to-cell/
sli-can-starlink-be-used-anywhere https://starlinkinsider.com/can-starlink-be-used-anywhere/ => 200 206993 https://starlinkinsider.com/can-starlink-be-used-anywhere/
sli-starlink-gateway-locations https://starlinkinsider.com/starlink-gateway-locations/ => 200 612335 https://starlinkinsider.com/starlink-gateway-locations/
sli-starlink-launches-in-curacao https://starlinkinsider.com/starlink-launches-in-curacao/ => 200 158291 https://starlinkinsider.com/starlink-launches-in-curacao/
https://thenextweb.com/news/starlink-mini-2-swappable-battery-wifi-6 => 000
https://spaceinafrica.com/2026/08/31/starlink-is-live-in-equatorial-guinea/ => 000
https://www.notebookcheck.net/ => 000
https://seneweb.com/ => 000
https://www.space.com/ => 000
https://nairametrics.com/ => 000
https://www.rvmobileinternet.com/ => 000
https://x.com/downdetector => 000
l-starlink-launches-in-equatorial-guinea https://starlinkinsider.com/starlink-launches-in-equatorial-guinea/ => 200 153913 https://starlinkinsider.com/starlink-launches-in-equatorial-guinea/
l-starlink-launches-in-cote-divoire https://starlinkinsider.com/starlink-launches-in-cote-divoire/ => 200 155330 https://starlinkinsider.com/starlink-launches-in-cote-divoire/
l-starlink-launches-in-senegal https://starlinkinsider.com/starlink-launches-in-senegal/ => 200 158048 https://starlinkinsider.com/starlink-launches-in-senegal/
l-starlink-launches-in-niger https://starlinkinsider.com/starlink-launches-in-niger/ => 200 156376 https://starlinkinsider.com/starlink-launches-in-niger/
l-starlink-launches-in-uganda https://starlinkinsider.com/starlink-launches-in-uganda/ => 200 163770 https://starlinkinsider.com/starlink-launches-in-uganda/
sli-hwkit https://starlinkinsider.com/starlink-hardware-kit/ => 200 183189 https://starlinkinsider.com/starlink-hardware-kit/
```

## Notes
- starlink.com and spacex.com return only a JavaScript shell (no readable text) for /, /updates, /legal, /map, /ml, /mr, /sn: access stays not-readable; only robots.txt and the sitemaps (XML) were readable. robots.txt asks Crawl-delay 10; after discovering it I stopped fetching starlink.com (about 12 requests were made 2 s apart before that).
- spacex.com/updates and / return a static shell with no news.
- Blocked (000): thenextweb.com, spaceinafrica.com, notebookcheck.net, seneweb.com, space.com, nairametrics.com, rvmobileinternet.com, x.com. Not retried: other hosts from the first run stay blocked.
- No credentials were logged. The starlink.com HTML contains public config keys (payment widget client key, etc.) that were deliberately not copied.
