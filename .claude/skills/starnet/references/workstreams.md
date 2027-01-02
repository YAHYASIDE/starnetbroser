# 🧭 مسارات العمل (his Nov 18 2026 ask)

His words: «احفظ المهام المعلّقة والمواضيع والأفكار والميزات في ملف، وأعطني برومت لأفتح شات جديدًا… أريد أن أفرّق
العمل: مكان لتطوير المشروع، ومكان للأجهزة أو الزبائن، ومكان لدراسات جديدة، ومكان للمهارات (skills)». To save
tokens each chat starts fresh and reads ONLY its own section here + `followups.md` (the to-do list) + `business.md`
(his decisions) when it touches money / messages / reps.

## Rules every chat follows

- His Nov 20 2026 rule: «عندما أطرح عليك أي تعديل، دلّني دائمًا في أي محادثة أرسله لكي يعدّلها». A request that
  belongs to another chat's section → don't build it here: name that chat («تطوير التطبيق»، «الأجهزة وزباين
  والمندوب»، «تسويق وإعلانات»، «دراسات وأفكار»، «ملفات المهارات»، «كلاس») and give him a ready message to paste there.

- FIRST: `git fetch origin claude/app-control-wnkqnh && git checkout claude/app-control-wnkqnh` - this file and
  every decision live on that branch only (the default branch does not have them).

- One branch for all of them: `claude/app-control-wnkqnh` (CI builds the APK / EXE only from it). Before starting:
  `git fetch origin claude/app-control-wnkqnh && git merge --ff-only FETCH_HEAD` (or a merge if needed). On a rejected
  push: fetch + merge, never force-push. Only ONE chat writes app code at a time; «الدراسات» and «المهارات» chats
  change only `.claude/` files unless he asks; «التسويق» only the message texts (section 3).
- When a chat finishes something: remove it from `followups.md` / this file in the same commit; a new decision goes in
  `business.md`; a new open item goes HERE under its chat's section.
- His Nov 21 2026 rule «دايما تأكد من الذي سيواجهني وأخبرني بالتفاصيل التي ستأتي وماذا أضع فيها لكي نعمل بسرعة»: for
  any steps he does on a site / app, list EVERY screen and field ahead (what appears, what to pick or type, what to
  leave), not one step at a time.
- Reply to him in Arabic, short. Customer data, codes, keys and tokens never in chat or commits.

## 0. 👑 الرئيس - شات «التحكم في التطبيق» (his Dec 12 2026 ask)

His words: «احفظ المعلومات ولنجعلك أنت الرئيس، تعطيني الأوامر وأنسخها، ولا تنسَ شيئًا». This chat does not build:
it keeps this board true, reads every other chat's work (git log), and gives him ready messages to paste. Every
order below is either ✅ done, ⏳ waiting, or 📤 to send - update it whenever he reports back.

### 🔥 The Dec 11-12 2026 data incident (state)
- Cause (found and fixed by chat 2, commit f3598ffc): a screen holding an old copy saved its whole list over the
  newest one (device operations, cash, rep operations, balances) → 24 records erased with no «المحذوفات» trace (more
  than 20 at once). Fix: each save applies only that screen's changes onto the latest stored copy.
- Firebase Spark quota (429) stopped team sync daily → his card refused for Blaze → decision: move sync to
  Cloudflare Workers + D1 (free: 5M reads, 100k writes per day) - order sent to chat 1.
- ✅ Restored the 24 «اختفى» from backup 2026-12-12 13:44 (incl. 14,000 inteldin457, 13,500 idrisamed8901,
  12,000 cash الحسين); after the fix build the compare shows 0 «اختفى».
- ✅ 163 «تغيّر» reviewed by chat 2 (Dec 12): ~120 keep (YOUBE's real D payments 26/11-11/12, bills filled,
  his own edits, 3 deliberate deletions); ~22 restore (≈15 D back to «ينتظر الفاتورة» over a filled one, 6 deleted
  devices came back, +213…05 5,000 D paid 12-10 back to unpaid) - he restores them with the link OFF; ~25 to check
  with YOUBE: balance 42,000 → 420,000 أوقية (12-10, likely an extra zero - most dangerous), moulekatkat 25,000 → 1,
  Ahmad 3 4,000 → 1,800, ahmedstarlink095 78,000 → 123,000, «ة» 45,000 → 41,000, «1» 41,200 → 42,200, ll.salim.ll
  أوقية → سيفا, two customers renamed over (عمار جراله → عزيز s.s, ابراهبم صحراوي وخيرت → احمد سالم), devices whose
  customer / rep changed, محمد يوسف came back.
- ❓ YOUBE bulk-marked ~12 D «paid 2026-12-11» at 12-12 09:20 (incl. inteldin457, idrisamed8901) while Starlink
  still asks - ask YOUBE; if not paid: «↩️ أرجع D» on each card.
- ⏳ Chat 2 fix approved: an incoming copy OLDER than the record here is not applied - kept in «التعارضات» instead
  (in the shared merge logic, so the Cloudflare move keeps it).
- ⏳ Team link OFF on his phone until: fix build on EVERY phone (YOUBE first), the 163 reviewed, then «تشغيل الربط»
  → «🔄 مزامنة الآن» → «📤📥 ما في الطريق» → compare again.
- ⏳ YOUBE's phone and his diverged: merge the missing both ways («➕ أضف كل ما ينقصني», asked of chat 2).
- ⏳ Rep الحسين vs his statement: 19 differences (10 «عنده فقط» ≈103,500 from Dec 10-12 - recheck after the restore;
  price gaps 500 / abdallahi 1,800 vs 4,000 / hamadich 12,000 vs 9,000+4,500 / akmedmousse «مجانًا» - his call with
  the rep).
- ✅ Chat 1 (2f1b400): financial stores write at once (no 300 ms gather) + flush on hide; combined with f3598ffc.
  Not done: the screen does not wait for the write's confirmation before closing.
- ✅ Safe mode back to his rule: 3 failed opens in 3 minutes (the code had 2). → ❌ then REMOVED altogether on Dec 12 2026 (his decision, see business.md).
- ⏳ App closes: «🩺 فحص التعليق» showed 8 closes at 14:26 with reason0 - he installed the update at ~14:26, so
  likely the installer, not a fault. He sets STAR NET battery «غير مقيّد», turns off auto memory cleaning, resends.
- ⏳ Cloudflare: chat 1 waits for his OK on its plan + its question on where the encryption key is kept (secrets
  CF_SYNC_API_TOKEN + CLOUDFLARE_ACCOUNT_ID). Rule from here: the key stays on the team's phones only, never on
  Cloudflare or GitHub.

### 🧭 His decision Dec 12 2026 - the order from here
«كل النسخ المهمة عندي في هاتفي YAHYA 1 و YOUBE. نزيل الربط بينهم، نكمل خطوات Cloudflare، ثم نربط الفريق ونرسل لهم نسخ».
1. Team link OFF on every phone (YAHYA 1, YOUBE, laptop, others) until Cloudflare is ready. Each phone keeps
   working locally; daily backup on YAHYA 1 and YOUBE.
2. Merge YOUBE into YAHYA 1 from YOUBE's backup («🧾 قارن» + «➕ أضف كل ما ينقصني», chat 2) → YAHYA 1 = the full copy.
3. Chat 1 builds Cloudflare (Workers + D1); its first upload comes from YAHYA 1 only (after the merge).
4. Every other phone joins Cloudflare fresh from that copy (a clean start, not merged with its old local data);
   anything YOUBE recorded after his backup is checked with «قارن» before he joins.

### 📍 Status Dec 12 2026 evening
- ✅ Instant save (2f1b400) + screen waits for the save (6e60991) are now on claude/app-control-wnkqnh.
- ✅ Chat 2 (932a161): «➕ أضف كل ما ينقصني» from another phone's backup + team deletions logged in المحذوفات.
- ✅ Chat 1 (bc03e0e / 619f5b3): Cloudflare sync built (Settings → النسخ → «☁️ مزامنة Cloudflare»): first upload from
  YAHYA 1 only, server closed to others until counts match, others join with a join code (clean copy), rollback to
  Firebase, usage counter. Not deployed yet - needs his CF_SYNC_API_TOKEN secret + the «Team sync» workflow run.
- ⚠️ Gaps to give chat 1 (usage limit until 16:00): the encryption key is NOT in the encrypted backup (only in the
  join code / phone settings) - must be added; Starlink sessions, team chat and the reps' workspace still on
  Firebase; no wake-up push while the app is closed.

### 📍 Status Dec 12 2026 night
- ✅ Cloudflare deployed (572ee57: the workflow needed Node 22): worker `starnet-sync` + D1 `starnet-sync-db` on his
  account (next to his old `sadagha-wa`, untouched). Secrets CF_SYNC_API_TOKEN (Account policy: his account + D1
  Edit, no Zone policy) + CLOUDFLARE_ACCOUNT_ID in GitHub.
- ✅ YAHYA 1 uploaded: 5,749 records, server count 5,749 - match; 17 % of the daily writes.
- ✅ «المسؤول 2» joined, works; he finds it a bit slower than before (the other phone takes changes only after 15 s
  untouched + 8 s rounds, and only while the app is open - the «no wake push» gap).
- ✅ d606200 (chat 1): safe mode removed for good (his decision tonight); built + published.
- ⏳ To chat 1: put «↩️ الرجوع إلى Firebase» + «♻️ ابدأ من جديد» in a folded «⚙️ متقدّم» (his decision tonight).
- ⛔ Don't press «✕ فك الربط» (Firebase) yet: it clears link state Cloudflare also uses, and sessions / chat / reps'
  workspace still need Firebase. Unlink only after those move.
- Next: YOUBE joins (backup first, «🧾 قارن» after: expect 0 اختفى); other phones and reps wait for the gaps above.

### 📍 Status Dec 13 2026 (01:45)
- ✅ Freezes on YAHYA 1 (owner only): 17538fc (dirty keys only), 341ce4d (lazy settings, sliced full check, 🩺 names
  the job + biggest stores), e99ff66 (reps' copy locked, logs capped, old Firebase base deleted). After 341ce4d:
  open 1.3 s (was 3.1). Waiting for his new 🩺 report after e99ff66.
- ✅ 87685de: Cloudflare team key inside the encrypted full backup + «⚙️ متقدّم» for the two emergency buttons.
  He must take a NEW full backup on YAHYA 1 (the first with the key) and keep it off the phone.
- ✅ 0d41fb9: his choice «measure and reduce first, no move»: Firebase reads cut (background check 3 min, no 45 s
  fallback, rep chat 2 min) + switch «👥 جلسات ودردشة الفريق (Firebase)» (data stays on Cloudflare; tested: no data
  round touches Firebase) + per-phone Firebase read counter. Switch ON on YAHYA 1 and phone 2.
- Reps need nothing new: their copy is via Telegram, their alerts / chat via Firebase (the address saved on YAHYA 1).
- To do: test chat + one shared Starlink session between YAHYA 1 and phone 2; tomorrow evening his screenshot of the
  Firebase read counters from both phones; move sessions to Cloudflare only if usage passes 70 %. YOUBE joins later.

### 📍 Status Dec 13 2026 (night)
- ✅ Speed on YAHYA 1: 18e16bc (lighter open, sliced fast sessions, conflicts capped) + 503e4d0 (sessions export in
  batches of 40: the bridge reply was ~104M chars, now ~2.1M; Telegram bot gated; 🩺 names settings sections and
  IndexedDB sizes). He says YAHYA 1 is now much faster, even than phone 2 (phone 2: install 1.0.848, then 🩺).
- ⏳ Sent to chat 1: automatic backups run only from HomeView (2 min on the home screen; Drive hourly only while home
  is mounted) → move to a layout runner; «تجهيز الجلسات… 0%» stuck after 503e4d0; split last auto / last manual;
  Drive with the app closed if the background service allows; building the backup froze home 2.8-3.5 s (23:23-23:24)
  → off the UI thread, never two at once, named in 🩺; 🩺 «🔄 حدّث» shows «✓ حُدّث الساعة …».
- Firebase reads counter: still waiting for his screenshot from both phones.

### 📍 Status Dec 20 2026
- ✅ Built since Dec 14: profit audit (🔎 فحص أرباح المندوبين) + burned / sale-rate rules from Dec 15; sessions between phones
  fixed (e5c833c: take first, then send; expired cookies no longer count as signed in); a sync hole fixed (624d14f: a record
  could enter cfBase without reaching the server; self-check with the server); one rep payment = one line; rep's customer
  messages: he chooses rep or customer each time; 💼 «السعر للمندوب» + 🧾 الضريبة; separate customers' SIFA rate + francs
  shown as F; reps sync over Cloudflare PHASE 1 (d2299b8: rep → him, devices + sessions, Husayn first).
- His decisions Dec 20 (in business.md): the rep records NO money ever (money only via the money bot / him); rep can't
  delete devices, can't create Starlink accounts, can't edit device data, sees no reports / reps / his profit / tax / real
  cost; rep sees his customers WITH balances read-only (phase 2), may edit only customer name + phone; rep may add an
  existing account + its customer; 🔧 متعطل hidden (burned waives D = money); 🔁 اطلب تجديد = request only. Chat 1 builds.
- ⚠️ الحافظ's «أرسل أجهزتي» never arrives: telegramDownloadFile caps 2 MB, 210 devices with sessions ~10 MB (silent).
  Fix = Cloudflare rep sync (or split / raise the cap meanwhile).
- To check after each server deploy: team sync YAHYA 1 ↔ phone 2 still works (test record).
- ⏰ Claude key may expire Dec 21. Domain expiry + 2FA still unknown. Many charges were his own manual mistakes
  (Suleiman, Ahmedou, Dawa telimsi) - no app bug.

### 📌 Other open items for him
- Claude API key: he uses no AI feature (Dec 20 2026) - no reminder; if it expires nothing he uses stops.
- 💶 EUR rate pinned wrong (0.27) - unpin, 1$ = 0.87 €, pin.
- Followups list (`followups.md`) «عليك أنت» stays valid.

## 1. 🛠️ تطوير التطبيق (code, bugs, speed, security)

- 🔗 Nov 20 2026 «المسؤولون يعدّلون أو يزيلون D ولا يظهر عندي، وما أفعله لا يظهر عندهم أحيانًا» - FIXED: a
  send-only round (the member busy: a sheet open / touched < 15 s ago) wrote the batch but not the head, and a later
  full round re-wrote the head only when cursors / counts moved - so an edit (counts unchanged) made while busy was
  never announced: the others read only up to the head's seq and listen to the head. Now every round announces new
  batches (`LinkState.headSeq`; an older phone announces once after the update). Test in deviceLink.test.ts. Still to
  confirm with his screenshots of «🔗 ربط الأجهزة» on his phone + an admin's after EVERY phone has the new build.
  Remember: on YAHYA another member's deletions wait in «🗑️ حذف من الفريق بانتظار موافقتك» by design (Nov 6 choice);
  while he is busy his phone only sends - the others' changes land after 15 s without touching.

- Done Nov 19 2026: team link - a paid D wins over an unpaid copy (`preferPaidD`), batchGet reads, a full phone
  said aloud and no half-applied round; the browser balance strip shows $ / أوقية / سيفا. Still open below.

- 🔐 **Security audit** - report done Nov 20 2026 (https://claude.ai/artifact/F9EwuFvy3pR2n1yyvU8Gf4), his answers in
  `business.md` «🔐 Security audit». Capacitor 6.2.3 done. Still open, in order:
  - 💳 Cards in the team link (`starnet_card_fill_v1` travels to every linked phone): clarify his «كل مندوب» first.
  - 💾 Backup gaps: Drive uploads don't count for «لا نسخة احتياطية منذ أيام»; the home banner only warns at 95 %
    (add 80 %). He tries a Drive restore on a spare phone (not the main one) and writes the backup password on paper.
  - 🔑 Private signing key in GitHub secrets + release build (not debuggable) - only after that restore test, and
    after he has the reinstall steps (every phone: backup → uninstall → install → restore).
  - 🔒 Team Firebase rules locked to the team's uids (approved) - every team phone signs in once more.
  - 🧹 Remove customer data (e.g. a customer's e-mail) from `.claude/` files; repo stays public, no history rewrite.
- 📊 Usage counter + remove dead code (followups 11).
- 🔴 Unread count on «💬 الدردشة» (followups 🛠️ 2); chat brief items (followups 🛠️ 3).
- 🤖 Bot buttons «🤲 سلّمت» / «🤝 وعودي» / «💰 ديون زبائني» (offered, not chosen).

## 2. 📡 الأجهزة والزبائن والمندوبين (daily operations)

- 🌐 «رابط الزبائن» (built Nov 18): he must create the separate Firebase project and try it (followups 👤 5); then
  his feedback; later ideas: pay / renew request from the page.
- 🔑 Sessions arriving signed out - waiting for his «🔍 تقرير الجلسة» (followups 🛠️ 8).
- 🧾 «كشف الفوترة» - waits for a Billing «لقطة تشخيص» (followups 🛠️ 0, 👤 3).
- 💬 Starlink support auto-reply #89 - waits for a ticket-page snapshot + the Claude key.
- 💬 WhatsApp: confirm notifications are read and «رد» works; welcome / quick-reply texts (offered).
- 🌍 Outside-the-country devices: daily check, alerts 5 / 2 days before restriction, «فرص التجوال العالمي» (offered).
- 💰 Open money questions he hasn't answered: the 44,000 gap in سيدي بوبكر's statement (left the totals after 10:27 -
  trash / move / deleted op?) and whether the two 88,000 «له» on Nov 12 are a duplicate.
- 🤝 Rep options left by the council: wholesale price per device, debt ceiling per rep, «استلمت لحساب المندوب».
- Use the `starnet` skill (+ `starnet-browsers` for anything the Starlink sync reads).

## 3. 📣 التسويق والرسائل (his Nov 20 2026 addition)

His words: «أضف شات لتطوير حالات الواتس وصور إعلانات مثل تيك توك أو الفيسبوك وتطوير رسائل للزبائن».
- Scope: WhatsApp statuses (text + picture ideas, a weekly plan), ad pictures / short videos for TikTok and Facebook,
  the texts customers receive (reminders, activation, statements, «رسالة الترحيب» and «الردود السريعة» of WhatsApp
  Business - followups 🛠️ 5), and every ad carrying the «🌐 رابط الزبائن» request link.
- Arabic first (Mauritanian customers), French when he asks; his business name STAR NET, his public numbers from
  «بيانات النشاط». No customer names, numbers or real account data in any ad or picture.
- Pictures / videos: the session's image / video tools cost credits - say the price and get his OK before each
  generation. Never claim what Starlink does not do (no «change your country», no fake speeds or prices).
- App code: only the message texts (`lib/customerMessages.ts`, `lib/whatsapp.ts` wording, `lib/activationMessage.ts`)
  with their tests; anything else goes to chat 1. Ads budget: not given yet - ask.
- Open: his ads question «ماذا تقترح للإعلانات» (first idea: the customer link in every ad), the welcome / quick-reply
  texts, a status plan.

## 4. 🔬 دراسات وأفكار جديدة (think first, build later)

- 👷 «رئيس العمّال» + 🤖 WhatsApp worker on 22227268 (followups 🛠️ 10, council report
  https://claude.ai/artifact/XMTLT5AE2wDQ4MRgXHBC79): the key is done; waits for his OK to keep customers' facts
  encrypted on his server, a Meta System User token, Firebase Blaze, and «ابدأ».
- 📣 Ads: he asked «ماذا تقترح للإعلانات» - first idea is the «رابط الزبائن» link in every ad; budget not given yet.
- 🌍 Global roaming as profit (customers who travel), the IP / local-service question, opening more to customers.
- 🔑 Claude key: paid and working since Nov 21 2026 (followups 👤 1).
- 👷 Plan told him Nov 21 2026 (studies chat): before building, switch on the built WhatsApp agent (5) on his test
  numbers; the FIRST worker to build = «رئيس العمّال» level 1 in his Telegram bot, read-only (answers + a morning
  briefing, repeats what it understood, only he commands it), on the phone - no server / Blaze; 2 weeks shadow.
  Waiting for his 10 daily commands in his own words + his OK, then a ready message for the «تطوير التطبيق» chat.
- Use the `council` skill for any big idea before building.

- 🧭 Control Center report 1 (https://claude.ai/artifact/A6bVVqGXqKEF7Z295UzXVR): his 4 answers are pending
  (MikroTik / Wi-Fi cards, team roles, telemetry through the session on one device, USDT). Research clones were in
  /home/user/research (gone with the container - re-clone if needed).
- 📞 **WhatsApp Cloud API study** (his Nov 21 2026 «نعم» to all three): what the WhatsApp agent can't do through
  notification replies - buttons / list choices, pictures with the choices, hearing voice notes (speech-to-text, his
  customers speak Hassaniya - he will train it) and answering with a voice. Study: Meta Cloud API on his number
  22227268 (coexistence with the WhatsApp Business app, followups 10 «رئيس العمّال»), the small server on his Firebase,
  speech-to-text / text-to-speech services that handle Hassaniya, costs per month for his volume, what changes for
  the current agent (notification replies → the API). Report first (Arabic Artifact), nothing built.


## 5. 🧩 المهارات (skills)

- The skills live in `.claude/skills/`: `starnet` (working method + references), `starnet-browsers` (Starlink reads),
  `council`. Keep them true and short: a lesson learned in another chat is added here.
- Ideas: a skill for the security audit checklist; a skill for «رابط الزبائن» setup / support; trimming
  `business.md` (3,600+ lines) into topic files so each chat reads less.

## 6. 👁 «كلاس» / «كلاص» (his Jan 2 2027 ask)

His words: «أنشئ لي محادثة جديدة اسمها كلاس وفيها كل شيء يخص كلاس». Everything about the floating assistant belongs to that
chat: the button and its windows, «قل له ماذا يعمل هنا», «رد عليه», reading the screen, receipts and bank statements, card codes
over the screen, «علّمني» / «وصفاتي», «إنشاء حساب», its memory, its design, and the idea of a phone of its own for the card.
Another chat that gets such a request → send him there.

- His decisions: in `business.md`, `grep -n "^## .*\(كلاص\|إيصال\|كشف البنك\|رموز KAST\|الوصفات\|المتابعات\|SL-KIT\|المندوبين من\)"` and read
  each of those sections before changing it. Open trials: `followups.md`, `grep -n "كلاص"`.
- CLASS is built in stages: `docs/class/` (plan, roadmap, changelog, tests). One stage at a time, each on its own `claude/class-*` branch (tests only, nothing
  published); merged into `claude/app-control-wnkqnh` after he approves. **No stage starts before he tried the one before and says so.** He decides with Claude directly now, not through ChatGPT.
- CLASS-000 (audit) is his private page. CLASS-001 and CLASS-003 (memory) are published and wait for his trial; next, in his order: 002, then 004.
- Code: `apps/web/src/lib/klas*.ts`, `assistant*.ts`, `receipt*.ts`, `moneyLine*.ts`; Java `FloatingAssistantService`, `Klas*`,
  `Phone*`, `Receipt*`, `Statement*`, `Lesson*`, `CardCode*`.

## 📝 The prompts he pastes to open each chat (Nov 20 2026)

1. 🛠️ «اقرأ `.claude/skills/starnet/references/workstreams.md` القسم 1 (التطوير والأمان) واعمل على الفرع
   `claude/app-control-wnkqnh`. ذكّرني بالمفتوح فيه باختصار، ثم ابدأ بما أختاره. لا تغيّر شيئًا قبل موافقتي.»
2. 📡 «اقرأ `.claude/skills/starnet/references/workstreams.md` القسم 2 (الأجهزة والزبائن والمندوبون والحسابات)
   و`followups.md`، واعمل على الفرع `claude/app-control-wnkqnh`. ذكّرني بالمعلّق باختصار، ثم انتظر طلبي.»
3. 📣 «اقرأ `.claude/skills/starnet/references/workstreams.md` القسم 3 (التسويق والرسائل) على الفرع
   `claude/app-control-wnkqnh`. ساعدني في حالات واتساب
   وصور إعلانات تيك توك وفيسبوك ونصوص رسائل الزبائن. قل لي السعر قبل أي صورة أو فيديو.»
4. 🔬 «اقرأ `.claude/skills/starnet/references/workstreams.md` القسم 4 (الدراسات والأفكار) على الفرع
   `claude/app-control-wnkqnh`. لا تعدّل كود التطبيق.
   ذكّرني بالأفكار المفتوحة، واستعمل المجلس للأفكار الكبيرة.»
5. 🧩 «اقرأ `.claude/skills/starnet/references/workstreams.md` القسم 5 (المهارات) على الفرع `claude/app-control-wnkqnh`. حسّن ملفات `.claude/skills` فقط،
   واقترح أولًا ما ستغيّره وانتظر موافقتي.»
6. 👁 «اقرأ `.claude/skills/starnet/references/workstreams.md` القسم 6 (كلاس) على الفرع `claude/app-control-wnkqnh`.
   ذكّرني بالمفتوح فيه باختصار، ثم انتظر طلبي. لا تبدأ أي تطوير قبل موافقتي.»
