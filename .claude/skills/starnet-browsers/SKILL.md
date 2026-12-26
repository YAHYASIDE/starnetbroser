---
name: starnet-browsers
description: How STAR NET's per-device Starlink browsers read account data (the sync) - the TypeScript page extractor, the Android sync flows, and the web merge. Use it whenever the operator reports a wrong, missing or slow Starlink read ("الطبق يظهر رمادي", "التاريخ خطأ", "الرصيد لا يظهر", "المزامنة بطيئة", "لا يقرأ البطاقة"), sends a «🧪 لقطة تشخيص» file or a screenshot of a Starlink page, or asks to read a new piece of information from Starlink - even if he just says "المتصفح" or "المزامنة". Use together with the `starnet` skill (consult, verify, ship).
---

# Starlink browsers - reading pages fast and without errors

Every device has its own isolated Starlink browser on the phone. "Sync" opens the account's pages,
runs one extractor script on each, and stores what it found on the device. Errors come from three
places - reading too early (page not finished), reading the wrong thing (a label matched in the
wrong spot), or not reading at all (a page/label the extractor doesn't know). This skill is the map
plus the rules learned from real misreads; keep it updated when you learn a new one.

## The pipeline (where to change what)

1. **Extractor (TypeScript, pure, tested)** - `packages/local-browser-plugin/src/webExtraction/`
   - `extractStarlinkFields.ts` - builds `SyncedStarlinkFields` (type in `src/definitions.ts`) from
     the page: one place that calls every reader.
   - `textFields.ts` - label lists in **English and Arabic** (`*_LABELS`) and the readers
     (`extractLabeledValue`, `extractBalance`, `extractPaymentCardLast4`, dates...).
   - `deviceStatus.ts` + `statusColor.ts` - the dish / Wi-Fi colored dots (and `dotTrace`).
   - `navigation.ts` - the taps (rail icons by aria-label, first subscription row, «الأجهزة»).
   - `language.ts` - switching the page to English (reads are most reliable in English).
   - `snapshot.ts` - «🧪 لقطة تشخيص»: the page with every personal word masked.
   - `injectedScript.ts` - exposes `__starnet*` globals; bundled by `scripts/bundleWebExtractor.mjs`
     into `android/src/main/assets/starlinkExtractor.js` **in CI** (the bundle is not committed).
2. **Android flows** - `packages/local-browser-plugin/android/src/main/java/com/starnetbroser/localbrowser/`
   - `AccountBrowserActivity.java` - the on-screen «مزامنة» in a device's browser: English first,
     then each page is **read until it settles** (`SettleTracker`), Subscriptions → subscription →
     «الأجهزة» (waits for a colored dot) → Billing → Settings → Home (banners: never final before
     3.5 s). After a tap a read only counts once the page changed.
   - `SignInRunService.java` + `SignInRunner.java` - 🔑 «أعد تسجيل الدخول تلقائيًا» (Dec 26 2026): signs signed-out devices in one by one with the
     visible browser's own scripts (`LoginAutofill`, `StarlinkLoginWatch.AUTO_SCRIPT`, `StarlinkTwoStep`, `SessionProbe`). Every decision is in
     `SignInStep.java` (one device) and `SignInRunPlan.java` (batches, rests, stops), both JUnit-tested: a new Starlink sign-in screen is taught
     there or in those scripts. It waits while a background sync runs. A human check is never answered: the run stops.
   - `SessionCookies.java` / `SessionCheck.java` - a device's sign-in read, written and checked: the plugin and the closed-app service
     (`LinkBackgroundService` → `lib/bgSessions.ts`) use the same code.
   - `BackgroundSyncService.java` + `SyncRunner.java` - 🌙 «المزامنة في الخلفية» (settings toggle,
     `starnet.backgroundSync`): one device after another, each WebView in an **invisible, untouchable
     overlay window** («الظهور فوق التطبيقات» permission) so Starlink's page really draws. SyncRunner is
     a copy of the device browser's walk - **any change to `syncFromStarlink`'s steps or waits must be
     made in SyncRunner too**. Progress notification with «إيقاف»; signed-out alert + per-device report
     on the owner bot (`BackgroundSyncReport`). 🛂 «كشف توثيق» runs there too (`travelCheck`): SyncRunner's
     Home-only mode = the device browser's `EXTRA_AUTO_SYNC_HOME_ONLY` walk (reload Home, wait up to
     30 s for `hasHomeRead`, reads marked `checkOnly`, page language kept) - keep the two in step. A
     check is "ok" only when Home really answered; otherwise "nothing" = «لم يُفحص», never «لا يحتاج»
     (both runners). Its own bot report: `TravelCheckReport`; each queued device keeps its mode.
   - `ScheduledSyncWorker.java` - ⏰ «مزامنات مجدولة»: 🌅 8:00 today's + tomorrow's renewals, 💳 yesterday's
     renewals (paid? `ScheduledSyncText.paymentResult`: stopped or balance due = not paid), 🔁 the devices a 429 left
     (after 21 min, 2 retries max), 🌙 the night summary from today's log (`AutoSyncResults.record` feeds it). It
     hands devices to BackgroundSyncService (`startFromBackground`: a 1-px overlay first, Android 15); the plan and
     texts are pure (`ScheduledSyncPlan`, `ScheduledSyncText` + JUnit).
   - 🧭 `SyncTrace.java` (pure, JUnit): SyncRunner records what each page gave («الاشتراكات ✓ 1.2ث · الأجهزة ⚪
     7ث · الفوترة ✗ 9ث» - ✓ complete, ⚪ read but what it waited for never came, ✗ nothing) into
     `AutoSyncResults` (`trace`); the app shows it in the sync line's details. The operator reported (Oct 18
     2026) the background read giving «لا يتغير شيء، بطيء، الطبق رمادي» while the visible walk is fine -
     read his traces before changing the background walk or its window.
   - `AutoSyncWorker.java` - background sync. A run over many devices reads Home only (pace +
     Starlink's 429 rate limit, `SyncPacing`), plus Billing once a week per device; a single device's
     own run does the deep walk (subscriptions, devices, billing, settings).
   - `StarlinkExtractorSupport.java` - loads the bundle, parses results, `settleKey`, `hasColoredDot`,
     `keepStoppedWithinRun` / `keepRestrictedWithinRun` (a later page never undoes "stopped" /
     "restricted" seen earlier in the same run).
   - `PendingSyncStore.java` - every read is saved to disk **before** it's announced; the web app
     drains it on open/resume, so nothing is lost if the app was closed.
3. **Web merge** - `apps/web/src/lib/starlinkSync.ts`: `mergeSyncedFields` decides what each field
   does to the device (`FIELD_INFO` gives its Arabic label/section); `apps/web/src/lib/repWorkspace.ts`
   `SYNC_FIELDS` lists the fields the sync owns (not a rep's change).

## Fixing a wrong or missing read (the reliable way)

1. Ask the operator for a **«🧪 لقطة تشخيص»** of that page (in the ⋮ menu of the device browser's top
   bar; it arrives on his Telegram bot as an `.html` file with personal words masked). A screenshot
   helps to know what *should* be read, but the snapshot is what reproduces it.
2. Save it under `packages/local-browser-plugin/src/webExtraction/fixtures/` with a descriptive name
   (`real-billing-page-card.html`). Check it: no real email, name, phone, card digits or KIT may
   remain - the masker shows them as `aaaa`/`سسس`/`0000`; if anything real survived, mask it by hand.
3. Write the failing test first in `realPage.test.ts` style (`loadRealPage(...)` then
   `extractStarlinkFields(document)`), then fix the reader. Prefer: a missing label → add both the
   English and Arabic wording to the `*_LABELS` list; a wrong match → narrow where the reader looks
   (near its label), never widen to a whole-page scan.
4. Run `npx vitest run` in `packages/local-browser-plugin` (all ~280 tests must stay green - many
   encode past real misreads).

## Adding a new piece of information (end to end)

1. Reader in `textFields.ts` (+ unit test with fake lines in `textFields.test.ts`).
2. Call it in `extractStarlinkFields.ts`; add the field with a doc comment to `SyncedStarlinkFields`
   in `src/definitions.ts` (the Java side passes fields through as JSON - no Java change needed).
3. Merge it in `starlinkSync.ts` (+ `FIELD_INFO` label, + test in `starlinkSync.test.ts`); add it to
   `StarlinkAccountSummary` in `packages/shared` if it's new on the device.
4. If it's only on a page the sync doesn't visit, add the visit (both `AccountBrowserActivity` and,
   if it matters in the background, `AutoSyncWorker`).

## Rules learned from real misreads (don't regress these)

- Read in English: the Arabic UI synced badly; `language.ts` switches each device's browser once.
  "Not English" is not only Arabic: a rep's device opened Starlink in **French** (€ prices) and passed
  as English (Latin letters), so it was never switched and nothing was read (real, confirmed -
  `fixtures/real-home-french.html`). `isEnglishText` also counts accented letters and French/Spanish/
  Portuguese/German words; the switcher knows «Langue/Région/Pays», «États-Unis», «Non».
- Starlink renders in the browser: right after a tap the old page is still shown, and Home's banners
  ("restricted", "scheduled to end") appear a moment later. Never trust a single early read - use
  the settled read; keep the Home minimum wait.
- Explicit booleans (`isRestricted`, `oceanMode`, `noSubscription`, `priorityDataExhausted`) are set
  true/false only when their page/section is on screen - absence is not "false".
- A gray dot is `unknown` only for a genuine dot candidate; balance is read near its label only
  (a whole-page scan once read the wrong amount); label lookahead skips buttons and other labels.
- A limited (non-admin) email has no Billing icon: no balance or card can be read from it.
- Balance currency SYMBOLS, not just ISO codes: «Balance Due ₱5,999.00» (Philippine peso) came back
  as «not found» because only the code `PHP` was listed, never the ₱ symbol the page prints. `money.ts`
  `CURRENCY_TOKEN` now also covers ₱/₹/₦ (and $/€/£). Add the symbol when a new market surfaces.
- **A «$» is not always US dollars** (real, confirmed, Dec 23 2026: «CA$91.78» was read as 91.78 USD; the
  card paid 64.68). `money.ts` `DOLLAR_PREFIXES` names CA$, A$, NZ$, HK$, MX$, R$ and the rest, plus
  «91,78 $ CA». The prefix is matched even glued to a button's word - the visible text gives
  «PayCA$91.78» when the «Pay» button sits before the amount - so never require a space before it.
- Dates: normalize digits (Arabic numerals) and never store a truncated date.
- **The renewal (billing) day is always 1-28** - the operator's rule: Starlink never bills on the
  29th-31st, so such a date is a misread (a device once showed 2026/10/31). It is rejected in the
  extractor (`isPlausibleBillingDate`, `extractBillingDueDay`) and again in the web merge.
- **📌 A locked renewal day wins over every read** (his Oct 2026 rule: the day never moves except
  when the device moves country). `lockedRenewalDay` + `decideRenewalRead` (`lib/renewalDayLock.ts`)
  in the web merge: a read on the locked day moves the month; another day keeps the saved date and
  raises `renewalDayMismatch` (card «⚠️ قرأ يوم X بدل Y» → «اقبل» / «تجاهل»; an ignored read never
  warns again). A wrong day on a locked device is a misread to fix in the extractor, not a reason
  to unlock.
- **Where the true day comes from, in order:** the **invoice list at the bottom of Billing: the
  latest row described «Subscription» / «اشتراك»** - never an «Order» / «طلب» row - wins over
  everything on the page; then a dated renewal line; then the cycle ("Payment due September 7").
  Real, confirmed: a stopped account's "Payment due October 1" is the failed payment's retry, not
  the billing day (24) - trusting it first showed 2026/11/01.
  Column order depends on the language: English is "Due Date, Description, Status" (date BEFORE the
  description), Arabic is status, description, date (date AFTER) - `extractSubscriptionInvoiceDueDay`
  learns the side from the rows themselves (which neighbor of each Subscription/Order cell is a
  date), the header only breaks a tie: on a real phone the header didn't come through as its own
  lines and the reader took the next Order's 9/1 (→ "2026/11/01").
- **A new device starts with an empty renewal date, shown as «لم يُقرأ بعد»** (`renewalDateLabel`
  in `lib/date.ts`) until a sync reads it. It used to get a placeholder (`dateAfterDays(28)`: added
  on the 3rd → the 31st) that looked like a real misread - never bring a made-up date back. Devices
  added before that change may still carry such a 29-31 placeholder: check this first before
  touching the readers.
- Billing loads its «Billing Cycle» box (the renewal day) after the balance: the billing step waits
  for `renewalDate` (WANT_RENEWAL, up to BILLING_MAX_MS) - a read taken in between saved the
  balance (HNL 266.25) but no date, so the old placeholder 31 stayed (real, confirmed).
- 🛂 «Complete Travel Registration by …» is a Home banner: only a Home read may clear
  `travelRegistrationRequired`. A `checkOnly` read («كشف توثيق», Home only) must never change any
  other field (`mergeSyncedFields` keeps only the travel fields).
- 🛂 The «كشف توثيق» never switches the language (a rep's devices are in French): the banner is read
  in English, French («Terminez l'inscription de voyage avant le 15 octobre») and Arabic. It waits
  for Home to really load (`WANT_HOME`: the account line or the banner, up to 30 s) - a slow phone
  showed Home's spinner and the old 8 s read gave «لم يتم العثور على بيانات».
- **«will switch / transition to Standby Mode on …» («ستتحول خدمتك…») is NOT a cancellation**: the
  device moves to Starlink's Standby plan (he sells it as «SIS») and keeps a service. It is read into
  `pendingStandbyDate` (card chip «⏸️ SIS من …»); only «scheduled to end» / «تنتهي خدمتك» sets
  `pendingCancellationDate` («ملغى»). Real, confirmed (Oct 10 2026): a device moving to SIS showed «ملغي».
  The merge drops an older cancellation date equal to the standby date.
- 🫧 Plan states (his Oct 17 2026 screenshots): the badge «**Inactive**» contains «active» - it is checked
  first and means the service ended (`canceled` = STOP); Starlink prints «**Roam - Unlimited**» (not only
  «Roaming») = ROM; a bare «plan» label counts only at the start of a line (the travel banner «…your
  plan's travel allowance…» was once read as the plan name); the plan card's own badge «Ending ٢٠٢٦/١١/١١»
  / «Ends …» / «النهاية …» is skipped like a status badge (`isPlanDateBadge`) - it was saved as the plan of a
  «Roam - 100GB» device, so the bubbles never showed (real, confirmed). A plain plan badge with no end / switch
  banner sets `planChangePending: false`, which clears an older end / switch date in the merge.
- Never put real account data in tests or fixtures; fake values only.
- 🔄 A hidden WebView (`AutoSyncWorker`, never attached to a window) often doesn't render Starlink's
  SPA - the card's «تحديث من Starlink» "did nothing" for the operator. So the card button and
  «مزامنة الآن» open the device's **visible** browser with `autoSync` (EXTRA_AUTO_SYNC): wait for the
  sign-in, run the same «مزامنة», close back to the app; «مزامنة الآن» chains devices from
  `apps/web/src/lib/syncQueue.ts`: «اليوم» = today only, «3 أيام» = today + the next 2 days (3, 4, 5);
  also «الموقوفة بسبب الفوترة», «أضفناها اليوم» (`addedAt`), «كل الأجهزة». A faulty device and a
  limited (non-main) email sync **only from their own choice** - never by a day, «كل الأجهزة», a
  long-pressed calendar day, or the background list (faulty).
  Each auto-sync records how it ended (`AutoSyncResults` → `takeAutoSyncResults`): ok / nothing /
  saveFailed / **signedOut** (the sign-in page 5 polls of 0.7 s in a row - skipped, no sign-in attempt)
  / **stuck** (2-minute watchdog) / closed. The app alerts a signed-out device on the owner's bot at
  once and sends every device's status at the end of the run (`apps/web/src/lib/syncReport.ts`).
- ⏸ **429 «Too many requests»** (Starlink's CDN, all devices share the phone's IP): every multi-device
  run paces itself and stops on the first 429 (his Oct 17 2026 report - the raw error page after a
  run). AutoSyncWorker: 15-25 s gaps (`SyncPacing.gapMs`); 🌙 BackgroundSyncService and the visible
  «مزامنة الآن» chain: 10-16 s / 10 s (`SyncPacing.chainGapMs`, `QUEUE_GAP_SECONDS`). A 429 anywhere
  records `SyncPacing.recordRateLimited` (20-minute cooldown): the device ends as `"rateLimited"`,
  the run stops, the rest are reported «⏸ ستارلينك طلبت التمهّل (429)» with `RATE_LIMIT_NOTE`, and a
  device-browser auto-sync started during the cooldown is skipped at once. Never retry through it.
- 🔔 Every finished sync rings once (`AlertSound`, the phone's notification tone; silent mode stays
  silent): the device browser's «مزامنة» and every `AutoSyncWorker` run - unless its «تم التحديث»
  notification already made the sound.
- 📷 Camera / proof upload (Starlink's identity check): `CameraAccess` grants the camera only (never
  the microphone) while the visible page is Starlink; file inputs open Android's picker with the
  camera beside gallery/files (`CaptureFileProvider`, cache `starnet_capture/`). A file input's
  callback must always be answered once (null on cancel) or the page's button stops working.

## Downloads from a device's browser

A WebView drops every download unless the app takes it (his Oct 2026 report: Starlink's «Invoice PDF»
did nothing). `PageDownloads.java` takes them: a `blob:` link (how Starlink builds the PDF) is read
back by the page (`DownloadFiles.BLOB_HOOK` keeps each blob for 60 s even if the page revokes it at
once, `readBlobScript` sends it as a data URL to the `StarnetDownload` bridge); an http(s) link is
fetched with that device's own profile cookies. Saved in Downloads / STAR NET (Android 10+; older =
the app cache via CaptureFileProvider) and opened. Only on AllowedUrl pages. Pure logic +
JUnit: `DownloadFiles`.

## Testing the Java parts

Android classes can't compile here (no Android SDK) - CI compiles them. Keep decisions in pure Java
classes with no `android.*` import (like `SettleTracker`) and run their JUnit tests locally:

```bash
bash .claude/skills/starnet-browsers/scripts/junit.sh SettleTracker   # class name(s) under test
```
