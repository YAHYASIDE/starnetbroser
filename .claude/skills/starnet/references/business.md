# The operator's business - facts and decisions

What the operator told us about his business and what he decided, so the next session doesn't ask
again or undo it. Add a line here with every new decision (and correct a line when he changes his
mind). Exact texts and numbers live in the code - this file says where.

## Money places (where his money is)

- **«الكاش»** - cash in hand. He has no "till/box": every UI text says «الكاش» (never «الصندوق»;
  the store/key is still `cashStore` / `starnet_cash_entries_v1`). The bot also accepts «كاش»,
  «الكاش» and the old «الصندوق».
- **Mauritanian apps (أوقية, on his number 22227268):** بنكيلي، مصرفي، سداد، كليك، أمانتي.
- **Foreign apps (سيفا):** أورانج موني مالي (74646158), نيتا النيجر (22227268).
- **Wallets (USD):** KAST (= the existing card: `starlinkDebt.ts` top-ups − card payments, shown as
  «محفظة KAST»; never also a money account - it would count twice) and بينانس.
- The ready-made accounts: `DEFAULT_ACCOUNTS` in `apps/web/src/lib/moneyAccounts.ts` (added once,
  each «اكتب الرصيد» until he types its real balance; deleted ones never come back).
- Customers' payment methods stay: بنكيلي، مصرفي، سداد، أورانج موني، نيتا، نقدًا (he said no to
  adding كليك/أمانتي/بينانس). A payment by a method linked to an account goes to that account, and
  is left out of «الكاش» in «حسابي» (`cashInHandEntries`).
- These two numbers are his public business contacts (on invoices, statements, reminders) - fine in
  code defaults. Customers' phones, emails, cards, passwords: never in code/tests/commits.

## «💰 حسابي» (`/money`) - his own money in one place

- Like the app «مصاريف»: tabs الدخل / المصروف / الديون, sections with icons, green «+» (pinnable,
  `/money?add=1`), 🔁 monthly income/expense (salary, rent) that records itself on its day each month; **never on
  the day it's added** (his rule: a day that is today or already passed → first record next month;
  a later day this month → this month), never twice in a month (`firstRecurringMonth`); a deleted
  month stays deleted.
- Figure 1 «يبقى لك هذا الشهر» = the reports' business «الصافي» + income − personal expenses.
- Figure 2 «في يدك الآن» = الكاش + banks/wallets + KAST − what he owes (Starlink D + previous debts,
  suppliers, reps, people); «كل ما تملك» = that + what customers, reps and people owe him.
  Every line opens who/which account and how much (`buildWealth`, `loadWealthInput`).
- No double counting: personal records post linked cash entries (`personal-expense`,
  `personal-income`, `personal-debt`) that the business reports ignore; the figures reuse the same
  functions as the clients, suppliers, reps, reports and card pages.
- **Categories = groups like his «مصاريف» app** (his screenshots): small round icons (home-ring
  size), a group opens under its row to its items (فواتير → الكهرباء، الغاز، الإنترنت، الاتصالات،
  الإيجار، التلفاز، المياه…), «عام» = the group itself; his own top sections first (سحب رصيد، تحويل
  رصيد، العائلة، خسارة من الأجهزة), «أخرى» last. **Long press** any icon → remove it (hidden; old
  records keep the name) or add an item inside a group; dashed «➕ قسم جديد» adds a group. Same
  for الدخل (its old categories kept, now in the same style). Tree: `DEFAULT_EXPENSE_TREE`
  (`personalExpenses.ts`), `lib/categoryTree.ts`, `components/CategoryPicker.tsx`; stored
  `starnet_expense_tree_v1` / `starnet_income_tree_v1`. **The old flat expense categories (أكل،
  شرب، رصيد…) were removed with the expenses recorded on them** - his explicit choice, confirmed
  twice («احذف المصاريف القديمة نفسها»); done once by `expenseTreeStore.loadExpenseTree` (with
  their الكاش entries; an old 🔁 rule moves to the matching new category). Phone credit from a
  bank notification → «فواتير · الاتصالات».
- Logic: `myMoney.ts`, `moneyAccounts.ts`, `myMoneyData.ts`; UI: `app/money/page.tsx`,
  `components/MyMoney.tsx`. The reports' «المصروفات» tab and its 🧾 button stay too.
- **«⚙️ البداية من جديد»** (bottom of «حسابي», both behind the delete code, both undoable):
  - «🔄 الأرباح والخسائر من 0 (الديون تبقى)» = **profits & losses only** (his choice): reports and
    «حسابي» (net, income, expense) count from today (`profitReset.ts`, the same
    `starnet_profit_reset_v1` as the reports' reset + every rep starts fresh; `monthLeft` takes
    `since`). Nothing is deleted: الكاش, banks and customers'/people's debts stay. «↩️ إرجاع».
  - «🗑️ حذف كل المعاملات وتصفير كل الحسابات» = **the transactions only** (his choice): every
    money record is removed (shipments, payments, الكاش, invoices, stock moves, expenses, income,
    debts, party/rep entries, card top-ups, previous debts, closings - `wipeTransactions.ts`
    `TRANSACTION_KEYS`); banks/wallets stay at 0 from today, 🔁 rules restart at their next day.
    Devices, customers, reps, suppliers, items, categories and settings stay. A snapshot is kept
    on the phone first (`starnet.wipeUndo`, not in backups) → «↩️ استرجاع ما حُذف».
- Next step he agreed to: read bank/wallet notifications (Bankily…) into these accounts - see
  «Bank / wallet notifications» below.

## Bank / wallet notifications (built - «📩 عمليات البنوك» in «حسابي»)

- **Built from the screenshots received so far (his call: «ابدأ ببناء الميزة بما وصلك الآن»).**
  Native: `BankNotice.java` (which apps: package keywords, else known titles; needs a figure),
  `BankNoticeStore.java` (kept on disk until the app acks), the same `KastNotificationListener`
  (also scans active notifications when access is turned on). Web: `lib/bankNotices.ts` (parser +
  inbox `starnet_bank_inbox_v1`, backed up), `lib/bankSuggestionSave.ts` (a confirmed choice → the
  usual record), `components/BankInbox.tsx`, wired in `app/money/page.tsx`; drained on open and
  when the app comes back (`drainBankNotices`).
- A record from a notification goes through the chosen account (`accountId`), never through
  الكاش - except the «💵 إيداع من الكاش / سحب للكاش» choice, which is a transfer between الكاش and
  that account (`CASH_ACCOUNT_ID`, a linked cash entry `account-transfer`, deleted together). Supplier / rep payments carry `accountId` too (`partyFlows`); transfers between his
  accounts are `AccountsBook.transfers` (listed and deletable in «البنوك والمحافظ»).
- Limits for now: «دفعة زبون» only on an account linked to a payment method (بنكيلي، سداد، مصرفي،
  نيتا، أورانج) - it's a device payment by that method; a transfer is only between his registered
  accounts (KAST is the card, not an account here). Formats not received yet show as «إشعار لم
  يُفهم» (he picks in/out) - add each new wording to the parser + tests when he sends it.

- **Wait for ALL screenshots** before building (his choice): every app (بنكيلي، مصرفي، سداد، كليك،
  أمانتي، أورانج موني مالي، نيتا) and every kind (received from someone, sent/paid, withdrawal…).
  Received so far: GIMTEL (سداد → بنكيلي), Bankily money sent to a person, Sedad money sent to a
  person, Sedad phone credit, Nita money received, Bankily money received, Binance deposit.
- **GIMTEL** = moving money between his own apps on the same number (e.g. سداد → بنكيلي). It arrives
  as two notifications for one operation, real wording (amount/number as he sent it):
  - Bankily app, title `Gimtel envoie de l'argent`: `Vous avez reçu 50.0 MRU du bénéficiaire :
    +22222227268 (SEDAD). ID de transaction : <id>`
  - Sedad app, title `ENVOI`: `أرسلتم مبلغ 50.0 أوقية جديدة لصالح 22227268 (BANKILY)`
  → one **transfer between his accounts** (minus from one, plus to the other; not income/expense,
  «كل ما تملك» unchanged); the two notifications are merged into one.
- **Bankily money sent to a person**, title `Transfert d'argent`: `Montant : 10 MRU` /
  `Beneficiaire : <NAME>,<number>` (the text is cut with «…» when long - read the full big text)
  → an **outgoing-money suggestion** from Bankily carrying the beneficiary's name (amounts can be
  large, e.g. 4600, no thousands separator; the number may be cut off entirely). On confirming he
  picks one of: personal expense (category), «دين أعطيته», «تسديد دين», **payment to a supplier**
  or **money given to a rep** - the last two go to that supplier's / rep's book (business), not to
  personal expenses. Same choice for every outgoing transfer (Sedad's below too).
- **Sedad phone credit**, title `PAIEMENT_CREDIT`: `تلقيتم رصيدا بمبلغ 10 أوقية جديدة من شنقيتل`
  = he bought phone airtime with Sedad money → **expense «رصيد الهاتف»** from Sedad (category
  changeable on confirm).
- **Sedad money sent to a person**, title `ENVOI`: `أرسلتم مبلغ 200.0 أوقية جديدة لصالح <NAME> (
  <number> )` → outgoing-money suggestion from Sedad with the name and number, like Bankily's.
  (Same title `ENVOI` as GIMTEL - GIMTEL is the one whose «لصالح» is his own number + `(BANKILY)`.)
- **Bankily money received**: same title `Transfert d'argent`, but `Expediteur : <NAME>,<number>`
  instead of `Beneficiaire` → received (Expediteur = in, Beneficiaire = out).
- **Bankily `Versement espèces`**: `Votre compte a été crédité de 11800 MRU suite à votre versement
  espèce… ID Trs : <id>` = he put cash into Bankily → suggested as **«💵 إيداع من الكاش»** (his
  choice: a transfer from الكاش to بنكيلي; changeable on confirm).
- Phones write the apostrophe as ’ («Transfert d’argent») - both the Java title match and the
  parser normalize it (the first real Bankily transfers were missed because of it).
- **Bankily `MERPASSCDE`** (`Votre demande…`, `Montant : 1000 MRU`, `B…`): meaning not known yet -
  ask him for the expanded notification before reading it.
- **Binance**: `USDT Deposit Processing` (ignore) then `USDT Deposit Successful`: `You have
  successfully deposited 10 USDT at 2026-05-20 22:48:40 (UTC)…` → only "Successful" counts, a
  suggestion in his Binance account where on confirming he picks **income** or **transfer from
  another account of his** (KAST…). **USDT = USD** (recorded as dollars).
- **Nita (Niger) money received**, app «my NITA», title `Compte à Compte`: `<NAME> vient de
  transferer un montant de 5000.0 F CFA vers votre…` (cut - read the full big text) → **income**
  suggestion in his «نيتا النيجر» account; `F CFA` = SIFA (never converted).
- **Keep everything the notification shows** on each suggestion and record (his decision): the
  person's name and number, the transaction ID, the app, the full notification text and its time.
  This stays on his phone and in his backup only - never in code, tests, fixtures or commits
  (tests use fake names/numbers).
- **Duplicates:** Sedad gives no transaction ID; two identical texts at different times were two
  real transfers. Every notification posted at a different time is its own suggestion, flagged
  «قد يكون مكررًا» when the same text came shortly before - he rejects what he doesn't want. A
  transaction ID (Bankily) that was already seen is never suggested twice.
- Every read notification is a **suggestion awaiting his confirmation** in «حسابي» (accept / edit /
  reject) - never recorded silently.
- Money received from another person's number → suggested as **personal income**, no automatic
  customer matching; on confirming he can change it to: payment from a customer, money from a rep,
  «دين أخذته» or «دين رُدّ لي» (the customer/rep ones go to that book, not personal income).
- A bank notification whose body is **InboxStyle** (several lines, like Bankily's «Transfert
  d'argent»: «Montant : … MRU» on one line, «Beneficiaire : …» on the next) was dropped because
  the lines live in `EXTRA_TEXT_LINES`, not `EXTRA_TEXT` - the capture now joins `EXTRA_TEXT_LINES`
  and `EXTRA_SUB_TEXT` too (`KastNotificationListener.titleAndText`).
- The existing `KastNotificationListener` (Android «Notification access») is the place to extend.

## 💳 Filling Starlink's card form with his own cards

- In «ستارلينك والبطاقة», each KAST card (same list, last 4) gets «💳 أكمل البيانات»: full number
  (check digit + must end with its last 4), name on card, MM/YY, security code, postal code,
  address, and **DNI / RTN / Passport** (a tax id some countries' Starlink payment form requires -
  the «taxId» card field, filled when the form shows a DNI/RTN/Passport box; his own id, kept per
  card on the phone). **His choices:** kept on the phone **and in the encrypted backup** (`starnet_card_fill_v1`),
  the code is filled too, **no fingerprint**; never in the rep's copy (`pushFillCards` sends [] in
  rep mode), never to the assistant. Logic `lib/cardFill.ts`.
- In a device's browser: tapping a card field of the payment form (or the top-bar «💳») lists the
  completed cards; the one picked fills every field. The fields are usually inside the payment
  company's own frames, so `starnetCardFill.js` (`src/webExtraction/cardFill.ts`,
  `cardFillScript.ts`, bundled in CI like the extractor) runs at the start of **every** frame
  (androidx.webkit document-start script + web-message listener, `CardFillController.java`); only
  secure frames that have card fields receive the card. **Works on his phone** (all fields
  filled); if a field isn't filled, ask for a «🧪 لقطة تشخيص» of that page.
- **«Additional verification needed to process this payment…»** on Save = the KAST card is
  **frozen** (not an app problem). His steps to add a KAST card to a device:
  1. KAST app → «البطاقات» → swipe to the card (several cards, last 4 shown) → «إلغاء التجميد» →
     fingerprint/code → a KAST code by email, or «تجربة طريقة أخرى» → WhatsApp/SMS → paste it.
  2. Device browser → Billing → Payment Method «Edit» → fill the card (💳) → Save → a white
     «VISA» page → «Verify transaction» → choose **Email** → the code comes from **no-reply**
     («STARLINK INTERNET – Please confirm the following payment… €0.00», 6 digits). The emails
     titled «Your KAST verification code» are the unfreeze codes - not this one.
  3. Paste it → Submit → wait → Billing shows «VISA ending in ####».
  Never store or log these codes, the card number or the CVV from his screenshots.
- **«💳 أضف البطاقة» is automatic** (his choice when asked «الا توجد طريقة لنجعل كل شي تلقائي»:
  **the KAST card stays unfrozen**, so nothing in KAST is needed; **one device at a time**). He
  taps «💳» (or a card field) and picks the card; the app opens Billing → Payment Method → Edit,
  fills, taps Save, picks **Email** on «Verify transaction», reads **no-reply's** code from the
  phone's mail notification (the same «Notification access»; read only while waiting, KAST's own
  codes ignored) - or takes the code he copied when he comes back to the app - types it, taps
  Submit, and when Billing shows the card's last 4 says «✅» and runs «مزامنة». «Additional
  verification needed» → tells him the card is probably frozen. Any step it can't find → tells
  him to tap it himself and carries on. Code: `cardFlow.ts` (what a frame shows + the taps),
  `cardFillScript.ts`, `CardAddFlow.java` (step order, tested), `PaymentCode(Inbox).java`,
  `CardFillController.java`. Fingerprint/biometrics can never be done by an app.
- **رمز البطاقة من البريد مباشرة** (his ask «اربط البريدين للقراءة التلقائية»): no-reply's card code
  goes to the card's billing Gmail (his personal Gmail (not the shop's `starnet.om`)), NOT the device's
  Starlink email nor «بريد الرموز» (`starnet.om`, that one is for Microsoft login codes). Gmail's
  notification usually hides the code inside the body, so he links the card's Gmail once in
  **Settings → «💳 بريد رمز البطاقة (Gmail)»** (read-only, via Google's screen); then «أضف البطاقة»
  reads the code from that mailbox via the Gmail API and types it (notification + clipboard stay
  as fallback). Code: `GmailCodes.PAYMENT_QUERY`/`paymentCodeIn`, `GmailCodeFetcher.forCardPayment`,
  `CardFillController.awaitCode`, plugin `linkCardGmail`, `CardGmailSection`. Read-only Gmail scope;
  the code is never logged.

## 📋 A Starlink session sent to a bot → a new device

- He (or a linked rep) pastes the Firefox session («Cookie-Editor» → Export → JSON) in the bot.
  **Telegram cuts it into 2+ messages** (~4096 characters, often inside one long cookie value -
  his screenshot): the app joins the pieces of one chat (within 5 min, any cookie-looking piece in any order) and adds the
  device only when they read as a whole session; no part is ever answered as a command.
- **His choices:** his own bot → a **new device at once** (named «📋 جهاز جديد HH:MM») whose browser
  is signed in, then «مزامنة» reads its email/KIT/dates (a device already on the app gets «⚠️
  مكرّر» + «دمج»); **reps' bot too**, but a rep's session waits in «طلبات المناديب» (✅ أضف الجهاز /
  ❌ رفض) and becomes his device; **the Telegram message is left as is** (not deleted).
- Code: `telegramSession.ts` (joining + checks, tested), `telegramSessionRunner.ts`,
  `RepRequestsSection` (session card), native `SessionText.java` (TelegramReplyService hands the
  parts to the app, «📥 وصلت الجلسة» when the app is closed). The cookies of a rep's request are
  dropped when he decides. Never log or commit a session; tell him to sign out if one is pasted
  in a chat with Claude.

## What customers receive

- Debt reminder on WhatsApp: his exact wording - `debtReminderText` in `lib/whatsapp.ts` (السلام
  عليكم… amount with currency… payment lines… ⭐ STAR NET.OM). Payment lines come from settings
  (`paymentInstructions`) or `DEFAULT_PAYMENT_INSTRUCTIONS` (BANKILY - NITA / ORANGE MONEY).
- Client statement: invoice-style image (last 15 operations) + PDF (all), with payment methods,
  small WhatsApp QR codes for both numbers and his email - `lib/statementDocument.ts`; contact
  defaults `DEFAULT_CONTACT` in `lib/pdfDocument.ts`, editable in settings «بيانات النشاط».

## Notifications

- Events go to the phone's notification bar and a tap opens the page: rep requests (even with the
  app closed - native `tellOwner` in `TelegramReplyService`), sync results, KAST money, morning /
  evening summaries. In-app toasts stay too. Native: `AppEventNotifier`; web: `lib/appEvents.ts`.

## The rep's app (same APK, rep mode)

- He has: home, clients, reminders, tools (+ خطة اليوم), «تقاريري», **التقارير** (his devices'
  numbers), background sync, morning/evening summaries, «بيانات النشاط» (once he saves it, it's his
  own and a new copy doesn't replace it). Pages: `REP_ALLOWED_PATHS` in `lib/repMode.ts`.
- Owner-only: store, «ستارلينك والبطاقة», archive, trash, backup, Telegram settings, «حسابي».
- After a new APK, the operator sends the rep a fresh copy so shared data (business profile…) updates.

## Duplicate devices (same email or KIT)

- **Rep's app: warning only, he can still send** (his choice). His copy carries `known`: one-way
  fingerprints of the operator's other devices' emails/KITs (`knownDevicesOf`, `deviceFingerprint`
  in `lib/duplicates.ts`) - never the emails themselves; his add dialog says «مسجّل عند المسؤول».
- **Owner's «تسجيلات المندوبين»:** a new device that matches one he has (`duplicateOf`, computed
  in `listRepChangeItems`) is **never installed as a second device**: no ✅, not in «تثبيت الكل»;
  ❌ rejects it (the rep is told «مسجّل عند المسؤول من قبل») or 🔗 links the operator's existing
  device to that rep instead (`decideRepItems(..., linkKeys)`).
- **Existing duplicates:** «⚠️ مكرّر · دمج» on the card (`deviceTwins`); merging moves the
  duplicate's operations, allocations and previous debts to its twin, fills what the twin lacks
  (customer, rep, phone, KIT, passwords, monthly price…) and sends the duplicate to the trash
  (`lib/deviceMerge.ts`). The card pressed is the one merged away.

## Sync decisions (details in the `starnet-browsers` skill)

- Background sync (invisible overlay WebView) when enabled; otherwise the visible auto-sync.
- Faulty and limited-access devices sync only by command.
- A new device's renewal date is empty («لم يُقرأ بعد») until its first sync - never a placeholder.

## Marketing and the reps' contest

- Ads, statuses and posts are drawn as HTML and rendered to PNG (free, Arabic text exact); Higgsfield
  AI images cost credits (0.25 per image, his balance was 0) - always tell him the price first.
  Finished ads and channel captions: `studio/` (on the `claude/marketing-ads-content-aupjxg` branch).
  His public numbers only; reps' names and phones never go in git (certificates stay off the repo).
- **Brand (from his logo and WhatsApp Business cover):** navy `#002657` (main), green `#088744`
  («NET», buttons, ✓), light blue `#1559c7` (details), background `#E1E9F6`, gold `#FFD54A` only for
  price/offers/contests. Every ad carries his round logo and **both numbers 22227268 · 74646158**
  (his WhatsApp Business profile is in Mali), email starnet.om@outlook.com. Card: `studio/brand-colors.png`.
- **«مسابقة أفضل 5 مندوبين»** - season 1 winners: 1 ALHOUSEYN, 2 ALHAFID, 3 LOBNA TRARZE,
  4 AHMEDOU (prize 10 «شحنات SIS»), 5 YOUBE. Contest images are Arabic + French.
- **Season 2 (his choices):** winner = **most subscription renewals**; **current reps only**;
  prizes = SIS recharges. Proposed and awaiting his confirmation: 1–31 December 2026, prizes
  30/20/15/10/5, results on 1 January 2027.
- **TikTok presenter - DROPPED (his decision, after one test):** he tried the AI face + voice swap
  (Higgsfield Genjutsu + voice_change, ~83 credits with the character) and said «لا اريد هذا النوع من
  الفيديوهات». Do **not** propose AI presenters / face or voice swaps again. Higgsfield PLUS was bought
  (credits left ~917); remind him it renews at $49/month unless he cancels. Static ad images and
  captions in `studio/` stay. Ask what kind of video he wants instead.
- **Marketing system (his ask: «فريق يصمم ويفكر مثل إنسان وابدأ ببناء نظام»):** built as Claude Code
  subagents in `.claude/agents/` (`marketing-director`, `-copywriter`, `-designer`, `-video-planner`,
  `-critic`), brand kit `studio/brand.md`, flow `studio/README.md`, templates + real product photos
  in `studio/templates|assets`. He chose to **keep using the Higgsfield credits** (PLUS bought; ~916
  left) rather than other platforms for now; price shown before every paid generation. Allowed hosts
  for Higgsfield were added to the `starnetbroser` cloud environment (approved from his laptop - such
  cards can't be approved from the phone).
- **Daily TikTok routine (his ask: 3-5 videos a day, followers, competitor analysis, a skills pack):** free
  config-driven reels (`studio/daily/*.json`, `templates/reel.html`, `tools/render-reel.js`, sound
  effects synthesized, music added in TikTok). The «شحن ستارلينك شهر كامل لا محدود بـ13500 لمدة 7 أيام»
  offer: first teaser hid the price on purpose, then he asked to show **13500** (currency not confirmed -
  the file says «أوقية»; ask before publishing); the on-screen countdown is cosmetic, take the video
  down after 7 days. He liked the free animated style more than the AI-background one. He wants a
  TikTok skills pack (~7 skills + competitor analysis): candidates listed to him, nothing installed yet.
- **Channel plan (his latest choice):** start with **3 videos about «شحن ستارلينك»**. **He records the voice himself
  in Hassaniya** (one short audio per line, named like `studio/voice/offer-1.m4a`, see
  `studio/scripts/charge-3-videos.md`); **on-screen text is Hassaniya**, I propose and he corrects; the
  **voice is then changed** (voice only - no face/AI presenter) with Higgsfield `voice_change` (~2 credits). I can't
  hear audio, so he types any word he changes. **Hassaniya learning loop:** `.claude/skills/hassaniya` (glossary
  of his corrections, my guesses marked (؟)). Configs: `studio/channel/*.json`; scenes follow his recordings'
  length (`render-reel.js`). Decisions: price scene shows **13500 with no currency** (he says the currency aloud); the two WhatsApp numbers are **not spoken** («الرقم على الشاشة»); the g-sound is written **گ**.
- **Hassaniya postponed (his latest call):** start with **Arabic** and **one 35-second video only about «شحن
  ستارلينك»** (not products): `studio/scripts/charge-arabic-35.md`, config
  `studio/channel/charge-arabic-35.json` (the three Hassaniya videos in `studio/channel/charge-{offer,how,trust}.json`
  are parked). Arabic voice-over by AI text-to-speech is very cheap (~0.3 credit per line, ~2-3 per video).
- **Arabic 35 s video v2 (his edits):** payment-methods scene removed; the Starlink Mini photo
  (`studio/assets/starlink-mini.png`, transparent) with an animated Wi-Fi sign above it; the noisy «تش تش»
  transition replaced by a tonal sweep + soft chime. AI voice-over (ElevenLabs preset Holden) cost ~2 credits.
- **Process step in the Arabic video (his wording):** the customer sends his **Starlink account email**, then the
  **verification code** he receives, and STAR NET logs in and recharges. **Price badge:** a green **«CF»** sits next to
  13500 on screen only (a marketing hint that the currency is the CFA franc) - it is **never spoken**.
  Risk flagged to him: asking for verification codes in an ad looks like a scam pattern to viewers and to TikTok
  moderation; say it only if true and consider «نطلب الرمز مرة واحدة فقط ولا نطلب كلمة المرور».
- **Background music for the Arabic video (his OK):** ElevenLabs Music v2.5, 38 s instrumental, 5.53 credits
  (`studio/music/charge-bg.mp3`, not committed: check the plan's commercial terms). The renderer ducks it
  under the voice (`cfg.music`, `musicVolume`). He said the video is «جيد جدًا».
- **Video 3 = «مقيّد» (devices restricted outside the registered country; he can fix some devices, not all):**
  money is taken **only after the operation is complete**; the customer gives the **account email + the verification
  code at login**; **no music** (he adds TikTok music); **only the Mali number +223 74646158 on this video** (22227268
  removed). The FAQ video is postponed. Customers' screenshots (names, ACC-/SL- ids) are never stored in git or shown.
  I do not know how he fixes it: I told him I won't advertise any method that deceives Starlink (spoofing); the video
  makes no bypass claim and keeps «النتيجة تختلف من جهاز لآخر» on screen.
- **Channel videos show only the Mali number (his order):** **+223 74646158**, fixed under the STAR NET logo in every
  scene AND big in the closing scene (`reel.html` default `CFG.phone`; 22227268 removed from the channel videos; the
  static ad images still carry both numbers). Re-exported: charge-arabic-35-music, why-starnet, restricted-device.
- **Promo image «متوفر شحن ستارلينك جديد بسعر 8000 فقط، عرض محدود، بادر بسرعة»** (his text): `studio/promo-8000-*.png`
  from `studio/templates/promo.html` (Mali number only, green **CF** badge next to 8000 as for 13500 - assumed to
  follow his earlier CF choice; confirm). «شحن جديد» understood as a new Starlink recharge; confirm the exact meaning.
- **Ad style he likes (his reference image):** dark navy «tech» look - glowing orbit arcs, HUD corner brackets and grid
  ticks, the Starlink Mini standing on a glowing platform with a cyan light beam, big gold price + green CF badge.
  Built in `studio/templates/promo.html` (old plain version kept as `promo-plain.html`). Candidate to apply to the reel
  videos' background too (ask him).
- **Account recovery (his clarification):** done **legally through Starlink's official support** - STAR NET only helps the
  customer answer the verification questions; **only Starlink itself restores an account**, and sometimes support refuses.
  Ad wording must say STAR NET *helps with the official process*, the final decision is Starlink's, **no guarantee**;
  money only after the operation is complete (his earlier rule). No claim of "we recover any account".
- **STAR NET AI STUDIO plan (his long brief, I recommended a lighter v1):** `studio/` folder inside this repo (not the app),
  6 skills first (director, brand, copywriting, motion, quality, memory), committed memory files, 1:1 and 16:9 + French
  templates, keep the current Playwright+FFmpeg engine (Remotion later, license check), competitor analysis only from
  material he sends. Waiting for his «ابدأ بالتوصيات» (3 decisions: location, size, Remotion).
- **STAR NET AI STUDIO built (2026-12-03):** `studio/` (moved from `marketing/`), rules in `studio/CLAUDE.md`, 6 skills
  `starnet-*`, review council agent, memory (`studio/memory/*`, committed), library, evolution log + snapshots, tools
  (check-repeat, log-result, insights, studio-status, snapshot-skills, rebuild-history), self-test
  `bash studio/tests/run-checks.sh` (30/30 passed). Engine: vertical/square/wide, Arabic RTL + French, bg stars|tech,
  scenes incl. `stage`. His 9 extra requirements: continuous learning, initiative (3 modes manual/smart/autonomous),
  audience-results log, growing library, skill evolution every 5 ads, anti-repeat, memory in GitHub without secrets/customer
  data, long-term goal = full digital agency. Remotion postponed. No standing paid budget granted yet.


## Motion department upgrade (2026-12-03) - owner request
- He asked for a professional motion-graphics department: study the listed repos/sites, nine roles as agents, a Motion Library (goal 200+, 35 categories), Hook Library (10), sound engineering (10 effect types, royalty-free, no paid service without approval), one deterministic timeline in the existing Playwright+FFmpeg engine, Arabic RTL with joined letters, reference-video learning (10 steps), a Motion Playground inside `studio/`, and five different test videos (luxury Mini, kinetic text+numbers, 3D explode/assemble, tech interface transitions, beat-synced) that he will rate.
- Standing rules he repeated: no fade-in/out everywhere, no repeated templates, motion with a purpose, don't modify the app/customer data, don't publish without approval, don't invent prices/offers, check code/license/security before installing any external skill, don't replace the current engine before a proven better one.
- Delivered: engine v3 (`studio/engine/`), 49 motions, 11 agents, research dossier (one repo rejected as proprietary, one skill not installed for telemetry), 5 tests in `studio/output/motion-tests/`. His ratings are PENDING; the price in the tests (8000 + CF + «عرض محدود») is his existing offer text (CF still unconfirmed for 8000).

## Studio decisions (2026-12-03, owner)
- Ads: do NOT use the price 8000, the phrase «عرض محدود», or ANY currency (CF/FCFA/…) until he confirms they are approved. Enforced by `studio/engine/facts-guard.js` + `studio/memory/approved-facts.json`.
- Quality over count: "best 50 exceptional motions over 200 ordinary"; real creative variety (12 Creative Styles, no repeated tech background/platform/orbits in every ad; every ad has a visual-rhythm plan).
- No credit spent and no publishing without his permission; main app untouched.
- Intelligence Center requested: studio researches news/products/images/ideas itself (see `studio/intel/REQUEST.md`). Discovery of a product != it is in STAR NET stock. Rumors never become news. Don't claim to have watched a video that was only read. Reference material kept separate from commercially-allowed material; never remove watermarks.
- Order 000 (2026-12-03): permanent protocol with ChatGPT as external reviewer. Task register `studio/TASKS.md` (001 foundation, 002 motion engine, 003 art direction, 004 Creative X Lab, 005 Intelligence Center), mandatory Arabic report per finished task (`studio/tasks/reports/TEMPLATE.md`), review fixes logged as `NNN-R01…`, nothing "approved" without his OK, read TASKS.md at every session start. No standalone text for 004 has been received yet.

## Studio audio standard (owner, 003-R01, 2026-12-03)
Social-ad loudness default: -16 LUFS integrated, true peak <= -1 dBTP, two-pass when needed, balanced music/voice/effects, no random boosting; justified exceptions allowed per ad type. The motion QA must help the director (separate unintended stillness from intended calm), never force constant motion.

## قرارات المالك: المحتوى الإعلامي (الأمر 008، 2026-12-04)
عربي فقط حالياً؛ تأجيل خبر مناقصة موريتانيا والأخبار غير المؤكدة؛ الإكسسوارات (بطاريات، كابلات، حوامل...) تُذكر كمعلومات فقط ولا يُدَّعى توفرها للبيع حتى يؤكد؛ إسناد الصور (المؤلف/المصدر/الترخيص/التعديل) في الوصف وداخل الفيديو عند الحاجة؛ المصدر الرسمي لنصائح الأعطال هو مركز مساعدة Starlink.

## قرارات المالك: الأمر 009 (2026-12-04)
- تقييمه لفيديوهات 008: «لا بأس بها». التركيز الدائم على أجهزة **Mini وStandard 3 وStandard 4** فقط؛ لا الجيلان الأول والثاني ولا صورهما إلا بطلب صريح.
- سعر اليوم المعتمد لإعلان اليوم فقط: **13 500 CF** (CF شارة على الشاشة بجانب السعر، لا تُنطق). ليس سعراً دائماً.
- لا أمتلك صوراً مرخّصة لـStandard 3/4: أستخدم صورة Mini (أصول STAR NET) وأذكر Standard 3/4 كأسماء نصية حتى يرسل صوراً.
