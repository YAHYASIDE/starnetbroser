# verify-products log (order 005-R01), 2026-12-03

## Method and an honest process note
- curl with User-Agent `studio-research/1.0`, plus the container's local headless Chromium (already installed, nothing installed) to render starlink.com JavaScript pages and read the DOM text. The linked spec/accessory PDFs were downloaded with curl and read with pdftotext.
- **Crawl-delay breach:** the 10 s starlink.com crawl-delay rule reached me only mid-task. Before it, I made about 65 requests to starlink.com with ~2 s spacing (spec pages 1-15 via Chromium, 17 PDFs, 17 support articles, shop page, a few curl probes). After the rule I made no further starlink.com requests. Treat this as a violation of the robots.txt delay; it should be reviewed.
- Only text content was used as data; no instructions in pages were followed. The page env blobs contain public client keys; none were copied.

## Starlink pages read (HTTP 200 unless noted; HTML bodies are JS shells, facts come from rendered DOM / linked PDFs)
- starlink.com/specifications/1..11 (1 Standard Actuated, 2 Performance Gen 1, 3 Performance Gen 2, 4 Standard 4X, 5 Mini, 6 Enterprise, 7 Performance Gen 3, 8 Mini X, 9 Standard 4, 10 V5, 11 V4+Router 4). IDs 12-15 return a shell with no product title. No "Mini 2" and no round Gen 1 dish page exist in this list.
- PDFs (200): Starlink Product Specifications_Standard (= Standard ACTUATED, not Gen 1 round), _HighPerformance, specification_sheet_{mini, mini_x, standard (4X), standard4, starlinkV4_router4, v5, performance, flat_high_performance, enterprise}, Gen3RouterSpecificationsStandard, accessories_guide_{mini, standard, v5, performance}, Accessories_Guide_{Rectangular, Flat_High_Performance}, 06202022_Starlink_Accessories.
- Support articles (200): Mini power sources, USB rating, PoE, Mini X, Router 3 comparison, router specs, which router, LAN ports, V4 vs V5, Standard actuated vs 4X, Performance Gen 3 comparison, Performance Gen 1 specs, Advanced Power Supply, DC options, Mini vs 4X, "what are my specs".
- starlink.com/public/shop (200): prices shown there have no stated country/currency context, so NO prices were recorded.
- starlink.com/support (200, shell only).

## Blocked / unread
- api.starlink.com: proxy 403 (not on allow-list; same PDF is available on starlink.com).
- www.mikrotik.com/product/{hap_ax2,hap_ax3,hex_2024}, /products, /: HTTP 301 to http://mikrotik.com/... ; bare mikrotik.com is not allowed (000). All 8 MikroTik items stay search-snippet.
- starlinkinsider.com: guessed URLs returned 404 (36 KB error pages); no valid article URL known, nothing used.
- ui.com / tp-link.com / ruijie.com / dishytech / retailer pages: blocked; UniFi items stay unverified.

## Resolved caveats
- Mini power: 12-48 V DC 60 W; USB-PD 100 W (20 V/5 A) minimum, 65-99 W will NOT run it; no PoE (official). PeakDo 65 W bank therefore not confirmed for the Mini.
- Gen 3 router coverage: 297 m2 / 3,200 ft2 (Router 3); 2000 ft2 = Gen 2; 3,500 ft2 = Router 4. 6 GHz claim unsupported (official: tri-band 2.4 + 5 GHz).
- Gen 1 dish: the previously used 100 deg / IP54 / motorized spec sheet belongs to the Standard Actuated (rectangular) kit; removed from Gen 1 round record. No official Gen 1 dish specs found; stays null.
- Mini built-in router: has one LAN port (official), contradicting USMobile claim.
- Ethernet adapter: 1 Gbps now confirmed in official accessories guides.
- Naming: V4 = Standard 4 X; Performance Gen 1 = formerly High Performance; Performance Gen 2 = formerly Flat High Performance.

## Unresolved conflicts (inside official sources)
- Peak download: 400+ Mbps (V4 vs V5 article, Perf Gen 3 sheet) vs 475/70-75 Mbps (Performance comparison article).
- Router 3 weight 1 kg vs 0.57 kg; Router Mini coverage 204 m2 vs 120 m2; mesh node limits 3 vs 12 (Gen 1 Performance PDF vs article).
- Mini dish full 3-axis dimensions not extractable from PDF text.

## Not found / stayed unverified
- Starlink Mini 2: not on any official page read. Round Gen 1 dish specs. Official Standard backpack (no entry in any accessories guide; dishytech blocked).
- in_stock remains 'unknown' for all records.
