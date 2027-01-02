# The operator's business - facts and decisions

What the operator told us about his business and what he decided, so the next session doesn't ask
again or undo it. Add a line here with every new decision (and correct a line when he changes his
mind). Exact texts and numbers live in the code - this file says where.

## Money places (where his money is)

- **«الكاش»** - cash in hand. He has no "till/box": every UI text says «الكاش» (never «الصندوق»;
  the store/key is still `cashStore` / `starnet_cash_entries_v1`). The bot also accepts «كاش»,
  «الكاش» and the old «الصندوق».
- **Mauritanian apps (أوقية, on his number 22227268):** بنكيلي، مصرفي، سداد، كليك، أمانتي.
- **Foreign apps (سيفا):** أورانج موني مالي (74646158), نيتا النيجر (22227268). These two run in
  **«فرانك»** (his rate, Oct 2026: **5 فرانك = 1 سيفا**): in «حسابي» their balance is typed and shown
  in فرانك (as their app shows it), and the app stores/totals it in سيفا (÷5) - so transfers,
  totals and customers' payments (still entered in سيفا) are untouched. Computed from the account's
  method (orange/nita), `accountDisplayUnit` / `FRANC_PER_SIFA` in `moneyAccounts.ts`; no data change,
  but he must re-type each one's current balance once in فرانك after the update.
- **Wallets (USD):** KAST (= the existing card: `starlinkDebt.ts` top-ups − card payments, shown as
  «محفظة KAST»; never also a money account - it would count twice) and بينانس.
- **«💵 كاش سيفا»** (his Oct 2026 request): a SIFA cash wallet, separate from «الكاش» (which is his
  أوقية cash in hand). It is a money account with **no payment method** (balance = opening + transfers
  + its party `accountId` flows), so it shows in «حسابي» as its own front line (سيفا + أوقية, via the
  foreign-wallet rule). In `DEFAULT_ACCOUNTS`, and added once to already-seeded older books via the
  `seededCashSifa` one-time flag (never re-added if he deletes it).
- The ready-made accounts: `DEFAULT_ACCOUNTS` in `apps/web/src/lib/moneyAccounts.ts` (added once,
  each «اكتب الرصيد» until he types its real balance; deleted ones never come back).
- Customers' payment methods stay: بنكيلي، مصرفي، سداد، أورانج موني، نيتا، نقدًا (he said no to
  adding كليك/أمانتي/بينانس). A payment by a method linked to an account goes to that account, and
  is left out of «الكاش» in «حسابي» (`cashInHandEntries`).
- These two numbers are his public business contacts (on invoices, statements, reminders) - fine in
  code defaults. Customers' phones, emails, cards, passwords: never in code/tests/commits.

## «💰 حسابي» (`/money`) - his own money in one place

- **Tabs: الدخل / المصروف only** (his Oct 2026 choice: «انقل السلف إلى صفحة الزبائن»). The old
  «الديون» tab (سلّفت/استلفت مع الناس) and its «👥 لك عند الناس / ↩ عليك للناس» overview lines were
  removed; a person he lends to / borrows from is now added as a **client** on `/clients` and managed
  with عليه/له there (so it shows under «لك عند الزبائن» / «عليك للزبائن»). `DebtBook` lib + storage
  (`starnet_personal_debts_v1`) are kept for old data/backups but no longer surfaced or counted.
- Like the app «مصاريف»: sections with icons, green «+» (pinnable,
  `/money?add=1`), 🔁 monthly income/expense (salary, rent) that records itself on its day each month; **never on
  the day it's added** (his rule: a day that is today or already passed → first record next month;
  a later day this month → this month), never twice in a month (`firstRecurringMonth`); a deleted
  month stays deleted.
- Figure 1 «يبقى لك هذا الشهر» = the reports' business «الصافي» + income − personal expenses.
- Figure 2 «في يدك الآن» = الكاش + banks/wallets + KAST − what he owes (Starlink D + previous debts,
  **customers he owes**, suppliers, reps, people); «كل ما تملك» = that + what customers, reps and
  people owe him. Every line opens who/which account and how much (`buildWealth`, `loadWealthInput`).
- **A customer with a credit («له رصيد», a negative balance = we owe him) shows under «👥 عليك
  للزبائن»** (his Oct 2026 report: «شخص له عندنا 1,917,900 لا يظهر»). `loadWealthInput` splits each
  client's combined total: positive remaining → «لك عند الزبائن», negative → `customersOwe` → «عليك
  للزبائن». Before this, negatives were dropped, so a customer we owed appeared nowhere.
- **«إضافة رصيد» (party balance, `BalanceForm`) - how the money moved** (his Oct 2026 choice, both
  «عليه» and «له»): one selector «من أين تحرّك المال؟» replaces the old cash-only checkbox - «لم
  يتحرك المال (رصيد فقط)» / «💵 الكاش» / **any of his banks/wallets** (listed from `loadAccountsBook`).
  Picking an app sets the adjustment's `accountId`, so that app's balance moves in «حسابي» (via
  `partyFlows`, already in `loadAccountFlows`) and **no** cash entry is posted; «الكاش» posts a cash
  entry as before; «لم يتحرك» records a plain balance entry. `accountId` and `cashMoved` are mutually
  exclusive (the store drops `cashMoved` when `accountId` is set). Useful for a customer outside
  Starlink paid through a bank app. **When an app is the source, a «📷 إرفاق صورة إثبات الدفع»
  (optional)** appears; it is saved in IndexedDB keyed by the adjustment id (`paymentProofStore`,
  carried in backups), viewable/replaceable when editing the entry, removed when it is deleted.
- **Clients page filter** (his Oct 2026 choice): «👤 زبائني» is the first chip and the default
  (instead of «الكل»); a second row filters by balance direction - «الكل / 🔴 مدينون لنا / 🟢 لهم
  رصيد علينا» (`BalanceFilter`, counts per chip).
- **Foreign-currency lines show their own currency beside the أوقية** (his Oct 2026 choice): a
  wallet/app that runs in a non-أوقية currency comes out to its **own front-line entry** shown as
  «السعر الأصلي + مقابله بالأوقية» - أورانج موني & نيتا (سيفا), بينانس (دولار). The أوقية apps
  (بنكيلي، مصرفي…) stay grouped under «🏦 البنوك والمحافظ». «💳 محفظة KAST» and «🛰️ عليك لستارلينك (D)»
  likewise show دولار + أوقية. The own-currency figure is `WealthLine.native` (any non-MRU balance
  on the line), rendered small/muted (`.money-line-native`); all totals stay computed in أوقية.
- **The registered exchange rate follows real payments.** When he settles a Starlink D from the card
  («تسديد D») or pays a previous debt, the dollars that actually leave the card against the foreign
  amount reveal today's true rate (e.g. 2700 HNL ÷ 100.61 $ = 26.84). That currency's **current**
  registered rate is then updated automatically from this payment (his Oct 2026 choice: «تلقائيًا
  بدون سؤال», everywhere «السعر الحقيقي» is shown). Future-only: no past record is recomputed - each
  keeps its locked snapshot rate (`realRateFromUsd` + `setCurrencyRate`, the toast says «حُدّث سعر …»).
- **💳 بطاقة كاش - شحن + سحب رصيد** (his Oct 2026 request): the card page has «+ شحن البطاقة» (money
  INTO the card) and «💵 سحب رصيد» (money OUT). Both ask «من أين/إلى أين تحرّك المال؟»: **الكاش**
  (posts a linked cash entry - a charge takes money OUT of الكاش, a withdrawal brings it IN), **a
  bank/wallet app** (its «حسابي» balance follows, no cash entry, via `cardMovementFlows` in
  `loadAccountFlows`), or - **withdrawal only** - **«خسارة (مال ضائع)»**. A loss has no counterpart:
  the withdrawn dollars are counted as a business expense «خسارة بطاقة كاش» in that month's reports
  «الصافي» (derived from the card movement via `buildMonthNet`'s `cardTopUps`, so it disappears on its
  own if the movement is deleted - never a stored record). Both charge and withdraw can attach a
  «📷 صورة إثبات دفع» (optional, not for a loss), kept in IndexedDB by the movement id and carried in
  backups. Model: `CardTopUp.direction`/`via`/`accountId`, `cardMoveDeltaUsd`; the statement shows a
  charge «⬆️ شحن البطاقة» and a withdrawal «💵 سحب رصيد» with its source/destination.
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
- **بطاقة الزبون (`ClientDialog`) تُظهر الربح دائمًا، حتى لعمليات D** (بلاغه Oct 2026: «أريد كل ربح
  يظهر حتى وإن كان D»): كل جهاز يعرض **الربح الكامل = المؤكَّد + المتوقَّع** (`sumProfitMru`:
  `confirmedMru + expectedMru`) بدل «الربح غير محسوب»، مع «· يشمل متوقّع D» و«≈» عند وجود عمليات D؛
  وفي الأعلى سطر «الربح الكامل (مع المتوقع)» يجمع كل الأجهزة. المتوقَّع بسعر اليوم (تقريبي، يتأكد عند
  تسديد ستارلينك)، والمؤكَّد بسعره المقفل.
- Logic: `myMoney.ts`, `moneyAccounts.ts`, `myMoneyData.ts`; UI: `app/money/page.tsx`,
  `components/MyMoney.tsx`. The reports' «المصروفات» tab and its 🧾 button stay too.
- **A rep's customers never change with a new copy** (*superseded: copies carry no customers at all - see «📱 The rep's copy carries devices only»*) (his Oct 2026 rule; his choice on a conflict:
  «زبون المندوب يغلب»). A device both sides changed since the last copy is merged field by field
  (`repWorkspace.mergeDevice`): the operator's news (renewal date, name…) arrives, the rep's
  untouched-by-operator edits stay, and the rep's `clientId` always stays. Before this, any operator
  change on that device (a renewal moving `renewalDate`) took the rep's customer off it.
- **☁️ Live link with the reps over his own Firebase** (*STOPPED Oct 2026 - customers no longer travel; see «📱 The rep's copy carries devices only»*) (his Oct 2026 choices: «مزامنة حيّة عبر
  الإنترنت»، «زبون المندوب يغلب»، he already has Firebase). v1 syncs a rep's **customers (name,
  phone) and his devices' customer links**, both ways, every 30 s while the app is open
  (`LiveSyncRunner`) and on return to the front. On the operator's phone a customer the rep added
  becomes **that rep's customer** (rep segment) - shown under the rep, total counted on the rep
  (rep-owes-all). Payments/balances still travel by «تسجيلاتي» with his approval. Conflict rule
  (`liveSyncData.mergeIncoming`): newest change wins except a record both changed → the rep's; on the
  first sync a real value always beats an empty one (an empty link never wipes the other side's).
  Deleting a customer is not synced (v1). Transport: Firestore REST + anonymous auth
  (`firestoreRest.ts`), docs `starnet/{spaceId}/reps/{repId}/sides/{rep|owner}`, each encrypted with
  the rep's code + phone key (same key as his copy). Config (apiKey, projectId, spaceId) in
  `starnet.liveSync` - Settings → البوتات → «☁️ الربط الحيّ مع المندوبين» (save + real connection
  test); the rep's phone gets it inside his next copy. Setup he was given: Authentication →
  Anonymous on; Firestore created; rules allowing `starnet/{space}/**` to signed-in users.
  **🔗 Live-link side of disappearing links (his Oct 2026 report: «نربط الجهاز بزبون… أخرج وأرجع لا أجده
  مربوطًا، عندي وعند المندوب»).** Cause: a device that reached the rep's phone in a copy (made before
  the link) counted as the rep's own "unlink, now", and the rep wins a conflict → the operator's link
  was wiped on both phones on the next round (also: an older copy opened after a live link). Now
  (`liveSyncData.ts`): a device new on a phone is a starting point (BASELINE), a copy's changes are
  re-based (`rebaselineTracked`, flag `starnet.liveSyncRebaseline` set by `repCopyApply`), a starting
  point meeting the other side for the first time keeps «a real customer beats an empty one», and the
  other side is merged every round (not only when it changed). The tracked state moved to
  `starnet.liveSyncMeta.v2` so every phone starts over once with that rule.
  **He does NOT use the live link** (Oct 2026: «المزامنة من خلال فايربيس لم افعلها ولا اريدها») -
  the links he lost had another cause, below.
- **🔗 A saved customer link must never be written over (Oct 2026: linked on the card, the name
  showed, «أخرج للشاشة الرئيسية» and back → «الزبون غير محدد», on every device, his phone and the
  rep's; nothing else he edited was lost).** Every screen kept its own in-memory device list and saved
  it WHOLE (`saveDemoAccounts(next)`), so any later save from an older list (a Starlink read drained
  on resume, a page, a tool) wrote the link away. Now device/customer saves go through
  `commitDemoAccounts(base, next, source)` / `commitClientStore(base, next)` (`lib/storeMerge.ts`):
  only the fields that screen changed, applied onto the latest stored list. A link removed by anything
  but him (the edit dialog, deleting a customer) posts a 🔔 «⚠️ أُزيل الزبون عن N جهاز … المصدر: …»
  (`LinkGuardListener`) - if he ever sends that, the source names the culprit.
- **🎨 Rep color on device cards** (his Oct 2026 choice «الاثنان معًا»): the whole card tinted with the
  rep's color (20%), a full 3px frame in it, and a 3px line across the middle under the device /
  customer name (`.account-card-rep-tint`). Before: a light 9% tint + one top line.
- **🔒 «زبائنه عنده فقط» - a rep's customers separated from the operator** (Oct 2026: «أريد أن أسجّل
  فقط على المندوب ولا أعرف حسابات زبائنه… يكفيني زبائني الشخصيون»; went to the council first - report
  artifact «فصل زبائن المندوب»; his choice: «مفتاح لكل مندوب»). Per rep, `Representative.customersHidden`
  (rep card → ⚙️ إدارة). On: his customers vanish from the clients page (`visibleClients`), his devices'
  cards show «🔒 زبون <rep>» instead of the customer, WhatsApp / reminders / receipts for his devices go
  to the rep's phone, the reminders page drops his customers' debts, and his card loses «👥 زبائنه»
  («عليه لك عن أجهزته» stays - what he owes is unchanged). Nothing is deleted (customer stays on the
  device, hidden - a safeguard if the rep disappears); the same button brings everything back.
  Money model unchanged: rep-owes-all + % of profit, renewal by the device's saved monthly price. The
  council's later options, NOT built (need his agreement with the rep): a wholesale price per device
  tied to cost, a debt ceiling per rep, «استلمت لحساب المندوب». Logic `lib/repSeparation.ts`.
- **🔄 Rep reset = «من 0 إلى 0»** (his Oct 2026 ask: «أريد تصفير حساب المندوب حتى لا تظهر له أي
  عملية سابقة»): the existing «🔄 تصفير الحساب» (`rep.resetFrom`) used to zero only his share; now
  every line of his card starts from 0 too - «عليه لك عن أجهزته», «الصافي», «ديون أجهزته على
  الزبائن», his customers' books, the operations list and «🔁 ترتيب ديون أجهزته» read only device
  operations and rep-book entries after the reset (`ledgerAfterRepReset` / `bookAfterRepReset` in
  `lib/repAccount.ts`). Nothing is deleted: the customers' own statements and the stored ledger keep
  everything, and «إلغاء التصفير» brings the old amounts back. The rep's copy / his phone is unchanged.
- **📄 The rep's statement is his whole account** (Oct 2026: «عليه 13,500 لماذا لا تظهر… تظهر ربحه
  ومتوقع ومن أي جهاز بتفاصيل… وإرسال له كشف حسابه PDF»; his choices: «عمليات أجهزته داخل الكشف»،
  «قائمة لكل جهاز مفصولة»، «زر أرسل له الكشف»). The statement now runs his customers' device operations
  (renewal = عليه, payment / handover = له, `RepStatementRow` type "customer" from `repOperations`)
  in the same balance as his share, so «الرصيد الحالي» = the card's «الصافي». «📈 أرباح أجهزته جهازًا
  جهازًا» lists the period's shipments: ✓ confirmed and ⏳ expected (D) apart, each with device, sale,
  cost, profit, his share, and totals (`repProfitBreakdown`); the PDF carries both as tables.
  «📤 أرسل له الكشف» sends that PDF to the rep's Telegram through the reps bot (`sendRepPdf`); with
  «🔒 زبائنه عنده فقط» on, customer names stay out of the statement and PDF.
- **🔒 With «زبائنه عنده فقط» every operation on his devices is his debt** (Oct 2026: «لماذا تظهر 13500
  فقط… يجب أن تظهر عليه كل الديون حتى لو عادت D فهي مسجّلة على المندوب»). Before, only records of
  customers registered as his (rep segments) were his; the others showed as «ديون أجهزته على الزبائن».
  Now, for a rep with the switch on, `repOperations(…, { allHisDevices })` adds every record on his
  live devices: a renewal sold while the device was his (locked `representativeId`, or none) and every
  payment on it; a record another rep owes stays that rep's. «عليه لك عن أجهزته», «الصافي», the
  statement and the PDF all use it; the «ديون أجهزته على الزبائن» line is gone for him. Reps without
  the switch keep the old customer-based rule.
- **🤖 The rep's money bot shows his card's figures** (Oct 2026: «بوت الأموال غير جيد» - «كشفي» said
  «متعادل ✓» while he owed 46,000 سيفا, «ديون زبائني» listed pre-reset debts, «دفتري» odd balances;
  his choices: «مثل بطاقته + PDF»، «دفتره + ما عليه لك بعد التصفير»). One computation for card and bot:
  `lib/repPosition.ts` `repPosition` (since his reset: owed for devices, confirmed/expected share,
  net, his book, operations). «📊 كشفي» = `repPositionText` (+ last 10 operations by device name; the
  full PDF stays the app's «📤 أرسل له الكشف»); «💰 ديون زبائني» = `repPositionDebtsReply` (his book by
  name, then what he owes us per device; the old «ديون زبائن أجهزتك» section is gone); «دفتري»
  balances and the bot search read the post-reset ledger/book too. Amounts in the reps page's display
  currency (`starnet.repDisplayCurrency`). The month-closing message uses the same text.
- **💼 Each one keeps his own debts - the copy and «تسجيلاتي» carry no money** (Oct 13 2026: «أريد نسخة التي يرسلها لي
  المندوب ألا تكون فيها إلا تعديلات الاسم أو الزبون… الجهاز عليه D أو دين الزبون أو العملات لا أريده أن يظهر عندي، وديون
  زبائنه لا تتغير عنده ولا عندي، كلٌّ له عنده ديونه»). His choices: «الاسم + الأجهزة الجديدة»، «اسم زبونه على الجهاز
  للعلم»، «الأجهزة فقط، ديونه لا تُمس». **From the rep** (`buildRepChangeSet` / `limitRepChangeSet` /
  `limitDeviceChanges`): only a device he added (with its session, without `renewalPlan` / `travelRegistrationPrice`), and
  on his other devices only `name` and `repClientName` (his customer's name, from his phone's customers -
  `withRepClientNames`); renewals, D, payments, debts, currencies, promises, customers never - the operator's side drops
  them too (an older rep app), the review lists only «📡 جهاز جديد» / «✏️ تعديل الجهاز» (detail: «✏️ الاسم: A ← B · 👤
  زبونه: X»). `repPending` counts only those. The operator's card shows «👤 زبون المندوب: X» (`repClientName`, owner view
  only, information - not his customer, no debt). **From the operator** (`repStoreSlice`, `COPY_STORES`): devices + rates,
  templates, business profile, the rep himself - no ledger, allocations, previous debts, store invoices, settlements, rep
  book or past ledger (and `buildRepCopy` gets an empty ledger); `rebaseWorkspace` writes only COPY_STORES, so the rep's
  operations and his customers' debts on his phone are never touched. What the rep owes the operator stays the operator's
  (his statement, the money bot's «📊 كشفي»).
- **📱 The rep's copy carries devices only - no customers either way** (*operations / debts too since Oct 13 2026 - see
  «💼 Each one keeps his own debts»*) (Oct 2026: «النسخ التي أرسلها
  للمندوب فيها الأجهزة فقط… تتوقف نسختي ونسخته من الزبائن… إذا عدّل المندوب على أجهزته تظهر له… لا
  يمكنه حذفها»; his choices: «الأجهزة + عملياتها»، «عنده تبقى ولا تُمسح»، «الحذف فقط»).
  `repStoreSlice` sends his devices (without `clientId`), their ledger/allocations/previous debts and
  the shared settings - never `CUSTOMER_STORES` (customers, notes, adjustments, promises). On his phone
  those stores are his alone: a copy never touches them, his device↔customer link (`LOCAL_FIELDS`) is
  kept from his phone, and none of it is pending or sent back (`buildRepChangeSet`, `repPending`);
  the operator's side refuses customer stores and never takes his `clientId` (older rep apps).
  Every device field he changed stays his until approved/rejected (`mergeDevice` - his edit wins over
  a newer copy). He can archive but not delete: no «حذف» on his cards / dialog, and a removed or
  trashed operator device comes back on the next copy. The ☁️ live link (customers only) is stopped
  (`LIVE_SYNC_STOPPED`); copies no longer carry its config.
- **🔒 A rep's bot payment is recorded once** (Oct 2026: a 10,000-franc Orange payment showed as
  20,000 سيفا paid - recorded twice, two «سُجّلت دفعتك» messages; council report «الدفعة المكرّرة»;
  his choice «نعم، ابنِ القفل»). The bot's record id travels as `RepRequest.botId`
  (`hasBotRequest`: the same inbox message never makes a second card, payments and loans); the
  approve button claims the request first (`claimRepRequest` → approved, `releaseRepRequest` if
  saving fails) and the ledger entry id is `rep-<requestId>` (`saveClientDevicePayment` skips an
  id already on the device). For a «زبائنه عنده فقط» rep the confirmation says what HE still owes
  for his devices (`repPaymentConfirm.ts`), never «لم يبقَ على الزبون شيء».
  **Units:** his reps count Orange/Nita money in **فرانك**; the app's «سيفا» is **5 فرانك** (his
  words: «10000 فرانك… قيمة 2000 سيفا»). That day's payment was really 2,000 سيفا (he fixes it by
  hand: one entry edited to 2,000, the duplicate deleted → 44,000 owed).
  **His rule «أورانج موني لفرانك فقط… سيفا تدفع فقط كاش»:** the money bot's 💵 دفعة currency step
  offers أوقية / «سيفا (كاش)» / دولار / «🟠 فرانك (أورانج / نيتا)». سيفا → cash only; فرانك → أورانج
  or نيتا only, and on choosing the app the amount becomes سيفا ÷5 (`TelegramReplies.FRANC`,
  `francToSifa`, `explicitPayCurrency` reads «فرنك/فرانك/cfa» typed with the amount); the rep sees
  «10,000 فرانك = 2,000 سيفا». A recorded سيفا payment keeps its أورانج/نيتا label; activations (fixed
  سيفا price) and loans still offer أورانج / نيتا.
  **The same rule in the app's forms** (his «طبّق نفس قاعدة أورانج فرانك في نماذج التطبيق»): every
  customer-payment form (device «له» `LedgerDialog`, «تعديل الحركة», «💵 دفعة سريعة», the client /
  supplier `BalanceForm`, a rep's payment-request card) picks أوقية / «سيفا (كاش)» / دولار / «🟠 فرانك
  (أورانج / نيتا)»; methods follow it (أوقية: كاش/بنكيلي/مصرفي/سداد, سيفا & دولار: كاش, فرانك:
  أورانج/نيتا); فرانك saves as سيفا ÷5 with «10,000 فرانك = 2,000 سيفا» under the amount, and a saved
  سيفا payment by أورانج/نيتا reopens in فرانك ×5 (`lib/payCurrency.ts`). Nothing new is stored; an
  older entry's own (non-فرانك) method stays listed when edited. Activations keep their أورانج / نيتا.
  **Everywhere money goes through أورانج / نيتا** (his «تأكد من كل الأقسام… يكون ظاهر اشارة او تعليمات»):
  choosing an أورانج / نيتا account (`isFrancAccount`) turns the currency into «🟠 فرانك» with the
  `FrancHint` note under the amount, saving سيفا ÷5 and reopening ×5 - «حسابي» income / expense /
  monthly (`AmountRow`, `storedAmount`), the card top-up / withdrawal, the bank-notice confirm (Nita's
  «F CFA» is فرانك: 5,000 F CFA = 1,000 سيفا - supersedes «F CFA = SIFA never converted»), and the
  client/supplier balance form offers أورانج / نيتا as a source only with «فرانك». Saved records show
  it: `methodLabel` («أورانج موني · 🟠 10,000 فرانك») in device / client statements and payment
  notifications, `francBadge` on expenses, incomes, transfers and card moves, the أورانج / نيتا
  lines of «حسابي» in فرانك. Fixed سيفا amounts through أورانج / نيتا (activations, loans) show
  «8,000 سيفا = 40,000 فرانك» in the app cards and the bot (`TelegramReplies.francLine`).
- **✎ in the rep statement** (his «اجعل هناك خيارات تعديل», on the duplicate 10,000 payment): a
  customer's renewal / payment row opens «✎ تعديل العملية» (`LedgerEntryEditor`) and «🗑 حذف العملية»
  (`confirmAndDeleteLedgerEntry`).
- **🗑 Delete a device operation from the customer's statement** (clients page «تفاصيل العملية», his
  Oct 2026 request): same path as the device statement's delete (`confirmAndDeleteLedgerEntry` -
  closed-month check, confirm, removes its cash entry and allocations). «✎ تعديل» there opens the
  device's own operation dialog (`LedgerEntryEditor`) right on the clients page - his ask was «يذهب بي
  إلى الجهاز ويعدّل العملية من هناك»; the same dialog without leaving the page.
- **👥 Clients page order + device cards** (his Oct 2026 request): customers are ordered by their
  latest activity - the newest of the customer edited, an operation on one of his devices, a store
  invoice, a manual balance entry (`lib/clientActivity.ts`); suppliers keep «who owes first, then
  by name». In a customer's «الأجهزة», tapping a device shows its full home-page card in place of
  the list (`ClientDeviceCard`, «→ كل أجهزته» back); actions needing the home page's dialogs (edit,
  payment, statement, archive…) open that device on the home page (`/?q=<email>`).
- **💱 «فرق غير مسجّل» is never just the exchange rate** (his Oct 2026 report: a D of ARS 54,876
  locked at $38.53, the same ARS bill read at $39.94 → «فرق 1.41 $ غير مسجّل»; «لا أريد أن تظهر هذه
  الزيادات… أضفه للعملية السابقة»). An open D in the bill's own currency counts at today's rate
  (`previousDebt.openDebtUsdToday`); while a D is open, a gap counts only when it's a new bill (over
  25% of the open D and at least $5, `unrecordedGapUsd`) - a smaller drift is part of that D and is
  paid at its real amount when the D is settled (the settle dialog takes what was actually paid).
- **📋 The rep's copy was sent by hand** (his choice «لا، أرسلها بيدي»; since Oct 17 2026 it also goes out by itself
  10 minutes after the last change - see «⏰ مزامنات مجدولة»). Devices he
  gives a rep (or links) reach the rep's phone only with the next «📤 إرسال نسخته». Each sent copy
  records which devices / customers it held (`starnet.repCopySentDevices`); the rep card then shows
  «⚠️ نسخته قديمة: X جهاز لم يصله · Y تغيّر زبونه · Z لم يعد له» (`repCopy.copyGaps`), a tap opens the
  send panel. Shown only after the first copy sent with this version.
- **📥 «استيراد زبائن من ملف»** (clients page, his Oct 2026 request: a list exported from «مدونة
  الحسابات» as PDF - 51 customers). His choices: a name that looks like an existing customer is
  **skipped automatically** (`findExistingClient`: letters folded, «ولد/بن» dropped, «سالم ولد
  الأمين» = «سالم الأمين» - example names; one shared word alone never matches); each balance becomes an **opening
  balance in أوقية, money didn't move, dated with the file's own date** («عليه» = owesUs, «له» =
  weOwe); **a ready file I send him** (JSON `{kind:"starnet-clients-import", rows}` made from his PDF
  in the session - never committed: customers' names stay out of the repo). The parser also takes
  plain «date له/عليه amount name» lines. A summary (count, totals, skipped, list) before saving;
  «↩️ تراجع عن آخر استيراد» (delete code) removes the batch (`starnet_client_import_v1`), keeping a
  customer who got anything since. Logic `lib/clientImport.ts`, UI `components/ClientImport.tsx`.
- **🆕 «ما الجديد» - a guided tour after every update** (his Oct 2026 request and choices: «جولة
  خطوة بخطوة»، «تلقائيًا مرة واحدة + زر لإعادتها»، «كل تغيير تراه في الشاشة»). Each step opens the
  page, lights up the changed place and shows «كان: … / الآن: …» with «موافق» (next) / «تخطي الجولة».
  Plays once by itself after an update (the newest unseen updates, at most 3; on the feature's very
  first run only the newest), never in a rep's app; Settings → «🆕 ما الجديد» → «▶️ شاهد» replays any.
  Seen ids per phone in `starnet.whatsNewSeen` (not backed up). Logic `lib/whatsNew.ts` (WHATS_NEW,
  newest first), UI `components/WhatsNewTour.tsx` (mounted in the layout) + `WhatsNewSection.tsx`.
- **An app holds only its own currency** (his Oct 2026 rule: «بنكيلي فقط أوقية»): a customer's device
  payment lands in its method's app only when the currencies match (`devicePaymentAccountId`). A
  payment in another currency (a SIFA payment left on the default «بنكيلي» showed «13,500 سيفا» in
  بنكيلي) goes to **«💵 كاش سيفا»** (`cashWallet`, his choice), or stays in الكاش when no cash wallet
  exists in that currency. An account whose balance was never typed counts every routed payment
  (`countsFrom`). The forms only offer apps in the chosen currency («إضافة رصيد»), and a card
  charge/withdraw through an app is in that app's currency.
- **Oct 12 2026 - his rule wins over everything below:** «زر تصفير الارباح لا يمس من المندوب ابدا ولا
  علاقة له بالأجهزة وخاصة الأجهزة التي عليها D … هو فقط يصفر البنوك والكاش». The «حسابي» button is now
  «🔄 تصفير الكاش والبنوك والمحافظ إلى 0»: الكاش, every bank/wallet and KAST to 0 - it no longer starts the
  profits, and its «↩️ إرجاع الكاش والبنوك كما كانت» undoes only those corrections. `startProfitFresh`
  (الإعدادات «بداية جديدة للأرباح», التقارير) never touches the representatives any more: no rep reset,
  `previousRepResets` empty (undoing an older reset that did restart them still restores them). A rep's
  own «تصفير» stays on the representatives page. Devices and D are never touched by any of them.
- **«🔄 البداية من جديد» is ONE permanent button** (his Oct 2026 rule - it used to vanish after one
  press): every press starts profits & losses from today **and** brings الكاش, every bank/wallet
  (`zeroAccountsBalances`, adjustments tagged `fromReset`) and **the KAST card** (`zeroCardBalance`,
  a `via:"reset"` card movement - not a مصروف) to 0. Debts stay: customers, suppliers, D, reps.
  «↩️ إرجاع كل شيء كما كان» undoes every press at once. «💵 إرجاع الكاش إلى 0 فقط» stays.
  (The older wording below is the history of this section.)
- **«⚙️ البداية من جديد»** (bottom of «حسابي», both behind the delete code, both undoable):
  - «🔄 الأرباح والخسائر من 0 (الديون تبقى)» = **profits & losses only** (his choice): reports and
    «حسابي» (net, income, expense) count from today (`profitReset.ts`, the same
    `starnet_profit_reset_v1` as the reports' reset + every rep starts fresh; `monthLeft` takes
    `since`). The «أرباح عملك (الصافي)» figure zeroes across **all** sources from that day:
    `buildMonthNet` (netProfit.ts) drops not only the Starlink profit but also store sales / COGS /
    commission and the business expenses dated before the reset day (bug he reported Oct 2026:
    «زر تصفير الأرباح لا يعمل - الأرباح تبقى» - only Starlink was being trimmed before). Nothing is
    deleted: الكاش, banks and customers'/people's debts stay. «↩️ إرجاع».
  - «💵 إرجاع الكاش إلى 0» = **the till only** (his Oct 2026 choice: «تصحيح إلى 0، قابل للتراجع»): one
    offsetting cash entry per currency brings الكاش to 0 today (`resetCashToZero`, `sourceKind:"cash-reset"`).
    Nothing is deleted and it is **not** counted as a مصروف (it carries a `sourceId`, so
    `listStandaloneCashEntries` skips it); banks, wallets and all debts stay untouched. The button is
    **always available** (his Oct 2026 note: «أريد تصفير في أي وقت») - each press offsets the current
    balance to 0 again; «↩️ تراجع عن تصفير الكاش» (`undoCashReset`, removes every reset entry) shows
    **in addition** whenever a reset stands (`hasCashReset`). Both behind the delete code.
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
  suggestion in his «نيتا النيجر» account; `F CFA` = فرانك (÷5 = سيفا, Oct 2026 - see «أورانج / نيتا»).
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
  card on the phone). **His rule: the DNI/CUIT box always gets «madrid02» instead of a passport**
  (`DEFAULT_TAX_ID`). **Nov 3 2026 («dni تضع فيه باسبورت»): a «DNI/CUIT/CUIL/NIE» box ALWAYS gets
  «madrid02» (`dni` in the fill payload), even when a card has a passport typed; the card's own value
  goes only to a Passport / RTN / tax-id box.** He insisted after being told DNI is a national id, not a city. **His choices:** kept on the phone **and in the encrypted backup** (`starnet_card_fill_v1`),
  the code is filled too, **no fingerprint**; never in the rep's copy (`pushFillCards` sends [] in
  rep mode), never to the assistant. Logic `lib/cardFill.ts`.
- In a device's browser: tapping the **empty card-number or name-on-card box** (or the top-bar «💳») lists the
  completed cards (Dec 27 2026: only those two boxes - see «💳 قائمة البطاقات في متصفح الجهاز» at the end); the one picked fills every field. The fields are usually inside the payment
  company's own frames, so `starnetCardFill.js` (`src/webExtraction/cardFill.ts`,
  `cardFillScript.ts`, bundled in CI like the extractor) runs at the start of **every** frame
  (androidx.webkit document-start script + web-message listener, `CardFillController.java`); only
  secure frames that have card fields receive the card. **Works on his phone** (all fields
  filled); if a field isn't filled, ask for a «🧪 لقطة تشخيص» of that page.
- **Filled values must enable «Submit»/«Save».** Starlink's forms are React; a plain `input.value`
  set (or `execCommand`) leaves React's hidden value tracker stale, so the button stays greyed out
  until a real keystroke - which is why the operator's workaround was «delete the last digit and
  retype it». All field typing (card fields and the OTP code) now goes through `formInput.ts`
  (`typeValue` / `setNativeValue`): native prototype setter + tracker reset + a real `InputEvent`
  and key events, so the form re-validates and the button enables on its own.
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
- **Any payment's code screen, not only «أضف البطاقة»** (his Oct 30 2026 screenshot: a $83.33 payment, «Enter the code
  we sent to your email yahy…», nothing read). The card script already saw the screen (`otp`), but the controller
  only acted inside the card flow. Now `CardFillController.awaitLooseCode`: outside a flow, an `otp` sight reads the
  code (card Gmail when linked + the mail notification, mailed from 90 s before the screen; once per screen, 3 min),
  types it and taps Submit, or takes what he copies on coming back; a toast says which. The controller is set up even
  with no saved card (the card picker then never pops up by itself).
- **Oct 30 2026 report «هذا لا يجلب رمز التحقق إلا عندما أفتح أنا الإيميل وأنسخ الكود»** (the code page said «sent to
  yahy…@…com»). The Gmail reader failed **silently**: an expired Google permission or one network error stopped it
  for good, a refused token (401/403) waited out all polls, and the card flow ignored both. Now: network failures retry
  each poll; 3 refusals in a row or consent needed → a toast in the card flow («انتهى إذن Google… إعادة الربط»); no
  code in time → a toast («هل يصل إلى بريد آخر؟»). Settings → «💳 بريد رمز البطاقة» gets **«🔍 فحص»** (plugin
  `checkCardGmail`: silent permission + the account + when the last card-code mail of the week arrived - never a
  code) and **«إعادة الربط»**. The code must go to the linked Gmail: Starlink names it on the code page.

## 📤 «نسخ الجلسة»: a device's session out to Chrome (Oct 14 2026)

- His ask «كيف أصدّر الجلسة من جهاز في التطبيق إلى متصفح آخر، كروم مثلاً»; his choice «زر 📤 نسخ الجلسة». The card's
  «⋯» → «📤 نسخ الجلسة (لمتصفح آخر)» (`CopySessionSheet`): reads that device's cookies (`exportAccountSessions`),
  turns them into Cookie-Editor JSON (`toCookieEditorJson` - starlink.com only, a year long, secure) and copies it
  (fallback: a read-only box to copy by hand). In Chrome on a computer (or Kiwi / Firefox on a phone - Chrome on
  Android has no add-ons): Cookie-Editor → Import → paste → refresh. Never logged or stored; a warning says whoever
  has it is inside the account.
- His test the same day: the first copy worked in the other browser, then the device in the app was signed out too.
  I first blamed Starlink's key rotation and warned «one place only»; **he corrected it: «أريده أن ينتسخ لا ينقل» -
  sessions he copied from his old phone to the new one still work on the old phone.** So copying must keep both
  signed in. The difference was ours: the export wrote a host-only copy of each cookie per address (starlink.com,
  www, api, auth); Starlink's renewed sign-in cookie is site-wide, so the stale copies kept being sent beside it and
  the account was signed out everywhere. Now `toCookieEditorJson` lays cookies out like the phone-to-phone restore
  (`CookieStringUtil.buildRestoreCookies`): a cookie read at starlink.com is one `.starlink.com` cookie, its copies on
  sub-addresses are dropped. His pasted copy (old build) confirmed the shape: the sign-in is ASP.NET cookies -
  `Starlink.Com.Sso` + `Starlink.Com.Access.V1` = "chunks-N" with the ticket split into `…V1C1`, `…V1C2` - each
  repeated host-only on starlink.com, www, api and auth. When Starlink re-issues the ticket (possibly in a different
  number of chunks, site-wide), stale per-host chunks mix with the new ones and the ticket no longer reads. The sheet says: Cookie-Editor «Delete All» before Import, never re-paste an old copy,
  never «Sign out» in the other browser (one session - it signs the app out too).

## ⏸ Starlink's 429 + every sync in «المزامنة التلقائية» (Oct 17 2026)

- His report: a device browser showed Starlink's raw «Error 429 Too many requests» (Varnish). I found the 🌙 background
  run (BackgroundSyncService/SyncRunner) and the visible «مزامنة الآن» chain had no pacing (1 s gaps) and kept going
  after a 429. His «اوك اجعلها»: both now pause between devices (10-16 s / 10 s) and stop at the first 429 for the
  20-minute cooldown (`SyncPacing`), the rest reported «⏸ ستارلينك طلبت التمهّل (429)» + `RATE_LIMIT_NOTE`; an
  auto-sync started during the cooldown is skipped at once. The manual browser's toast now says 15-20 minutes.
- His ask «كل أنواع المزامنة في الإعدادات في مكان اسمه المزامنة التلقائية»: a settings group «🔄 المزامنة التلقائية»
  (`sync`): تحديث الأجهزة من Starlink (+ the 429 protection text), 🌙 المزامنة في الخلفية (its own fold now), ☁️ الربط
  الحيّ مع المندوبين (moved from البوتات). «الأجهزة» keeps the sessions check and the renewal-day lock.
- «أضف فيها أكثر من المزامنات التي عندنا - فقط اقترح وأنا أقرر»: proposals only, nothing built until he picks.

## ⏰ «مزامنات مجدولة» - what he picked (Oct 17 2026)

- He picked 5 of my proposals: 🌅 صباح أجهزة اليوم، 💳 فحص الدفع بعد التجديد، 🔁 إعادة المحاولة بعد 429، 📤 نسخة
  المندوب تلقائيًا، 🌙 ملخص آخر الليل (not: weekly travel check, weekly rep statement). All **on by default**, each with
  its own switch in settings → 🔄 المزامنة التلقائية → «⏰ مزامنات مجدولة» (`starnet.scheduledSyncs`, not backed up;
  `lib/scheduledSyncs.ts` pushes it to the phone on every start). Native: `ScheduledSyncWorker` (WorkManager, re-arms
  itself daily), `ScheduledSyncPlan` / `ScheduledSyncText` (pure, JUnit), `ScheduledSyncStore`.
- 🌅 **His hour: 8:00** («8:00 صباحًا», choice 5-10). The devices renewing today and tomorrow (full date, the later of the
  app's date and the last read). A faulty device or a limited (non-main) email is never scheduled (`limited` in the
  auto-sync list). Runs in the 🌙 background sync (BackgroundSyncService) whatever the «المزامنة في الخلفية» switch -
  it's the only way the page draws with no screen; it needs «الظهور فوق التطبيقات» (a scheduled start shows a
  1-pixel overlay for Android 15). Without the permission: a notification + bot line, nothing lost.
- 💳 In the same 8:00 run, first: yesterday's renewals (date = yesterday, or already next month on the same day). A full
  sync; its own bot report «💳 فحص الدفع بعد التجديد»: ⛔ لم يُدفع (stopped, or Billing's balance due > 0) first, ❔ not
  known, ✓ تمّ الدفع (active, nothing due).
- 🔁 After a 429 (background run, morning run or the visible «مزامنة الآن» chain), the refused device and every one
  not opened yet sync by themselves in the background after 21 minutes (cooldown + 1); at most 2 retries in a row,
  then «أعد مزامنة الآن لاحقًا»; a run Starlink lets through resets the count. The report says «🔁 سأكمل … بعد 21 دقيقة».
- 🌙 **A separate message** (his choice, not inside «🌙 ملخص اليوم»), default 11:00 ليلًا: today's syncs by each
  device's last try (✓ count, 🔑 signed out, ⚠️ not read, ⏸ 429) + the devices stopped now. Log: every
  `AutoSyncResults.record` also goes to today's log. No bot → a phone notification.
- 📤 **The rep's copy now goes out by itself** - this replaces his earlier «لا، أرسلها بيدي». His timing: **10 minutes
  after the last change** to that rep's devices (a new device, a customer changed, one taken back = `copyGaps`), one
  file, only through the reps bot to a rep whose phone is linked (never the share sheet), only after a first copy was
  sent by hand; a failed send waits 30 minutes. Runs while the app is open (`RepCopyAutoRunner`, `lib/repCopyAuto.ts`);
  he hears «📤 أُرسلت نسخة X وحدها». The «⚠️ نسخته قديمة» warning and the manual «📤 إرسال نسخته» stay.

## 🔵 More home circles + 🔍 a check on every circle (Oct 17 2026, «سأنام… طبّق فقط»)

- His list: «غير ملغي، ملغي، تم تجديد، SIS، ROM، 100G، المندوب كل مندوب أيقونة خاص به» next to «الأجهزة / متصلة
  الآن». Added in the first row of circles (`lib/deviceRings.ts`): ملغي = an end date set or the service ended
  (`isCanceledDevice`; SIS is not ملغي), غير ملغي = the rest, تم تجديد = **a renewal recorded today**
  (`renewedOn`, lib/renewals.ts's rule), SIS / ROM / 100G = the card's plan pill (`planRing`; 50G is not 100G), one
  circle per rep who has devices, in his color; «مكرر» when a device is registered twice.
- «كل الأزرار حتى السابقة فيها الفحص… الضغط المطوّل: 1 فحص، 2 فحص في الخلفية»: **every** home circle has a long
  press (`RingActionsSheet`): 🔍 فحص (the visible chain) / 🌙 فحص في الخلفية (BackgroundSyncService, whatever the
  background switch). «فحص فقط إن كان الجهاز ملغي»: the sync walk is the same, the **report** answers only that
  circle's question (`ringCheckReport`: yes now, changed since the start, not checked) on the bot + notification.
  «تحتاج توثيق» runs the travel check (Home only) with its own report. Faulty / limited emails stay out, except in
  the «المعطلة» circle itself.
- «مكان لإزالة المكرر مثل إزالة مضاف من قبل المندوب»: «مكرر» → «🔗 دمج كل المكرر» (header button + long press):
  each pair merged (lib/deviceMerge.ts) into the device kept - his own over a rep's, then more operations, then
  the older; the duplicate goes to the trash (restorable). The «من المندوبين» long press also has «✕ إزالة علامة
  المندوب عن الكل».

## 🫧 The service NOW ← AFTER this month, instead of «✅ نشط» (Oct 17 2026)

- He explained it screenshot by screenshot, I wrote the table back and he approved («نعم، ابدأ»).
  Services: **ROM** = «Roam - Unlimited» (تجوال غير محدود), **100G** = «Roam - 100GB», **SIS** = «Standby Mode»
  (وضع الاستعداد، إنترنت ضعيف), **STOP** = stopped. Badge + banner → [now] ← [after the month]:
  Active → X ← X; «Standby Mode Pending» + «will switch to Standby Mode on …» → X ← SIS (date); «Ending …» /
  «scheduled to end on …» → X ← STOP (date); SIS + Standby Mode → SIS ← SIS; SIS + Ending → SIS ← STOP;
  «Inactive» (after the end) → STOP ← STOP. **A SIS device never goes back to ROM or 100G.** Suspended for
  billing keeps its plan in the bubble and the red «موقوف» stays. The second bubble always shows.
- His choices: English words in colors (ROM blue, 100G violet, SIS yellow, STOP red); the bubbles replace
  «✅ نشط» and the old plan pill (a priority-data warning pill stays); new home circles «← SIS» / «← STOP»
  (with the long-press check). The SIS/ROM/100G circles count the service NOW. `lib/serviceBubbles.ts`.
- Real misreads found from his screenshots: «Inactive» contains «active» and was read as active (now
  STOP); «Roam - Unlimited» wasn't recognized as ROM (only «Roaming»); the travel banner «…your plan's travel
  allowance…» was saved as the plan name. A plain plan card (Active / Standby Mode, no banner) now clears an
  older end / switch date (`planChangePending: false`) - «Keep Current Service» / «Resume» pressed.
- His first try («غير جيد لم تظهرهم»): an «Ending» device still showed «نشط» + «Ending ٢٠٢٦/١١/١١» as its plan -
  the reader had taken the badge for the plan name. Fixed in the reader (`isPlanDateBadge`) and the app never
  shows such a stored «plan» (`cleanPlanName`); the bubbles appear after that device's next sync.
- «ملغى لماذا هنا»: the red «ملغى» chip is hidden when the bubbles show (STOP + date says it); «🛑 إلغاء الاشتراك» stays
  in the card's ⋯ menu.
- «موقوف بسبب الفاتورة … يظهر مفعّل بـ Rom- factur»: a device suspended for billing shows «ROM - FACTUR» (or
  «100G - FACTUR») in orange as its first bubble; the second bubble and the red «موقوف» stay.
- «أزل أيقونة صورة الشخص (ش ح)»: the initials circle at the top of every card is gone; the top row now wraps
  so the name never gets squeezed by the chips.
- «تكرار الأجهزة يمكن إزالته - إزالة كلمة تكرار»: «✕» beside «⚠️ مكرّر · دمج» = two different devices -
  both remember it (`notDuplicateOf`, backed up) and the pair is never a twin again; the «مكرر» circle and its
  list header also have «✕ إزالة العلامة عن الكل». Nothing is merged or deleted.

## 🆕 «إنشاء حساب جديد» - his field order (Oct 17 2026)

- His order: 1 اسم الحساب الكامل (typed - required; Starlink's first + family name) · 2 رقم الهاتف · 3 KIT أو SN ·
  4 كود الواي فاي (new here, kept as `wifiPassword`) · 5 البريد الجديد · 6 كود البريد · 7 الزبون - **optional** («غير
  مهم، فقط إن أضفناه يُسجَّل عليه الجهاز»; picking him fills an empty name and phone) · 8 المندوب. His list skipped 6:
  the new email's address sits there, next to its code. Next step he announced: «طريقة إنشاء الإيميل».
- ✉️ The new email from the name (his choices): **«ahmed.salem» + 3 digits @outlook.com** - first and last name in
  Latin (common names written his market's way: محمد→mohamed, الشيخ→cheikh, ولد/بنت dropped; others letter by
  letter), filled by itself while the field is empty or still holds the last suggestion, «🔄 اقتراح آخر» for
  new digits; the code is suggested too (10 characters: capital, lower, 3 digits, a symbol; no look-alikes),
  «🔄» for another. What he types himself is never replaced. `lib/emailSuggest.ts`.
- Automating Microsoft's signup page by page (pressing its buttons, its «Press and hold» human check) was declined:
  it is automated account creation that Microsoft forbids. Filling the fields stays; he presses the buttons.
- 📮 **«بريد على نطاقي»** (his choice instead): his own domain with catch-all forwarding (e.g. Cloudflare Email
  Routing) to the «بريد الرموز» Gmail. Settings → عام → «📮 بريد على نطاقي» (`starnet.mailDomain`, pushed to the
  phone: `ForwardedMail.java`). «إنشاء حساب جديد» then offers «📮 @domain» / «📧 أوتلوك» (domain by default): the
  address is suggested on the domain, no mailbox code, and «إنشاء» opens «تفعيل Starlink» at once. A Starlink
  code for such a device is read from «بريد الرموز» with `to:<its address>` (never another device's code). Warned:
  renew the domain for years - if it lapses every device's mail stops; the addresses receive only. Try one
  device first (Starlink accepting a custom domain wasn't tested here).
- His setup (Oct 17 2026): domain **starnet-om.com** bought on Cloudflare (registrant email starnet.om@gmail.com),
  Email Routing + catch-all to **starnet.om@gmail.com** - a test message arrived. The Gmail «Never send to Spam»
  filter was too hard for him on the phone, so instead the app's Starlink-code search also looks in Spam
  (`includeSpamTrash=true` on `GmailCodes.starlinkListUrl*`; Microsoft/payment searches unchanged).
- 🔑 **Password patterns** (his Oct 17 2026 choice, «اجعل كل كلمات مرور حساباتي على نوع واحد … مثل star net om»):
  the account's code = **«StarNetOm#» + 4 digits of its own** (warned: the addresses are guessable, so one code
  for all would let a customer open others' accounts - he took the per-device digits); the **Wi-Fi code is the
  same on every dish** (his choice; he then fixed his own code). The repo is public, so the code is **never in
  the source**: he types it once and taps «📌 اجعله ثابتًا» (`starnet.wifiDefault`, phone-only, lib/wifiDefault.ts). New accounts only - existing devices keep theirs. In «إنشاء حساب
  جديد» both are filled by themselves (editable); the code is saved as the device's Starlink password
  (`starlinkPassword`) too, and on his domain the field reads «كلمة مرور Starlink» (required, 8+).
  He asked «كود الإيميل ما فائدته والإيميل لا يعمل أساسًا»: on his domain the email has no password at all - the
  field is only Starlink's account password (a note under it says so).

## ✨ Card polish he chose (Oct 17 2026, «ماذا تقترح لتجميل البطاقة»)

- Picked: the date + days in one pill («📌 2026/11/07 · 20 يومًا»); the email once (a device named by its email
  has no email pill - tapping the name copies it); Starlink's bill once when it equals what's unpaid to
  Starlink («USD 5.77 · غير مدفوع»); small dish / Wi-Fi pills side by side; **one row of buttons** (فتح الحساب ·
  دفعة · تجديد · ⋯) with «📧 البريد» / Gmail moved into ⋯; the second bubble faded (dashed) when nothing
  changes; a colored edge by the service now (ROM blue, 100G violet, SIS yellow, STOP red, FACTUR orange).
- His own addition: devices named by the time («📋 جهاز جديد 13:11» - a pasted session) take their email as
  their name once it's known (`lib/placeholderName.ts`, on load and in the sync merge); a typed name never changes.

## 🔑 A rep's permissions, chosen before each copy (Oct 17 2026)

- His ask: «أي مندوب سأرسل له نسخة، قبل الإرسال تأتيني قائمة بالصلاحيات… ما عنده الآن كلها عليها صح والأخرى لا… زر
  البحث عن أي ميزة، والميزات مفروزة». «📤 إرسال نسخته» now opens `RepPermissionsSheet`: features by group (📄 الصفحات،
  🛰️ الأجهزة، 🔄 المزامنة، 🔔 الإشعارات، 💾 البيانات والأمان), A-Z inside each, a search (Arabic folded), ➕/➖ what
  changes, then «📤 أرسل نسخته بهذه الصلاحيات». Saved on the rep (`Representative.permissions`, kept by
  `saveRepresentativeStore` against older screens) and carried in the copy (`RepCopy.permissions`).
- A rep with no list = the base list = exactly what every rep had (home, clients, تقاريري, reminders, tools,
  reports, currencies, mailboxes, settings, add device, send devices, sync now, background sync, scheduled syncs,
  summaries, business profile, lock). Extra, off until ticked: 🛍️ المتجر، 💳 ستارلينك والبطاقة، 💰 حسابي (on his data
  only), الأرشيف، السلة، 💾 النسخ الاحتياطي on his phone. Home, settings and the app lock are always on.
- On his phone (`repCan`, `isRepAllowedPath`): the page guard, the bottom tabs and both «المزيد» menus, the rep
  settings sections, the background sync and the scheduled syncs follow the list. Automatic copies carry the
  last list chosen.

## 📝 The rep can paste his copy's text (Oct 17 2026)

- His ask «اجعل للمندوب مكان يضيف فيه نسخه». Until now the rep's «📋 أجهزتي» only opened a copy file (from Telegram
  or picked). Now «📝 أو الصق نص النسخة هنا» (`RepCopyView`): a text box + «➕ أضف النسخة» → the same
  `applyRepCopyText` (format check, the rep's code, «أقدم من التي عندك» refusal, sessions) as a file. Nothing new is
  stored or sent; the paste only replaces the file pick.

## 🔐 «تفعيل التطبيق»: every installed copy needs his code once (Oct 16 2026)

- His ask: «أي نسخة من التطبيق تنزل تكون محمية بكود ولا يمكن اختراقه، لكي عندما يأخذ أحد نسخة من التطبيق لا يمكنه
  تشغيله». His choices: asked **once after installing** (or after the app's data is cleared; updates don't ask);
  on a **rep's phone he types the code himself** (the rep never learns it). The code is HIS - never write it in the
  repo, a test, a commit or a log.
- `ActivationGate` wraps the whole layout (even TelegramBridge / shortcuts) on the phone app only (the web demo has
  demo data). `lib/appActivation.ts` holds only a random salt + SHA-256(PBKDF2-SHA256(code, salt, 210,000)); typing
  the right code keeps the PBKDF2 proof on the phone (`starnet.activation`, not in backups → a restored / copied
  phone asks again) and each open re-checks it, so the flag can't be set by hand without the code. 5 wrong guesses
  → 30 s, 1 m, 2 m … 30 m wait. To change the code: derive a new salt/check (node crypto, the code only in an env
  var) and replace `ACTIVATION` - every phone then asks once.
- Told him honestly: this stops anyone who installs a copy; an expert who takes the APK apart could still remove a
  check that lives in the app (no protection inside an app is unbreakable).

## 📊 The reports page, simpler (Oct 16 2026)

- His words: «مكان التقارير صار أسوأ، وفيه الكثير ومختلط جدًا». His choices: first thing = «ربحي هذا الشهر»; keep
  «الصافي + ستارلينك»، «الديون»، «المصروفات» (not «المتجر»); «اليوم» out of the reports.
- Tabs now: «💰 ربح الشهر» (default) · ستارلينك · الديون · المصروفات. ربح الشهر = month chips, the big figure, «من
  أين جاء الصافي» right under it, then folded (`report-fold`): the month's Starlink shipments (N), ⏳ D expected,
  the expenses by type (N); then the 6-month chart. The «المتجر» tab is gone (the store page has its own
  StoreReportsSection; store profit still counts in ربح الشهر); a saved «store» tab falls back to ربح الشهر.
  TodayPanel and the «الملخص صار في حسابي» note were removed from the reports.

## 💳 The card's «D» navigates in place (Oct 16 2026)

- His report: «D عندما أضغطها لا تعمل، فقط يخرجني من التطبيق». The D (Oct 14) opened `/starlink?pay=<id>` with
  `window.location.assign` - a full page load, the only one to that page (every other way is a Next `Link`). In the
  Capacitor app that threw him out. Now `router.push("/starlink")` and the D to pay is handed over in sessionStorage
  (`lib/payDeepLink.ts`: `rememberPayTarget` / `takePayTarget`, read once; `?pay=` still honoured). The card's
  fallback (no open D) uses the router too. Rule: inside the app never navigate with `location.assign` / `href =` to
  an app page - use `Link` / `router.push`.

## 📧 Backups carry each device's mailbox session too (Oct 14 2026)

- He asked «هل في الجلسة كودات الإيميل أو الواي فاي؟» (no: a Starlink session is cookies only - the sign-in
  ticket, the account number, language, analytics; the Starlink/mail/Wi-Fi passwords live in the device record,
  which the full backup carries). I told him the backup kept the Starlink session but not the device's
  📧 mailbox (Outlook inside the app); his choice «نعم أضف جلسة البريد للنسخة الاحتياطية».
- Every backup (settings export, the daily automatic one, Drive) now calls `exportAccountSessions(ids, true)`:
  the mailbox goes in under `mail:<deviceId>` (the native MAIL_SESSION_PREFIX), and the restore already puts it
  back in the device's mail profile and marks it signed in. Messages count both: «N جلسة دخول، M بريد»
  (`countSessions` / `sessionCountWords` in `accountBackup.ts`); the "devices without a session" warning counts
  Starlink sessions only.
- A restored session is only as fresh as the backup: an old backup's sessions may already be dead at Starlink
  (his Oct 13 backup restored on another phone came back signed out) - after a restore, sign in where needed and
  make a new backup.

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
- 📱 Oct 13 2026, his «الصورة التي أرسلها للزبون ليست واضحة دائمًا»: WhatsApp shrinks a tall picture (longest side
  ≈1600px), so 15 operations blurred the text. His choice «صورة واحدة أقصر»: the image shows the last 8 operations
  (`IMAGE_STATEMENT_ROWS`), every text ×1.3 and grey text darker (`sharpenForImage`, image only - the PDF is unchanged
  and still has every operation).
- Client statement: invoice-style image (last 8 operations) + PDF (all), with payment methods,
  small WhatsApp QR codes for both numbers and his email - `lib/statementDocument.ts`; contact
  defaults `DEFAULT_CONTACT` in `lib/pdfDocument.ts`, editable in settings «بيانات النشاط».
- **🟠 The فرانك line for customers** (his «نعم أضف سطر الفرانك في رسائل الزبائن», Oct 2026): a customer
  who owes سيفا gets, under the payment lines of the debt reminder, «🟠 بأورانج موني / نيتا تُدفع
  بالفرانك: 10,000 سيفا = 50,000 فرانك» (`francPayLine`); the WhatsApp statement shows «• عليه 10,000
  سيفا (🟠 بأورانج / نيتا: 50,000 فرانك)», the statement image / PDF has the same line under «💳 طرق
  الدفع المتاحة» (`contactBlockHtml`), and a payment by أورانج / نيتا reads «أورانج موني · 🟠 10,000
  فرانك» in statements and the receipt (`methodLabel`). No line when nothing is owed in سيفا.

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
- **Reps bots: several phones per rep** (Oct 2026, «بوت المندوب حسين اريد ربط فيه هاتفين»): linking
  another Telegram account to a rep ADDS a phone (never replaces). News/alerts/approvals/copy/month
  statement go to every phone; a direct answer (search, hints, session steps) only to the phone that
  asked. Each phone has its own «فك الربط». Logic: `lib/repChatLinks.ts`; native map chatId → repId.

## 💳 Cards ↔ devices (Oct 2026)

- Each registered card («بطاقاتي (KAST)») lists its devices (device `paymentCardLast4`, read from
  Starlink's Billing → Payment Method or chosen in the device dialog) and has «📄 الكشف»: its devices,
  the D's paid for them by month, its pending KAST notices (`lib/cardDevices.ts`).
- A device billed to a card he didn't register: warning in the cards section + «💳 •XXXX غير مسجّلة» on
  the device card. A KAST payment matches a same-card D within **2%** (his example: 100$ ← 98-102$).
- A KAST payment's suggested device can be wrong (two devices, same price): «✏️ جهاز آخر» lists every
  open D (same card first, then nearest amount) with a search (name, customer, phone, KIT) - his pick
  settles that D (`rankAllSpend` in `lib/kastCards.ts`).
- The pending KAST notices fold under one line «📩 إشعارات KAST تنتظر (N)», rows smaller.

## 📅 Renewal calendar (home «التجديد حسب اليوم»)

- Days **1-28 only** (his Oct 2026 rule). In place of 29-31: ❓ unknown date (synced, no valid date),
  ⏳ never synced, 👤 faulty «إيميل غير رئيسي», 🔥 faulty «محروق» - each opens its devices
  (`lib/dayBuckets.ts`). Day 28 stays a normal day (his choice).

## 🛂 Travel registration («كشف توثيق», Oct 2026)

- Starlink's Home banner «Complete Travel Registration by October 15 … disabled outside your home
  country». His choices: «🛂 كشف توثيق» in the day's long-press menu runs **device by device in front
  of him** (visible browser, Home only - `autoSyncHomeOnly`; its reads are `checkOnly` and change
  nothing but the notice, not even the sync time); then **one** bot message lists the devices that
  need it (name, email, phone, deadline) with a WhatsApp button each; the customer text is his
  **strong** wording («وإلا سيُغلق الحساب وتتوقف الخدمة»); every sync also puts a 🛂 banner on the
  card, cleared when Home no longer shows it. Logic: `lib/travelRegistration.ts`.
- His follow-up: the day's «🔄 تحديث» and «🛂 كشف توثيق» ask whose devices first - «الكل», «🏠 أجهزتي»
  (no rep) or one rep's (`dayOwnerGroups` in `lib/dayActions.ts`); with one group only (e.g. the
  rep's own app) they run at once. The result also opens in the app (TravelCheckSheet, WhatsApp
  buttons) - the rep's app has no bot.
- Many rep devices are in **French**: the check reads them as they are (no language switch) and
  waits for Home to load on a slow phone (his report: «يخرج بسرعة ويكتب لم يتم العثور»).
- His Oct 9 request («اجعل زر كشف الأجهزة الموثق يعمل في الخلفية… وتأكد أنه يعمل جيد… وفي زر كل
  الأجهزة»): with «🌙 المزامنة في الخلفية» on, every «🛂 كشف توثيق» (a day, a card's «🔄 تحقق الآن», all
  devices) runs in the background service - the same Home-only read, nothing else changes. New
  «🛂 كشف توثيق كل الأجهزة» in «🔄 مزامنة الآن»: every device except the faulty ones (متعطل / محروق…) and
  the non-main emails (= the «كل الأجهزة» sync set). No errors rule: a device counts as checked only
  when Home really said it (its account line or the banner); signed out / stuck / closed / page never
  loaded = «لم يُفحص» in the report, never «لا يحتاج». The bot and the phone notification get the
  report at the end; the app shows it with the WhatsApp buttons when opened (`starnet.travelBgRun`).

## 🔔 Notifications stay (Oct 2026)

- His rule «أي إشعار يأتي يبقى هناك ولا يُمحى» - his choice «الاثنان معًا»: the phone's notification no
  longer disappears when tapped (only when swiped), and every app event is also kept natively
  (`AppEventLog.java`, even with the app closed / notifications off) and copied into the app's 🔔
  list (top of home, unread badge), which only he empties (🗑 per item / «مسح الكل»). Phone-only
  (`starnet.eventLog`). Logic: `lib/eventLog.ts`.
- 🛂 «تحتاج توثيق (N)» chip on home (his choice): every device still showing the banner, any time,
  with WhatsApp; no number → WhatsApp opens on the message and he picks the contact; «✓ أُرسل»
  marks (`starnet.travelSent`, phone-only).
- His follow-up: its own button «🛂 الأجهزة التي تحتاج توثيق (N)» under the home shortcuts (the chip
  is gone) - copies only, devices stay in place. He registers the reps' devices himself: «✅ اكتمل»
  stores `travelRegistrationDoneFor` (= the deadline) so the device leaves the list and the card
  banner until Starlink asks again with another date, and its rep gets «✅ تم توثيق جهاز…» on the
  reps bot.
- **Redesign (Oct 7, his choices)**: no separate list - two chips beside «المعطلة»: «🛂 تحتاج توثيق (N)»
  and «✅ تم توثيقها (N)», each filtering the home device cards. The card's travel strip has «💬 واتساب»
  / «✅ تم التوثيق»; after «تم التوثيق» the device STAYS («⏳ بانتظار التأكيد», «🔄 تحقق الآن» = Home-only
  read of that device, «↩️ لم يتم»), and the rep is told at once (his choice). It moves to «تم توثيقها»
  only when a Home read finds the banner gone (`travelRegistrationVerifiedAt`, set by the merge).
  There «💰 السعر» records what he charged (`travelRegistrationPrice`), and the top line sums it per
  currency. *Changed Oct 9 2026* («اجعل عندما اضيف سعر علي الاجهزة الموثقة ان يطلع علي صاحب الجهاز
  دين من توثيق الجهاز وان ارسل له كشفه بعد العملية»): saving the price also posts «عليه 🛂 توثيق
  السفر» on the device's ledger, so it lands on the device's owner (his customer, or the rep's book
  for a rep's device) - linked to that registration (`LedgerEntry.travelFeeFor` = its deadline),
  changed with the price, removed by «حذف السعر»; a later registration gets its own debt. It is a
  debt, **not a renewal**: no Starlink cost, no D, no profit, no rep commission, not counted as a
  shipment (`isShipmentEntry`). The price sheet defaults to the owner's currency and warns on
  another one. After saving, «💬 أرسل له كشفه» opens WhatsApp with the device statement (no number →
  he picks the contact). Not the cash (no money came in yet). Logic: `applyTravelFee`.
- **«✅ تم توثيقها» as circles (Oct 9, his choices)**: six circles - الكل · 🏠 أجهزتي · 👥 المندوبين (then
  one chip per rep) · 💰 بلا سعر · 🧾 لم يُدفع (its debt not fully paid) · 📈 ربحي (sheet with the split) -
  each filters the cards; money per currency, one line each («حصلنا» no longer glued). A rep gets his
  **own travel percent** («⚙️ النسبة», `Representative.travelPercent`, not his renewal percent), of the
  price, **no cost** (his choice «بلا تكلفة»): locked on each price when saved (`repId`/`repPercent`
  on `travelRegistrationPrice`); setting it locks it on his priced devices that have none yet, the
  locked ones keep theirs. Per rep: his devices' total, his share, mine, and «💬 كشفه» (WhatsApp
  statement by Starlink email). Prices saved before they became debts can be posted in one tap
  («سجّل الدين عليهم» under 🧾). Logic: `lib/travelBook.ts`.
- The customer's WhatsApp message names the device by its **Starlink email**, not his internal device
  name («الإيميل أهم شيء في الرسالة»); the name only when there's no email.
- «اجعل هناك فارق»: the list is split - «🏠 أجهزتي» first, then each rep's devices under his name
  (`groupTravelByOwner`).

## 📇 Device card taps (Oct 2026)

- His request: one tap opens the full card (and closes it); holding still works; 2 quick taps =
  payment, 3 = edit (unchanged). Tapping the email at the top of the card copies it («✓ نُسخ»).
  Logic: `lib/cardGestures.ts`.

## 👤 Devices without a customer (home chip)

- His request (Oct 2026): a «👤 بدون زبون (N)» chip next to «المعطلة» / «قيد الإصلاح»; tapping it
  lists them with a row «الكل / 🏠 أجهزتي / 📱 <each rep>». «Without a customer» = no client, or its
  client was deleted; «mine» = no representative. Logic: `lib/noClientDevices.ts`.

## 📌 Locked renewal day

- His rule (Oct 2026): a device's renewal day never moves («ينتهي يوم 10 … شهر 11 يوم 10») except when
  it moves to another country (rare). His choices: a button per device (tap the card's 📅 date) **and**
  one «📌 ثبّت يوم التجديد لكل الأجهزة» in Settings → الأجهزة والتحديث; on a different read: a mark on
  the card with «اقبل اليوم الجديد (نُقل لدولة أخرى)» / «تجاهل», plus the sync result line.
  Logic: `lib/renewalDayLock.ts`, merge in `starlinkSync.ts`.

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
- The renewal date is the **stop instant**: the device goes off at that date's midnight, so it is
  active only through the end of the day *before* its date. Every «أيام متبقية» display reflects this
  (decided Oct 2026, his words «يوم 5 يعني ليلة ساعة 12»): date tomorrow ⇒ «ينتهي الليلة», the day
  before ⇒ «يوم واحد متبقٍ», date today ⇒ «منتهٍ» (already stopped). Renewal reminders, the morning
  Telegram digest, the rep bot's day lines and «تجديد اليوم» all count the same way (one day earlier
  than the raw date). `daysRemainingNumber` still returns the raw calendar count; callers treat `<= 0`
  as expired and show `days - 1` as the days left.

## Big ideas go to the council first

- Oct 2026, his choice after reading about «Claude Council»: a big idea / plan / direction is put to
  the `council` skill (5 advisors → blind peer review → chairman's verdict, an Arabic HTML report)
  before anything is built. First council: «خطة تطوير التطبيق» (6 Oct 2026) - verdict: two weeks of
  stabilizing and using what exists, only money-leak protections (losing-margin devices, KAST need
  for the next 7 days), Firebase with one rep, then easier rep onboarding; first step: restore a
  full backup on another phone. **He accepted it (6 Oct 2026)**: two weeks with no new feature areas -
  only fixes of what bothers him + the two money alerts.

## 🛰️ «ستارلينك والبطاقة» page layout

- **Four icons at the top instead of one long page** (his Oct 2026 ask «بدل تقليب تحت الي تحت اجعلهم
  ايقونات الفوق»; his choices «4 أيقونات», «أيقونة خاصة 🤝 المناديب», «تحت كل بطاقة: أجهزتها»):
  📋 أجهزتي (his own D's + previous debts) · 🤝 المناديب (each rep on his own: his D devices, their
  total, «تحديد أجهزته») · 💳 البطاقات (بطاقة KAST movements + «بطاقاتي عند KAST») · 🔔 إشعارات KAST
  (pending KAST spends = سحب and deposits = دخل). A count sits on each icon; the last icon opened is
  remembered on the phone (`starnet.starlinkTab`). The «توقفت وعليها D» alert stays above the icons.
  A D is the rep's of the device's CURRENT rep (his Oct 2026 report: a device taken off a rep still
  showed under him because its old shipment locked the rep) - the shipment's `representativeId` only
  when the device is gone (`debtRepId` in `lib/starlinkTabs.ts`).
- **Under each card, its devices**: «📡 N جهاز مربوط بها» opens each device's Starlink email and its
  renewal day of the month (the locked day, else the day of `rechargeDate`) - the day the card is
  charged - soonest first (`cardDeviceRows` in `lib/cardDevices.ts`).

## ✅ خطة اليوم, reminders and the «المزيد» menu

- **«المزيد» (home ➕ fan)** (his Oct 2026 ask): «💳 البطاقة» (/starlink) and «الإعدادات» added,
  «وعود الدفع» and «إضافة حساب» removed (`bottomMoreItems` in `BottomNav.tsx`; the rep's menu is
  unchanged).
- **No reps' devices in his «خطة اليوم» and reminders** («ازل عني فيها اجهزة المندوبين»; his choice
  «خطة اليوم + صفحة التذكيرات»): any device with a rep and any customer who belongs to a rep now are
  left out (`ownerOnly` in `repSeparation.ts`) - plan, the reminders page and the bell count. Only
  «توقفت وعليها D» keeps every device (he pays Starlink for the reps' too). On the rep's own phone
  (`isRepWorkspace`) nothing is left out.
- **A task opens its device**: a device task (renewal, win-back) opens a sheet with the device
  (customer, phone, email, KIT, renewal, what it owes) + «📡 افتح الجهاز» (home search by KIT, else
  email, else name - `deviceSearchKey`) + «واتساب». A «🩺 بيانات» task opens its devices; a duplicate
  (email / KIT / customer phone, his choice «الجهازان معًا + الدليل + دمج») shows each group with the
  shared value as proof, both devices with customer, date added, last sync and operations count,
  «افتح» each, and «🔗 اعرضهما للدمج» (home search on the shared value, where each card has «دمج»)
  (`duplicateGroups` in `lib/duplicateProof.ts`).

## 💱 عملة المندوب / الزبون (currency alerts)

His Oct 2026 ask «ان كنا نتعامل معه علي عملة فلتكن هي عملته الافتراضي وعندما نغير احد اجهزته الي
عملة اخرا… يجب ان يظهر لنا تنبيه واضح جدا» (it came from the rep whose renewal was typed as 6,000 أوقية
instead of سيفا); his choices «تلقائية + تستطيع تغييرها», «نافذة توقفك», «علامة عليها + قائمة».

- **Whose currency**: a device's operations belong to its rep (device rep, else the customer's current
  rep), else its customer; on the rep's own phone always the customer (`partyOf`).
- **His currency**: «💱 عملته» on the rep / customer form (`defaultCurrency`; empty = automatic). Automatic
  = the currency with strictly the most votes - one per shipment (عليه) on his devices + each device's
  monthly price; a tie = no default yet, no warning (`lib/partyCurrency.ts`).
- **Before saving** (new operation, editing one, «دفعة» quick tool, the device's monthly price): a red
  line in the form, then a red window «عملة مختلفة!» with «غيّر إلى X» / «متأكد، سجّل» / «رجوع». A new
  operation starts in his currency. A فرانك payment is سيفا, so it matches a سيفا party. Nothing is ever
  converted.
- **Confirmed = never flagged again**: «متأكد» stamps `currencyConfirmed` on the entry (or on the
  monthly price).
- **Older ones**: «⚠️ عملة مختلفة» on the device's operations and the rep statement lines; the list is
  a 🩺 high data issue «💱 عملية بعملة مختلفة» in «خطة اليوم» and فحص البيانات - from every device, the
  reps' too - with «افتح» and «✓ صحيحة».

## 📌 تثبيت الأجهزة + الملاحظة البنفسجية

His Oct 2026 ask «اضف ايقونة مع الايقونات فيه المثبت… ضغط مطول تاتيني خيارات تثبيت او اضافة ملاحظه،
والملاحظة تكون ظاهر فوق الجهاز بلون ارجواني… يسالني هل يوضع في تثبيتات ام فقط ملاحظات», judged by the
council (skill 5; report https://claude.ai/artifact/PpqKVH5ZecHYiM7H5Bfn91); his choices «كما في
التوصية» + «⏰ تثبيت حتى تاريخ».

- **Long-press on a device card** opens «📌 تثبيت / إلغاء · 📝 ملاحظة · 📋 التفاصيل» (the one tap still
  opens the details - the long-press only repeated it). A card without the menu (customer page) still
  opens its details on a long-press (`cardGestures.ts`, `DeviceNoteSheet.tsx`).
- **His question at save = two buttons**: «📌 حفظ وتثبيت» / «💾 ملاحظة فقط» (no extra pop-up). Optional
  «⏰ حتى تاريخ» on the pin: from that day it's a «📌 مثبت» task in «خطة اليوم» (`duePins`).
- **One current note per device** (about the dish, not the customer - customer notes stay separate),
  ≤ 300 chars, shown as ONE purple line on top of the card (cut with …, tap = edit), with «📌 منذ N
  أيام» when pinned. The card never grows.
- **«📌 المثبتة (N)»** first in the home chip row, only when something is pinned; live devices only;
  normal sort order kept (a pin never buries a device that ends today).
- **Private**: own store `starnet_device_notes_v1` (backed up), keyed by device id - never on the device
  record, so never in a rep's copy / live link (not in `REP_STORES`), never in customer messages,
  statements or images. Follows the device to the trash and back; merging a duplicate moves the
  note onto the kept device (`lib/deviceNotes.ts`).
- **His follow-up «اضف الاقتراحات»** (all four built):
  - 🔍 home search also matches note text, current and logged (`noteMatchesQuery`);
  - 🧹 a renewal (any kind) or a new operation on a pinned device asks «إزالة التثبيت؟» once its
    dialog is closed (`shouldAskUnpin`) - unpinning keeps the note;
  - 🧹 «إلغاء كل التثبيتات» inside «📌 المثبتة» (≥ 2 pinned), notes kept (`unpinAll`);
  - 📜 a replaced or deleted note moves to the device's dated log (≤ 30, newest first), shown in the
    note editor; merging duplicates joins both logs.
- **📌 From a device's browser (his Oct 12 2026 ask)**: «اريد تثبيت الجهاز الذي يكون على البطاقة … زر
  صغير في المنتصف اليميني … يظهر لي تثبيت لم يتم تسجيل بعد … لأن الفوترة 00: ازلنا الدين السابق وفعلنا خدمة
  جديدة ولكن الفاتورة تنتظر عدة دقائق لكي تنزل فنسجلها المبلغ مع D». A purple «📌» tab on the right edge,
  half-way down (`starnet_pin_handle`) → «📌 تثبيت: لم يُسجَّل الشحن بعد» → «📌 ثبّت». It is staged like a
  sync read (`PendingSyncStore`, field `pinRequest`, `PinRequest.java`) so it reaches the app even while
  closed; the app pins the device with the note «⏳ لم يُسجَّل الشحن بعد - الفوترة 0 حتى تنزل الفاتورة؛ سجّل
  المبلغ مع D» (`applyBrowserPins`, the older note goes to the log) and never treats it as a Starlink read.
  Recording the charge then asks «إزالة التثبيت؟» as for any pin.

## ⬇️ Downloads in a device's browser

His Oct 2026 report «لماذا لا يمكنني تنزيل pdf الفاتورة»: the Starlink «Invoice PDF» (and any file the
Starlink page hands out) is now saved in the phone's Downloads / STAR NET folder and opened at once, so
he can share it (WhatsApp) or print it. Session-aware: it uses that device's own login. See the
starnet-browsers skill («Downloads from a device's browser»).

## 🔄 «مزامنة الآن ← اليوم»

His Oct 2026 report «تسجيلات اليوم لا تظهر عندي، تظهر فقط عندما اضغط على 7 أيام»: the renewal date is
the stop instant (midnight), so a card that says «ينتهي اليوم» is dated TOMORROW. «اليوم» now takes
those (ending tonight) plus the ones dated today (stopped this midnight) - `days` 0..1; «N أيام» takes
`days` 0..N (`pickSyncAccounts` in `lib/syncQueue.ts`).

## 💳 Card auto-add: the CVC

His Oct 2026 report «دايم خانة الكود لا تمتلئ» (the Starlink Payment Method form: every field filled
except CVC, then «Something went wrong»): typing the card number makes the form clear the security
code a moment later while it checks the card type. The fill now has a second pass (0.7 / 1.8 / 3.5 s)
that refills only the fields that are empty again (`fillCardFields(doc, card, onlyEmpty)`), and «Save»
is never pressed while a field is empty - it refills and saves on the next try (`cardFillScript.ts`).

## 📊 Bottom nav + the financial dashboard (Oct 9 2026)

- His order: bottom tabs «الرئيسية · الزبائن · 💰 حسابي · المندوبون · 📊 التقارير»; «المتجر» moved into the
  bottom «المزيد» (his choice), «حسابي» left both «المزيد» menus (it is a tab now).
- His long brief «STAR NET Financial Dashboard» is built in **3 phases** (his choice), one update each:
  1. (done) «📊 الملخص» = the reports' first tab: sticky top bar (search «ابحث عن أي شيء في STAR NET...»,
     ⋯ = Excel export / refresh / rates), period filter (اليوم … هذه السنة, مخصصة), collapsible sections
     with «طي الكل / فتح الكل» (state kept on the phone, `starnet.dashboard`), KPI cards (tap = how it is
     computed + «التفاصيل»), «مقارنة الأداء» (default = same day last month, his example 9 Oct ↔ 9 Sep;
     or previous day / week / year; no % on a zero base → «لا توجد قاعدة مقارنة»), «تحليل الأداء الشهري»
     (12-month bars per year, up to two money metrics or the renewals count alone, best/worst month,
     growth, table), «من أين جاء صافي الربح؟», payment sources.
  2. money sources in full, Starlink analysis, debts & collections, rings/gauge, goals & alerts.
  3. export by section, and an audit log of edits in a CLOSED month (his choice: keep «إقفال الشهر»,
     no daily close).
- Currency (his choice): everything in أوقية - Starlink at each renewal's locked rate, the rest at
  today's rate marked ≈; a currency without a rate is listed, never guessed.
- Accounting rules (his brief, kept in `lib/financeDashboard.ts`): revenue is REALIZED (a renewal counts
  on the day Starlink was paid) so revenue − Starlink cost − rep shares + store net − expenses = net,
  exactly the «الصافي» figure (`buildPeriodNet` = the month calculation over any days); a renewal whose
  cost is still owed (D) is «ربح معلّق», never profit; payments are collections, never revenue; personal
  expenses are not business expenses; a figure with no data shows «لا توجد بيانات كافية».
- **Phase 2 (done, Oct 9 2026)**, `lib/financeAnalysis.ts`: «🔔 التنبيهات» (only from the numbers: net
  profit ≥ 20% below the compared period, expenses ≥ 30% and ≥ 1,000 above it, new debts beyond
  collections by ≥ 1,000, ≥ 3 renewals still owing Starlink, goals near / reached / ceiling passed) shown
  in the dashboard only; «🎯 الأهداف» in أوقية kept with «أهداف الشهر» (`starnet_goals_v1`: daily and
  monthly profit, monthly collection, ceilings on monthly expenses and new debts) with a half-circle
  gauge; «⭕ النسب والتوزيع» rings (each says its formula and numbers on tap) and donuts in the fixed
  categorical order; «💳 مصادر الأموال» - each amount once: device payments by method, rep handovers
  (the device part is already a device payment `heldByRepId`, only the remainder is a settlement),
  store paid at the till, manual «داخل»; sales on credit shown apart, refunds not recorded in the app
  (said on screen); «📡 اشتراكات ستارلينك» realized vs pending, paid vs owed, best devices/customers,
  ending within 7 days; «🧾 الديون والتحصيلات» new debts vs collections (collection ratio = collected ÷
  new debt of the period), owed by customers / to suppliers / to Starlink now, paid to suppliers. The
  operating balance stays in «💰 حسابي» (the card links there - never computed twice).
- **Phase 2 completed (his detailed brief «المرحلة الثانية», Oct 9 2026)** - built on the existing records,
  nothing new is stored except alert statuses:
  - «💳 مصادر الأموال والتحصيلات» (`lib/moneyMovements.ts`): every record that moved money is classified
    (sale paid at the till, debt collection, advance = the part of a payment beyond what the customer owed
    on his whole account, money from a supplier, transfer between his places, operating expense, supplier /
    Starlink payment, rep payout, money out to a customer, personal withdrawal, money from outside, manual
    «داخل», balance correction). Per place (الكاش, each «حسابي» account, the KAST card): opening +
    received + transfers in − paid − transfers out (± corrections) = closing - equal to «حسابي»'s balance
    (tested). An account whose balance was never typed, or typed after the period started, shows the
    period's net only (no invented opening). A transfer counts once and is never income.
  - «📡 تحليل اشتراكات Starlink» (`lib/financeStarlink.ts`): each renewal of the period with sale, cost,
    paid by the customer (his payments settle the oldest charges first - FIFO, like debt aging), paid to
    Starlink, still owed both ways, margin. The profit POLICY is unchanged (realized on the day Starlink
    was paid); shown apart: «محقق ومحصّل بالكامل» (customer paid AND Starlink paid). A renewal without cost
    or sale value = «بيانات غير مكتملة», never a loss/profit.
  - «🧾 ديون العملاء» (`lib/financeDebts.ts`): ages 0-7 / 8-30 / 31-60 / 60+. **Debts have no due date in
    the app**: «متأخر» only when a «وعد دفع» is past its day; otherwise only the age is shown. Customers who
    paid beyond what they owe = «رصيد زائد» kept for them. «🏭 ديون الموردين»: store suppliers + Starlink
    (open D + earlier owners' debts), compared with the end of the compared period, and the renewals coming
    within 7 days by their monthly price.
  - «🎯 الأهداف المالية» (`lib/financeGoals.ts`): + week (Monday→Sunday), year, today's collection, ceiling
    on open debts, renewals and new customers (same `starnet_goals_v1`); a goal in another currency is
    compared at today's rate, the rate written beside it. End-of-month forecast = profit so far ÷ days
    passed × days of the month - hidden before day 5, with < 3 profit days, or when one day makes > 60%.
  - «🔔 مركز التنبيهات» (`lib/alertCenter.ts`): fixed windows (this month so far vs the same days of last
    month, last 30 days, now) - never the chosen period, so changing it resolves nothing; the old period
    alerts stay listed under it. Status جديد → راجعتُه → تم حلّه (only when its cause is gone, with the
    time) and «تمت المعالجة» for causes that can be legitimate (stays quiet until its numbers change).
    States `starnet_alert_states_v1` (backed up, resolved kept 60 days). **Defaults I chose (he can change
    them in «⚙️ القواعد», per phone `starnet.alertRules`)**: margin under 10%, one customer over 30,000
    أوقية, 30 days without paying, expenses +30% (and ≥ 1,000), ≥ 3 Starlink costs unpaid. Nothing is sent
    or paid automatically.
  - A rep's app never shows «حسابي»'s places (owner-only).

## 🔄 What a renewal is (Oct 9 2026)

- His report: he forgets the «تجديد» button and records the month from «الدين» / «دفعة» (the device's
  «عليه» form); and «التجديد يجب أن يُحسب فقط لجهاز كانت عليه فاتورة D وأزلتها عنه وأضفت له D جديد».
  His choices: **«D جديد بعد تسديد السابق»** (a Starlink «عليه» recorded while no earlier D of the
  device was unpaid - its D was paid, or it is the device's first; a D added while another is still
  unpaid is more on the same month, not a renewal), **«سؤال قبل الحفظ»** (saving any «عليه» asks
  «🔄 هل هذا تجديد اشتراك؟» with the rule's answer suggested; stored as `LedgerEntry.renewal`, which
  wins over the rule; the «تجديد» button's own shipment is `renewal: true`), and **recount the past by
  the rule** (derived - no record changes). Only COUNTS use it (reports' «عمليات التجديد», goals,
  leaderboards, the weekly insight, the dashboard's «تجديدات الفترة»); sale, cost and profit of every
  shipment are unchanged. Logic `lib/renewals.ts`.
- **سيفا form rate bug** (same report: a سيفا customer's «حساب الزبون» opened in سيفا with the أوقية
  rate 430 in «سعر عملة البيع», so profit was wrong until he switched currencies back and forth): the
  rate now follows the currency the form opens in. **Old records saved with the wrong rate are left as
  they are** (his choice «اتركها كما هي»).

## ✓ «إزالة العطل» (Oct 10 2026)

- His request (screenshot of the «الأجهزة المعطلة» dialog): «اضف زر ازالة العطل». A «✓ إزالة العطل»
  button sits on the yellow fault banner of the card (active list) and in the dialog, for EVERY group -
  also the ones the app found by itself (إيميل غير رئيسي = limitedAccess, ملغي اشتراك = noSubscription /
  canceled). Before, clearing his own mark left such a device in «المعطلة» with no button at all.
- An auto group he removes is kept in `faultDismissed`; Starlink's flags stay as read. A sync that reads
  the flag cleared forgets the dismissal, so a later real one shows again. Removing a fault still brings
  back any D he had dropped when marking it (as before).

## 🏦 Bank notifications kept all the time (Oct 10 2026)

- His report: Sedad's «ENVOI» transfers received were never read; his request: «نجعل استار نيت شي ك
  اشعار ثابت يحدث كل الاشعارات ويقراه يكون دايما فاتح».
- **Sedad money received** (real wording, title `ENVOI`): `وصلكم من <NAME> ( <number> ) مبلغ 500.0 أوقية
  جديدة` → **money in** with the name and number; from his own number tagged `(BANKILY)` etc. → a
  transfer between his apps.
- **Permanent notification** «🏦 STAR NET يقرأ إشعارات البنوك» (`BankWatchService`, low importance)
  while «Notification access» is on: keeps the app alive on HONOR/Huawei-type phones, reconnects the
  notification reader every 5 minutes if the phone dropped it, and re-reads the bank notifications
  still on the screen (also each time «حسابي» opens). A notification seen twice is still one
  suggestion (same id). Turned off only by turning off «Notification access».
- Bankily's folded (grouped) notifications are read fine - each one arrives on its own (checked
  with his screenshots: 10 / 50 / 600 all present).

## 🏦 Bank amounts: MRU (new) → the app's أوقية (old) ×10 (Oct 10 2026)

- **The whole app works in the OLD ouguiya** (MRO, his «أوقية», rate ≈430 per dollar - the code is
  still `MRU`). The bank apps (بنكيلي، سداد «أوقية جديدة»، مصرفي…) write the NEW ouguiya. His rule:
  «100 MRU تساوي 1000 MRO» → every MRU amount read from a bank notification is **×10** before it becomes
  a suggestion (`toAppOuguiya` in bankNotices.ts; such a suggestion carries `appOuguiya: true`).
- What was read before the rule was fixed **once, automatically** (his choice «صحّحها كلها تلقائياً ×10»,
  `bankOuguiya.applyOuguiyaFix`, run when «حسابي» opens): waiting suggestions ×10; each confirmed one's
  record ×10 when exactly one record matches its amount, currency, day and note (a debt repayment: amount
  + day). A record he changed by hand, or two identical candidates, is left as it is and counted in the
  message he sees once. The list of fixes is kept in the bank inbox (`ouguiyaFix`).

## 💸 «تحويل الأموال» - the remittance branch (Oct 10 2026)

- His request: «فرع تحويل اموال يكون في حسابي … بين تطبيقات البنكية واورانج موني ونيتا والكاش ودولار …
  وفيه عمولة او اضافة». His choices: **حوالات للناس** (a person pays him in one place, he sends from
  another, for that person or someone else, and takes a commission); **the rate is typed on each one**
  (the «العملات» rate is offered, locked on the record); **commission chosen each time** (% or a fixed
  amount; paid on top by the customer, or deducted from what is sent); **what isn't paid stays a debt** on
  the customer until he pays it (one or more payments, into الكاش or an account).
- Where: a «💸 تحويل الأموال» card in «حسابي» (under «كل ما تملك») → a sheet with «➕ حوالة جديدة» and the
  list (tap one: details, «تسديد الباقي», delete). Store `starnet_remittances_v1` (backed up, wiped by
  «حذف كل المعاملات»).
- Money: received money is added to its account, sent money leaves its account (derived, like every
  balance); a الكاش leg is a cash entry with `sourceKind: "remittance"` and the transfer's id (removed with
  it). Orange / Nita are typed and shown in فرانك (the rate too); kept in سيفا.
- Profit = what the customer owes − what was sent, both in أوقية at the day's locked rates (the
  commission + any exchange difference); a line «💸 أرباح التحويل» in «يبقى لك» of that month. What is still
  owed shows in «كل ما تملك» → «لك عند الزبائن» as «💸 name». The dashboard's money movements show them as
  «💸 تحويل أموال (حوالة)».
- **The rate the way he quotes it** (his Oct 10 2026 correction, with a real example: 50,000 فرانك in on
  أورانج = 10,000 سيفا, «اشتريتها بـ 3600» → 36,000 أوقية out of بنكيلي): the rate field is «سعر 1,000 سيفا
  بالأوقية» (3600) / «سعر الدولار بالأوقية»; between two non-أوقية currencies «1 X = ? Y». Beside it «أو المبلغ
  المرسَل» - typing the amount sent sets the rate from it. Profit is measured against the «العملات» rate of
  the day (keep the سيفا rate there up to date).

## ⏸️ Moving to Standby (SIS) is not «ملغي» (Oct 10 2026)

- His report (screenshot): Starlink said «Your current service will switch to Standby Mode on 10/24/2026»
  / «Standby Mode Pending», and the card showed «ملغي» - «هو غير ملغي، عليه خدمة SIS». That banner now
  gives the card a neutral chip «⏸️ SIS من 2026/10/24»; «ملغى» only for «scheduled to end» / «تنتهي خدمتك».
  A device already marked «ملغي» by this banner is corrected on its next sync.
- **Receipt + editing** (his Oct 10 2026 request: «الحوالات اريد لها وصل فاتورة وفاتورة بصورة ولعمليات التي
  اضيفة يمكن تعديلها»): in a transfer's detail «🧾 وصل PDF» and «🖼️ وصل صورة» (`remittanceReceipt.ts`, the
  branded layout; number «H-yyyymmdd-XXXX»; amounts in فرانك for أورانج/نيتا; the agreed rate «1,000 سيفا =
  3,600 أوقية»; what reaches the beneficiary, paid, left; **never his profit**), «✎ تعديل» (everything
  recomputed, payments kept; refused below what's already paid, or changing the received currency while
  payments exist), and ✕ on a later payment entered by mistake.


## 📄 كشف حساب of each bank / wallet and الكاش (Oct 10 2026)

- His request: «اجعل لنا كشف حساب كل حساب بنكي وكشف حساب كاش فقط عندما اضغط علي المحفظة تأتيني كشف
  حسابها». Asked together with «حوّل لي شخص 50000 فرانك (10000 سيفا) وكان عندي 52500 سيفا وصارت 88200
  لماذا» - one 50,000 فرانك transfer adds exactly 10,000 سيفا (tested); the extra 35,700 is other records
  on أورانج, which the statement lists so he can find and delete / fix them.
- In «البنوك والمحافظ» tapping an account's name opens its statement; the «كاش» line has «📄 كشف حساب
  الكاش». `lib/placeLedger.ts` (`buildPlaceLedger`, pure) + `placeLedgerData.ts` (reads the stores):
  the place's movements from `moneyMovements.ts` (the same records the balance adds up), from the typed
  opening day on, oldest→newest with the running balance; shown newest first, per currency, with
  received / paid totals and the opening line. Its last balance = the balance shown (`placeBalance`).
  Orange / Nita in فرانك (×5, «= X سيفا» beside the total). Movements before the opening day are only
  counted («not in the balance - the typed balance includes them»). Nothing new is stored.

## 🇩🇿 Algerian dinar in الكاش and «تحويل الأموال» (Oct 10 2026)

- His request: «اضف لي دينار جزائري مع العملات لي تحويل الاموال وكاش». `lib/cashCurrencies.ts`:
  `CASH_CURRENCIES` = أوقية / سيفا / دولار / **دينار جزائري (DZD)** - offered for الكاش in a transfer, the
  cash register's movements and «حسابي»'s amount pickers. Device / customer ledgers keep their three.
- Rate typed like سيفا: «سعر 1,000 دينار بالأوقية» (`rateQuote` block 1,000 - our assumption, a small
  unit like سيفا; change it if he quotes otherwise).
- No dinar rate in «العملات» yet (we never guess one): the transfer locks the dinar's rate from its own
  typed rate (`lockRates`, `rateFromTransfer`), so its profit = the commission alone, and the form says
  «سجّل سعره هناك ليُحسب فرق الصرف». Once he adds DZD in «العملات», new transfers count the exchange gain.

## 🔒 Only the open sheet scrolls (Oct 10 2026)

- His report: «دايم عندما اكون في شاشة واحركها تتحرك شاشة التي اسفلها في الكثير من الاماكن». While any
  sheet / dialog / menu / lock screen is open (`html:has(.party-sheet-backdrop, .dialog-backdrop, …)` in
  globals.css) the page is `overflow: hidden`, and every scroller inside an overlay has
  `overscroll-behavior: contain`, so a swipe never reaches the page underneath. A NEW full-screen overlay
  class must be added to that list.

## 🏦 Sedad notices with invisible direction marks (Oct 10 2026)

- His report (screenshots): Sedad «أرسلتم مبلغ 3600.0 أوقية جديدة لصالح NAME ( NUMBER )» and «وصلكم من NAME
  ( NUMBER ) مبلغ 500.0 أوقية جديدة» never reached «عمليات البنوك». The wording was already understood;
  the phone's text carries invisible bidi marks (U+200E/200F, U+202A-202E, U+2066-2069…) around the numbers,
  so no amount matched and the notice was dropped as «ignore». `parseBankNotice` now removes those marks
  first (every app). And a notice nothing was read from is no longer remembered as seen: while it's still
  in the tray, the rescan on opening «حسابي» reads it again with the newer parser (so his missed ones come back).

## 🏦 Sedad still not read → caught on the phone itself (Oct 10 2026)

- His report after the direction-marks fix: «مازال لا يقرأ رسايل تطبيق sedad».
- Native `BankNotice`: the title is cleaned of the same invisible marks before matching («\u200eENVOI»
  matched nothing). An app whose package we don't know is kept when its text names money
  (`أوقية` / `MRU` / `F CFA` / `FCFA` with a figure) as `other:<package>` - never chat / SMS / mail apps,
  never STAR NET itself. MessagingStyle notices: the words come from `android.messages`.
- Web: an `other:` notice in Sedad's words («أرسلتم مبلغ» / «وصلكم من» / «تلقيتم رصيدا بمبلغ») becomes
  سداد; anything else shows «لم يُفهم» with «📱 <package>» - his screenshot of it tells us the app.
- Once (`forgetUnreadSeen`, flag `seenCleaned`): the seen ids of the last 14 days that no suggestion holds
  are forgotten, so the Sedad notices remembered as seen before the fix (still in the tray) are read again.
  Nothing comes twice: suggested ones are held by their suggestion, transaction IDs stay in `txIds`.

## 🔄 The notification reader stopped after updates (Oct 10 2026)

- His screenshots at 18:13: the tray held Bankily «Montant : 3500 MRU» (2 min old), Bankily «1000 MRU» from
  15:49 and two Sedad «ENVOI», yet «عمليات البنوك»'s newest was 15:21 - nothing at all was read after the
  update he installed then. «Notification access» still showed on: the phone (HONOR-type) just never bound
  the reader again after the app update.
- `KastNotificationListener.forceRebind`: our reader component off → on (DONT_KILL_APP) + `requestRebind`
  = what him switching access off/on does. Runs on `MY_PACKAGE_REPLACED` (every update), and from
  `ensureConnected` when a plain rebind asked 20 s+ earlier didn't bring it back (BankWatchService checks
  every 5 min, «حسابي» on open).
- «حسابي»: when access is on but the reader isn't bound, a red «⚠️ قارئ الإشعارات متوقف» box shows the time
  the last notification reached it (`lastSeenAt`) and «🔄 أعد تشغيل القارئ»; if still down after 3 s, it opens
  «Notification access» and tells him to switch STAR NET off and on. On reconnect the bank notices still in
  the tray are read.

## 🏦 A rep's «دفعة في حسابي الشخصي» through an app goes to that app (Oct 11 2026)

- His report (bot screenshots: 26,000 سيفا by نيتا = 130,000 فرانك, 14,000 سيفا by أورانج = 70,000 فرانك, both approved):
  «لم تُسجَّل في حساباتي شخصيًا». `recordRepMoneyHandover` always used «cash» + a الكاش entry.
- Now `paymentMethod` from the request: the money account of that method (`devicePaymentAccountId` - the account
  with that `method` in its currency, else a cash wallet of that currency) gets it: device payments of the handover
  carry the method (routed, no cash entry), the remainder settlement carries `accountId` (no cash entry). Cash, or
  no matching account → الكاش as before. The approval card says «🏦 يدخل في حساب X في «حسابي»».
- The two already approved stay in الكاش: he moves them with «🔁 تحويل» (الكاش → أورانج / نيتا).

## ⚖️ A customer's net in his own currency (Oct 11 2026)

- His words: «أريد لكل زبون تُحسب له عملته الأساسية… له 60,000 سيفا وعليه 214,000 أوقية… سطر تحتهم بعملته: 60,000 سيفا
  = 216,000 أوقية → 2,000 أوقية متبقي له، وإن كانت عملته سيفا 555.55».
- Client card (clients page): when he has open balances in 2+ currencies, «⚖️ الصافي بعملته (X)» under them, in
  his currency = `Client.defaultCurrency` («💱 عملته»), else the automatic one (`autoCurrencyOf`), else أوقية;
  with each other currency's line «60,000 سيفا ≈ 216,000 أوقية بسعر اليوم». `partyNetIn` (lib/partyNet.ts), today's
  registry rates (العملات). Display only - the balances stay per currency, nothing is converted in the records.
  A currency without a rate → no line. Suppliers: in أوقية.
- **The net decides what he owes everywhere he is told** (Oct 19 2026, his angry report on نافع دبو: «دفع كل شيء
  عليه وحسابه 0 وأنت تُظهر سيفا» - +32,000 سيفا رصيد عليه, 118,400 أوقية له at 1,000 سيفا = 3,700 → the card said
  «متعادل» but its badge said «عليه دين» and the statement image/PDF said «المبلغ المستحق عليك 32,000 سيفا · رصيد لك
  118,400 أوقية» with the franc line). With balances in 2+ currencies (`partyNetIn` not null): the card badge and the
  «عليهم دين» list (`partyStanding`), the statement image/PDF headline (`StatementData.net`: the net in his currency,
  «✓ لا يوجد مبلغ مستحق - الحساب متعادل» + «⚖️ الحساب بعملتك» lines with the rate; the franc line only for a net in
  سيفا), the WhatsApp «تذكير بالدين» and «إرسال كشف الحساب», and the bot's «كشف …» all use the net. The per-currency
  table stays as the detail; records are never converted.
- His follow-up: «60,000 سيفا مقابلها 214,000… سعرها كل 1,000 سيفا 3,600» (the registry gave 3,642 = 435 / 119.44).
  The line shows the rate used («بسعر 1,000 سيفا = 3,642 أوقية ✎ غيّر»); typing 3,600 sets the registry's سيفا rate to
  أوقية-rate × 1,000 ÷ 3,600 (`foreignRateFromQuote`, `setCurrencyRate` - from now on only, records keep their locks).

## 💱 «سعر 1,000 سيفا بالأوقية» in العملات (Oct 16 2026)

- His report (rep page screenshots): «المندوب عليه 14,000 سيفا وهي مقابلها بـ 3.6… أين أجد مكان تعديل السعر بين
  الأوقية والسيفا». The page showed 50,393.05 أوقية: the registry keeps rates per dollar only, and 435 ÷ 120.85 gave
  3.5995, not his 3.6. His choice: «نعم أضف خانة سعر 1000 سيفا بالأوقية».
- العملات → a currency → «تعديل السعر»: a field «سعر 1,000 سيفا بالأوقية» (1,000 for سيفا / دينار, else 1 unit) above
  the dollar one; typing it sets that currency's rate = أوقية rate × block ÷ typed (`foreignRateFromQuote`), the أوقية
  rate kept; the dollar fields are disabled while it's filled. Each row also shows its rate in أوقية
  (`mruQuoteFor`, lib/partyNet.ts). As every rate change: from now on only - records keep their locked rates; the rep
  page's «ما عليه» lines on his customers' renewals follow today's rate, so they move at once.

## 📒 The rep statement: «ما عليه» and «ربحه» are two accounts (Oct 11 2026)

- His words (screenshot of «ملخص الفترة», one balance 506,490 = owed − his share): «أريد أن تظهر ما عليه وحده، وإن
  أضفت له رصيدًا يُزال منه، ولكن الربح يكون وحده لا يُخصم مما كان على المندوب… كل حساب مفترق».
- `repRowSplit` / `repRowAccount` (lib/repAccount.ts): **ما عليه** = renewals on his devices (−), payments on them /
  what he handed over (+), «استلمت منه نقدًا», the له / عليه amounts he adds by hand, cash collected on store sales;
  **ربحه** = his share of each shipment, store commissions, minus «دفعت له نقدًا» (commissionPayout).
  `buildRepPeriodStatement` returns `debt` / `profit` (opening, closing, after each row); the old single balance stays
  as «⚖️ الصافي لو خُصم ربحه (للمعلومة)».
- Screen summary: two boxes «📡 حساب ما عليه» / «📈 حساب ربحه (لم يُخصم مما عليه)» + the net; each statement row shows
  its own account's balance («ما عليه: …» / «ربحه: …»). PDF: the same tiles (no «حصتي») and a «حسابه بعدها» column.
- Not changed (yet): the rep card's «الصافي», the bot's «كشفي» - they still show the combined figure.

## 📄 The rep's statement PDF shows his share only (Oct 11 2026)

- His words (screenshot of the PDF): «لا أريد أن تظهر له حصتي، أريد أن تظهر فقط حصته». `buildRepStatementPdf`
  no longer has the «حصتي» tile (ربح أجهزته / حصته / تجديدات / دُفع عنها / الرصيد stay). The bot and the rep's
  own app already showed «حصتك» only; the operator's own screens keep «حصتي».

## 💱 «سعر المندوب» - a rep's own dollar rate (Oct 10 2026)

- His ask: «أريد أن يكون هناك سعر للمندوب، يعني سعر الدولار مثلاً 430 ولكن أحسبه للمندوب بـ450 أو ما أريد».
  His choices: «حساب ربحه ونصيبه»، «الدولار والسيفا»، «من تاريخ أختاره».
- Rep card → ⚙️ إدارة → «💱 سعر المندوب»: 1 $ = ? أوقية and/or 1 $ = ? سيفا (empty = the real rate) + «يبدأ من»
  (`Representative.usdRates` = `RepRatePlan`). Saving stamps `LedgerEntry.representativeRates` on every shipment of
  his dated that day or later (`stampRepRates`); new shipments get it when recorded (`createLedgerEntry` with
  `representative.ratePlan`). Older shipments keep what they had; «إزالة سعره» removes it from the chosen day.
- Math (lib/repRates.ts): on a shipment sold in أوقية / سيفا his profit counts Starlink's cost × (his rate ÷ the
  sale's locked rate). 30,000 أوقية, 50 $, real 430 → our profit 8,500; his 450 → his profit 7,500, his 50% = 3,750,
  ours = 8,500 − 3,750. A dollar sale or no rate for the sale's currency = unchanged. Expected (D) shares too.
  His statement rows show his view (cost at his rate, his profit); our reports keep the real profit.
- Oct 11 2026, his report: «أضفت سعر له 460… لم يتغير شيء… وأضفت عملية الآن ولم تُحسب بـ460». His rep (الحسين) sells
  in سيفا and only the أوقية rate was set → nothing applied. Now the plan keeps `base` (the real rates when saved; an
  older plan gets today's once) and a rate in one currency is the same markup on the dollar for a sale in the other:
  factor = 460 ÷ 435 on a سيفا sale. `applyRepRatePlans` runs when the reps page loads: every shipment of his from
  «يبدأ من» that misses the plan (recorded before saving, on his phone…) gets it.

## 🅳 «تجديد» never clears a D silently + ↩️ «أرجع D» (Oct 10 2026)

- His report: «زبون أو اثنين كانت عليهم D، بعد أيام راحت عنهم D وصار دين فقط» (screenshots: a 94,000 أوقية
  shipment of Oct 7 whose ALL 17,714 cost showed as paid, while Starlink still asked ALL 17,714 → «فرق 225.14 $
  غير مسجّل»). Cause: «🔄 تجديد» on a device with an open D always meant «paid that D to Starlink today».
- His choices: «يسألني كل مرة» and «نعم، أضفه».
- RenewalConfirmDialog with an open D: no default - «✓ دفعت D لستارلينك الآن» (settles it, no new shipment) or
  «📅 شهر جديد على الزبون» (the old D stays; the new month defaults to D). «دفعت» while the last Starlink read
  still shows money due needs a second tick («نعم دفعت (القراءة قديمة)»). `onConfirmRenewal(..., payOpenD)`.
- Card: `settledButStillDue` (lib/settledStillDue.ts) - D's settled in the last 60 days, BEFORE the last Starlink
  read, whose value today equals the gap Starlink still asks (±max($2, 5%)) → red «⚠️ D سُدّد في … لكن ستارلينك ما
  زال يطلب …» + «↩️ أرجع D» (`unsettleShipmentCost`: pending again, nothing new on the customer). While it shows,
  the «فرق غير مسجّل / الدين» line is hidden (its «دين D عادي» would charge the customer twice).
- Oct 11 2026, his case: he HAD paid the old D (ARS 7,201.88) and Starlink then billed the next month on credit -
  same amount, so the card offered «أرجع D», which would have cancelled his real payment. His question: «هل عندما
  أضغط إرجاع D لن تحسب العملية الأولى؟» - yes, it un-settles it. Now the box asks: «📅 شهر جديد» (opens «🔄 تجديد»
  to record the new month as D), «✓ دفعته» (`starlinkCost.stillDueOk` - never offered again; the «فرق غير مسجّل»
  line comes back for the new bill) or «↩️ لم أدفعه» (un-settle, with a confirm saying exactly that).

## 💵 «كل ما تملك»: cash one line per currency, أورانج / نيتا always in فرانك (Oct 10 2026)

- His words: «كاش سيفا اجعله وحده وكاش العملة وحده. واجعل أورانج ونيتا يظهران بالفرانك أيضاً في الأمام».
  His choices: «سطر لكل عملة» and «دائماً ظاهران بالفرانك».
- `buildWealth`: «💵 كاش» = الكاش in أوقية only (key `cash`); «💵 كاش سيفا» always (key `cash:SIFA`) =
  الكاش's سيفا + every cash wallet (`isCashWallet`, the «كاش سيفا» account), no longer under «البنوك»;
  «كاش دولار», «كاش دينار جزائري»… (key `cash:<code>`) only when there is some. Totals unchanged.
- أورانج / نيتا (`franc`) are always their own line in front, even at 0: the big figure in فرانك, «≈ X أوقية»
  beside it; their detail in فرانك too.
- Each line carries `places`: its sheet shows «📄 كشف حساب …» for الكاش and each account behind it.

## 🔍 Balance matching + 🔔 low-balance alerts (Oct 10 2026)

- His choice from the suggestions list: all four («مطابقة الرصيد»، «شراء عملة»، «تنبيه الرصيد»، «تأكيد سريع
  + قواعد»), with: profit vs his average purchase cost, rules that prepare + one-tap confirm (never record
  silently), alerts = phone notification + red mark.
- 🔍 In every statement sheet (per currency): «مطابقة الرصيد» - he types the real balance; `explainDifference`
  (lib/balanceMatch.ts) lists a waiting bank notification of that amount, a duplicate (same amount / day /
  kind), one movement or two together equal to the difference, an أوقية amount 10× off. Nothing changes until
  «✓ سجّل الفرق تسوية»: an account → `correctBalance` (or its first balance), الكاش → a cash entry «تسوية».
- 🔔 «تنبيه الرصيد» per place + currency (lib/balanceAlerts.ts, `starnet_balance_alerts_v1`, floor kept in the
  place's currency - typed in فرانك for أورانج / نيتا): below it the phone is told once per crossing
  (`notifyPhone`, from «حسابي» and when the home screen loads the devices) and the line shows «⚠️ منخفض».

## 💱 «شراء عملة» + profit against his average purchase cost (Oct 10 2026)

- lib/exchanges.ts (`starnet_exchanges_v1`): «دفعت من» place + amount, «استلمت في» place + amount (أورانج /
  نيتا typed in فرانك), seller, note. Both sides move (flows for apps, cash entries `sourceKind: "exchange"`
  for الكاش; movement kind «شراء عملة (صرف)»); editable / deletable. Rate shown his way.
- His choice «مقابل متوسط شرائي»: `averageCost` = purchases paid in أوقية over the last 30 days, weighted
  (none in 30 days → the latest). A NEW transfer locks that cost as the currency's rate (`lockRates` costs →
  `costBasis` on the record), so its profit = what he received − what the sent currency really cost him.
  Older transfers keep their locked rates. Purchases paid in another currency don't count in the average.

## 🧠 Bank-inbox rules + «⚡ تأكيد الكل الجاهز» (Oct 10 2026)

- His choice «يُجهّز وتؤكد بضغطة»: lib/bankRules.ts (`starnet_bank_rules_v1`). Confirming a notification from
  a number with «🧠 تذكّر» (on by default) keeps number + direction → account + choice (expense / income /
  new debt / supplier / rep / customer device). Never learned: debt repayments, transfers between his apps,
  الكاش deposits, notices without a number. The next waiting ones from that number show «⚡ جاهز: …»; nothing
  is recorded until «⚡ تأكيد الكل الجاهز» (or «⚡ سجّل كما في القاعدة» inside one) - each saved exactly like a
  manual confirm (`saveSuggestionChoice`). A «قد يكون مكررًا» one is never ready. Rules listed and deletable.

## 🔁 Manual transfer button (Oct 10 2026)

- His request: «احتاج زر تحويل بين التطبيقات أو الكاش» - before, a transfer was only created from a bank
  notification. «🔁 تحويل بين حساباتي والكاش» card in «حسابي» (components/TransferSection.tsx): من / إلى (any
  account or الكاش in a currency), amount (فرانك for أورانج / نيتا), date, note → `addAccountTransfer` + its
  الكاش entry (`transferCashEntry`, removed with it). One currency only (`transferCurrencyError`); between two
  currencies → «💱 شراء عملة». The last 15 transfers are listed with delete.

## 📅 «حسابي» periods: اليوم / أمس / a picked day + 💰 balance under every account choice (Oct 10 2026)

- His request (screenshot of the month chips): «اليوم، أمس وتحديد تاريخ». lib/moneyPeriod.ts: chips «اليوم»,
  «أمس», «📅 تاريخ» (one day), then this month and 4 before, on one line scrolling sideways. The top card
  («يبقى لك اليوم / أمس / يوم … / في …») takes every figure over from..to: business «الصافي»
  (`businessNetForPeriod` = netProfit.buildPeriodNet; a month still uses businessNetForMonth), transfers'
  profit (`remittancePeriod`), income / spending (`periodLeft`); the income tab follows the same period.
- «في كل مكان رصيد الحساب ظاهر»: components/PlaceBalances.tsx - «حسابي» provides every place's balance
  (`loadPlaceBalances`) in a context; `BalanceHint` («💰 الرصيد الآن: …», فرانك for أورانج / نيتا, الكاش in its
  chosen currency) sits under PlacePicker (transfer, purchase, transfers to people), SourceSelect (income,
  expense, debts) and the bank-confirm account choices.

## 🧹 Top «المزيد» repeats nothing from the bottom (Oct 10 2026)

- His words: «ايقونات المزيد فيهم أشياء مكررة مثل الإعدادات - أزل أي شيء في الفوق يكون في السفلي، اتركه».
  `topMoreItems` (BottomNav.tsx, lib/moreMenu.ts `withoutBottomDuplicates`) drops a top item whose page is a
  bottom-bar tab or in the bottom «المزيد» (owner: الإعدادات and ستارلينك والبطاقة left the top). A rep whose top
  list ends up empty has no top «المزيد» button. Any new item: put it in one of the two lists only.

## ✕ Removing «📱 أضافه المندوب» (Oct 11 2026)

- His words (screenshot of the «أجهزة أضافها المندوبون» filter): «ازل عن هاذه اضافه الحسين». The chip has a ✕
  (one card) and the «📱 من المندوبين» filter has «✕ إزالة العلامة عن الكل» (every card shown), both confirmed.
  `clearRepAddedPatch` (lib/repAddedMark.ts) drops `addedByRepId` / `addedByRepAt` only - the device keeps its
  rep (`representativeId`), and the day it was added moves to `addedAt` («أضفناها اليوم», duplicate proof).
  A rep's later edits never bring the mark back (repChanges keeps it only when the owner's device has it).

## 💵 Every سيفا in cash goes to «كاش سيفا» (Oct 11 2026)

- His report (bot «أكّد المسؤول استلام 700 سيفا» + the «كاش سيفا» statement without it): «سيفا كاش يزيد
  الحساب فعلا ولاكن لا يظهر في كشف الحساب». The «💵 كاش سيفا» line = الكاش's سيفا + the «كاش سيفا» wallet;
  the 700 went to الكاش, so the line grew but the wallet's statement didn't have it. His choice: «كل سيفا
  نقدًا لكاش سيفا».
- Rule (`cashEntryWalletId`, lib/moneyAccounts.ts): a الكاش entry created from `CASH_WALLET_FROM`
  (2026-10-11T00:00Z, by `createdAt`) by a business record - `device-payment`, `rep-settlement` (a rep's
  handover or his commission), `party-balance` (a customer's / supplier's «إضافة رصيد»), an invoice - in a
  currency that has a cash wallet counts in that wallet, not in الكاش: left out of `cashInHandEntries`,
  added to the wallet by `cashWalletFlows` (in `loadAccountFlows`), and placed there in `buildMovements`.
  The entry itself stays (deleted with its record); only where it counts moves. Only money really in hand
  has a الكاش entry, so a payment «ما زال عند المندوب» never counts.
- Entries he aims at الكاش himself stay there: transfers, purchases, remittances, card moves, his own
  income/expenses/debts, closings / resets, one typed on the الكاش page. Older entries never move (he moves
  them with «🔁 تحويل»). الكاش keeps the أوقية.
- `postRepSettlementToCash` never posts a settlement that has an `accountId` (an edited أورانج/نيتا
  handover used to get a الكاش entry too).

## 🏦 A rep's loan comes out of its app + no دولار in the money bot (Oct 11 2026)

- His report: the rep's «سلفة» 15,000 سيفا (= 75,000 فرانك) sent by أورانج موني was recorded on the rep but
  أورانج didn't go down. `recordRepLoan` now puts the app's account on the advance (`loanAccountId`: the
  bot's app name → its `PaymentMethod` → `devicePaymentAccountId` in the loan's currency), so it is a
  money-out of أورانج / نيتا / بنكيلي… in «حسابي» and its statement. Loans approved from Oct 11 2026 before
  the fix get their account once (`routeBotLoans` / `routeSavedBotLoans`, run on «حسابي» and the
  representatives page, matching the bot's note «سلفة عبر X إلى N (بوت المال)»); older ones are untouched.
- His words: «بوت المال ازل منه دولار لانه لا يتسلف ولا يدفع بدولار». The money bot offers أوقية / سيفا
  (and فرانك for أورانج / نيتا) only: no دولار button in 💵 دفعة or 📒 دفتري, a typed «50 دولار» asks the
  currency again (`explicitMoneyCurrency`, `isPayCurrency` without USD). The loan never had دولار. The
  devices bot's ⚡ activation price still reads دولار.
- His ask «تأكد من ربط كل الفروع»: every money flow and where it lands - a rep's handover (cash → الكاش /
  كاش سيفا, app → that app), his loan (→ out of its app), his commission (cash → الكاش / كاش سيفا),
  customer device payments (their method's app, else الكاش / كاش سيفا), «إضافة رصيد» (the chosen place),
  transfers / purchases / remittances / card moves / personal records (their chosen places).

## 💰 «عندك اليوم» at the top of «حسابي» (Oct 11 2026)

- His words: «اريد ان يظهر لي المبلغ المتواجد عندي اليوم … يجمع المحافظ والكاش … اجعله مع الايقونات الفوق
  في يدك الان». `Wealth.haveMru` = the sum of the «عندك» lines (كاش، كاش سيفا، البنوك، أورانج، نيتا، بينانس،
  KAST) in أوقية, before what he owes; shown as a full-width tile «💰 عندك اليوم» above «في يدك الآن» and
  «كل ما تملك» (`money-two-wide`).

## 🗄 A rep's resets are saved versions (Oct 12 2026)

- His words: «اريد ان يكون استرجاع تصفير الحساب ان يرد فقط ما كان قبل التصفير … كل تصفير تحفظ فقط من تصفير
  الي تصفير سابقها وان لا تختفي ان تبقى هناك كنسخات … وحاول تطبقه على ما مضى» (his «إلغاء التصفير» had brought
  back many old operations at once).
- lib/repResets.ts: `Representative.resetHistory` keeps every earlier reset (oldest first) beside `resetFrom`.
  A new reset (`applyRepReset`) keeps the old one; «↩️ رجوع إلى تصفير X» (`undoRepReset`) goes back to the
  reset before the current one only (no reset only when it was the first) and keeps the undone one saved;
  «🗄 التصفيرات المحفوظة» lists them all with «اجعله الحالي» (`pickRepReset`), plus «كل العمليات من البداية».
- The statement's «🗄 نسخة الحساب» (`repVersions` / `inRepVersion`) shows the current account or any period
  between two resets («2026-10-07 ← 2026-10-11», «قبل 2026-10-07») - replaces the single archive checkbox.
- The past: `seedRepResetHistory` (reps page load) brings back the resets older versions overwrote, from the
  profit fresh start's memory (`profitReset.previousRepResets` + its own point) - as saved points only, never
  forced as the current one.

## 💳 KAST top-ups from بينانس by default + 🏦 the method picks its account (Oct 12 2026)

- His words: «شحن البطاقة دائما يكون من بينانس اجعله افتراضي ويمكن تغيره» - a new KAST top-up's «من أين جاء
  المال؟» starts on «محفظة بينانس» (`defaultCardTopUpAccountId`, by name), else الكاش. Withdrawals and edits
  are unchanged.
- «اجعل عندما اضغط على دفع من بنكيلي يظهر الاختيار بنكيلي» - in «إضافة رصيد» (BalanceForm) tapping a payment
  method sets «من أين تحرّك المال؟» to its account in that currency (`methodAccountId`), «نقدًا» to الكاش;
  he can still change it.

## 🕘 «آخر جهاز» + every home list as a ring (Oct 12 2026)

- His words: «أضف لي أيقونة آخر جهاز، وهي آخر جهاز دخلناه وحدثناه أو عدلنا عليه شيء، أضفنا له رصيدًا أو أزلنا عنه
  رصيدًا - ديره مع الأيقونات الدائرية مثل كل الأجهزة. واجعل المثبت والمعطل وكل تلك الأيقونات دائرية وموازية لأيقونات
  كل الأجهزة ومتصل الآن».
- `lib/recentDevices.ts`: a device's last touch = the newest of its browser opened / card saved / ledger changed
  on this phone (`starnet.recentDevices`, not backed up - a convenience). The ring's number = devices touched
  today; tapping lists the last 30, newest first.
- **Oct 16 2026, his report «آخر جهاز لا تعمل جيدًا، تظهر أجهزة قديمة وأنا لم أفتحها - اجعل آخر جهاز دائمًا هو
  الأول»**: the background / batch syncs (`lastSuccessfulScanAt`) and entries the app or a rep wrote (ledger
  `createdAt`) pushed old devices to the top. Now ONLY his own taps count, all through the log: the card's «فتح»,
  its edit, its own sync button, and every hand edit of operations (home ledger, LedgerEntryEditor, /starlink pay
  D and previous debt, the rep page's share button, `saveClientDevicePayment`; `markLedgerTouched` marks every
  device a save changed). Automatic writes (sync merges, travel-fee batch, rep rate stamping) never mark.
- Under the five status rings, a second grid of rings (`status-rings-more`): 🕘 آخر جهاز, المثبتة (always shown
  now, even at 0), المعطلة, قيد الإصلاح, تحتاج توثيق, تم توثيقها, من المندوبين / بدون زبون (when any). Only
  «🧹 إلغاء كل التثبيتات» stays a chip (inside «المثبتة»).
- «⏰ لم يُجدَّد» (his words «أضف إلى الأزرار لم يتم تجديد، وهي الأجهزة التي لم تُجدَّد منذ بداية اليوم»), second
  in that grid: live, not faulty devices whose renewal day is today (`stoppedTodayNotRenewed` = days 0 - they
  stopped at midnight). A renewal moves the date on, so the device leaves the list by itself; older dates stay
  in «منتهية».

## 🔗 Money places always follow the method + Binance's 0.01 $ on KAST (Oct 12 2026)

- His words: «اجعل دائما الخيارات متناسقة: عندما اضيف سيفا فرانك يجب ان تظهر في الاسفل تلقائيا اورانج او نيتا،
  وكذلك ان وضعت بنكيلي يجب ان تظهر بنكيلي في الاسفل. هذا في كل مكان اضافة العملات». His screenshot: «فرانك» +
  «أورانج موني» (picked by itself) still said «استلمناها نقدًا - تدخل الكاش» - the place followed only a TAP.
  Now `BalanceForm` sets «من أين تحرّك المال؟» from `methodSource` on a tap, on a currency change (the method
  that fits the new currency) and on «له/عليه» for a payment. Other payment forms (device payment, quick
  payment, rep requests) have no separate place field - they route by the method (`devicePaymentAccountId`);
  «حسابي» forms pick the place itself (أورانج/نيتا = فرانك).
- «دائما في كاست عندما اضيف لها رصيد يضاف من بينانس وبالدولار … 50 دولار من بينانس تأتي لكاست 49.99 - دائما تخصم
  0.01 لكل عملية». A top-up from «محفظة بينانس» (`isBinanceAccount`) links the two amounts: typing what left
  بينانس sets the card to −0.01 (`cardFromBinance`), typing the card sets بينانس to +0.01 (`binanceForCard`,
  `KAST_TOPUP_FEE_USD`). Withdrawals and other places are unchanged.

## 📂 A rep's accounts page: سيفا وأورانج · الربح · الأوقية (Oct 12 2026)

- His words: «اريد ان يكون هناك مكان لارباح المندوب مثل حساب ويمكنني تصفير ارباحه وارساله لحسابه او ازالته من
  الذي عليه … وان يكون للمندوب عدة حسابات داخل حسابه: حساب للسيفا واورانج (يودع فيه سيفا واورانج ونتسلف عنده
  سيفا)، وحسابه للربح، وحسابه للعملة». His choices: «3 حسابات منفصلة», all four profit actions, «صفحة كاملة».
- «📂 حساباته» on the rep card opens components/RepAccountsPage.tsx (full screen): tiles «🟠 حساب السيفا وأورانج»,
  «💰 حساب الربح», «🟢 حساب الأوقية» (another currency gets its own when it has records), each with its balance
  (له / عليه) and its own operations + balance after each. lib/repWallets.ts: the money accounts are «ما عليه»
  (repRowSplit's debt side) cut by each record's own currency - never converted; profit in his shown currencies.
  It reads his current account (after his reset).
- Profit actions (new settlement kind `profitTransfer`, `toDebt`): «↪️ إلى حساب السيفا / الأوقية» = out of his
  profit into that account (total unchanged, `repRowDelta` 0); «🧹 تصفير الربح» = written off (profit −X, nothing
  else); «💸 دفعت له من حسابي» = `commissionPayout` from الكاش or an app (`accountId`, no الكاش entry). The amount
  defaults to all his profit in that currency (`repProfitIn`, today's rates). A profitTransfer opens a delete-only
  sheet (the له/عليه form would change its kind). The store's own balances follow it
  (`computeRepCommissionOwedByCurrency` −, `computeRepManualBalanceByCurrency` + when `toDebt`).

## 📂 له / عليه / تصفير on each of a rep's accounts (Oct 12 2026)

- His words: «عندي مشكلة في حسابات المندوب، فهو الآن عليه ديون وأريد أصفّر حساباته - أضف له في كل حساب له أو عليه،
  لا عليه فقط». In «📂 حساباته» each money account (🟠 السيفا وأورانج, 🟢 الأوقية, any other currency) has
  «➕ له» / «➖ عليه» (manualCredit / manualDebit in that account's currency, no money moves, no الكاش entry)
  and «🧹 تصفير الحساب» = the له/عليه of its balance (`repZeroEntry`, note «🧹 تصفير الحساب») - one record,
  deletable from the statement. It is not the rep's dated reset (versions) - that stays as it was.
- The profit account keeps its own actions (↪️ / 💸) and has «➕ له» / «➖ عليه» too.
- His follow-up «حساب الربح لا يمكن تصفيره كالحسابات الأخرى وهذا خطأ» (a rep's profit stood at «عليه 336,025.91
  سيفا» - more profit had been moved into his سيفا account than he had): new settlement kind `profitCredit` = له in
  «ربحه» (profit +X, no money, no الكاش entry; counted by `computeRepCommissionOwedByCurrency`). «🧹 تصفير الربح»
  reads his profit now (`repProfitSigned`) and goes either way (`repProfitZeroEntry`): له → written off
  (profitTransfer), عليه → profitCredit; note «🧹 تصفير الربح». Both open the delete-only sheet on the statement.

## 💵 «تسوية» on a rep's card: «عليه» is always what he owes (Oct 12 2026)

- His words: «المندوب عندما ضغطت على تسوية وأضفت أن عليه 50000 سيفا ظهر في ربحه، لماذا لا تظهر عليه». The form's
  cash box was ticked by default, and «عليه» + «نقدًا» was saved as `commissionPayout` («💸 دفعت له من ربحه»):
  it lowered his profit and took 50,000 out of الكاش instead of adding to what he owes.
- Now «عليه» is always `manualDebit` in its currency's account (`settleFormKind`), no money moves, his profit and
  الكاش untouched; the cash box is shown for «له» only («استلمتها منه نقدًا»). Paying him his profit stays in
  «📂 حساباته ← 💸 دفعت له من حسابي». An old «دفعت له من ربحه» opened for editing stays one.
- The wrong record already saved is fixed by deleting it from his statement (its الكاش entry goes with it) and
  adding «عليه» again.

## 💰 The money bot shows the rep's accounts; his payment says which account (Oct 12 2026)

- His words: «المندوب اريد اذا دفع دفعة ان يسأل ان كان سيدفع عن حسابه الشخصي ام اي حساباته، وان تظهر له في البوت
  كل حساباته ومبالغهم، واي عملية ارسلها تدخل في الحسابات التي عندي وايضا تظهر له كما في السابق».
- `RepPosition.wallets` (repPosition.ts → repWallets): the same three accounts as «📂 حساباته» - one computation
  for the app and the bot. «📊 كشفي» starts with «📂 حساباتك:» (`repWalletsText`, he reads + as «لك», − as «عليك»).
  The snapshot carries `reps[id].wallets` and `wallet:<SIFA|MRU|profit>` for the Java bot.
- 💵 دفعة (amount → currency → who): the who step shows «📂 حساباتك» and asks «في حسابك الشخصي أم عن زبون؟»; the 💼
  button names the account of the payment's currency and its balance («💼 في حسابي: 🟠 السيفا وأورانج · عليك
  44,000 سيفا»; فرانك (أورانج/نيتا) = السيفا وأورانج, أوقية = الأوقية). A payment can only land in its own
  currency's account - never converted, so there is no choice of another currency's account. The summary adds
  «📂 قبل هذه الدفعة», the request in the app reads «💼 دفعة في حسابي الشخصي · 🟠 السيفا وأورانج: …».
- Nothing changed in where the money lands: on approval a personal payment is `recordRepMoneyHandover` (his
  customers' devices first, the rest a cash handover) and an app payment (أورانج / بنكيلي …) goes to that
  account of «حسابي», cash to الكاش. Every confirmation he gets (payment, handover, loan) ends with
  «📂 حساباتك الآن:» (`repWalletsNow`).

## ☁️ Google Drive backup every hour (Oct 12 2026)

- His words: «اجعل النسخة الاحتياطية التي تُرسل إلى Google Drive كل ساعة نسخة». `isDriveUploadDue` = an hour
  after the last successful upload (`DRIVE_UPLOAD_EVERY_MS`); HomeView checks every 5 minutes and when the app
  comes back to the front (after the first run, once the real list is loaded). The upload is web-side, so it
  runs while the app is open / in memory - a closed app uploads on its next open.
- Pruning (`driveFilesToPrune`): the newest 48 copies (two days hour by hour) + the last copy of each of the newest
  30 days. The phone's own daily file backup (autoBackup.ts, 7 kept) is unchanged.

## 💰 «حسابي»: every place in front, in its full currencies + what the reps really owe (Oct 12 2026)

- His words (screenshot: «لك عند المندوبين 0» while his rep owed): «لا يظهر الذي على المندوب، كذلك أريد أن تكون
  التطبيقات البنكية والكاش كل شيء خارج الأمام وواضح ومحسوب بعملاته الكاملة».
- Reps: `WealthInput.reps` = each rep's three accounts added per currency (`repPosition` with `keepCurrency` →
  `repTotalByCurrency`) - the old `repBalancesMru` left out his customers' renewals (his debt), so he showed as owed.
  Each currency goes to its own side: what he owes → «لك عند المندوبين», what I owe him → «عليك للمندوبين».
- Places: every app / wallet is its own line (no more «البنوك والمحافظ (N)» group); «🏦 إدارة البنوك والمحافظ»
  under «عندك» opens the add / correct sheet. Every line shows `WealthLine.byCurrency` in full first (أورانج /
  نيتا in فرانك) and «≈ … أوقية» under it when anything is in another currency; the totals stay in أوقية.

## 💰 «حسابي» as a financial dashboard; the reports' «📊 الملخص» moved into it (Oct 12 2026)

- His request (six parts): summary cards, collapsible sections, comparisons, one search, alerts, a
  professional design - keeping every existing feature, no demo data in the real accounts, no change to how
  records or debts are computed. His answers: comparisons = «الأرباح والدخل والتحصيل» from the records (past
  balances are not kept, so never compared); the reports' dashboard moves entirely into «حسابي» (reports keep
  الصافي / ستارلينك / المتجر / الديون / المصروفات; a saved "dash" tab falls back to «الصافي»); the summary and the
  alerts open, the rest folded and remembered on the phone (`starnet.moneySections`, not backed up).
- Logic: `lib/moneyDashboard.ts` (pure, tested) on top of `buildWealth` - nothing recomputed another way:
  المال المتاح = the «عندك» lines; الالتزامات = «عليك»; المستحقات = «لك»; صافي المركز = المتاح + المستحقات −
  الالتزامات (= «كل ما تملك»). Big figure ≈ أوقية at the registered rates, the real amounts per currency under it.
  A transfer between his places never changes a total; a rep's customers' debt is counted once (inside the rep's
  line - ourDebtLedger).
- The finance dashboard's data now comes from `lib/financeDashboardData.ts` (same figures the reports page used).
  In «حسابي» its alert center renders inside «🔔 التنبيهات» (portal, `alertsHost`), with the money alerts:
  low balance, a negative place balance (= a missing or doubled record → open its statement), an account with no
  opening balance, bank notices waiting, currencies without a rate, promised payments due within 3 days.
- ⚖️ مقارنات سريعة: today vs the same day last month (clamped at month end); this month vs the same days of last
  month, or the whole last month on request - flagged «غير مكتمل» (no ▲/▼) because a running month vs a finished
  one is misleading; no comparison before the first record, «ناقص» when records start inside the earlier period.
- 🔎 one search over wallets, currencies, customers / suppliers / reps (balance lines first), personal income /
  expenses, the business's own الكاش entries, transfers, currency purchases and remittances, by name / note /
  number / amount (Arabic spellings folded); each hit opens its record (line sheet, place statement, section, tab).

## 📒 A rep's named accounts, like his old ledger app (Oct 12 2026 - council + his decisions)

- His words: «الحسابات التي أضفتها للمندوب جيدة ولكن ليست هي التي نعمل عليها. أنا والمندوب كنا نعمل على تطبيق
  مدونة حسابات وكل حساب وحده… حساب العملة وحده وهو الذي أسجل عليه من الأجهزة… أريد أن يمكنني إضافة رصيد لأي حساب له،
  والأجهزة تحسب تلقائيًا في حسابه الطبيعي الذي يأخذ منه ربح، وتلك الحسابات الأخرى لا علاقة لها بربح، هي فقط حسابات
  أمانة أو وديعة أو أنا أتدين من عند المندوب… وفي بوت المال تظهر له كل حساباته… والحساب الطبيعي دائمًا الاقتراح الأول».
  His old app showed per rep free-named accounts («<rep> الأجهزة», «شحن الأجهزة», «شهر 10», «أرباح <rep>»,
  «<rep> اورانج», «تنزيل دبو»…) and one total.
- Council report (artifact «دفتر حسابات المندوب»): build named accounts on top of the records, the normal account
  stays the only one tied to devices + profit, start with the rep only, bot in a second step.
- His decisions: build the first step now; trust / loan accounts count in «حسابي» «داخل له/عليه كالباقي» (not apart);
  «شهر 10» / «شحن الأجهزة» = free accounts like the others (not a monthly filter); in the bot the rep picks the account
  (normal first) and the owner sees it in the approval and can change it (next step).
- Built (step 1): lib/repLedgers.ts - its OWN store `starnet_rep_ledgers_v1` {ledgers, entries} (not settlements, so
  profit / normal accounts / paying his customers' devices / the bot / the rep copy can never read it). A ledger =
  {repId, name (unique per rep), kind trust | loan | free, its currencies (see «💱 … several currencies»)}; entries له (+) / عليه (−), «رصيد
  افتتاحي» (`opening`), all deletable; balance derived. «📂 حساباته» → «➕ حساب», each account: له / عليه / 🧹 تصفير /
  ✏️ الاسم / 🗑️ حذف (code). «حسابي» adds `repLedgerTotals` to the rep's له/عليه per currency.
- Step 2 (built, his «ابدأ الخطوة الثانية»): the money bot's 💵 دفعة who step starts with «💼 في حسابي» (his normal
  account - first, his rule) then «📒 في حسابي: <name> · <balance>» for each named account in the payment's currency
  (فرانك = سيفا), then his customers. Snapshot: `reps[id].ledgers` = "id\tlabel\tcurrency\tbalance" per line; the
  📂 حساباتك block, «📊 كشفي» and every confirmation list the named accounts too. Target "L:<id>"
  (`isPersonalTarget`, `namedTarget`); the request carries `ledgerId` / `ledgerName` (personal = false) and becomes a
  «handover» request. The approval card asks «في أي حساب من حساباته؟» (his choice preselected, changeable; only
  accounts of the chosen currency). A named account: `recordRepLedgerDeposit` = a له entry with `placeId` = the
  method's app in «حسابي» (devicePaymentAccountId) or الكاش (a linked cash entry, sourceKind "rep-ledger", removed with
  the entry; its سيفا goes to «كاش سيفا» like a rep's handover), `botId` counted once. Never his profit, his normal
  account or his customers' devices. App deposits count in the app's balance (`repLedgerFlows` in loadAccountFlows)
  and statement (moneyMovements `repLedgers`).
- **🟠 أورانج account in فرنك (Oct 19 2026, his choice «نعم، هو فرنك»):** a named account can show
  its سيفا as **«فرنك FCFA 🟠»** (`RepLedger.franc`): shown and typed in فرنك, stored in سيفا ÷5 like
  every أورانج amount, so «حسابي» still adds it in سيفا. A new account named أورانج/ORANJ/نيتا starts
  in فرنك; an existing one asks once on opening «هل المبالغ التي كتبتها فيه بالفرنك؟» (نعم → the typed
  amounts ÷5, e.g. his 6,652 → 1,330.4 سيفا shown as 6,652 فرنك; لا → shown only; اتركه بالسيفا).
  «💱 العملات» toggles it later (display only). Bot deposits are real سيفا and never converted.
- **🛂 «توثيق الأجهزة» account (Oct 19 2026, his choice «يمتلئ تلقائيًا»):** kind `travel`, one per rep;
  his existing account named «توثيق الأجهزه» became it (any account named توثيق, `normalizeRepLedgerBook`).
  Every «💰 سعر التوثيق» on that rep's verified devices is a «عليه» line there named by the device
  (`lib/repTravelLedger.ts`), **instead of** the debt in his normal account: the device-ledger debt
  is moved in (also old ones), the line follows the price (changed / removed with it, no 🗑 on it).
  A debt a payment was already allocated to stays where it was paid. His travel percent/share is
  unchanged. Known effects: the rep's own app no longer shows these debts (named accounts aren't in
  his copy); deleting the account deletes its lines (the prices stay - «سجّل الدين عليهم» re-posts).

## 💱 A rep's named account in several currencies (Oct 12 2026)

- His words: «هذه الحسابات اجعل يمكن أن أضيف لهم عملة، مثلًا هذا اورانج يجب أن يكون فيه سيفا و(أوقية)، وذاك MRO يعمل
  فقط بالعملة». His choices: «أنت تختار عملات كل حساب» (not every account taking every currency); اورانج = سيفا +
  أوقية; a currency may be removed from an account only when it has no entries (his MRO account was made in سيفا by
  mistake, empty: add أوقية then remove سيفا).
- Built: a ledger has `currencies: string[]` (≥ 1, his order) instead of one `currencyCode`; every entry carries its
  `currencyCode` (one of them). Old saved accounts keep their one currency (`normalizeRepLedgerBook` on load). Balance,
  statement «الرصيد بعدها», totals in «حسابي», app flows and الكاش entries are per the ENTRY's currency - never added or
  converted. The new-account form has currency chips (one or more) and the opening balance picks one; the account has
  «💱 العملات» (add one; ✕ إزالة only with no entries and never the last) and a currency choice beside the amount and
  in «🧹 تصفير» (zeroes that currency). Tile/header: «له 5,000 سيفا · عليه 20,000 أوقية» when the sides differ.
- Bot: one `ledgers` line per account AND currency (same id), so 💵 دفعة offers the account under each of its
  currencies; `namedTarget(repId, target, currency, s)` shows the balance in the payment's currency; approval lists
  accounts that HAVE the chosen currency.

- Same day: «الحساب الذي مكتوب عليه سيفا اورانج عدّله ليكون اسم الحساب شخصي» - the rep's normal سيفا account
  (repWallets id "SIFA") is now «🟠 حساب شخصي» (bot: «🟠 شخصي», button «💼 في حسابي: 🟠 شخصي»); name only, same
  records. Profit / أوقية keep their names.

## 🤝 A previous debt paid on a rep's customer's device carries his share (Oct 14 2026)

- His report: a rep's customer's device had a previous Starlink debt of 94.64 $; they agreed to charge 13,500 سيفا
  (both shares of profit inside). After paying it (/starlink «سدّد» the previous debt) the 13,500 showed in the rep's
  statement as «📡 تجديد عليه» but not in «📈 أرباح أجهزته جهازًا جهازًا» and with no «حصته / حصتي» on that day.
- Cause: the paid shipment took the rep only from the DEVICE (`representativeId`); when the device belongs to the rep
  through its customer only (`repSegments`), the entry had no rep → no commission row (it still counts as his debt
  through `repOperations`). Fix: `shipmentRepId(device, client)` = the device's rep, else the customer's current
  rep - used by the previous-debt payment (/starlink `payPrevious`), the home one-tap renewal and the device ledger's
  `representative`. Repair for what's already recorded: the operation's sheet on the rep's statement offers «🤝 احسب
  حصته من ربح هذه الشحنة (N%)» when a Starlink shipment has no rep (`setShipmentRepShare`, his current percent).

## 💳 «D» opens the card page's payment form + 🔔 notices of every edit (Oct 14 2026)

- His words: «اجعل عندما أضغط على D تظهر نفس هذه التي أدفعها عبر مكان البطاقة، تظهر سعر ما خرج من البطاقة… وإن لم
  تكن الميزة مفعّلة فعّلها: عندما أضيف ما خرج من البطاقة أن يحسب كأنه سعر جديد مقابل العملة… وأن يظهر لي إشعاره
  في الإشعارات… وأيضًا أي تعديل تم على الأجهزة أو الزبائن أو حذف لمعاملة أن يأتي إشعارها في الإشعارات».
- The card's red «D» now opens `/starlink?pay=<entryId>` (its oldest open D, `oldestOpenDebt`): the card page's own
  «تسديد D لستارلينك» form (amount in the cost's currency, «ما خرج فعلاً (دولار)», «السعر الحقيقي», card balance
  after); paid or closed → back to where he was (`history.back`). Supersedes Oct 12's LedgerDialog `openSettlement`
  (removed). The rate rule was already on: a changed «ما خرج» locks the real rate and sets the currency's current
  rate (`recordRealRate`); untouched amounts teach nothing (an old D never pulls today's rate back).
- Fixed: paying a previous debt used to set the CHARGE currency's rate from charge ÷ paid (13,500 سيفا for 94.64 $ →
  «1$ = 142.6 سيفا») - a price with profit in it, not a rate. Removed. (His سيفا rate may have moved on Oct 14 - check
  «العملات».)
- 🔔 Notices (`lib/changeLog.ts` pure + `changeLogStore.ts`, hooked into `saveDemoAccounts` / `commitDemoAccounts`,
  `saveClientStore` / `commitClientStore`, `saveLedgerStore`, `saveCurrencyStore`; the stored value before vs after
  each save → `addLocalEvent`): 💱 a currency's rate changed (`1$ = old ← new`); ✏️ a device edited (name, customer,
  rep, renewal date, monthly price, email, phone, KIT, notes, card - never Starlink-read fields), 🗑 trashed / gone,
  📦 archived; ✏️ a customer edited (name, phone, credit limit, rep, currency) / 🗑 deleted; 🗑 an operation deleted,
  ✏️ an operation's amount / currency / date / kind edited. Additions and a D being paid are no notice. More than 8 in
  one save (restore, merge…) = one summary notice. In the 🔔 list only (not the phone bar).

## 💳 Tap «D» to pay Starlink (Oct 12 2026)

- His words: «اجعل عندما أضغط على D تظهر لي مكان تسديد الفاتورة». The card's red «D» is a button: it opens the
  device's ledger with `openSettlement` = straight to «تسوية تكلفة Starlink» of its OLDEST unpaid shipment
  (`openDebtEntries`); settling or closing it closes the ledger too. The orange «D» (a previous owner's debt) opens
  /starlink (where previous debts are paid). No open D entry behind a red D → /starlink as well.

## 🔍 Home search (Oct 18 2026, «اجعل البحث احترافي»)

- 🕘 Every search is kept (`starnet.searchHistory`, phone-only, last 15): it counts after a 1.5 s pause or Enter;
  shown under the empty bar when tapped - tap to search again, ✕ / «مسح الكل» to drop. Typing letter by letter
  leaves one entry («سال» → «سالم»).
- ✉️ A pasted line holding an email («salehstarlink@outlook.com يحتاج كذا») keeps the email alone in the bar.
- Any part of the name, words in any order («سالم أحمد» → «أحمد ولد سالم»); Arabic diacritics/digits folded.
- 🔤 Typos only as a fallback when nothing matches exactly, marked with a note: 1 typo up to 6 letters, 2 from 7,
  none under 4; the first letter must be right; numbers (KIT, phone) are never guessed.
- 👤 A customer tapped in the home search opens his options (`ClientSearchSheet`, his Oct 18 2026 ask): 📋 his
  devices · ⛔ only the expired ones (the home list narrowed to him, «✕ كل الأجهزة» to leave) · 🔄 update them one
  by one in their browsers · 🌙 in the background · 🗂️ his file (the old tap). Faulty devices and limited
  emails are left out of the updates, as everywhere.

## 🟩 Sync run line (Oct 18 2026, «بدل هذه الإشعارات اجعله خطًا أخضر…»)

- A run (visible chain or 🌙 background) no longer shows one bubble per device: a see-through green line at
  the middle of the right edge fills as its devices finish, the device being read beside it (lib/syncRun.ts,
  components/SyncRunLine.tsx, `starnet.syncRun` phone-only). It stays until the run is over (full line, ❌ count
  if any), then hides after 3 minutes or with «إخفاء الخط». A background run's outcomes are fetched every 8 s
  while the app is open; one gone quiet 10 minutes (stopped from its notification) counts as over.
- Tapped: ❌ failed (with the problem in plain words) · ⏳ not finished · ⚠️ no data · ✅ done (fields changed);
  each device → «📍 إظهار الجهاز» / «🔄 إعادة»; «🔁 إعادة غير المكتملة» retries the run's same way.
- A save failure still shows its bubble; single-card syncs keep their bubble too.

## 📐 Card fixed lines (Oct 18 2026, «كل شيء مكانه ثابت لا يتحرك»)

- His order, each line one height and never wrapping: 1 the name + the email under it (tap = copy) · 2 the
  service bubbles (SIS ← STOP), D, ✓, P and the status badge · 3 «Starlink:» bill (its own currency first, ≈ USD
  after) + «فرق X $ · الدين» chip · 4 dish · Wi-Fi · country (the words «الطبق:/واي فاي:» drop under 400px).
  Rare extras (أضافه المندوب، مكرّر، بانتظار المسؤول) get their own line under 2.
- Buttons: WhatsApp · فتح الحساب · دفعة · 🔄 «تحديث» · ⋯ - «تجديد» moved into ⋯. One SVG icon set, same
  size, each its own color. «تحديث» first read in the background; he reported (Oct 18 2026) «التحديث في الخلفية
  غير جيد ولا يحدث نفس التحديث الطبيعي» - nothing changes, slow/stuck, dish and Wi-Fi gray - and chose the
  normal sync for the card (the device's browser opens, syncs by itself, closes).
- 🧭 To fix the background read on real data (the walk in SyncRunner is the same as the device browser's; the
  hidden overlay window is the suspect), every background device now records what each page gave
  (`SyncTrace.java` → `AutoSyncResults.trace` → the sync line's details «🧭 ما قُرئ»: ✓ complete · ⚪ partial ·
  ✗ nothing, with the seconds). Ask him for that line of 2-3 devices before changing the background walk.

## 📊 The money bot's «كشفي», 🔎 بحث and 🔔 new operations (Oct 19 2026 - his choices)

- His ask: «عندما يضغط كشفي تظهر له حساباته في مربعات… وعندما يضغط على أحدها يظهر له كشف حسابه… والمتبقي
  له بعد خصم كل شيء أو بعد خصم ربحه فقط، ولا تظهر له تلك الأجهزة». His picks: **summary + a button
  per account** (the squares of «📂 حساباته»: شخصي، الربح، الأوقية, then the named accounts - an empty
  other currency left out), **both** «⚖️ الباقي بعد خصم ربحك فقط» (money accounts + profit) and «⚖️ الباقي
  بعد خصم كل شيء» (+ named accounts, stored سيفا), each currency alone; **no device list** in كشفي.
- A button → that account's operations, 10 per page (⬅️ أقدم / أحدث ➡️, up to 10 pages), «📄 كشف PDF»
  (the service queues `repStatementPdf`; the app makes it and sends it in the money bot when open) and
  «↩️ كل الحسابات». Pages are prepared in the snapshot as `ks:<key>` (+`#kb`); the service shows them
  (`TelegramReplies.preparedPage`). Logic `lib/repBotStatement.ts`, wording `lib/repRowText.ts`.
- **«💰 ديون زبائني» and «📒 دفتري (له/عليه)» removed** from the money bot's keyboard and help (his ask
  «ازل ديون زبائني… ازل دفتري»); typing their words still works.
- **🔎 بحث = his money operations** («اجعله يمكن البحث عن عملية مالية معينة مثل دين أو دفع»): a typed
  amount (5000 / 5,000 / ٥٠٠٠), date (17/10) or word (دفعة، دين، سلفة، توثيق، an account's name) searches
  every operation of every account (`ops`, keys folded like the Java `normalize`, every word must
  match, 20 shown); buttons «➕ ما لك» / «➖ ما عليك» / «📋 آخر العمليات» (15 each). Any free text in the
  money bot is this search (the payment / loan / book flows take their text first).
- **🔔 Every new operation** in his accounts is sent to him once in the money bot (his extra pick):
  found by comparing operation ids at each snapshot refresh (`starnet.repBotSeenOps`, phone-only);
  the first time only remembers; up to 5 shown, then «… و N أخرى».
- Only when the money bot is connected; without it the devices bot keeps the old text statement.

## 📌 The reps' bots keep their bottom buttons (Oct 19 2026, «اجعل الأيقونات ثابتة»)

- His screenshot (money bot, «💵 دفعة جديدة - اكتب المبلغ»): the question was sent as a Telegram «force reply», which
  hides the buttons kept at the bottom of the chat, and nothing brought them back. Every flow already knows what it
  waits for (its pending stage), so `TelegramReplyService.send` swaps any force-reply markup for that bot's own kept
  buttons (devices bot `repKeyboard`, money bot `moneyKeyboard`; `TelegramReplies.keepKeyboard`, JUnit). The alerts
  bot keeps no buttons. «❌ أُلغيت الدفعة» only ever comes from the «❌ إلغاء» button (`payx`).
- His follow-up the same day «أيقونات بوت المال غير ثابتة أبدًا، مرات لا أجدها»: once hidden, nothing brought them back
  (most replies carry inline buttons or none). Now every plain reply (no markup) of the devices / money bot to a
  linked rep carries that bot's kept buttons again (`keepKeyboard(null, kb)` → kb); inline-button replies leave the
  bottom ones as they are. The app's own sends already default to the bot's buttons (`sendRepText` → defaultKeyboard).
- Then «لا توجد أي أيقونات» on a «كشفي» page: a reply with its own (inline) buttons can't carry the bottom ones, so
  buttons hidden earlier never came back there. Once per bot and chat (`TelegramStore.takeKeyboardRestore`), a short
  «📌 أزرارك أسفل المحادثة 👇» with the bot's buttons goes before such a reply; a plain reply that carried them marks
  it done. (His install of the previous build had failed - the bot answers from HIS phone, so it must be updated.)
- 💰 **The money bot is money only** (Oct 19 2026, «أي شيء لا يخص المال أزله من البوت»): his choice «طلب ⚡ تفعيل فقط» -
  the «تفعيل» command answers «⚡ طلب التفعيل في بوت الأجهزة: @…» and the device money card lost its ⚡ button; an
  approved activation's amount + the month's total still arrive in the money bot. Keyboard unchanged (no preference).
- 💼 **The money bot asks only for his accounts** (Oct 19 2026: «أزل عني زبائنه، فأنا لدي فقط كشوف حساباته، وزبائنه
  يدفعهم عنده أو يتركهم»; his choices «كل المناديب» + «عملياته المالية فقط»): «💵 دفعة» → whose = 💼 his personal
  account or one of his 📒 named accounts, never a customer or a device (no customer pages, no 🔎 by customer /
  device; a typed name shows the same choice); «✏️ غيّر الحساب». «🔎 بحث» and any typed word search his money
  operations only (no customer list). Old buttons of messages already sent still answer.

## 📡 The rep statement PDF = what he owes only; profit is its own PDF (Oct 19 2026)

- His words (on الحسين's PDF with 7 cards and mixed rows): «لا أريد للمندوب هذا الكشف، أريد أن يكون لكل عمليات الأرباح
  والأرباح المنتظرة كشفها وحده، وكشف الحساب يضيف فقط الذي على المندوب من عمليات ستارلينك… الفوق فيه كثير من البطاقات،
  أضف فقط بطاقة المبلغ المتبقي عليه»; also «أين العملية الأخيرة لم أرها».
- «🖨️ تصدير الكشف PDF» / «📤 أرسل له الكشف» (`buildRepStatementPdf`): ONE card «📡 المبلغ المتبقي عليه» (debt.closing)
  and only the «ما عليه» rows (`repRowAccount === "debt"`), **newest first** (the last operation on top), column
  «ما عليه بعدها». New «📈 كشف الأرباح PDF» / «📤 أرسل له كشف الأرباح» (`buildRepProfitPdf`): حصته المؤكدة · المتوقعة
  (D) · دفعت له من ربحه · ربحه الآن, the confirmed / expected profit tables, and the «ربحه» rows, newest first.
- A bot payment shows in the statement only once approved in «طلبات المندوب» (then `recordRepMoneyHandover`).

## 📄 The customer's statement, his own design (Oct 19 2026)

- He sent a mockup + spec (مولاي زويرا): smaller type (title 13-14, numbers 14, details / date 11-12); kind + device /
  email on top, the email on its own line with a copy button; «19 أكتوبر 2026» on one line, the time smaller; three
  equal fixed columns الرصيد قبل · المضاف للدين (red, +) / المسدَّد (green, payments) / المخصوم (adjust) · الرصيد بعد (the
  clearest number, red when owed, green when not), the others gray; the currency once per movement; «الربح: X» tiny
  and muted under a shipment («الربح غير محسوب» while its cost isn't settled), hideable («🙈 إخفاء الربح»,
  `starnet.statementShowProfit`); filters الكل / الشحن / التسديد / التعديلات + 🔍 by email or device; PDF and image in
  one «⬇️ تصدير» sheet; the summary says «المتبقي عليه» and «رصيد يدوي» is «تسوية رصيد» (tap = its movements).
- Logic `lib/partyMovements.ts` (movementView, filterMovements, arabicDate); rows now carry `accountId`.

## 🏷️ The clients page by category, his own design (Oct 19 2026)

- Top: «الزبائن والموردون» + ⋮ (holds «📥 استيراد زبائن»), then a big «＋ إضافة زبون» (with «💵 دفعة من زبون» beside
  it), the search with ☰ «تصفية», the category row «الكل | 📡 ستارلينك | 👤 عام | his own | ＋ تصنيف» with counts,
  the filters (زبائني / الكل / زبائن المندوبين / each rep · الحالة: مدينون لنا / لهم رصيد / حساب متوازن), then
  «إجمالي ما لنا في الاختيار المحدد» - it follows the category and the filters - then the cards.
- 📡 ستارلينك = has devices (or was added inside «ستارلينك» before his first device); 👤 عام = no device, or store
  sales, or tagged «عام». **One account per customer** in any number of categories - categories never split his
  debts. His own categories (name + one of 8 colors) are business data `starnet_client_categories_v1` (backed
  up); deleting one only removes the tag. Logic `lib/clientCategories.ts`; tags on `Client.categories`.
- Add form: name, phone, 🏷️ categories, 🤝 rep (optional). Inside «ستارلينك» the category is ticked and
  «📡 حفظ وإضافة جهاز» opens the add-device form for him.
- His follow-up (same day): the filters are **hidden on opening**, «☰ تصفية» shows/hides them and carries a
  count when a filter differs from the default (زبائني · الكل), with «↺ مسح التصفية». «＋ إضافة زبون» opens its own
  bottom sheet (not inline between the summary and the cards): الاسم، الهاتف، two big «📡 ستارلينك / 👤 عام» buttons
  (the open category ticked, «الكل» ticks none) + his own categories, the rep, then «⚙️ خيارات أخرى» (سقف الدين،
  العملة) folded; «📡 حفظ وإضافة جهاز» shows whenever ستارلينك is ticked.

## ⏳ A charge before its invoice comes down (Oct 19 2026)

- His problem: «عندما أدفع عن الجهاز دينًا وأريد أن أشحنه شحنة جديدة أو أفعّل له ROM… لا تنزل الفاتورة في نفس
  الوقت، فأضطر إلى تثبيته إلى أن تنزل ثم أضيف المبلغ». His choices: «تسجيل فوري + تأكيد تلقائي»; he always knows
  **the customer's price only** (Starlink's cost comes from the invoice); the check = «إعادة فحص الجهاز تلقائيًا»;
  the invoice goes into D **by itself with a notice**; it starts from **both** the charge form and the browser's 📌.
- Charge form (LedgerDialog, «عليه»): «⏳ الفاتورة لم تنزل بعد» (highlighted when Starlink's bill reads 0) hides
  the cost fields; the charge is saved with an empty D `starlinkCost.awaitingBill = { since }` (status pending,
  amount empty - so it is not an open D in any sum, and its profit is «غير محسوب» until filled).
- Device browser's 📌 tab = «⏳ شحن بانتظار الفاتورة»: the customer's price + أوقية / سيفا / دولار (the last one
  remembered) → «⏳ سجّل الشحن» (staged like a read, `pinRequest.charge`; the app records it with today's rate
  and the device's rep terms, id `browser-charge-<syncId>` so a re-drain never doubles it); «📌 ثبّت فقط» keeps the
  old pin. No rate for the currency → the old pin + a message.
- The device is synced in the 🌙 background after the charge (times below) (`ScheduledSyncWorker` KIND_BILL,
  `lib/billChecks.ts`, phone-only `starnet.billChecks2`); any read after the charge whose bill exceeds the D's
  already open fills the oldest waiting D (bill currency, today's rate locked) → toast + 🔔 «⏳ نزلت فاتورة X: …
  ← سُجّلت D»; its remaining checks are dropped. A bill currency without a rate stays waiting with a message.
- **His Oct 20 2026 follow-up** (the invoice really hadn't come, but each check said «✅ تمت»): a check's
  notification / bot message says **only the result** (`BillCheckText`): «⏳ «X»: الفاتورة لم تنزل بعد - الفحص
  التالي بعد ساعة», «⏳ نزلت فاتورة «X»: 70.50 - افتح STAR NET لتُسجَّل D» (its remaining checks dropped at once), or
  «لم يُفحص (…)»; after the last one «انتهت الفحوص؛ يُملأ D في أي مزامنة عادية». **Checks at 30 min, 1 h, 2 h, 6 h
  and 12 h** after the charge (his own schedule, «فقط»; was 15 min / 1 h / 3 h).
- The card shows «⏳D» (dashed blue) while waiting; still empty after 24 h → a «⏳ … فاتورة الشحن لم تنزل» task in
  «خطة اليوم». Logic `lib/awaitingBill.ts`.

## ✎ Editing operations from a customer's statement (Oct 20 2026)

- His ask «أضف إمكانية تعديل العمليات» (screenshot: three «فاتورة بيع (المتجر)» rows that couldn't be edited).
  His choices: everything on a sale invoice - **الكمية والسعر والخصم · المدفوع · التاريخ والملاحظة · حذف الفاتورة**;
  opened from **a «✎ تعديل» button on every movement** (adjustment → its edit sheet + «🗑 حذف العملية»; device
  operation → the device's operation dialog; invoice / return → `InvoiceEditSheet`).
- `lib/invoiceEdit.ts`: an edit rebuilds the invoice through `createInvoice` with the same id and creation time
  (its stock movements re-made, stock can't go negative), the cash it brought follows its paid amount
  (`syncInvoiceCash`); delete removes the invoice, its stock movements and its cash. An invoice with a return
  filed against it is locked («عليها مرتجع - احذف المرتجع أولًا»); a return can only be deleted. Wired on the
  clients page (the store page's own lists are unchanged).
- His addition: **a D shipment shows its expected profit** in the statement - «الربح المتوقع (D): ≈ X» at the sale's
  locked rate (`computeExpectedShipmentProfit`); an awaiting-invoice D stays «الربح غير محسوب».

## 💳 The card's code: fresh and fast (Oct 20 2026)

- His report (Payment Method → «Enter the code we sent to your email»): «لا يجلب الكود إلا بعد كثير من الوقت ودائمًا
  يجلب كودات قديمة أقدم من الوقت المطلوب». Causes found: (1) the code was accepted from the moment the card run
  started, so an earlier attempt's code (or the one before «Resend») counted; (2) Gmail re-posts an old mail's
  notification with a fresh post time; (3) Gmail's search (`q=`) lags a minute or more behind a new mail.
- Now: only a code mailed at most 90 s before the code screen showed (`CardAddFlow.codeSince`); a code already
  typed in this run is never typed again; the code screen still there 15 s after a code → it waits for a newer
  one (refused / «Resend»); the notification's own mail time (`when`) decides its age; the card Gmail is read
  from its plain newest-messages list (spam included, no search lag), every 2.5 s, reading only new mail.

## 📱 Weak phone / weak internet: no jump to «ستارلينك والبطاقة», no sample devices, no white screen (Oct 20 2026)

- His report: «عندما يضعف الإنترنت يأتي على هذا الشكل (5 أجهزة، لم تحفظ نسخة احتياطية)، ومرات تظهر لافتة بيضاء،
  وعندما أزيل دينًا أو أبحث عن جهاز يخرجني إلى مكان البطاقات».
- Cause 1: a notification's launch intent carries its page (`EXTRA_ROUTE`); Android rebuilds a killed app from the
  intent it was opened with, so a KAST / D notice tapped earlier reopened «/starlink» in the middle of his work.
  Now every notification intent has its own id (`RouteOnce`): its page opens once, never on a rebuild or from the
  recents list; a tap while the app runs always opens it (`starnet_route_once`, last 40 ids).
- Cause 2: the home screen started with the 5 sample devices until his own loaded - now it starts empty with
  «جارِ تحميل البيانات…». The WebView's ground is dark (`backgroundColor` in capacitor.config) instead of white.
- A banner that just appeared (⚠️ «توقفت وعليها D», 🆕 update) ignores taps for 1.2 s - a tap meant for what was
  under the finger before it pushed the screen down.

## 🔑 Passkeys in a device's browser - experimental (Oct 21 2026)

- His ask «اجعل المتصفحات يدعمون مفاتيح المرور مثل المتصفحات الأخرى» (for protection, not because Starlink demands it).
  He insisted after I explained the limit; built as an experiment: the visible device browser turns on WebView's
  WebAuthn «browser» mode (`WEB_AUTHENTICATION_SUPPORT_FOR_BROWSER`, Android 14+, permission
  `CREDENTIAL_MANAGER_SET_ORIGIN`; «app» mode below 14), never during an automatic sync. androidx.webkit pinned
  to 1.12.1 in the plugin. It works only if the phone's password manager trusts STAR NET as a browser - Google
  Password Manager keeps its own fixed list of browsers (likely refuses); some managers (Bitwarden, KeePassDX…)
  let the user trust an app. The password always stays - the app signs in with it.
- **Turned off Oct 30 2026** (his screenshot «أظن أن passkey لا يعمل»: Starlink stuck on «Signing in with passkey…»
  in a device's browser, as feared - Google's manager doesn't answer this app). `enablePasskeys` and the
  `CREDENTIAL_MANAGER_SET_ORIGIN` permission are gone, so Starlink goes to the password as before; and
  `LoginAutofill` taps «Continue with Password» (never «Forgot password») when a page about a passkey lingers ~2 s
  with no password field, at most twice, only when a password is saved. Passkeys stay in his Google account.
- Replies to him: **Arabic only, never any other language** (his Oct 21 2026 rule, after two English answers).

## 🌍 Devices outside their home country, day by day (Oct 21 2026)

- His screenshot (a Subscription page): «Your Starlink is outside its home country. Service will be restricted if
  it remains there after your plan's travel allowance is used. Days remaining: 9. Travel allowance: 30.» His fix is
  to switch the device to **global roaming** in time. His ask: a filter like the travel-registration one, with the
  days one after another, each day listing the devices that stop then.
- Read by the sync (`extractOutsideHomeDays`, English for sure; French / Spanish / Arabic wordings guessed until a
  «🧪 لقطة تشخيص» shows them) into `outsideHome = { daysRemaining, allowanceDays, readAt }`; only a page showing
  the subscription (its SL-… id or plan) clears it (null). The day it runs out = read day + days left (derived).
- Home: a «🌍 خارج البلد» circle beside «تم توثيقها»; tapping it shows `OutsideHomePanel` - every day from today to
  the last (empty days stay, his «الأيام متتالية»), devices already over first, a device tap scrolls to its card;
  the cards below sorted soonest first. Each card: «🌍 خارج بلده - بعد 9 أيام (30 أكتوبر 2026) · فعّل التجوال
  العالمي», red at 2 days or less. Logic `lib/outsideHome.ts`.

## 🖥️ STAR NET for Windows - the council, then his choice «الكل» (Oct 21 2026)

- His ask: a laptop version («ولو تفتح على Chrome») with everything - customers/debts/statements, opening the
  devices' Starlink accounts, the bots and notifications - and the data «متصلة مع الهاتف دائمًا». Council report:
  https://claude.ai/artifact/Ex3AXxNU3PMDZ3U1RvdHe3 - verdict: the phone stays the only writer, the laptop a
  window (scrcpy + Telegram Desktop today, a read mirror later), no two-way money sync.
- **He rejected that first step: «لا، أريد الكل كما طلبت».** His follow-up choices: the live link over **his own
  Firebase** (for him only - not the reps' link he refused), an **unsigned** Windows installer (SmartScreen «مزيد
  من المعلومات ← تشغيل على أي حال»), and **phase 1 first: the program + moving the data**.
- The plan agreed: (1) `desktop/` - Electron, the same static export served from `app://starnet/` (own storage on
  the laptop), app lock, data in by a backup file; (2) live two-way link as an **operations journal** (every change
  a record with its own id → applied once, deletes as tombstones, both-changed → newest wins + a «تعارضات» list),
  encrypted with a key only his phone and laptop share; (3) one isolated browser per device in the Windows app
  (each signs in once with its code); (4) the bots keep answering from the phone - the laptop shows and approves.
- Phase 1 built: `desktop/` (main.js, preload.js exposes `window.starnetDesktop`, paths.js + node tests), CI job
  `build-windows-desktop` on windows-latest → `STAR-NET-Setup.exe` in the staging-latest release; the web app: no
  sample devices on a fresh Windows app (`loadDemoAccounts`), `DesktopWelcome` (backup steps + set a PIN), the update
  banner points to the .exe there (`updateDownloadUrl`).
- **Phase 3 next - his choice «فتح حسابات Starlink أولًا»** (after installing phase 1, restoring a backup: devices
  showed, «فتح الحساب» said Android-only, no sessions restored). Built: `desktop/devices.js` - each device its own
  window with its own storage (`persist:device-<sha256(id)>`, `sessions.js`), only starlink.com pages (other sites →
  the normal browser), a plain-Chrome browser identity, an Arabic menu (رجوع/تقدّم/تحديث/الرئيسية/إغلاق), the saved
  email + password typed into the sign-in (`autofill.js`, the phone's LoginAutofill, never submits). A backup's
  sessions (the phone's format) restore into those windows and a laptop backup carries them back
  (`localBrowser.ts` → `desktopBridge()`); the phone's mailbox («mail:») sessions are left out. The Starlink read
  (sync), the mailbox and the bots stay on the phone for now («المزامنة من Starlink تعمل من الهاتف حاليًا»).
  The data folder stays `%APPDATA%/starnet-desktop` while the shown name became «STAR NET» (dialog titles).
- **The Windows layout - his Oct 21 2026 ask «أكبر وأن يوازي الويندوز، ليس كالهاتف»**, his 5 answers: a **right
  sidebar** with every page by name (`DeskSidebar`, `lib/deskNav.ts`) instead of the bottom bar; device cards **3-4 a
  row**; clients as **a list on the right + the open one's card and statement on the left** (`AccountsSection`
  `party-split`); the phone's bottom sheets as **windows in the middle of the screen** (Esc closes, `DeskKeys`);
  **normal size + Ctrl +/−/0 and Ctrl + wheel**, remembered (`desktop/zoom.js`, `window.json`). Only in the Windows
  app (`html.desk`) on a window ≥ 900px; a narrow window and the phone keep the phone layout.
  Then his follow-up «لا تجعل الديون والكتابات تبدأ من اليمين حتى الشمال، صغّرها، كل شيء يكون متوازن»: nothing runs
  edge to edge - banners, searches, tabs and summaries are a centered column (≤ 820px), a page of several boxes shows
  them two by two (التذكيرات، المتجر، حسابي، التقارير)، the settings rows in two columns, the clients' tabs + «إضافة» on
  one row and search + categories on the next (globals.css «Balanced, nothing stretched»).
- **The Windows redesign with the «Interface Design» skill (his Oct 21 2026 brief, github.com/Dammyjay93/interface-design,
  installed in `.claude/skills/interface-design`; the decisions in `.interface-design/system.md`).** Preview = the
  home page and the devices page only; **the other pages wait for his approval of the screenshots** before they get
  the same system. Built: a sidebar folding to icons (groups العمل / المال / أدوات / النظام, «الأجهزة» added) ·
  a top bar (title, search with Ctrl K, bell, «＋ إضافة جهاز» instead of the floating +) · «/devices»: a table
  (sort, filters الحالة / ينتهي / الزبون / الباقة / التصنيف, columns to show/hide - saved, sticky header, dish
  and Wi-Fi separate as sign + word, old reads marked «قديمة», passwords hidden) or compact cards, and a
  details panel with tabs (الملخص، الجهاز، المالية، التجديد، الملاحظات، كل الإجراءات = the phone card with every
  action; delete stays there behind its confirm) · the home: 6 figures → «/devices?f=…», المتابعة (الليلة / غدًا /
  توقفت), «تحتاج إجراءً», the money per currency (no conversion), a Saturday-first month calendar (29-31 «لا
  فوترة») with the picked day's devices, and every phone list folded under «كل قوائم الأجهزة». No data,
  storage key or money logic changed; the phone layout is untouched.

## 🤲 A rep's handed-over sum = one line, and «ما عليه» each currency alone (Oct 22 2026)

- His report: his rep sent 50,000 فرانك (= 10,000 سيفا) by the money bot; the statement showed «2,619.63» and
  «7,380.37» and he read it as 10,000 becoming 7,380. Nothing was lost: `recordRepMoneyHandover` pays first his
  customers' devices that still carry his debt in that currency, the rest goes to his account. **His choice: «اجعل
  الدفعة سطرًا واحدًا»** - every part now carries one `handoverId` (LedgerEntry / RepSettlement) and the rep's
  statement shows «🤲 استلمت منه 10,000 سيفا» + «توزّعت: … على جهاز X · … في حسابه», its parts (each still
  editable) under «التفاصيل» (`lib/repHandoverGroups.ts`; older sums recognised by being written together: same
  day, currency and note, ≤ 10 s apart).
- Second report: the bot's «🟠 شخصي» (586,861.47) ≠ the app's «ما عليه الآن» (587,000): the app converted every
  currency into the display one (his أوقية operations, balanced in أوقية, gave 138.53 سيفا at different rates).
  **His choice: «كل عملة وحدها»** - the rep's «حساب ما عليه» (its lines, «ما عليه الآن», each row's «ما عليه»
  and its movement, the account-statement PDF) is in each record's own currency, never converted - the same
  figures as his bot; the all-converted figure is only a quiet «≈ … بسعر اليوم (للمعلومة)» line when one
  display currency is chosen. His profit account stays as before (it comes from USD).

## 💱 «سعر البديل» in the money bot (Oct 22 2026)

- His ask: the rep may pay in أوقية into his سيفا account (and the other way) - like the operator's own «تبديل العملة»
  when paying for a customer in another currency. **His choices:** 3,600 أوقية → **1,000 سيفا** into «🟠 شخصي» at
  «1,000 سيفا = 3,600 أوقية» (the rate = today's «سعر 1,000 سيفا بالأوقية», sent to the bot as `reps[id].pairRate`),
  locked on the records; **the rep can change it in the bot («✏️ غيّر السعر») and the operator on approval**.
- Bot: after an أوقية / سيفا amount, «من أي حساب؟» has a «💱 سعر البديل» button → his accounts of the OTHER currency
  (his normal one + named ones) with the converted figure; the target travels as `~SIFA~3600~me` /
  `~SIFA~3600~L:<ledgerId>` (`TelegramReplies.swapTarget`). The record carries `toCurrency / toAmount / rate`.
- App: the request card shows «💱 سعر البديل - في حسابه بالسيفا» (checkbox + editable rate + the result).
  Approving writes three records with one `handoverId` (`lib/repSwap.ts`): the money as paid (cash handover in its
  currency → الكاش or its app in «حسابي»), «💱 حُوّلت» out of his account of that currency (so it stays as it was),
  and «💱 من دفعة» into the account he chose (+toAmount; a named account gets a ledger entry). One line in his
  statement («🤲 استلمت منه 3,600 أوقية · 💱 حُوّلت إلى 🟠 شخصي: 1,000 سيفا (…)»); deleting any of the three deletes
  all three (`linkedSettlementIds`). Nothing is converted silently - each record keeps its currency.

## 🏦 A rep's loan comes only from الأوقية / أورانج موني / نيتا / الربح (Oct 22 2026)

- His words: «اجعله يمكنه تسلف من الحسابات فقط الاوقية او اورانج موني او نيتا وحساب الربح فقط». His choices: **the
  loan is recorded in the account the rep chose; 🟠 شخصي is never offered; from الربح he may borrow beyond his
  profit - the rest becomes «عليه»**.
- Bot: amount → «📂 من أي حساب تتسلف؟» [🟢 الأوقية] [🟠 أورانج موني] [🟠 نيتا] [💰 الربح] (`lnw:MRU|orange|nita|profit`,
  kept in the pending slot's method field) → الأوقية: بنكيلي / مصرفي / سداد; أورانج / نيتا: that app itself (سيفا, shown
  in فرانك); الربح: the currency, then the app → number → ✅. The record carries `account` (`RepRequest.loanAccount`).
- Approval (`recordRepLoan`, all leave the app in «حسابي», never الكاش):
  🟢 الأوقية → an advance in أوقية (manualDebit, as before); 🟠 أورانج موني / نيتا → «عليه» in his named account of
  that name (`loanLedgerFor`: his «ORANJ…»/«نيتا» account, the currency added if missing, or a new «سلفة / دين»
  account «أورانج موني» / «نيتا» in فرنك), with `placeId` = the app, counted once (`botId`); 💰 الربح → a
  `commissionPayout` (his profit may go below zero). The card fixes the currency except for الربح; older requests
  (no account) behave as before.

## 📊 The reports: one period bar, «الإجمالي», «المتجر», a PDF statement (Oct 22 2026)

- His words: «عندما اضغط اليوم يظهر سهم امس… وسهم يوم قبل وبعد وعنصر البحث بيوم معين وعنصر شهر وأسبوع فقط ويكون
  الأزرار ثابت فوق… وتبحث في ستارلينك الديون المصروفات… أضف المتجر… ربح الشهر اجعله الكل: أرباح المتجر وستارلينك
  وبعدها المصروفات والإجمالي… وفيه تصدير كشف حساب». His choices: **«آخر 7 / 30 يومًا»** (week = the 7 days ending on
  the day, month = 30; not calendar), **«الإجمالي» مرتّب**, **PDF للمشاركة + Excel**, **الديون: ما تغيّر في الفترة +
  الرصيد الآن**.
- One bar in the sticky top (`components/ReportRangeBar.tsx`, `lib/reportRange.ts`): يوم / أسبوع / شهر, › back a whole
  window (يوم → أمس), ‹ forward (never past today), 📅 a chosen day. The length is remembered (`starnet.reportsSpan`),
  the days restart from today. «3 / 6 أشهر / سنة» are gone from the reports.
- Tabs: الإجمالي · ستارلينك · المتجر · المصروفات · الديون - all on the bar's days. الإجمالي = `buildPeriodNet` (the same
  as «حسابي»): ربح ستارلينك (− حصص المندوبين) + ربح المتجر − المصروفات = الصافي (+ «مصروفاتك الشخصية» → «يبقى لك»),
  compared with the same length before; ستارلينك / المتجر lines open their tab. المتجر: sales − goods − shipping −
  rep commissions, top items, unpaid in the period, all owed to the store now. الديون: `lib/debtFlows.ts` (customers
  added/paid, D added/paid in $, reps handed over) then the balances now. 📄 `lib/reportsPdf.ts`.
- **Store cost fix** (his «تأكد من حساباته»): an item's average purchase cost was taken in any currency and counted as
  the sale's - bought at 20 دولار, sold in أوقية → a cost of «20 أوقية». Now only buys in the sale's currency, else all
  buys converted at today's rates (display-only), else «unknown» and the report warns (`computeAveragePurchaseCost`
  with a currency, `unknownCostLines`). Not changed: a returned sale's rep commission still counts (as everywhere in
  the rep accounts).

## 💰 «حسابي» simpler (Oct 22 2026)

- His words: «لا أستطيع فهمه، فيه الكثير ويتكرر… احذف الكثير، وخاصة إشعارات البطاقة وعملياتها… اجعل غير المهم مطويًا…
  اترك فوق فقط مثل القديم: تحويل حساب إلى حساب، تحويل الأموال، البنوك والمحافظ والكاش، العملات، صفحة الزبائن». His
  choices: **the four summary cards stay, smaller and equal** (2×2, a tap opens its details - no expanding card, the
  long note shortened to «في يدك الآن»); **«📩 عمليات البنوك» = a small button at the very bottom**; **«مقارنات
  سريعة» and «التحليل المالي» removed** (the reports have them; the reports' search no longer points to them).
- Order: cards → 💼 المحافظ والكاش → 🔁 التحويلات (between my accounts, buying currency, 💸 تحويل الأموال) → 💱 العملات →
  👥 ديون الزبائن (open by default, `DEFAULT_OPEN_SECTIONS`), then «⋯ المزيد» folded (`MORE_SECTIONS`: التنبيهات، يبقى
  لك، ديون ستارلينك، الموردون، المندوبون، المستحقات، الدخل والمصروف، البداية من جديد) - a card / alert / search hit into
  one of them opens «المزيد». The «طي / فتح جميع الأقسام» bar is gone; the saved open sections restart
  (`starnet.moneySections2`).

## 🔑 «الأكواد» - verification codes kept in the app (Oct 22 2026)

- His question on Starlink's Passkeys page («Microsoft Password Manager · Never used»): «أين تُحفظ أكواد التحقق، في
  أي بريد؟ أريدها تُحفظ في التطبيق». Answer: that passkey is in Microsoft's password manager on his phone (his
  Microsoft account), not in a mail; the app always signs in with the password. Asked what to keep, **he chose all
  three**: (1) passkeys in his Google account (steps only - no code), (2) passkeys inside STAR NET (big, experimental,
  next), (3) **a log of the codes inside the app** («خاصة أن يُحفظ في البريد وداخل التطبيق»).
- Built (3): every code the app reads from a mailbox - Starlink two-step (`AccountBrowserActivity`), the mailbox's
  own sign-in code (`MailBrowserActivity`), the card's payment code (`CardFillController`) - goes to
  `CodeLogStore` (pure `CodeLog`: 30 days, 200 codes, one per device+code; app-private prefs, not backed up, never
  logged). Plugin `listVerificationCodes` / `clearVerificationCodes`. Shown at the top of «📧 البريد المسجّل»
  (`components/CodesSection.tsx`, `lib/verificationCodes.ts`): device, what for, how long ago, tap to copy,
  «🗑 مسح»; «المزيد» → «🔑 الأكواد» opens `/mailboxes#codes`. (1) is a fold there with the phone steps
  (Settings → passwords/passkeys → preferred service Google → re-add the passkey in Starlink).
- **(2) dropped - his final choice «لا تبنِ الخزنة، سأحفظها في حساب Google»** (after I explained a passkey lives in
  the Google account's password manager, not in a mail, can't be read by STAR NET, and Google gives it only to known
  browsers - the app keeps signing in with the password + the mail code). Passkeys go in his Google account (the
  «بريد الرموز» Gmail suggested); no in-app passkey store / credential provider.
- **Passkeys go in the Google account `starnet.om@gmail.com`** - his words «أريد أن يكون starnet.om@gmail.com هو الذي
  تُحفظ فيه المفاتيح». The help fold in «🔑 الأكواد» names it (preferred service Google → that account; on the laptop
  sign Chrome in with it). No code touches the account - steps only.
- **🤖 «بوت الأكواد»** - his ask «أرسل كل رمز إلى بوت التيليغرام معه تفاصيل الجهاز، وأضفه بوتًا جديدًا سمّه كما تريد».
  A 5th bot (`TelegramStore.CODES`, send-only, never polled), connected in «🔑 الأكواد» with its @BotFather token; it
  needs his personal bot linked (it sends to the owner chat) and a test message proves he pressed «ابدأ». Every code
  the **phone** reads (`CodeLogStore.record`) is queued to it (`TelegramSendWorker.enqueueCode`) as `CodeBotText`:
  kind + code, device name, customer, email, KIT, time, «⏳ الرمز يعمل دقائق فقط». The device details come from the
  app (`buildCodeDevices` → `setCodeDevices`, pushed whenever devices/clients change). Laptop codes are not sent (the
  bots live on the phone).

## 🛍️ Store: edit past invoices, a rep's fixed price, selling a device (Oct 22 2026)

- His asks (screenshots of the store): «اجعل زر تعديل الفاتورة الماضية»، «في الشراء أضف مكان المندوب لكي تحفظ له سعرها»
  (then «لا يربح المندوب نسبته من ربح أو الخسارة»)، and «عندما نبيع لزبون جهاز Mini… نضيف له إيميل وننشئ له حساب
  ونضيف تكلفة شحن… لا تنفذ شيئًا قبل أن تسألني». His choices (all the suggested ones):
- **✎ every invoice in the store list** (`InvoiceSection` → `InvoiceEditSheet` with `parties`): quantity, price,
  **shipping (cost + charge)**, discount, paid, date, **customer / supplier**, note, 🗑 - `updateInvoice` rebuilds its
  stock and الكاش (a line's `shipping`: absent = kept, false = removed; a rep price stays locked).
- **🤝 «سعر ثابت للمندوب»**: `StoreItem.repPrices[repId] = {price, currencyCode}` set under «📥 شراء» in the item
  panel (✕ removes). A sale invoice linked to that rep in the same currency locks `repUnitPrice` on the line; his
  earning = (sale − his price) × qty − discount (a loss counts), **no percent**; other lines keep the percent
  (`invoiceRepCommission` - used by the rep accounts and «الإجمالي»/store profit). The form shows «🤝 سعر حسين:
  185,000 - ربحه 15,000 (بلا نسبة)».
- **🛰️ selling a kit by invoice** (`saleLooksLikeDevice`): «🛰️ أنشئ له حساب Starlink بعد الحفظ» (on by default, needs
  the customer) → after saving, the home page opens «🆕 إنشاء حساب جديد» (`create=1`) with the customer/rep, and the
  new device keeps `storeInvoiceId`; «معلومات الحساب» shows «🧾 بيع من المتجر» (each item, 🚚 shipping with its cost,
  paid / left - `deviceInvoiceLines`). Shipping stays in the invoice (store profit). Unticked → the old banner, now
  also opening the create tab linked to the invoice.

## ➕ «فرق … · الدين»: add it to the previous debt, or on the customer (Oct 22 2026)

- His ask (a card with «فرق 28.48 $ · الدين»): «عندما أضغط على فرق الدين أن يظهر أيضًا زر إضافة الرصيد إلى رصيد سابق».
  Asked which, **he chose both**. The sheet now has, after «📜 دين سابق» / «🅳 دين D عادي»:
  - **«➕ أضفه إلى الدين السابق»** (only when the device has an open previous debt): the newest open one grows by the
    gap (`addToPreviousDebt` - `amountUsd` updated, the increase kept in `additions` with its date);
  - **«👤 على الزبون رصيد سابق»** (needs the device's customer): type the amount in his currency (prefilled from the
    gap at today's rate, the plan's sale currency or أوقية) → a client party adjustment «عليه» with the note
    «رصيد سابق - فرق Starlink X $ (device)». It doesn't touch Starlink's D, so the gap chip stays until Starlink is
    paid or recorded.

## 🖥️ The laptop works with the devices' mailboxes and codes (Oct 22 2026)

- His ask «اجعل نسخة اللابتوب تعمل بالأجهزة المسجّلة والبريدات». His choices (all suggested): **a window per mailbox with
  its session**, **the Starlink code read and typed by itself**, **«تحديث» from Starlink on the laptop** (built after).
- 📧 `desktop/mail.js`: each device's Outlook in its own storage (`persist:mail-<sha256>`, apart from its Starlink
  window), only Outlook / Microsoft sign-in pages (`isMailUrl`), the saved email + code typed (autofill.js, never
  submits), a Gmail address opens in the normal browser (Google refuses embedded sign-in). The phone backup's
  «mail:<id>» sessions restore into it (`mailRestorePlan`, apex live.com) and a laptop backup carries them
  (`exportSessions(ids, includeMailbox)`); signed-in marks in `mail-sessions.json` → «البريد المسجّل» and the green
  «📧 البريد» (`listMailSessions`).
- 🔑 `desktop/codes.js` + pure `twostep.js` (port of StarlinkTwoStep / MailCode / CodeLog, node tests): a device window
  showing «التحقق بخطوتين» opens its mailbox hidden, reads the newest new code (Other tab, reload every 20 s, 2 min),
  types it, notifies; a signed-out mailbox is shown for one sign-in. Codes → `codes.json` → «🔑 الأكواد» on the laptop.
- 🔄 **«تحديث من Starlink» on the laptop** (`desktop/sync.js` + pure `syncplan.js`, port of the phone's
  syncFromStarlink / SettleTracker / StarlinkExtractorSupport): the card's «تحديث» opens the device's window and walks
  English → Subscriptions → first subscription → «الأجهزة» (waits for a colored dot) → Billing (waits for the renewal
  date) → Settings → Home, each page read with the phone's own extractor bundle (shipped beside the program,
  `extraResources` starlinkExtractor.js) until settled; stopped/restricted kept within the run. Every read goes to
  `pending-syncs.json` first, then `starnet:synced` → the app merges (`onAccountDataSynced` / `listPendingAccountSyncs`
  / `ackPendingAccountSyncs` desktop branches). Not signed in → a notice, nothing read. Runs over many devices
  («مزامنة الآن»، الدوائر، كشف توثيق) stay the phone's (`DESKTOP_SYNC_LATER_MESSAGE`).


## 🆕 The app update downloads inside the app (Oct 22 2026)

- His report: «تحديث ينزل في Edge ولا ينزل» - the update banner was a plain link, opened in his default browser
  (Edge), which never finished the APK. Now on the phone the banner (`components/UpdateBanner.tsx`, home + settings)
  calls `downloadAppUpdate`: `AppUpdateInstaller` downloads the APK into the app cache (progress %, GitHub redirects
  followed, only `github.com/YAHYASIDE/starnetbroser/releases/download/*.apk`) and opens Android's installer
  (`REQUEST_INSTALL_PACKAGES`). First time Android asks «السماح من هذا المصدر»; the finished file is kept 30 min so
  the second tap installs at once. The laptop and the web keep the plain link.

## 📨 «رسالة التفعيل» - his message to a customer after activating a device (Oct 22 2026)

- His ask: «عندما أنهي تفعيل جهاز لشخص أرسل له معلومات الجهاز» with the exact message he used to send by hand
  (*⭐ STAR NET* / «تم تفعيل جهاز Starlink بنجاح بتاريخ: d / m / yyyy» / بيانات الحساب / support WhatsApp
  22374646158 and starnet.om@gmail.com). **Nov 7 2026, his ask «غيّر رقم إلى موريتانيا 22227268 بدل 74646158»: the
  support WhatsApp is now +222 22227268 (wa.me/22222227268)** - the payment instructions (Orange Money Mali 74646158)
  are unchanged. His choices: **a button in the card only** (⋯ → «📨 رسالة التفعيل», nothing
  automatic on «✅ انتهى»); **WhatsApp to the customer + 📋 copy**; **sync first** - when KIT / subscription / ACC
  are missing the sheet runs the card's «تحديث» once and refills when the read lands, what is still unknown keeps his
  «[ارسل صورة …]»; **his text word for word** (`lib/activationMessage.ts`, `ActivationMessageSheet`).
- Date = the day the message is made. Name = the linked customer, else the Starlink holder name, else the device
  name. KIT falls back to the serial. A Wi-Fi / mail password he never entered leaves its line out.

## 🛰️ Selling a Starlink device by invoice → «⏳ غير مفعّل» (Oct 22 2026)

- His ask (screenshot of the old sale form, «أهم شيء غيّر هذه الواجهة»): a clear sale form in sections, the device saved
  by itself in «الأجهزة» with its customer and KIT, «غير مفعّل» until he charges it, all without double money.
- His choices: **«⚡ شحن / تفعيل» = the account (🆕 new / ➕ has one) then the first charge, on the same device**; **KIT
  optional** (a device without one shows «KIT ناقص»; a typed KIT already on a device is refused, naming that device);
  **a «🛰️ هذا جهاز Starlink» flag on the item** (unset = guessed from the name: V4 / Mini / Starlink yes, cable /
  router / mount no - `isStarlinkItem`); **«الشحن» in the sale = the Starlink subscription charge** (the 🚚 line
  option is now named «توصيل (نقل)»).
- The form (`InvoiceSection` `InvoiceForm`): 1 👤 customer (search name/phone, ➕ new; 🤝 «البيع عبر مندوب»), 2 🛰️ items
  (a device line asks «رقم KIT للجهاز» + «اسم الجهاز (اختياري)» **per piece**), 3 💰 discount / paid now («💵 دفع كامل»,
  «📒 دين كامل») + summary, 4 ⚡ «⏳ لم يُفعَّل بعد» (default) or «⚡ شحن الاشتراك الآن» (one device only → after saving,
  `/?activate=id` opens its «شحن / تفعيل»). Purchase uses the same layout with the supplier.
- Saving (`lib/saleDevices.ts` + `saleDevicesStore.ts`): each piece is an invoice-line `units[]` entry {id, kit,
  name}; the device keeps `storeSaleUnitId` (saving again never doubles it), `storeInvoiceId`, `deviceModel`,
  `pendingActivation {soldAt}`. The invoice, stock, cash and devices are written together (`saveTogether`, all or
  nothing); a second tap is ignored. The devices carry **no money** - the amount, profit and debt stay the invoice's.
- Editing the invoice (store list or the customer's statement) moves KIT / name / customer onto the same devices
  (an automatic name «الزبون - V4» follows the customer while pending); a piece removed or the invoice deleted → a
  pending device goes to the trash, an activated one only loses its unit link. A return makes no device.
- «⏳ غير مفعّل» (`PendingDeviceCard`, violet): customer, type + name, KIT with 📋, sale date, «⚡ شحن / تفعيل»,
  «✎ تعديل»; ring «غير مفعّل» (`/?pending=1`); no days left / expiry (no renewal date), never in a sync run
  (`syncQueue` `isLive`). Activated by saving the activation dialog or by its first charge (عليه) - `activatedAt`.

## 📥 Buying by the same invoice form; KITs in stock (Oct 22 2026)

- His ask (screenshots of the item's old «📥 شراء» panel and the new sale form): «أزل زر شراء هذا هنا واجعل زر البيع
  والشراء واحدًا مثل هذا، واجعل في الشراء أيضًا إضافة KIT». The item's «📥 شراء» opens the invoice form on «شراء»
  (a new item too); the old inline buy form is gone. Tapping the item / «✏️ تعديل» shows the item form + its history.
- His choices: **the rep's fixed price is typed in the sale invoice** («🤝 سعر حسين للواحد» per line when «البيع عبر
  مندوب», prefilled from the item, locked on the line as `repUnitPrice`, and saved back to `StoreItem.repPrices` for
  his next sale - the item panel only lists / removes them); **purchase KITs stay in stock and are picked when
  selling**: a purchase line of a Starlink item keeps `units[]` (KIT per piece, no device made); `stockKits` = bought
  KITs not on a sale yet (oldest first), shown as «📦 من المخزون» chips under an empty KIT field of the sale and as
  «📦 أرقام KIT في المخزون» on the item. A purchase refuses a KIT typed twice or already in stock.

## 🖐 The fingerprint always shows; re-lock after 30 s (Oct 22 2026)

- His report (lock screen screenshot): «زر البصمة دائمًا لا تظهر البصمة… اجعله ثابتًا واجعله لا يأتي إلا بعد 30 ثانية».
  The prompt was asked while the Activity was still resuming and Android dropped it. Now the native
  `authenticateBiometric` waits (up to 3 s) until the Activity is RESUMED with window focus, and `AppLockGate` asks
  again by itself (twice, 700 ms apart) unless he pressed «استخدم الرمز». `RELOCK_AFTER_MS` = **30 s** (was 60 s).

## 🔍 The rep's numbers: council + «فحص حساب المندوب» (Oct 22 2026)

- His words: «أظن أن المندوب فيه الكثير من الأخطاء، وخاصة العمليات التي تُسجَّل عليه وله… ربما تزيد وتنقص» - no
  example; he chose «اعرضها على المجلس». Council report (artifact «مجلس حساب المندوب»): real write bugs + numbers
  that move by themselves; don't guess-fix on data we can't see; no auto-repair; corrections are new له/عليه records.
  Found in code: (confirmed) the «🤲 سلّمت المسؤول» card had no lock - a 2nd tap / a cut while answering the rep
  recorded it twice; deleting one part of a split handover leaves the others (linked delete only for 💱); editing a 💱
  record changes one of its three; «ما عليه» follows the device's CURRENT rep / trash, not the record (moving or
  trashing a device moves its debt silently); the card's «الصافي» converts at today's rate. Not bugs (checked): franc
  ÷5 twice; rep-rate re-stamping (only when he changes the plan «من تاريخ»).
- **His choice «الفحص + إغلاق التكرار»** (built): the handover and loan cards claim the request first
  (`claimRepRequest`, released on failure, button disabled); every handover / 💱 record carries the bot message's
  `botId` (RepSettlement.botId, LedgerEntry.botId) and `recordRepMoneyHandover` / `recordRepSwapHandover` record
  nothing when it already exists (`isBotMessageRecorded`). «🔍 فحص» on the rep card (`RepAuditSheet`,
  `lib/repAudit.ts`, read only): duplicateBot, maybeDuplicate (same kind/amount/currency/date within 3 min),
  handoverMismatch (approved bot handover ≠ its parts - new records only), swapIncomplete, orphanCash / missingCash,
  movedDevice / deletedDevice (his debt left «ما عليه»). «📋 نسخ التقرير» = no customer / device / rep names. Next
  (after his report): lock the debt's owner on the record, linked delete/edit of a whole handover, notify the rep of
  edits/deletes.
- **Oct 24 2026, his final word on the rep's profit («ربحه لا ينزل كاملًا… عنده 3000 منذ القدم»):** after the
  explanation (his share is lower than ours with «💱 سعر المندوب», D-pending shares count only once paid) and the
  proposals (a «من أين جاء ربحه» breakdown, a «رصيد قديم متفق عليه» له entry, profit checks in «🔍 فحص») he said
  «لا، اتركنا من حساب المندوب فهو صالح» - nothing more to build on the rep's account unless he brings it back.

## 🔗 Phone ↔ laptop link over his Firebase (Oct 24 2026 - phase 2 of the Windows plan)

- His ask «كيف نربط اللابتوب بالهاتف - البيانات»; told the backup file is the only way today (laptop = a copy, its
  changes never go back). His choices: **«اتجاهان مباشرة»** (not one-way first) and **«لا، اشرح لي الخطوات»** (no
  Firebase project yet; made with starnet.om@gmail.com).
- Built: `lib/deviceSync.ts` (pure) cuts every `starnet_*` store (what a backup carries) into records - array items by
  `id`, object entries by key, object-of-arrays (the ledger) by key + item id - as canonical JSON (sorted keys, so a
  record re-saved in another key order is no change); `diff` vs the last agreed baseline, `merge` the other side's
  ops: the same record changed on both → the later wins, the loser kept in «⚖️ تعارضات». A mass deletion (≥ 20 and
  > 30 % of a store) is held until he taps «نعم حذفتها». `lib/deviceLink.ts`: role phone / laptop, the phone makes
  the link (apiKey + projectId tested, new space + random AES key) → «📋 رمز الربط» (`STARNET-LINK-…`, secret);
  the laptop pastes it and **its own data is replaced by the phone's** (confirmed); Firestore
  `starnet/{space}/link/{side}` head + `/batches/{seq}` (≤ 550 KB each, AES-256-GCM, `deviceSyncCrypto.ts`).
  `DeviceLinkRunner`: a round every 20 s while the app is open, idle (no sheet / dialog / focused field) and in
  front; changes received → the page reloads (a screen holding the old list must not write it back). Settings →
  النسخ الاحتياطي → «🔗 ربط اللابتوب والهاتف» (steps, the rules to paste, status, «مزامنة الآن», held deletions,
  conflicts, on/off, «فك الربط»). Head written only when it moved (free daily writes).
- Known limits told to him: both apps must be open to exchange (the phone sends when opened); the bots, the Starlink
  browsers' sessions and the phone's settings (`starnet.*`) are not carried.

## 📤 A login-only copy for the rep «الحافظ» + auto session send (Oct 24 2026)

- His words: «اريد ان اجهز نسخة لي المندوب الحافظ… فقط لوحة تسجيل دخول» → «يمكنه تسجيل دخول ويرسل لي الجلسة بعد
  دخول تلقائي ويرى زبائنه، ويمكنه إضافة الاسم والرقم، ويرى زبائنه وأجهزته وديونه معهم فقط».
- His choices: **«تلقائي بضغطة واحدة»** - after the rep signs into Starlink and comes back to the app, the send
  opens by itself (the share sheet; he picks the reps bot and taps «إرسال»): in the sender mode
  (`RepModeView`, a new unsent device) and in the rep workspace (a device he just added → `shareRepChanges`).
  **«أختار بنفسي من القائمة»** - no preset: he unticks the permissions himself in «📤 إرسال نسخته»
  (keep الرئيسية, الزبائن, إضافة جهاز; untick the rest).
- **Oct 25 2026, the add form for الحافظ** (screenshot of his phone's «إضافة حساب جديد»): «أزل عن المندوب… إنشاء
  حساب، اسم الزبون، المندوب اجعلها ثابتة عليه لأن كل مندوب يجب أن يكون ثابتًا على أنه مندوب». His answers:
  **«الحافظ فقط»**, the customer field **«أزلها»** (he links the customer himself later), and **«أزل ملاحظة
  أيضًا»**. Built as a permission he ticks himself: «✂️ إضافة جهاز مبسّطة» (`act:add-device-simple`, a
  restriction, off by default so no other rep changes): no «🆕 إنشاء حساب جديد», no 👤 الزبون, no 🤝 المندوب
  (a new device is fixed on that rep, `simpleAddRepId`), no 📝 ملاحظة - email, its code, Wi-Fi code and the name.

## 🔗 «فرق … · الدين» → «أضفه إلى D المفتوح» (Oct 25 2026)

- His ask (a card: D 45.03 $ sold 27,000 سيفا, Starlink 65.95 $ → «فرق 20.92 $ · الدين»): «إذا أضفت دينًا جديدًا على
  الجديد يكون هناك خيار إضافة الدين الجديد على القديم، يخلطو، يعني بنفس تكلفة القديم… وتأكد أنه يحسب».
- His choices: the customer's amount **«يزيد بنفس سعر القديم»** (same price per dollar as the old D) and the gap at
  **«سعر العملية القديمة»** (the D's own locked rate, not today's).
- Built: `lib/growOpenD.ts` - the newest open D with a known cost (never settled / ⏳ awaiting-bill / legacy, and
  its sale rate known) grows: cost + gap (in its currency × its locked rate, `rate.usdValue` + gap), the
  customer's `amount` × (new cost / old cost) rounded (أوقية / سيفا whole, $ to the cent), `saleRate.usdValue`
  scaled the same, and every growth kept in `grownBy` (at, usd, cost, amount). Same entry - no second operation;
  the rep's locked percent applies to it as before. The sheet shows «D يصير X $ · الزبون يصير Y» before the tap.

## 🧾 The device card shows the last charge only (Oct 25 2026)

- His ask: «أزل كل عملية في بطاقة الجهاز قديمة، أضف فقط آخر عملية - مثلًا كانت عليه 13000 وأضفنا بعد تجديد عملية بـ
  6000، أضف فقط الأخير». His choice: **«آخر عملية فقط: 6,000»** (not the total, not «الكل» beside it).
- `lib/cardDue.ts` `cardDueByCurrency` (AccountCard's red badge only): per currency the newest «عليه» amount, capped at
  what is really still owed (a partly paid one shows what's left; fully paid → «لا يوجد مستحق»); a credit («للزبون»)
  shows as before. Display only - every operation stays, and the customer's statement, his devices list in the
  customer page, the laptop's devices table and the money pages still count everything.

## 📜 A rep's «دين سابق» under «🤝 المناديب» (Oct 26 2026)

- His report (screenshots: «📋 أجهزتي المتسلَّف عليها» listing «اخمدو و» - دين سابق 109.03 $ - a device whose card says
  «🔒 زبون الحسين»): «لماذا هذا جهاز الحسين ويظهر في أجهزتي». Cause: only D's were split by rep
  (`splitDebtsByRep`); every open previous debt was listed in «أجهزتي». Now `splitPreviousByRep` puts a previous debt
  where its device is (the device's CURRENT rep, like D's): no rep → «أجهزتي», else under that rep in «المناديب»
  (with his D's, counted in the tab and the rep's total); a deleted device stays in «أجهزتي». A bug fix - no question.

## 🔗 A rep's device already on his list: the new one replaces the old (Oct 26 2026)

- His ask (screenshot: «تسجيلات المندوبين» - «📡 جهاز جديد: خمزة 45 … ⚠️ مسجّل عندك من قبل (نفس الإيميل)» and the old
  confirm «ربط جهازك … لا يُضاف جهاز جديد، وما سجّله المندوب على هذا المكرر لا يُنقل»): «اجعل الربط يضيف الجديد بدل
  القديم».
- Now 🔗 installs the rep's device (its Starlink / mailbox session and what he recorded on it) and
  `replaceWithNew` (lib/deviceMerge.ts) moves the old device's operations, allocations, previous debts, notes and
  what the new one lacks (customer, codes, KIT…) onto it, sets it to that rep, and sends the old one to the trash
  (restorable). The rep's bot message: «🔗 ثبّت المسؤول جهازك مكان المسجّل عنده من قبل». ✅/batch install still
  never installs a duplicate by itself - only 🔗 does, after the confirm.

## ↩️ A rep's customer back to the operator + 👥 «زبائنه يبقون عندي» (Oct 27 2026)

- His report (card «Sidi» / customer «سيد امو»): «هذا الزبون أضفته للمندوب ولكن أزلته من عند المندوب وحذفت العملية ولكن ما
  زال لا يظهر ضمن زبائني… اجعل للمندوبين الذين لا أضيف زبائنهم عندهم تظهر زبائنهم ضمن زبائني، والديون يكون الخيار لي
  إن كانت تتبع للمندوب أم تتبع للزبون». Cause: `autoMoveClientToRep` moves a customer to the rep once all his devices
  are the rep's, but nothing moved him back when the rep was taken off - he stayed the rep's (hidden by «زبائنه عنده فقط»).
- His choices: **«تسألني كل مرة»** - a home banner per such customer (`clientsBackToUs`: current rep set, live devices
  none with a rep): «على الزبون (ينتقل معه)» (carry = true), «يبقى على المندوب» (carry = false) - both make him ours from
  now (`moveClientToOwner(…, undefined, carry)`) - or «🤝 أرجع أجهزته إلى المندوب». And **«أختار لكل مندوب»** - a rep
  option «👥 زبائنه يبقون عندي» (`Representative.customersStay`, `setRepCustomersStay`; turning it on also turns
  «زبائنه عنده فقط» off): his devices' customers are never moved to him (home save and the rep's own changes), so the
  renewals are the customer's debt and the rep keeps his percent (the old model); off = as before (the customer becomes
  the rep's, the debt his). Customers already his stay his (moved one by one from the customer card); the rep card's
  «🔁 كل زبائنه عليه» suggestion is hidden for such a rep.
- **Oct 29 2026 follow-up** («عندما سحبت زبائن المندوب حافظ لا يظهرون عندي في الزبائن», screenshots: the clients page
  «الكل 101» of 126, devices with Hafiz's color): two causes. (1) The clients list's default «زبائني» counted a customer
  as the rep's whenever one of his devices had that rep (`clientRepIds`, old model) - now a «زبائنه يبقون عندي» rep's
  device doesn't. (2) The customers already his (rep segments) stayed his. Now turning the option on - and a manage-
  sheet item «↩️ رجّع زبائنه الحاليين إليّ (N)» while it's on - asks for all of them at once: «على الزبائن (ينتقل
  معهم)» (carry), «يبقى على المندوب» (no carry) or «يبقون زبائنه» (`handleReturnClients` → `moveClientToOwner`).

## 🖼️ The customer statement picture: no device list, normal proportions (Oct 29 2026)

- His ask (a «كشف حساب زبون» picture with ~20 device chips under the name, a long strip): «أريد أن تُزال الأجهزة التي في
  كشف الصورة فوق، وأن تكون الصورة كصورة طبيعية ليست طويلة». The picture (`exportStatementImage`) passes `hideDevices`
  and is 720 px wide (was 600): measured with 8 rows ≈ 1 : 1.6 instead of ≈ 1 : 2.5. The PDF keeps the devices.

## 📄 The rep's statement after every operation (Oct 29 2026)

- His ask (a «كشف حساب مندوب» PDF of الحسين): «أريد هذا الكشف: كل عملية تُضاف للمندوب أن يُرسل له هذا الكشف بآخر 10
  عمليات». His choices: **«فور كل عملية»** (not batched after 5 minutes) and **«PDF، أختار المندوبين»**.
- Built: a rep option «📄 كشف بعد كل عملية» (`Representative.autoStatement`, `setRepAutoStatement`; needs the rep linked
  to the reps bot). `RepAutoStatementRunner` (layout, Android app, not on a rep's phone) checks every 20 s and after an
  accounts change: the rows of «ما عليه» of his current account (`repCurrentStatement` - the reps page's «الكل»,
  after his reset) - a row key not in the last sent list → `sendRepPdf` of `buildRepAutoStatementPdf` (the same
  «كشف حساب مندوب», «المبلغ المتبقي عليه» + the last 10 operations, «آخر 10 عمليات من أصل N»). Turning it on
  records the current rows without sending (no whole history); a removed operation sends nothing. Sent keys per rep
  in `starnet.repAutoStatementSent` (phone setting). Operations recorded in the same 20 s go in one statement.
  The statement builder moved from the reps page to `lib/repStatementDoc.ts` (same output).

## 👀 The rep's payment card shows his account before and after (Oct 29 2026)

- His ask (a «🤲 الحسين · 💼 دفعة في حسابي الشخصي 2,000 سيفا» card): «اجعل هنا يظهر لي ما على المندوب وما سيتبقى عليه بعد
  العملية». `HandoverRequestCard` shows the chosen account (his normal one in that currency - from `repPosition` wallets
  in their own currency - or the named account) «الآن: عليه X» and «بعد العملية: عليه Y» (the sum, or with «سعر
  البديل» the swapped amount, is «له»). `repBalancesNow` / `ownerBalanceWords` (lib/repPaymentConfirm.ts).

## 🧾 The rep's statement in the app like his PDF (Oct 29 2026)

- His asks: «اجعل كشف حساب المندوب في التطبيق يظهر مثل كشف حسابه PDF، واجعل فيه رصيد قبل العملية، الآن، رصيد بعد،
  وفيها المعلومات وتعديل العملية أو حذفها» then «أزل هذه الملخصات الكثيرة، أضف فقط ما عليه أو له الآن، وتحته عمليات 24
  ساعة الماضية فقط ككشف حساب صغير وجيد، وتحت حساب ربحه أيضًا: ربحه الآن وعمليات 24 ساعة». His choices: the two
  accounts apart («ما عليه» / «أرباحه», shown one under the other as his second message says) and **a tap = a sheet with
  its information + edit / delete**.
- The reps page «الكشف» panel: «📡 ما عليه الآن» (his whole current account in each currency) + a table of the
  operations recorded in the last 24 hours (`repStatementTable(…, since = last24h())`: العملية · قبل · الحركة · بعد,
  newest first, red = عليه, green = له), then «📈 ربحه الآن» the same. A row → «العملية» sheet (date, operation,
  before, movement, after) → «✎ تعديل العملية أو حذفها» opens its existing edit sheet (with delete); a store invoice
  says it's edited from the store. «📜 كل العمليات حسب الفترة» (folded) keeps the period chips, the version picker,
  both tables for the period and «أرباح أجهزته جهازًا جهازًا». The «📊 ملخص الفترة» summary and the day cards are gone.

## 🧾 The device «دفعة» window: 🛂 توثيق · ➕ إضافة · 💵 دفعة (Oct 29 2026)

- His ask (the «حساب الزبون» window): «زر دفعة في بطاقة الزبون اجعل عندما أضغطه يظهر فوق: 1 توثيق 2 إضافة 3 دفعة… التوثيق
  إضافة رصيد بنفس الدفعة لكن باسم توثيق، وتُضاف على الجهاز أو الزبون، ويمكن أن تكون بتكلفة أو بدون تكلفة ويُحسب ربحها.
  الإضافة: له أو عليه، ويمكن أن يكون هناك مستحق أو بدونه… ونظّم البطاقة». His choices: the travel cost **like Starlink's**,
  «إضافة» **with an optional Starlink cost**, and **on the device or the customer** (a choice in the window).
- Built (`lib/ledgerModes.ts`, LedgerDialog): tabs on top (the card's «دفعة» opens on «💵 دفعة», a charge on «➕ إضافة»).
  🛂 توثيق = «عليه» `purpose: "travel"`, note «🛂 توثيق», never a renewal; «له تكلفة» shows the Starlink-cost section
  (settled or D); none = cost settled at 0 that day (the whole price is profit). ➕ إضافة = «عليه / له»; «مع تكلفة
  Starlink» = the old charge (asks «هل هذا تجديد؟»); without it, or any «له», = a plain balance (`adjustment: true`:
  not a shipment, no D / profit / renewal, a «له» posts no cash and skips the allocation). «على: 👤 الزبون» (when the
  device has a visible customer) records a client adjustment «عليه / له» with the note «🛂 توثيق · device · note» -
  no cost or profit there. 💵 دفعة unchanged. The long «النقد المحصّل» explanation moved into the help hint.
- **Oct 29 2026, the PDF like his reference** («كشف الحساب ليس بجيدًا جدًا… اجعله مشابهًا لها: دفعات ملونة، له خضراء، عليه
  حمراء، والأرباح ليست هنا، هي فقط في كشف الأرباح», with a ledger app's «شحن الأجهزة» screenshot): `buildRepStatementPdf`
  = التاريخ (+ the time it was recorded) · المبلغ (each record's own currency - the old «الحركة» was converted to أوقية,
  e.g. 20,500 سيفا showed −78,041.38 أوقية) · التفاصيل (operation · its note) · الرصيد; the amount and balance cells are
  filled red «عليه» / green «له» (`PrintableDocument.cellTones`). No profit figure in it. The in-app tables fill the same
  two cells.

## 🌌 The opening screen + ⏭️ the Starlink cost can be skipped (Oct 30 2026)

- His report (a white screen at every start): «أريد أن تظهر سوداء فيها رسوم 8K ومتحركة». Two parts: the native launch
  screen (Capacitor's white `@drawable/splash`) is made #060A14 by `apps/android/scripts/dark-launch.py`, run in CI after
  `npx cap add android` (`android:background`, `windowBackground`, Android 12 `windowSplashScreenBackground`); then the
  page's first HTML has `LaunchSplash` (components/LaunchSplash.tsx): black, CSS/vector star field, Earth's glow, a
  satellite on its orbit, «★ STAR NET» shimmering, a loading line - at least 1.2 s, fades out, once per app start
  (`starnet.splashShown` in sessionStorage skips it on a reload).
- His ask (the cost section with «أدخل مبلغ تكلفة Starlink أكبر من صفر»): «اجعله يمكن تخطي بدون إضافة مبلغ في كل
  مكان». An empty cost amount = «⏳ الفاتورة لم تنزل بعد» (`awaitingCost`: an empty D the next read fills) in
  LedgerDialog and EditLedgerEntryDialog. Not changed: paying a D (the amount paid is the record), completing an old
  entry (its point is the cost), a rep's activation (its package cost is set once in the settings).
- **Oct 30 2026 follow-up** («لماذا بعد العملية لم يُرسل تلقائيًا PDF إلى البوت» - الحسين's 6,000 «تجديد عليه · Ismail»,
  only his manual «كل العمليات» PDF in the bot): the runner took the rows it saw on its first round as already sent, so
  an operation recorded right after turning the option on (before that first round) was never sent; and nothing told
  him whether it was on or had failed. Now turning it on keeps `autoStatementSince`: every row recorded from then on
  and not in the last statement sent goes (`newDebtRows(rows, sent, since)`); a failed send tells him once
  («⚠️ لم يُرسل كشف X التلقائي: …», retried each round); the rep card shows «📄 كشف تلقائي · آخر إرسال …» /
  «⚠️ لم يُرسل» / «لم يُرسل بعد» (`starnet.repAutoStatementStatus`). A rep turned on before this keeps the old
  start - turning it off and on again starts it now.

## 🔎 Search suggestions + 📷 search by a picture (Oct 30 2026)

- His ask: «اجعل عنصر البحث يُظهر الاقتراحات… مثلًا عندما تضيف wifi lehsen يظهر لك كل شيء مشابه لكتابتك، وهل يمكن أن تكون
  فيه ميزة البحث بصورة». His choices: suggestions of **devices + customers + reps**; pictures of **a KIT label, a screenshot
  with an email or a name, a payment receipt**.
- `lib/searchSuggest.ts` `suggestSearch`: under the home search while focused, up to 8, closest first - a field that
  starts with the query, holds it, holds it with the spaces taken out, holds every word in any order, else one or two
  typos away (`fuzzyMatches`); the matching field shown under the name; hidden reps' customers left out. A device opens
  the home search on its email, a customer his menu, a rep the search on his name.
- 📷 in the search field: the picture (resized to 1600 px) → `readImageText` (plugin `readImageText`: ML Kit text
  recognition, bundled Latin model, on the phone, no internet) → `imageQueries` (emails, KIT / serial numbers, phone
  numbers' last 8 digits, then the lines) → the best suggestions of all of them. Android app only (ML Kit reads Latin
  letters and digits - Arabic names in a picture are not read; their phone numbers / emails are).


## 🕘 Home opens on «آخر جهاز» + 🤝 a category for every rep (Oct 30 2026)

- His ask: «اجعل عندما أضغط على الرئيسية تظهر آخر جهاز دائمًا، اجعل آخر جهاز هو الخيار الأول». The home starts with
  `statFilter = "recent"` (the desk's devices page still shows all); tapping «الرئيسية» while home
  (`HOME_RESET_EVENT`) clears the search / day / customer and goes back to «آخر جهاز». A search reaches every device,
  not only the recent ones. Tapping the ring again still turns it off (the expired / near-expiry view).
- His ask: «لكل زبائن مندوب - حتى لو لم يكونوا عنده، هم عندي الآن، لكن في الأصل للمندوب - أن يظهر اسمه فوقهم، وأن
  يظهر تصنيفهم: لكل مندوب تصنيف يُجهَّز تلقائيًا». `clientRepOrigins` (lib/repDebts.ts): the current rep, the reps of
  his live devices and the reps of his past segments, newest first. On the clients page the rep name(s) show over the
  customer and each rep gets an automatic chip «🤝 <name>» (filters over all customers, mine and the reps').
  The «زبائني / زبائن المندوبين» owner filter is unchanged (`clientRepIds`).
- Category chips: very small, **two rows, five to a row** on screen; more slide sideways (`--chip-cols`).

## 📄 The rep's automatic statement goes on ANY change (Oct 30 2026)

- His report: «ما زالت عمليات المندوب لا تظهر - اجعل أي تعديل على أي عملية أو حذفها أو إضافتها تُرسل للمندوب». The
  automatic statement only compared row keys, so an edit (e.g. «زيادة على الدين القديم», a changed amount or note)
  or a deletion sent nothing.
- Now `repSentRows` stamps every «ما عليه» row (key, date, amount in its own currency, device / note) and
  `repStatementChanges` tells added / edited / removed against the last statement sent; any of them sends the PDF
  with a caption «📄 كشف حسابك - ➕ … · ✏️ عُدّلت عملية · 🗑️ حُذفت عملية» plus the date and amount of each edited /
  deleted row. A rate change is never an edit (amounts in their own currency). A new «تصفير» of his account starts
  again silently (`starnet.repAutoStatementReset`). Still only for reps with «📄 كشف بعد كل عملية» on and linked to the bot.

## 👤 The device's customer field: edit, a number without a name (Oct 30 2026)

- His ask (a screenshot of the device dialog's «👤 الزبون»): «أضف خيار تعديل زبون من هنا، وأضف يمكن إضافة رقم زبون بدون
  اسمه». His choices: **«✎ تعديل» beside the chosen customer** (name + phone in place; his limit / currency / categories
  stay); **a customer with only his number** shows the number as his name with a small «بلا اسم» (`Client.noName`,
  `name` holds the digits until a real name is typed - a new name clears it), plus a «❔ بلا اسم» category on the
  clients page (only while there are any). From my suggestions he took: **«➕ أضف هذا الرقم كزبون»** when a searched
  number has no customer; **the country code picked by itself** from a number typed with its code (`detectPhone`: «+» /
  «00», or 10+ digits starting with a known code; a short local number such as a Mauritanian 8-digit one stays local);
  **each customer's devices and balance in the list** (`clientPickerInfo`: his live devices' ledger per currency).
  He did not pick «استعمل اسم Starlink». Code: `lib/clientPicker.ts` (+test), `ClientPicker.tsx`, AccountDialog /
  HomeView wiring. A customer «بلا اسم» never fills the device's name.

## 📉 «خسائر ومصاريف العمل» (Oct 30 2026)

- His ask: «أريد إضافة شيء اسمه الخسائر أو المصاريف - خسائر الأجهزة أو مصاريف تخص العمل - أي مصروف أسجله مثلًا من
  أرباحي، أو أجمع المندوبين، أو أضيف مندوبين مخصصين من المصروفات مثل الإعلانات». His 5 answers: **inside «حسابي»** (a
  3rd tab «📉 خسائر العمل» beside الدخل / المصروف); a shared expense is split **equally** between me (optional) and the
  reps ticked («كل المندوبين» ticks all; the cents stay with me, or the last rep when I'm out); a rep's share is
  **taken off his profit** («ربحه»); **a ready list + his own kinds** (خسائر: جهاز ضائع، جهاز معطّل، خسارة بطاقة،
  غرامة · مصاريف: إعلانات، نقل وشحن، رصيد الهاتف، أدوات ومعدات; long press adds / removes, tree
  `starnet_business_expense_tree_v1`); **where the money left - his choice each time**: الكاش (a linked cash-out of the
  whole amount, `sourceKind: "business-expense"`), a bank / wallet of «حسابي» (`businessExpenseFlows`), or nothing (a
  loss only).
- Model: `lib/businessExpenses.ts` (+test), `starnet_business_expenses_v1`. Shares locked on the record. Each rep's
  share = a `profitTransfer` write-off with `expenseId` (id `<expense>:<rep>`, note «📉 نصيبك من …», rates locked),
  remade on edit and removed with the expense; his statement reads «📉 نصيبه من مصروف»; on the reps page it can't be
  deleted alone («يُعدَّل أو يُحذف من حسابي»). **Only my share** is a business expense in «الصافي» (`netProfit`
  `businessExpenses`, category «📉 <kind>») - the reps' shares already lower what I owe them.

## ⏰ A reminder button in a device's browser (Oct 30 2026)

- His ask (a Billing screenshot): «أريد إضافة زر تذكير هنا مثل تثبيت ذاك». His choices: **quick times + a time he
  picks** (بعد ساعة · بعد 3 ساعات · غدًا 9 صباحًا · بعد يومين · «📅 وقت أختاره» = date then time); **a phone
  notification with sound** that opens the app's home searched on the device, **and** it shows on the reminders page
  («⏰ تذكيراتي», due first) and on the device's card (one amber line) **until «✓ تم»**; **a note + ready ones** (ادفع
  الفاتورة · تأكد من الدفع · تابع الزبون · زامن الجهاز).
- Native: the amber ⏰ tab under 📌 (`starnet_remind_handle`), `DeviceReminderTime` (pure, JUnit), `DeviceReminderStore`
  (app prefs `starnet_device_reminders`, a phone convenience like the codes log - not in the backup; done ones kept 7
  days), `DeviceReminderReceiver` (AlarmManager exact when allowed, else inexact; rung through `AppEventNotifier`;
  re-set after a restart / update by `TelegramBootReceiver`). Plugin `listDeviceReminders` / `doneDeviceReminder`.
  Web: `lib/deviceReminders.ts` (+test), the reminders page section, `AccountCard` `reminder`.

## 👥 The link becomes a team: «المسؤول 2» (Oct 31 2026)

- His ask: «أريد تعديل التطبيق لي المسؤول 2 أن يمكنه أن يسجّل الأجهزة، ونسخته نفس نسختي، ويرسلها لي، وأن أسجّل الأجهزة
  وأرسلها له مثل المزامنة». His choices: **everything like me** (a full copy - devices, customers, debts, reps, store,
  «حسابي», profits); **a team of several devices** (his phone + the laptop + المسؤول 2's phone, more later) - not the
  laptop's place; **Starlink sessions carried, encrypted**; **all three**: the mark «🔗 سجّله <name>», a notification for
  every new device or money operation, and the log «📜 ماذا وصل من الفريق».
- `lib/deviceLink.ts`: members (`memberId` + his `name`) instead of phone / laptop; an older link reads as members
  «phone» / «laptop» (their old paths) and its one cursor becomes `cursors[other]`. Team list sealed at
  `starnet/{space}/team/members` (each member adds itself; re-read every 5 min - every minute since Nov 5 2026 -, every round while alone); each member
  reads every other's head + batches; the remote ops of several members are sorted by time (the later change of one
  record wins). Any member gives «📋 رمز الربط»; a joiner (`joinAsMember`, his name for it) has its data replaced by the
  team's (every member's history is replayed). Firebase free reads: ~1 head read per other member per 20 s round.
- `lib/teamActivity.ts`: what the applied ops were (devices, customers, reps by name; ledger / settlements / الكاش /
  invoices / balances / business expenses by amount), the marks (`starnet.deviceLinkOrigins`, on the device card and
  each ledger entry), the log (`starnet.deviceLinkLog`, 300), one phone notification per round (`notifyPhone`).
- `lib/teamSessions.ts` (in `DeviceLinkRunner`, every 30 min): a device's cookies sent when new, or changed and 6 h after
  its last send; per member an index (device → when) and one doc per device, sealed; taken by itself only where this
  phone has no session for that device (a working one is never written over); «📥 خذ جلسات الفريق» takes every newer
  one; what came in is not sent back. Bots and the phone's own settings (`starnet.*`) still stay on each phone.

## 🚫 A debt is always a customer's (Oct 31 2026)

- His report (the «إضافة» tab with «على: 📡 الجهاز / 👤 الزبون»): «لماذا هذا تسجيل دين على الجهاز… هو تسجيل الدين فقط
  على زبون، وإن كان الجهاز بدون زبون لا يمكن تسجيل دين عليه أبدًا، إلا في حالة المندوب الحسين لأن زبناءه عنده… ولكن
  الجهاز بدون زبون كيف سنتبعه». His choices: **a device with no customer can't take «عليه» - the account window says
  so and offers the customer picker right there** (pick / add → the device is linked → record); «له» stays allowed;
  **the exception: every rep with «🔒 زبائنه عنده فقط»** (like الحسين) - his devices take debts without a customer
  (they are his); **the «على: الجهاز / الزبون» choice is removed - always on the device** (it shows in its customer's
  account; this replaces his Oct 2026 choice «اختيار الجهاز / الزبون»).
- `debtNeedsClient` (lib/ledgerModes.ts, tested); LedgerDialog `needsClient` + ClientPicker; the browser's «⏳ سجّل
  الشحن» on such a device pins it instead («بلا زبون - اربطه بزبون ثم سجّل الشحن»).

## 🚫 A duplicate KIT is blocked + 🤝 a rep's part of a customer's debt is shown (Oct 31 2026)

- His report (two cards of one dish - «عمار» on a rep and «Oumarabdellahi@gmail.com», one KIT, 45,000 أوقية on each;
  the edit form warning «مسجل من قبل على الجهاز «عمار»»): «سجّلت على زبون دينًا بقيمة 45,000 ولكنه مكرر… ولكن لم يظهر في
  سجل الزبائن أبدًا». Asked, he said the customer «هو هنا عندي زبون مندوب وعندي زبوني» and chose **«امنع حفظ جهاز بـ KIT
  مكرر»**.
- Why it vanished: a debt on a rep's device is the rep's (`ourDebtLedgerForClients` leaves it out of the customer's
  balance - it is in the rep's account). Now the customer's card says it instead of hiding it: «🤝 على أجهزته عند
  المندوب (<rep>): عليه 45,000 أوقية - في حساب المندوب، لا في رصيده هنا» (`repHeldBalance`, lib/repClients.ts, tested;
  `fullLedgerStore` on the clients page). Moving it onto the customer = taking the device off the rep (unchanged rule).
- `kitDuplicateBlock` (lib/duplicates.ts, tested): a KIT already on another device of mine stops the add / edit save
  with «🚫 هذا الـ KIT مسجّل على الجهاز «X»…»; the other duplicates (email, name, phone) still only ask.

## 💱 Every rep in his one currency (Oct 31 2026)

- His report («📂 حسابات الحافظ»: حساب الأوقية 45,000 · حساب الربح 36,120.76 سيفا, and the profit form offering سيفا /
  أوقية): «لا تجعل للمندوبين تظهر عملات مختلفة، لكل حساب عملته الخاصة، وحتى لو ضغطت أنا سيفا لا تتغير هنا عنده - تجعل
  عملته ثابتة، مثلًا هذا يعرف فقط الأوقية، لا تغيّر إلى سيفا ولا تظهرها له».
- `repCurrencyOf` (lib/repWallets.ts, tested): his «عملته» (`defaultCurrency`, set in his edit form), else the one most
  of his operations are in (`autoCurrencyOf("rep")`); null = none known → the page's أوقية / سيفا toggle as before.
  The reps page gives each rep card its own `FxContext` in that currency (profit, statements, PDFs, the settle form's
  default), `RepAccountsPage` fixes the profit form to it and hides the other money account while it has no records
  (`visibleWallets`, and its «↪️ إلى …» action), and `RepAutoStatementRunner` sends his statement in it. «ما عليه»
  stays in each record's own currency (never converted).

## 🔗 A small gap onto the open D (Oct 31 2026)

- His report (a card: «غير مدفوع لستارلينك: 45.3 $», Starlink ARS 76,125.01 ≈ 51.73 USD): «45.3 كان دينًا قديمًا وصارت
  الآن 51.73 - أريد إضافة الفرق ليصبحا 51.73». The «فرق … · الدين» chip only shows a gap over max(5 $, 25 % of the open D)
  (a rate move otherwise) - 6.43 $ on 45.3 $ stayed hidden. Now `smallGapToGrowUsd` (lib/previousDebt.ts, tested): with
  an open D and the big chip not shown, a gap ≥ 1 $ gives a quiet chip «＋6.43 $ إلى D» (only when `planGrowOpenD` can
  grow one) that opens the same sheet - «🔗 أضفه إلى D المفتوح» (old D's rate, customer raised at the same price).

## 🔢 A code field opens the number pad (Oct 31 2026)

- His screenshot (Starlink «التحقق بخطوتين», the full keyboard up for «رمز المرور»): «أريد هذا المكان أن تظهر فيه فقط أرقام
  كبيرة لأضيفها بدون كتابة». `LoginAutofill.NUMPAD_SCRIPT` (every page of the real Starlink site in a device's browser,
  watching 10 min): a visible text / tel / number field described as a code (code, otp, passcode, verification, رمز -
  never كلمة / بريد / password / email) gets `inputmode=numeric` + `autocomplete=one-time-code`, refocused if it held
  the keyboard. The automatic code reading from the mail is unchanged.

## 🗑 A trashed device's debt leaves the customer's balance (Oct 31 2026)

- His screenshot (the customer with the duplicate device, «المبيعات 87,700 · المتبقي عليه 45,000», his statement showing only
  the 42,700 charge and its 42,700 «تسوية · له»): «هذا الذي كان عليه حسابان واختلط، وحذفت أحد الأجهزة وبقي هنا». The clients
  page passed every device, the trashed one too, into `computeClientCombinedTotals`, while the statement only listed live
  devices - so the deleted duplicate's 45,000 stayed in the totals with no row to explain it. Now `lib/clientAccount.ts`
  leaves out a device with `deletedAt` (totals and statement, every caller: card, «تصفير الحساب», «حسابي» debts) - a
  device restored from the trash brings its operations back (tested).

## 💱 The «فرق» chip's price in أوقية and سيفا (Oct 31 2026)

- His screenshot (a card with «فرق 4.97 $ · الدين»): «اجعل البطاقة تُظهر الدين فرق 4.97 مثلًا، تظهر فوقها بسعره بالأوقية
  والسيفا، ويكون هناك زر عين تخفيهم أو تظهرهم، ويكونان صغيرين جدًا جدًا». Above the «فرق … · الدين» chip (and the small
  «＋X $ إلى D» chip), a very small line: the gap × today's registered rate (أوقية, سيفا - `gapInLocalCurrencies`, whole
  units, a currency with no rate left out) and a 👁 / 🙈 button. Shown or hidden on every card at once, remembered on the
  phone (`starnet.gapPricesHidden`, not backed up). Display only - nothing is recorded or locked.

## 🔗 A gap onto the open D: dollars only first (Oct 31 2026)

- His screenshot (a زبون الحسين device, «الدين · 12.5 $» sheet, «D يصير 35.05 $ · الزبون يصير 12,435 سيفا»): «أريد أن يأتي
  دين على دين سابق بدون زيادة المبلغ، فقط دولار على دولار». The sheet's first 🔗 choice is now «أضفه إلى D المفتوح - دولار
  على دولار»: Starlink's cost on the open D grows by the gap, the customer's amount and sale rate stay
  (`planGrowOpenD(entries, gap, false)`, `grownBy.amount` 0 - the profit takes the gap). His Oct 25 way (the customer raised
  at the same price) stays as a quieter second choice «أضفه إلى D ويزيد على الزبون».

## 🔔 The money bot's operation messages: one clear message per operation + ✅ / ❌ (Nov 1 2026)

- His brief «تطوير رسائل بوت STAR NET الأموال - نسخة محسنة وواضحة ومتطابقة» (one message per operation, the same shape
  for all, the amount alone in the middle, before / after, a result, two buttons) + his choices: **the rep rates** in his
  money bot; the wording is **«عليك / لك»** (the rep reads it); **«❌ غير جيد» also reaches his own bot at once**.
- `lib/repOpMessage.ts` (pure, tested): header «🔔 STAR NET | حركة مالية جديدة / دفعة مستلمة / ربح جديد / خصم من الربح»,
  «🗓️ dd/mm — hh:mm ص/م» (the record's createdAt), «📧 <code>email</code>» (+ «📡 name» when it differs), the account
  («🟠 حساب شخصي»…), the operation (`repRowLabel` / the named account's kind + note), «━━━», «<b>💵 العملية: X</b>» (no
  sign - the result line says the direction), «📊 الرصيد قبل» / «💰 الرصيد بعد» (+ عليك / لك / ✓), «النتيجة» (زاد / نقص
  ما عليك, زادت / نقصت أرباحك, سُدّد ما عليك وصار لك, انتهى ما لك وصار عليك). Each currency its own block; سيفا / فرنك whole,
  أوقية cents. Telegram HTML (escaped); a rejected HTML goes again as plain words (`TelegramText.stripHtml`).
- **The figures:** `after` = the account's running balance right after the operation - the same `buildRepPeriodStatement`
  / `repLedgerLines` running sums as «كشفي» and «📂 حساباته»; `amount` = what it did (+ = لك); «قبل» = after − amount = the
  previous line of his statement (tested along a real account's lines).
- **Once each:** every operation is marked sent right after ITS message is queued (`starnet.repBotSeenOps`), so a failure
  half-way never repeats the earlier ones; up to 5 per round (oldest first), then «… و N عمليات أقدم - 📊 كشفي».
- **✅ / ❌:** `rt:g|b:<token>` (FNV of rep + operation id, 8 hex). The phone's service (`TelegramRatings.java`, JUnit):
  the same choice again does nothing (remembered per chat), a change is recorded; the chosen button gets «✓»; the tap
  goes to the app (inbox `repOpRating`: who pressed, when, the message text); «غير جيد» → `tellOwner` (his bot + the
  phone's bar) at once. The app (`lib/repOpRatings.ts`, `starnet_rep_op_ratings_v1`, tested): «جيد» = a quiet line in
  🔔; «غير جيد» = an open flag → `RepOpFlagsBanner` (red pulsing «🚨 N للمراجعة «غير جيد»» above the bottom bar on every
  page, not closable) → sheet with who / when / the message → «✓ راجعتها». A later «غير جيد» on the same operation opens it
  again; a change to «جيد» closes it. History of every change kept.

## 🧾 Paying a D shows all its details (Nov 1 2026)

- His screenshot («تسديد D لستارلينك» with only «فاطمتو 11.34 $»): «اجعل عندما نضغط على D لدفع الفاتورة تظهر كل التفاصيل من
  سعر وتاريخ وربح». Each D in the pay sheet now shows 👤 the customer (· 🤝 the rep), 📅 the D's date (منذ N يوم), 💵 the
  customer's price in its currency (≈ $ at its locked sale rate), 💲 Starlink's cost (+ its own currency, + «يُدفع الآن» when
  a different amount is typed) and 📈 the profit in $ and ≈ أوقية at today's rate (the one locked on payment), green /
  red. `dPayDetails` (lib/starlinkDebt.ts, tested): profit = expected profit + recorded cost − what is really paid
  (= sale − paid), so it follows the typed «ما خرج فعلاً» live. Display only - the settle itself is unchanged.

## 🔍 The reps' customers never «vanish» from the clients page (Nov 1 2026)

- His report (screenshots: «الزبائن 149» but «الكل 141», and the device card of «مطاحن الوسطي»): «لماذا هذا الزبون لا يظهر
  عندي». The clients page starts on the owner filter «👤 زبائني» (`owner = "mine"`), which leaves out every customer
  whose devices are with a rep (`clientRepIds`) - and the search searched only inside it. Now a typed name / number
  searches every customer (`base = rows` when there is a query), and under the total a line «🤝 N من زبائن المندوبين غير
  ظاهرين هنا · اعرضهم» switches the filter to «الكل». The default stays «زبائني».

## 💳 Paying Starlink's cost from the card while recording the charge (Nov 1 2026)

- His screenshot (the device's «➕ إضافة» with «تكلفة اشتراك Starlink» 83.5 USD and the «D» box): «أضف مكان دفع هنا لي أن
  يمكن أن يدفع من هنا تلقائيًا». The D box became three choices (`LedgerDialog`, `.ledger-pay-choice`): «⏳ D - لم أدفع
  بعد» (default, as before), «💳 دفعتها الآن من بطاقة كاش» (settled at once with `paidVia: "card"` - the card's
  balance, derived by `listCardPayments`, goes down by the cost; a line shows the amount taken and the balance after,
  red when it isn't enough - it may go negative, like «تسديد D») and «✓ دُفعت من مكان آخر» (settled, not from the card -
  the old unticked D). The profit is locked that day either way (as before).

## 🤝 Reps: له green / عليه red, a folded statement, and the cards' order (Nov 1 2026)

- His screenshot (يب هنكال's «الكشف»: «📡 ما عليه الآن · له 35,000» in red, «📈 ربحه الآن · عليه 56,924.48» in orange, a
  row «🧹 تصفير الربح · تلفون -140,000»): «اجعل عليه أحمر وله أخضر، وكلمة له وهو عليه هناك مغالطة، واجعل يمكن التحكم في
  تصنيف المناديب (his choice: **ترتيب البطاقات**)، واجعل كشف حساباتهم يظهر بضغطة واحدة: المتبقي واضح، يعني زر طي».
- `RepNowBlock`: every part of the balance is colored by its side (`balanceParts` tone: له → `--green`, عليه →
  `--red`, 0 → muted) in both blocks; the debt block's title follows the side («📡 ما له الآن» / «ما عليه الآن» /
  «حسابه الآن»). The balance stays in view; «▾ 🕒 عمليات آخر 24 ساعة (N)» folds the table (closed by default; tapping
  the head opens it too).
- **The wrong word:** a «➖ عليه» from his profit (profitTransfer without `toDebt`) read «🧹 تصفير الربح». Now only one
  whose note starts with «🧹» (what «🧹 تصفير الربح» saves) is called so; the rest read «➖ عليه في ربحه» (+ its note);
  a note equal to the label is not repeated (`repRowText`, tested).
- **↕️ Order** (`lib/repOrder.ts`, tested; `starnet.repSort` / `starnet.repOrder`, this phone's view setting): ✋ ترتيبي
  (default; «✎ رتّب» sheet with ▲ ▼, a rep not placed yet goes after, by name), 🔤 بالاسم, 📡 الأكثر أجهزة, ⚖️ الأكثر عليه
  (his `repPosition` net in أوقية).

## 💱 The rep's «ما عليه الآن» one block per currency · 🏠 a RES bubble (Nov 2 2026)

- His screenshot (الحافظ's «الكشف»: a «سلفة عبر سداد» −40,000 أوقية among the سيفا renewals, before/after carrying both
  currencies): «لماذا ظهرت عملية العملة هنا بين عمليات التي عليه، اجعل لها خانة خاصة بها». `splitTableByCurrency`
  (lib/repStatementDoc.ts, tested): «📡 ما عليه الآن · سيفا» and «· أوقية» blocks, each with its own balance and only
  the operations that moved it (before / after in that currency alone); one currency = one block as before.
- His screenshot (a Residential device, «زبون الحسين», chips «ملغي» + «نشط»): «هنا مازالت تظهر ملغي ونشط القديمة». The
  service bubbles knew only ROM / 100G / SIS / STOP, so a home plan fell back to the old chips. New kind **RES** (green;
  Residential / Residential Lite / Local Priority / Standard): «RES ← RES», «RES ← STOP 11/04» when it ends - the old
  «ملغى» / «نشط» / plan pill hide as for the others (`serviceBubbles`, tested). An unknown plan name still shows nothing.

## 📥 A rep's device he deleted comes again (Nov 2 2026)

- His report (a notification «المندوب المسوال 2 أرسل تسجيلاته…», the reps bot answering «✓ وصلت تسجيلاتك - لا شيء جديد فيها
  (كل شيء ثُبّت أو رُفض من قبل)»): «المندوب أرسل لي نسخة، لكن الجلسة فيها غير صالحة فحذفتها عندي، وعندما يرسلها مرة أخرى لا
  تنزل عندي أبدًا». Every decision is remembered by the item's exact version (`RepDecisions` hash), so an approved device
  he then deleted was «decided» forever, and a device in his trash matched the rep's record (nothing offered).
- Now (`ownerReviewView` + `isItemWaiting`, lib/repChanges.ts, tested): when reviewing, a device in his trash counts as
  not there, and a **new device he approved and no longer has** is waiting again. Approving it installs it fresh (with the
  file's new Starlink session) in place of the trashed copy - only those ids leave the trash, the rest of it stays. A
  device he ❌ rejected stays rejected (unchanged).

## 🔑 A rep's file carries the session of every device in it (Nov 2 2026)

- His report: «المندوب المسؤول 2 عندما يرسل، الجلسات لا تأتيني مسجّلة». Only the devices the rep CREATED carried their
  Starlink session (`newDeviceIds`), and only those were imported on approval - a device he re-signed into arrived signed
  out. Now (`sessionDeviceIds`, `sessionsFor`, lib/repChanges.ts, tested): every device in the file carries its session
  (+ mailbox); on approval each approved device's session goes in - except a device the operator already has AND is
  signed into (his own session stays; the rep's only fills an empty one). Both sides are told the count: the rep on
  receipt «🔑 جلسات Starlink في الملف: N من M» (missing → «افتح الأجهزة الناقصة وسجّل الدخول ثم أعد الإرسال»), the
  operator on approval «🔑 جلسات Starlink: N من M». The rep's phone needs this update too (it builds the file).

## 💱 The أوقية rate in «إضافة رصيد» · 🏷️ an optional device name (Nov 2 2026)

- His screenshot (a client's «إضافة رصيد»: عليه 600,000 فرانك = 120,000 سيفا): «أضف هنا يمكن التحكم في سعر مقابل الأوقية».
  Under the amount (`BalanceForm`): «≈ X أوقية · بسعر 1,000 سيفا = Y أوقية ✎ غيّر» (`mruQuoteFor`, the same `PairRateEdit`
  as the card's net line); «✓ حفظ» sets the registry's سيفا rate from now on (`setPairRate` → `foreignRateFromQuote`) -
  nothing is locked on the entry (balances stay per currency; only the أوقية view uses it). Shown for سيفا / فرانك / دولار,
  not for أوقية.
- His screenshot (add device, «اسم الحساب / البطاقة *» holding the email): «اسم الحساب اجعله غير ضروري». The field is
  optional (no *, «اختياري - فارغ = الإيميل»); empty → the device is named by its email, else its KIT, else «جهاز جديد»
  (`fallbackDeviceName`, lib/deviceDisplay.ts, tested).

## ✋ The device browser's buttons on a long press · 🗂️ «البطاقة» · ✎ every operation of «📂 حساباته» (Nov 2 2026)

- His screenshot (a device's browser) and his choices («زر جديد «بطاقة الجهاز»», «بالضغط المطوّل فقط»): every button of the
  device browser - the bottom bar (مزامنة، إغلاق، الرئيسية، تحديث، رجوع) and the top (📧 البريد، 🧪 لقطة، 💳) - acts on a
  **long press only** (`BrowserBar.onHold`, a haptic tick; a short tap toasts «✋ اضغط مطولًا»). The mailbox browser keeps
  plain taps. New top button «🗂️ البطاقة»: back to the app on THIS device's card (`DeviceCardRoute`, JUnit: the home
  search «/?q=<email or name>», the same route a 🔔 device notification opens; the page stays open behind, like الرئيسية).
- His screenshot (يب هنكال's «📂 حساباته» ← حساب الربح): «أضف لكل العمليات الوصف، وأضف لهم التعديل والحذف، وكل شيء من
  المحاسبة». Each line shows its note (when the description doesn't) and «✎ التفاصيل · تعديل · حذف» → the rep card's own
  sheet (التاريخ، العملية، قبل / الحركة / بعد) → «تعديل العملية أو حذفها». Profit operations (له / عليه في ربحه، من ربحه
  إلى حساب، 🧹) were delete-only: now also ✎ amount, day and description (`ProfitOpEdit` → `updateRepSettlement`; kind and
  locked rates stay). A store invoice line stays read-only (edited in the store); an expense share stays in «حسابي».

## 🔁 A rep's recordings stop coming back after every sync (Nov 2 2026)

- His screenshot («تسجيلات المندوبين»: a long list of «📡 جهاز جديد … ⚠️ مسجّل عندك من قبل (نفس الإيميل)»): «دائمًا يتكرر
  الإرسال من المندوب». A ✅ / ❌ was remembered by the device record's full hash, and the rep's own Starlink syncs rewrite
  balance / status / last read (SYNC_FIELDS) - every sync made each device a «new version», so rejected ones came back.
  Now a device's version is `repDeviceVersion` (lib/repWorkspace.ts: without the sync's, the phone's own and the money
  fields), the same on both phones: the operator's decision (`RepItemPart.hash`; the old full hash kept as `legacyHash`,
  so earlier decisions still count) and the rep phone dropping what was rejected. It comes back only when the rep
  himself changes the device (name, email…). Tested.
- «❌ ارفض كل المكرّر (N)» in the review: every «مسجّل عندك من قبل» item rejected in one tap (his own devices stay).
- Devices already in his list whose rep version changed since an old decision show once more - one «ارفض كل المكرّر»
  and they stay away (the rep's app needs this update too, to drop them on his side).

## 🖼️ The statement picture opens the customer's own WhatsApp chat (Nov 3 2026)

- His ask: «اجعل عندما أضغط على إرسال صورة الدين تفتح واتساب الشخص تلقائيًا إن كان مسجّلًا». «🖼️ صورة الكشف» on a party
  card passes his saved phone: the picture goes through the new native `shareImageToWhatsApp` (written to
  cache/starnet_share, CaptureFileProvider) as ACTION_SEND to WhatsApp (or WhatsApp Business) with `jid` =
  «<digits>@s.whatsapp.net» - his chat opens with the picture attached (`WhatsAppShare`, JUnit). No usable number, no
  WhatsApp, or an older app → the share list as before.

## 📲 The update downloads itself in the background (Nov 3 2026)

- He asked «الا يمكن ان تكون تثبيت تطبيق اسهل». Told him a silent install is impossible outside Google
  Play (Android always asks «تثبيت» for an app installed from a file); he chose the first proposal:
  the app finds the update and downloads it alone, then one tap opens the installer.
- The check runs every 3 hours (was 6); the update found is remembered (`starnet.updateFound`,
  `knownUpdate`) so the banner stays on every open until that build is installed.
- On Wi-Fi only (an unmetered network) the APK comes down in the background
  (`prefetchAppUpdate` → `AppUpdateInstaller.prefetch`, a `.commit` file beside the APK names its build).
  On mobile data nothing downloads alone - his tap downloads as before.
- Ready → green banner «📲 التحديث جاهز - اضغط تثبيت»: the tap opens Android's installer at once
  (the ready file is used whatever its age). A tap during the background download waits for it.
- Play Store (the bigger alternative: a developer account, review, a new signing key and a
  reinstall) was not chosen.

## 💰 The device browser writes its balance on top (Nov 3 2026)

- His ask (with a Billing screenshot, «Balance Due ARS 140,000.00»): «اريد عندما ادخل اي جهاز يقرأ
  تلقائي رصيد الذي عليه ويكتبه فوق».
- Opening a device's browser by hand: once it is signed in, `BalancePeek` reads Billing in a second
  WebView of the same profile hidden behind the page (his page never moves), and the toolbar's
  subtitle under the device name says «💰 عليه ARS 140,000.00» (red) / «✓ لا شيء عليه» (green) /
  «💰 له …» (a credit) - `BalanceLine`. The read is saved to the device like a «مزامنة»'s Billing
  read (the card's balance updates).
- Not on an auto-sync / cancel / activation window (they read or act themselves), not during a 429
  pause. A limited email: «💰 بريد محدود - لا يظهر فيه الرصيد». Coming back to an open window
  reads again unless the last read is under 2 minutes old. A «مزامنة» passing Billing updates the line too.

## 🤫 Sync runs are quiet · ⏹ stop from the green line (Nov 3 2026)

- His ask: «اشعارات تحديث الاجهزة تظهر تحت لا اريدها ان تظهر تحت اجعله صغير جدا وشفاف جدا تكاد ترا»
  and «الخط الاخضر اجعل عندنا اضغط عليه يمكن ايقافه».
- In an auto-sync run (EXTRA_AUTO_SYNC) the device browser shows no toast at all (start, «تم التحديث»,
  nothing found, signed out, stuck) - the app's green line reports each device. A sync he starts
  by hand in a browser keeps its toasts.
- «التالي» between two devices (`SyncQueueBar`) is no longer a bar at the bottom: a tiny pill under
  the green line on the right edge, opacity 0.32 (clear while pressed): «⏭ 3/10 · 8ث» = next now, «⏹» = stop.
- The green line's details carry «⏹ إيقاف المزامنة» while the run works: a visible run stops its
  queue (as «⏹»), a 🌙 background run stops the service (`stopBackgroundSync`); the line ends.

## 💳 Card fill: the DNI box and the number typed key by key (Nov 3 2026)

- His report (an Argentine Starlink «Payment Method» form, Card / Mercado Pago): the DNI/CUIT box got
  the passport, and the card number «لا تقبل» until he deleted two digits and typed them again.
- DNI/CUIT/CUIL/NIE boxes now always get «madrid02» (see the card-fill section above).
- The card number is typed digit by digit (`formInput.ts` `typeKeys`: keydown, keypress, beforeinput,
  input, keyup per digit), so a form that validates only real keystrokes accepts it at once; if
  that doesn't stick, the whole-value `typeValue` is the fallback.

## ✎ Editing a linked entry: the amount is no longer locked (Nov 3 2026)

- His ask (a «تسديد رصيد» on a customer's card, «تعديل الحركة» showing «مقفلة لأن هذه الحركة مخصصة
  بالفعل لدفعة/شحنة أخرى»): «تعديل ليس بجيد اريد يظهر كل شي».
- `EditLedgerEntryDialog` always shows the amount and currency; a linked entry only gets the hint
  «🔗 … يُعاد ربطها تلقائيًا (الأقدم أولًا)».
- Saving a changed amount/currency on a linked entry redoes its links
  (`paymentAllocationStore.ts` `reallocationAfterEdit` / `reallocateEditedInStore`): the old ones go;
  a payment places its new amount oldest-open-shipment first (same currency, this device); a
  shipment's payers each place back what they had on it. A date/note/method edit keeps the links.
  Wired in `LedgerEntryEditor` (customer, device statement, rep) and `LedgerDialog`.

## 💰 The read Starlink balance in أوقية / سيفا on the card (Nov 3 2026)

- His ask: «اريد رصيد المقروء ان يظهر بي الاوقية وسيف صغير ويظهر مخفي ويمكن اظهاره».
- The card's «Starlink:» balance gets 🙈 beside it; tapped, a very small line above it shows its
  price in أوقية and سيفا at today's rates (`gapInLocalCurrencies` on the balance in USD - itself
  when USD, else through its registered rate; nothing when that rate isn't registered). 👁 hides it.
  **Hidden by default**; one phone setting for every card (`starnet.balancePricesShown`).
- Done on the card, not in the device browser's top bar (no room for a second line there, and the
  rates live in the app).

## 🧭 The device browser's top bar tidied · 💰 the balance strip (Nov 3 2026)

- His ask (a photo: «ARS 191,…» cut under a one-letter name): «ازل لقطة الفوق … الدين الفوق المبلغ لا يظهر جيد
  ولا العملات لا تظهر نظم كل الايقونات هناك ليكون متناسقين».
- The balance (BalancePeek) moved off the toolbar subtitle to its own strip under the bar
  (`starnet_balance_strip`): the full «💰 عليه ARS 191,843.16» (red / green), then 🙈; tapped, its
  أوقية / سيفا price (`BalanceLine.local`, the app's rates passed as `balanceRates` when the device
  is opened by hand) in smaller muted text and 👁. Hidden by default, remembered on the phone.
- Top buttons share one look: icon over a small label (🗂️ البطاقة · 📧 البريد · 💳 تعبئة), long press as
  before. «🧪 لقطة تشخيص» moved to the ⋮ menu (still there for misread pages).

## 🚩 A rep's warning on a device reaches the operator by itself (Nov 3 2026)

- His ask: «اريد ان يكون المندوب يمكن وضع شارة او تحذير … مع الوصف … تظهر الفوق … واضحة». His choices: from the rep's
  app («ويصلني بدون يرسل اجهزته») - **automatic, no tap** (over his Firebase, not Telegram); shown **on top of every
  page + on the device card**; gone when **he taps «✓ راجعته»** (the rep is told).
- Rep: long-press on a device card → «🚩 تحذير للمسؤول» (`DeviceNoteSheet` `onFlag`, rep app only) → description
  (≤ 400) → «أرسل» (`RepFlagSheet`). Kept in his outbox (`starnet_rep_flag_outbox_v1`) with «⏳ ينتظر / ✓ وصل»;
  `RepFlagRunner` retries every minute while the app is open.
- Transport (`lib/repFlags.ts`, `lib/repFlagLink.ts`): each rep has a channel (random space + 256-bit key,
  `starnet.repFlagChannels`, phone only) that travels in his copy (`RepCopy.flagLink` with the Firebase apiKey /
  projectId of the team link, else the older live link; absent without a Firebase). He writes each warning
  AES-GCM-sealed to `starnet/<space>/flags/<id>` (the existing rules `starnet/{space}/**`); the operator's app reads
  every channel every 45 s while open, keeps what opens (`starnet_rep_flags_v1`, backed up; the rep id is the
  channel's, never the document's) and deletes the document. Nothing else travels.
- Operator: `RepFlagsBanner` - a red pulsing bar at the top of every page (the page moves down 46px so it hides
  nothing), list: rep, time, device + email, description, «📍 إظهار الجهاز» (`/?q=<email>`) and «✓ راجعته» (sends the
  rep «✓ راجع المسؤول تحذيرك …» on the reps bot). The card shows «🚩 تحذير المندوب: …» while open. A new warning also
  goes to his own bot (`ownerFlagMessage`).
- Nov 3 2026 follow-up «اجعل رصيد الفوق يظهر ايضا دولار»: the strip's shown part starts with the bill in dollars
  («131.52 $ · … أوقية · … سيفا») when the bill isn't in USD (`BalanceLine.local`).
- Nov 4 2026 follow-up (his photo: the rep's sheet «⏳ حُفظ - المسؤول لم يفعّل التحذيرات بعد» on every warning): the
  rep's copy was older than the update, and a copy only went by itself after a change. Now `RepCopyAutoRunner`
  sends a rep **one copy at once** when his phone hasn't got his channel (`repNeedsFlagLink`,
  `starnet.repFlagLinkSent` = the space the last delivered copy carried), even with the automatic copy off, at most
  every 10 min. The rep card (`RepAppCodePanel`) says «🚩 … لم يستلم ربط التحذيرات بعد» or, with no Firebase on
  the phone, «اربط Firebase أولًا». The waiting warnings go up by themselves once the copy is opened.

## 🔀 A device moved to another customer keeps each customer's operations (Nov 5 2026)

- His ask (a customer statement where an older customer's charges sat on the new one): «اجعل عندما ننقل جهاز من زبون
  الى زبون آخر ان لا تنتقل معه عملياته السابقة - لكل زبون يمكن ان تكون له معاملات مع جهاز». His choices: **always**
  (no question at the move); **the device card keeps all its operations** (the split is only in the customers'
  accounts); **from now on only** (devices moved before stay as they are - no guessing from the past).
- Derived, never rewritten (`lib/clientMoves.ts`): every devices' save (`saveDemoAccounts`, `commitDemoAccounts`) that
  changes a device's customer from A records `{accountId, from: A, to, at}` in `starnet_client_moves_v1` (backed up).
  An operation whose `createdAt` is before the first move after it belongs to that move's `from`; otherwise to the
  device's customer now (`entryOwner`). A first link (no customer → A) is not a move.
- The customer's totals and statement (`computeClientCombinedTotals` / `buildClientCombinedStatement` with `moves`, fed
  `clientDevicesWithHistory` = his devices + the ones moved away from him): the customers page and card, «تصفير»,
  «حسابي», debt aging (reminders, reports, today's plan, the finance dashboard), the bot's customer statement, and
  «صفحة الزبون» (`ClientDialog` `allAccounts`). The old customer's «📡 الأجهزة» no longer lists the device; its rows
  stay in his statement.

## 🤲 A handed-over sum is one money-bot message (Nov 5 2026)

- His report (the rep's «ما عليه الآن» table + the money bot showing «+600 · استلمت منه نقدًا · سلّمها المندوب (بوت المال)»):
  «المندوب قال إنه لم يسجّلها، ما هذه الدفعة 600». Cause: a handover pays his customers' devices that still carry his
  debt first (`recordRepMoneyHandover`), the rest goes to his account - one 3,200 became 2,600 (a device of «اخمدو»)
  + 600, and since Nov 1 each part got its own bot message (the statement already folds them - `groupHandovers`).
- Now: `BotLine.group` (= `handoverGroupOf`, the parts' `handoverId`); `mergeHandoverOps` makes the parts of one sum in
  the same account ONE message: the amounts added, «قبل» before the first part, «بعد» after the last, note «🤲 مبلغ
  واحد سلّمته: 2,600 سيفا عن جهاز … + 600 سيفا في حسابك»; every part is marked sent. The operator's 24-hour table
  keeps the parts as rows (each can be opened / edited) with «🤲 جزء من مبلغ واحد سلّمه: 3,200 سيفا» under each.

## 📜 «سجل العمليات»: a number per operation, its source, its photos (Nov 5 2026)

- His ask (after the «600»): «أريد أن أعرف من أين جاءت هذه 600 … أريد لكل عملية رقمًا تسلسليًا، وأن تكون العمليات
  محفوظة مع صورة في التطبيق، كل عملية محفوظة مع كل تفاصيلها». His choices: **each rep counts his own** (#1, #2…), **both
  images** (the app's receipt + the rep's proof photo), **«📜 السجل» on the rep's card**.
- `lib/repOpLog.ts` (`starnet_rep_op_log_v1`, backed up): every operation message the money bot sends (one per
  operation; a handover in parts = one, `ids` = all parts) is logged with `nextSerial` → `logOp`: number, time, account,
  kind, device, figures (before / amount / after), the message as sent, `source` (`opSourceText`: «🤖 من رسالته في البوت:
  «…»» from the request found by the record's `botId` / «rep-<request id>» entry, «🤖 من بوت الأموال», or «✍️ سجّلتها أنت
  في التطبيق»; + the handover's parts), `botId`, `requestText`, `recordId`, the request's `proofFileId`. The message
  shows «🔢 رقم العملية: #N» (`repOpMessage(…, serial)`). What the bot sent before the log is numbered once from
  repOpRatings' kept messages (`importSent`, oldest first, `imported`).
- Photos: the rep's photo is downloaded and kept in the proofs store under `oplog:<repId>:<serial>` (never pruned as an
  orphan); an approved payment's own proof (under its entry) shows too; «📸 تنزيل صورة المندوب» fetches it again from
  the bot. «🖼️ صورة الإيصال» draws `opReceiptDoc` (number, date, account, operation, device, figures, source) as a PNG.
- The rating (✅ / ❌, by whom, reviewed) is read live from repOpRatings by the message's token.

## 📥 The reps' requests made clear (Nov 5 2026)

- His ask: «أريد تطوير واجهة المعاملات التي يرسلها المندوبون» - his choices: the bot's requests («📥 طلبات المندوبين»),
  the problem «غير واضحة».
- Each card (`RepRequestsSection`): `RequestHead` - a coloured badge of the kind (`REQUEST_KIND_META` in
  `lib/repRequestView.ts`: «🤲 تسليم مبلغ لك» / «💵 دفعة من زبون» green, «🏦 طلب سلفة» red, the others blue), «👤 who · when», the
  amount large; «✍️ كتب: «…»» for his words; `RequestOutcome` «✅ عند الموافقة» in plain words: a handover's split
  before approving (`previewRepMoneyHandover` = what `recordRepMoneyHandover` will do: «💳 X تسدّد دين جهاز «…» (من
  زبائنه)» per device + «💼 الباقي في حسابه»), a payment's device and where the money is, a loan sent and owed.

## ⚡ The team link: ~10 s, and the reps' «تسجيلاتي» on both phones (Nov 5 2026)

- His report after linking «المسؤول 2»: «ظهر الفرق ولكن ليس بالسرعة المطلوبة، والمندوب يرسل أجهزته تظهر في الجهاز الأول
  ولكن الآخر لم تظهر» (they wait for approval on the first). His choices: **both phones approve what the reps send**
  (approved on one → gone from the other); **a change reaches the others in about 10 s, even with a window open**.
- Why the rep's devices stopped: the inbox (`starnet_rep_inbox_v1`) holds his whole file with the Starlink sessions -
  one record over Firestore's 1 MiB; its batch was refused, and every batch after it in that round stayed unsent.
  Now a record over 400k characters goes out in parts (`splitOp` / `chunkOps`, `p: {id, i, n}`); the reader joins them
  (`joinParts`): a record whose parts aren't all read yet waits (cursor back before its first part); one whose sender
  finished without the rest (a round that failed half way - it goes again whole, new id) is dropped.
- The reps' codes and bound phones (`starnet.repDeviceCodes`, `starnet.repPhoneKeys`) travel in the link too
  (`LINK_SHARED_SETTINGS`, sealed with the team key; never in a backup) - the second phone opens and approves the files.
  The bots stay on each phone (the one with the reps bot receives; the file reaches the rest through the link).
- Speed: a round every 8 s (was 20 s), the team list re-read every minute (was 5 min - a joiner was unseen that long).
  With a sheet / dialog / field open, a **send-only** round (`runLinkRound(..., { sendOnly: true })`: no reading, nothing
  written here; no Firebase call when nothing changed); the full round runs the moment he is done (checked every 1.5 s).
  Firebase free reads: ~1 head read per other member per 8 s while the app is open.

## 🔐 Team sessions: only a real sign-in counts (Nov 5 2026)

- His report after linking: «المسؤول 2 - كل أجهزته ليست مسجّلة جلساتها» (on the second, joined phone; he is its owner).
  Why: `teamSessions` counted ANY cookie as «a session». The joined phone had opened the devices signed out (Starlink
  leaves analytics cookies), so it never took the team's (only «where I have none»), and it sent those empty ones out
  as its own - newer than the phone's real ones, so even «📥 خذ جلسات الفريق» skipped them (`n.at > sent.at`).
- Now `isSignedInSession`: a session is the ASP.NET sign-in ticket `Starlink.Com.Access.V1…` (non-empty). Only those are
  sent; a device not signed in here takes the newest team session whatever it sent before; an incoming session without
  the ticket is never imported (it would sign a phone out); `cleanSent` drops the empty ones from my sent list and
  rewrites my index, so an older build's empty sessions stop being offered.
- Same evening, «ما زال الهاتف الثاني ليست مسجّلة عنده الجلسات» after the update: the ticket is also recognised as
  `Starlink.Com.Sso` or any cookie of 1,000+ characters (a renamed ticket still counts), and the line under «📥» now
  tells where it stops (`sessionsNoteText`): «🔐 هنا: N مسجّلة · M بلا دخول | من الفريق: K متاحة · أُخذت X | أُرسلت Y»
  (+ «Z فارغة لم تُؤخذ»); a skipped «📥» says why (busy, link off, no other member seen yet) instead of «⏳» forever.

## ⭐ YAHYA is the main phone · deletions wait for him · the copy and the sessions with % (Nov 6 2026)

- His ask: «اجعله أكثر أمانًا، الجهاز الرئيسي YAHYA معروف، والنسخ تأتي مفصّلة خاصة في البداية لكي لا يغلط… وتراه نسبة
  مئوية». His choices: **in a conflict YAHYA wins**; **a deletion from «المسؤول 2» needs his approval** (he did NOT pick
  «YAHYA's sessions are never touched»); the copy: **% + details + a check against YAHYA**; the sessions: **% + the names
  of the devices left signed out, and why**.
- The main member is the one that made the link (`MAIN_MEMBER = "phone"`, `isMainMember`; ⭐ in «👥 الفريق»).
  `merge(..., rules)` (lib/deviceSync.ts): on YAHYA his own change always stays; elsewhere a change from YAHYA always
  wins (the other one goes to «تعارضات»). Only same-round changes conflict; a later edit after receiving his still applies.
- `holdDeletions` (lib/deviceLink.ts), on YAHYA only: a round of another member that deletes a device / customer / rep /
  money record (`isNotableStore`) that exists here, or sends a device to the trash (`deletedAt` newly set), is held -
  ALL deletions of that round (a payment's cash entries with it; auto-posted ones unnamed), its adds / edits go in.
  Kept in `starnet.deviceLinkPendingDeletes` (phone only) with labels; a phone notification. «✓ احذفها هنا أيضًا»
  (`approvePendingDeletion`: applied here, the store confirmed against the mass-deletion guard, then out to the team) /
  «✗ أبقِها» (`rejectPendingDeletion`: the records' baseline hashes dropped, so they go out again and the member gets
  them back). Limit: other edits the member made along with a deletion (e.g. devices unlinked from a deleted customer)
  are not undone by «أبقِها».
- 🔢 Each member's head carries its counts per store, sealed (`sti`/`std`; `storeCounts` over `COUNTED_STORES`); the
  section compares this phone with YAHYA (on YAHYA: each member with him) - «✅ مطابق لـ YAHYA» / «⚠️ يختلف في N», a
  table هنا / YAHYA per store. 📥 «نسخ البيانات من الفريق N%» = batches read / batches written by the others
  (`state.progress`); up to 50 batches per round (was 25).
- 🔐 Sessions: fetched 6 at a time with `onProgress` (bar «نقل الجلسات N%»), the round limited to 4 minutes (the button
  never stays «ما زال ينقل»); `missing` = the devices still signed out here with a reason (`none` not signed in on any
  other phone / `empty` / `stale` taken before and not working / `failed`), listed by name «📵 أجهزة بلا دخول هنا».

## 🧾 The rep's receipt: its reference read, never recorded twice (Nov 7 2026)

- His screenshot (a «🤲 تسليم مبلغ لك» 15,000 سيفا with a huge Orange Money receipt of 75,000 CFA): «أريد أن تكون صورة
  العملية ظاهرة ولكن أصغر، وأن يمكن قراءة référence العملية، وكل عملية يكتب ريفيرانسها لكي لا ترسل لي نفس المبالغ
  مرتين». His choices: **a reference (or the same picture) already used locks the approval**; check **the amount**
  (**«سيفا هي ×5 مع الفرانك»: 1 سيفا = 5 فرنك CFA** - 15,000 سيفا = 75,000 CFA matches), **the date (more than a day
  before his request)**, **the same picture**, and **tell the rep in the bot at once**; the picture **small with the
  reference beside it**.
- `lib/receiptCheck.ts` (pure, tested): `parseReceipt` (reference by its label - Référence / Transaction ID / رقم
  العملية… - or the best letters+digits token, its broken last digit joined back; amount + unit CFA/XOF/FCFA or
  MRU/UM/أوقية, «Montant» first; date d m yyyy [à hh:mm] or yyyy-mm-dd), `checkReceiptAmount` (CFA ÷ 5 → سيفا),
  `receiptIsOld`, the registry `starnet_receipt_refs_v1` (`ref:<REF>` / `img:<sha256>` → the first request; a
  rejected request frees it). `lib/receiptReader.ts`: each pending payment / handover with a photo is read once
  (3 download tries) by `ReceiptReaderRunner` (layout) - only on the phone with the bots (Telegram download; ML Kit
  `readImageText`); the photo is cached as proof `req:<requestId>` (kept from pruning while pending); a second use →
  `receiptDup` on the request + «⛔ … أُرسل من قبل - لن يُسجَّل مرة ثانية» to the rep in the bot it came from.
- The card (`RepReceiptBox`): a 92×120 thumbnail (tap → full screen, pinch zoom), 🔖 / 💰 ✓ or ⚠️ / 📅 ⚠️ beside it;
  `receiptLocked` disables «✅ تسجيل الدفعة» / «✅ استلمته - سجّله» («⛔ مقفلة - تحويل مكرر») until «أعرف، سجّله مع
  ذلك» (`receiptOverride`). The reference rides into 📜 the operations log (`LoggedOp.receiptRef`: the list, the
  detail, the receipt image, the search).

## 🆓 A charge of 0 for the customer (Nov 7 2026)

- His screenshot («➕ إضافة» عليه سيفا, the amount 0, Starlink cost 582.08 HNL): «اجعل يمكن إضافة المبلغ 00». A charge
  WITH its Starlink cost may be 0 for the customer (nothing عليه, the cost recorded - the whole cost is a loss in the
  profit preview and reports); a payment or a plain balance («بدون تكلفة») of 0 is still refused (`ledgerAmountError`,
  lib/ledgerModes.ts, tested).

## ⚡ The team link, live (Nov 7 2026)

- His ask: «كيف أربط أجهزة أخرى، وأيضًا أريد أن تكون البيانات سريعة جدًا بينهم». More members: the same «📋 نسخ رمز
  الربط» → «🔗 انضم برمز» on each (a phone or the laptop), each its own name.
- Speed (`lib/linkPulse.ts`, the Firebase JS SDK 10.14.1 loaded lazily only when the link is on): each member listens
  (`onSnapshot`) to `starnet/{space}/link` - the heads; another member's head changing starts this phone's round at
  once. A save of business data / a shared setting here (`Storage.prototype.setItem` watched in `DeviceLinkRunner`)
  goes out ~0.8 s later (debounced); a round asked for while one runs runs right after. The 8 s check stays as a
  fallback, every 30 s while the listener is live. Usually 2-5 s phone to phone, app open; one Firestore read per change
  instead of one per check. The SDK signs in anonymously by itself (rules: `request.auth != null`).

## 🟥 The team's devices not fully synced · ⌨️ the laptop's fields after a popup (Nov 7 2026)

- His ask: «خط أحمر مثل الذي يظهر في تحديث الأجهزة، على اليمين، يظهر لي الأجهزة التي لم تتم مزامنتها كاملًا».
  `lib/teamSyncStatus.ts` (tested): every member but YAHYA against YAHYA's counts (the sealed counts in each head);
  a member whose numbers aren't known (an older app) counts as not complete; shown only after 2 minutes out of step
  (`lastingOutOfSync`). `TeamSyncLine` (layout, every page): a red pulsing line on the right edge (top 72%, below the
  green sync line) «🔗 «X» غير مكتمل» → a sheet: per device what it lacks («الأجهزة: 775 من 785 (ينقصه 10)»), its last
  sync, the fix, «🔄 مزامنة الآن» / «⚙️ فتح ربط الأجهزة».
- His report (a photo of the laptop, «إضافة رصيد»): «في اللابتوب لا يمكن الضغط على المبلغ، لا يظهر شيء». Electron on
  Windows: after window.alert / confirm / prompt the page's fields take no click or typing until the window loses and
  regains focus. `DesktopFocusFix` (layout) wraps the three on the laptop and asks `starnetDesktop.refocus()` →
  desktop/main.js «starnet:refocus» (`win.blur(); win.focus(); webContents.focus()`). Needs the new .exe (preload v4).

## 🚩 A team member's alert on a device (Nov 7 2026)

- His ask: «أريد لكل المسؤولين أن يمكنهم أن يضيفوا تنبيهًا على الأجهزة، تنبيه يظهر لي أنا المسؤول، وعندما أضغطه تظهر
  لي المشكلة». His choices: **everyone in the team sees it, only YAHYA closes it**; added from **the card's ⋯** and **the
  device's browser**; with **the problem in words, 🔴 عاجل / 🟡 عادي, and a phone notification**.
- Kept with the reps' warnings (`starnet_rep_flags_v1` - synced by the link, in the backup): `OwnerFlag.by` (the member's
  name in the link, else «أنا»), `level`, `repId` empty (`newTeamFlag`, lib/repFlags.ts, tested). The red top bar
  (`flagsBarText`: 🔴 first, «تنبيه من الفريق») and the card line («🔴 تنبيه من X: …») show it; «✓ راجعته» only where
  `canReviewFlag` (YAHYA when linked; anyone unlinked; a rep's warning as before) - elsewhere «⏳ ينتظر أن يراجعه YAHYA».
- The card's ⋯ «🚩 تنبيه للمسؤول» (`TeamFlagSheet`, not in a rep's own app). The device browser: a 🚩 tab under ⏰ →
  note + «🔴 عاجل» / «🟡 عادي», staged as a read (`fields.teamFlag`, PendingSyncStore) and turned into an alert by the home
  page's drain (`teamFlagsFromBrowser`, id `browser-<syncId>`: never twice), never merged as a Starlink read.
- The notification: the link's activity (`describeOp`) makes a new team alert and YAHYA's «✓ راجعته» notable - the
  phone notification goes to the others («🚩 🔴 عاجل - تنبيه على X: …» / «✓ رُوجع التنبيه على X»).

## 📸 «لقطة ذكية» in a device's browser (Nov 7 2026)

- His ask (an Alibaba screenshot pop-up): «أريد إذا لقطت لقطة شاشة تظهر لي كيف… مثال: إذا لقطت في مكان التوثيق أن يأتيه
  أنه تم توثيقه - ماذا تقترح، لا تعدّل شيئًا قبل أن نتأكد». His choices: **both ways** (a 📸 button + the phone's own
  screenshot), the buttons **✅ تم التوثيق للزبون, 📨 ready messages, 📎 kept in the device's record, 🚩 alert with the
  picture**, and **WhatsApp opens ready** (he presses send). Step 1 = the device browser; the app's own pages next.
- `AccountBrowserActivity`: a 📸 tab under 🚩 and, on Android 14+, `registerScreenCaptureCallback` (permission
  DETECT_SCREEN_CAPTURE - no access to his photos) → `takeShot` (the WebView drawn to a bitmap, PNG in cache
  starnet_share) → a dialog: the picture + «✅ تم التوثيق - أرسل للزبون» (WhatsApp straight into the customer's chat by
  `jid` with the picture + `ShotMessages.TRAVEL_DONE`, and a staged read `travelDoneRequest` → the home page's drain
  runs the card's own «✅ تم التوثيق» handler: ⏳ until an update confirms, the rep told), «📨 رسالة جاهزة» (جهازك يعمل /
  فاتورة / تجديد), «📎 احفظ في سجل الجهاز» (staged `deviceShot`, a 900px JPEG → proofs store `shot:<device>:<at>` +
  `starnet_device_shots_v1`; ⋯ «📎 لقطات الجهاز (N)», `DeviceShotsSheet`), «🚩 تنبيه للمسؤول مع الصورة» (a 480px JPEG
  on the team alert, ≤160k chars, travels in the link), «📤 مشاركة».
- The customer comes with the browser: `customerName` / `customerPhone` (`customerExtrasFor`, lib/deviceCustomer.ts);
  no number → WhatsApp opens to pick the chat. Messages greet him by name and name the device («⭐ STAR NET»).

## 🔄 No page reload after a team change - «الزبائن» stays «الزبائن» (Nov 7 2026)

- His screenshot (the home page with «الزبائن» lit in the bar): «صار دائمًا الزبائن لا يظهرون، وعندما يضيف المسؤول 2
  إضافة يتخلّط - أريد أن يكون كل شيء سلسًا». Cause: `window.location.reload()` after a link round that brought changes;
  inside the phone app the local server answers /clients with index.html (no clients.html lookup), so the HOME page
  rendered under /clients - and tapping «الزبائن» then did nothing (same path). With the live link it happened all
  the time.
- Now `requestDataReload()` (lib/dataReload.ts) → `DataReloadBoundary` (layout) remounts the open page in place (every
  screen reads its stores again; scroll kept; a «storage» event for the bars outside). Used by the link runner,
  «✓ احذفها هنا أيضًا» and «حسابي»'s wipe / undo. `RouteRepair` (layout, phone app only): a load on a path other than
  "/" is rebuilt once by the router from its own data. Never use `location.reload()` to refresh data again.
- Same day, his report on the first build: «لقطات الشاشة غير جيدة أبدًا: لا تأتي للمسؤول إشعارات بلقطة الشاشة، وتأتي صورة
  مقطوعة» + his own messages to replace the old three («نظّم كل شيء، لا تترك النظام القديم»). Now: the shot is the window
  as he sees it (`PixelCopy`, API 26+; else the WebView drawn at its scroll), the alerts / kept shots are taken on ANY page
  (`BrowserActionsRunner` + `takeBrowserActions`, lib/browserActions.ts - only the home page took them before), and the
  pop-up: «✅ تم التوثيق - أرسل للزبون» · «📨 حالة الجهاز» (his 9: يعمل جيدًا بلا أعطال / يعمل والكهرباء غير واصلة /
  الاشتراك منتهٍ والخدمة موقوفة / خطة ضعيفة جدًا / موقوف خارج البلد / إطفاء 3 أيام متتالية + التحذير / نظن أنه محروق /
  ضعف في الأسلاك أو الكهرباء / تم الدفع وتصفير الحساب 0) · «⚡ رسالة تفعيل» (his 5: 100 جيجا / تجوال غير محدود / 50 جيجا /
  تفعيل والخدمة ضعيفة / لا يمكن التفعيل) · 📎 · 🚩 · 📤 (`ShotMessages.STATUS` / `ACTIVATION`, JUnit). Each message:
  «مرحبًا <name>،» + his sentence + «📡 الجهاز: <device>» + «⭐ STAR NET».
- Same day, my four suggestions - he chose ALL four («الرسالة تُحدّث الجهاز، الرسائل من بطاقة الجهاز أيضًا، سجل ما أُرسل
  للزبون، تعديل نصوص الرسائل»). One list for the browser and the card: `apps/web/src/lib/customerMessages.ts`
  (`DEFAULT_CUSTOMER_MESSAGES` = his words, ids shared with `ShotMessages` rows {label, message, id}):
  - **Edit the texts**: Settings → الأجهزة → «💬 رسائل الزبون الجاهزة» (button + text, preview, «↺ الأصل»). Only what he
    changed is kept (`starnet_customer_messages_v1`); the browser gets the lists as `customerMessages` JSON
    (EXTRA_CUSTOMER_MESSAGES) and falls back to `ShotMessages` (`pick`) when missing or broken.
  - **From the card**: ⋯ → «💬 رسالة للزبون» (CustomerMessageSheet): tabs حالة الجهاز / التفعيل / التوثيق, opens the
    customer's WhatsApp chat with the text (no number → WhatsApp asks for the chat), no screenshot.
  - **Log**: every send (browser 📸 = staged read `customerMessage {id, label, at}`, or the card) → 
    `starnet_customer_message_log_v1` per device, newest first, 30 kept, with who sent it (team name) - «📜 ما أُرسل» in
    the same sheet. Both stores are `starnet_` → backup + team link.
  - **The message changes the device** (`messageEffectPlan`): «✅ تم التوثيق» → marked travel-done (same handler as the
    card); «🔥 نظن أنه محروق» → «المعطلة» reason burned **without waiving D** (money stays his decision; only when the device
    has no fault yet); «⏸️ إطفاء 3 أيام» → ⏰ a phone reminder 3 days later («أخبر الزبون أن يشغّل الجهاز», plugin
    `addDeviceReminder`; on the laptop a pin dated that day instead). Every other message = log only (an activation or
    «تم الدفع» message never records money or a renewal by itself).

## 🔴🟡🆕 Urgent / not urgent / last added · small top notices · reps' devices install by themselves (Nov 7 2026)

- His screenshot of the home page: «عدّل تلك الأجهزة الفوق وتحتاج وتسجيلات لتكون صغيرة» → the D / KAST / reps' notices are
  one thin line each (`.home-slim`: title only + the D amount; the card shortfall stays as a tiny second line).
- «أضف أيقونات: مستعجل، غير مستعجل، آخر المضافة (آخر 10)… كبيرة وملوّنة واضحة» - his choice «الأجهزة ذات التنبيه المفتوح»:
  three big tiles over the circles (lib/homeTiles.ts): 🔴 = a device with an open (not «✓ راجعته») alert marked urgent,
  from a rep's 🚩 or a team member; 🟡 = open alerts all normal (an older rep app sends no level = normal); 🆕 = the last
  10 devices added by a rep (`addedByRepId`) or another team member (the link's log on this phone, «📡 جهاز» added),
  newest first. The rep's «🚩 تحذير للمسؤول» now has 🔴 مستعجل / 🟡 غير مستعجل (`RepFlag.level`; his phone needs the update).
- «الأجهزة التي يرسلها المندوبون تُثبت تلقائيًا» - his choices **«الأجهزة تلقائيًا والمال ينتظر»** and **«يأخذ جلسته فقط»**
  (`autoInstallPlan`, lib/repChanges.ts): on receiving a rep's file, his new devices and the names on his devices are
  installed at once (`decideRepItems(..., {auto: true})`, both sides told); a new device the operator already has (same
  email / KIT) is never installed again - the operator's device stays as it is and takes the rep's Starlink session
  only when its own is signed out (`absorbKeys`; decided «rejected» so it isn't offered again; the rep is told «📡 مسجّل
  عند المسؤول من قبل - أُخذت جلستك»). Anything else (money) still waits for approval. Files already waiting are installed
  the same way when the home opens - on the main phone (YAHYA) or a phone without the team link only
  (`autoInstallWaitingRepFiles`), so two phones never install the same file.
- Same day: «لا تأتي رسائل مستعجل أو غير مستعجل من عند المندوبين والمسؤولين بسرعة». Why: the operator's phone read the
  reps' channels every 45 s (and a rep's failed send waited 60 s); a REP's browser 🚩 was kept on his own phone as a
  team alert and never reached anyone. Now: the operator's phone listens live to every rep's channel
  (`startFlagPulse`, lib/linkPulse.ts - Firebase SDK onSnapshot on `starnet/{space}/flags`; a check every 5 min as a
  safety net, 45 s if the listener fails); each arrival → his bot + a phone notification, «🔴 مستعجل -» / «🟡» in
  front (`ownerFlagMessage`); the rep's unsent warnings go again every 10 s; in a rep's app the browser's 🚩 becomes
  his warning (`repFlagsFromBrowser`, stable hex id, level + picture - `RepFlag.image`, a small JPEG only) and is
  pushed at once. Team members' alerts already travel live by the team link (sent 0.8 s after the save; applied
  when the receiver isn't in the middle of a sheet). With the app fully closed nothing can arrive until it opens.
- Same day: «هل تأتي والتطبيق مقفول؟» - no; his choice **«نعم، عبر خدمة الخلفية»**. The background service of
  «⚡ رد البوت والتطبيق مغلق» (TelegramReplyService, same switch; it now also runs on a team phone with no bot) has an
  alert thread (AlertWatch.java): while the app is NOT in front, about once a minute it lists every rep's channel
  (`starnet/{space}/flags`) and the team's alerts (`starnet/{team}/alerts`), opens them (AlertCrypto - the app's
  AES-GCM, JUnit-tested against a WebCrypto vector) and posts a phone notification («🔴 مستعجل - 🚩 تحذير من المندوب X» /
  «🟡 🚩 تنبيه من المسؤول 2»). It never deletes - the app takes the warnings when it opens. Only documents created
  after the app was last in front are announced (server createTime), each once (seen ids, 400 kept). Its own
  anonymous Firebase sign-in. The app hands it the list (`pushAlertWatch`, lib/alertWatchRun.ts → plugin
  `setAlertWatch`: Firebase, each rep channel's key + name, the team space/key, my member id) when it opens. A team
  alert made on a phone also writes a small sealed copy to `starnet/{team}/alerts` (`announceTeamFlags`: device, note
  ≤300, level, who, member - no picture; copies older than 3 days deleted); the alert itself still travels in the
  link. Once a minute (not 30 s) to stay inside Firebase's free reads with ~7 reps' channels.

## 💬 الدردشة داخل التطبيق (Nov 7 2026)

- His ask «هل يمكن أن أضيف ميزة الاتصال والدردشة داخل التطبيق». His choices: chat with **the team, each rep, and the
  customers** (no app → «👤 الزبائن» opens each one's WhatsApp); **text + pictures + a device attached**; and **an in-app
  voice call** - built as a SECOND stage after he tries the chat (told him: it rings only while the app is open on both
  sides and may not connect on mobile data without a paid relay server).
- How (lib/chat.ts, lib/chatTransport.ts, components/ChatRunner.tsx, app/chat/page.tsx): each message is a sealed
  Firestore document `starnet/{space}/chat/{id}` with a plain zero-padded `at` (queries «after»). «👥 الفريق» = the team
  link's space + key; «🤝 a rep» = his warnings channel (`starnet.repFlagChannels` now travels in the team link, so every
  team phone talks with the reps; the rep's phone uses its copy's `flagLink`). Readers never delete; the sender removes
  documents older than 30 days now and then. Each phone keeps what it read in `starnet_chat_v1` (backed up, last 500 per
  conversation) - NOT in the team link (`LINK_EXCLUDED_KEYS`: each message would remount the others' open page).
  Read marks per phone (`starnet.chatRead`), «⏳» unsent retried every 15 s (`starnet.chatUnsent`).
- Live while open (Firebase listener, `at > last - 10 min`); a phone notification for a message not on screen. Closed:
  AlertWatch's thread queries each conversation's `chat` with `at > app last seen` (runQuery: only new documents are
  read) and posts «💬 <who>: <text>» (opens /chat). The reps' channels (warnings + chat) are watched in the background by
  the main phone (YAHYA) only - Firebase's free reads; the team's alerts + chat by every member; a rep's phone its own
  conversation (the service now runs on a phone with no bot too, notification «🔔 تصلك التنبيهات والرسائل…»).
- A device attached opens the home search for its name. The rep's «💬 الدردشة مع المسؤول» is always allowed (not a
  permission). Menu: owner «المزيد» (bottom) + the laptop's sidebar «أدوات».

## 🔔 Small see-through notifications at the top · the red team line alone (Nov 8 2026)

- His screenshots: «زر "2 أجهزة غير مكتملة" أزله، اجعل الخط فقط» (the label covered the chat's field) → TeamSyncLine shows
  the red line only (tap → the same details sheet). «الإشعارات التي تأتي في الأسفل… اجعلها تأتي كإشعار الفوق، شفافًا جدًا
  وصغيرًا، يأتي ويختفي» → ToastStack sits at the top (safe-area + 8px), a small pill (0.76rem, 55% surface + blur), fades
  in, stays, fades out by itself in 3.2 s (`snackbar-life`; tap = gone). One at a time as before.

## 🎤 Voice messages · 📞 in-app voice call (Nov 8 2026)

- His «ابدأ بالاتصال الصوتي داخل التطبيق وتسجيل صوتية» (stage 2 of the chat).
- 🎤 (components/VoiceRecorder.tsx): with the field empty the send button is 🎤 - tap = record (MediaRecorder, opus,
  16 kbit/s), ➤ sends / ✕ drops, 90 s at most; the audio data URL travels in the sealed message (`audio`, `seconds`;
  `isChatAudio` ≤ 400k). Permissions RECORD_AUDIO + MODIFY_AUDIO_SETTINGS in the plugin manifest (Capacitor asks on
  first use; the device's Starlink browser still never gets the microphone).
- 🗑️ Storage guard: only the newest 40 pictures / voice messages keep their file on a phone (`MAX_MEDIA_KEPT`,
  `pruneChat`); older ones stay in the conversation marked «لم يعد محفوظًا» - the chat must never fill the storage the
  business data needs.
- 📞 (lib/callSignal.ts, components/CallManager.tsx - on every page): WebRTC phone to phone (voice encrypted end to end);
  signalling = `starnet/{space}/calls/{id}` (the conversation's space; offer / answer sealed with its key; `state`
  ringing / answered / declined / missed / ended), non-trickle ICE (4 s gather). ICE: Google STUN + the Open Relay
  Project's published free TURN (`openrelayproject` - public demo credentials, not a secret; the relay can't hear the
  encrypted voice). The caller posts a chat message `call: {id}` «📞 مكالمة صوتية»: it rings the other side
  (`shouldRing`, 45 s + clock slack; a phone notification too), shows in the history, and is what the background
  service announces when the app is closed (no ringing then - told him). First phone to answer takes it (another
  phone of the team sees «رُدّ عليها من هاتف آخر»). 45 s no answer → «لم يرد»; 25 s to connect after «رد» → «تعذّر
  الاتصال… جرّب واتساب». During: timer, 🎤 كتم, إنهاء. One-to-one only (the team conversation: whoever answers).

## 📞 Calls fixed: ringing · top card · speaker · recording · every rep in the list (Nov 8 2026)

- His «لا يوجد فيه كل الفريق · الاتصال لا يوجد له رنّات ويظهر كإشعار · اجعل الاتصال مثل واتساب فوق بدون ملء الشاشة،
  يختفي بزر · الاتصال لا يعمل، يظهر يتصل فقط ولا أصوات · أضف مكبّر الصوت وتسجيل المكالمة».
- 👥 The chat list shows EVERY rep: one without a channel yet (his copy predates the chat) shows «تبدأ الدردشة بعد أن
  تصله نسخته الجديدة» + «📋 أرسل نسخته» (sendRepCopy). «👥 الفريق» shows the team members' names next to it.
- 🔔 Ringing (CallRinger.java, plugin ringCall / stopCallRing): the phone's own ringtone looping + vibration + a call
  notification (channel «المكالمات», category CALL, full-screen intent → opens /chat over the lock screen; permissions
  VIBRATE + USE_FULL_SCREEN_INTENT), 45 s at most. Off Android: a soft beep (WebAudio). The old «📞 X يتصل بك - افتح
  التطبيق للرد» plain notification is gone. Before ringing, the call document is checked: only a call still «ringing»
  rings (no ringing for a call already over). Back in the app (resume / opened from the notification) a fresh call
  that came meanwhile rings (ChatRunner `ringMissed`). While the app is fully closed the background service still only
  announces the call (it checks once a minute) - told him.
- 📱 The call is a card at the TOP (avatar, name, state, a small network line), not the full screen; ⌃ folds it to a
  thin green bar (name + time + ⏺, ✕ ends); tap the bar = the card again. An incoming call never folds.
- 🔊 Speaker: during the call the voice goes to the earpiece (MODE_IN_COMMUNICATION); «🔊 مكبّر» switches to the
  loudspeaker (plugin callAudio); after the call the phone's audio goes back to normal.
- 🩺 «لا أصوات»: a line under the state says where it stops («يرنّ عنده…», «رد - يوصل الصوت…», «الشبكة: …» from
  the ICE state). If calls still fail on mobile data the free public TURN relay is the suspect - a private TURN
  account (e.g. metered.ca's free tier) would be the next step (asked him before adding any account).
- ⏺ Recording (lib/callRecordings.ts): «⏺ تسجيل» mixes both voices (MediaRecorder 16 kbit/s) and keeps it ON THIS PHONE
  ONLY (proofs store `callrec:<call id>`, list `starnet.callRecordings` - phone-only, not backed up, not sent); the
  newest 30 are kept. When it starts, the conversation gets «⏺ بدأ تسجيل المكالمة» so the other side knows - nobody is
  recorded without being told. 🎙️ in the conversation header (when it has recordings) lists them: ▶ listen, 🗑️ delete.

## 💬 «SADAGHA CONNECT» brief → the chat grows step by step (Nov 9 2026)

- He sent a long brief (`SADAGHA_CONNECT_Claude_Prompt.txt`: WhatsApp + Telegram files + Snapchat camera + Slack tasks
  + financial cards, disputes, statements, scheduling, roles, search, assistant…). My report: what exists / what is
  missing / where the brief assumes a server. **His choices:** build **both parts gradually** (some money, some chat in
  each update); **no server - YAHYA's phone is the reference** (operations confirmed there, cards built from the real
  ledger, each rep's channel sealed with his own key, scheduling from the background service); the app **stays
  STAR NET**; **Telegram bots stay alongside** until he decides.
- Update 1 - 💳 operation cards (lib/chatOps.ts, chatOpsSend.ts, components/ChatOpCard.tsx): every new operation of a
  rep (the same ones the money bot announces - `repBotAccountsNow`, `newBotOperations`, handover parts merged) goes to
  his conversation as a card: headline, date, «#serial» (from «سجل العمليات» when the bot numbered it), what, account,
  device, then per currency «قبل · العملية · بعد» on one row (amount in the middle, green / red). Posted every minute by
  the reference phone (YAHYA, or a phone without the team link); its own seen list `starnet.chatOpsSeen` (the first look
  only remembers); the message id = the operation's token + `00c4`, so a card sent twice is one message. A card never
  touches a balance; «حذف عند الجميع» / forward are not offered on it.
- The rep answers on the card: «✅ جيد» (a quiet hidden message) or «❌ غير جيد» + why (a hidden `opRate` message whose
  text says it - the background notification shows it). The operator's phone records it in the SAME ratings as the
  bot's buttons (`applyRating`, now with `note`): the red «🚨 للمراجعة» badge shows his reason. The card shows the
  state (⏳ بانتظار / ✅ أكّدها / ❌ غير جيد: why); the rep can «تغيير».
- 📌 / 🔕 / 🗄️ + filters + search (lib/chatList.ts): long press a conversation → pin on top, mute (no notification,
  also not while the app is closed), archive (only under «المؤرشفة», or found by a search); chips الكل / غير المقروءة /
  المندوبون / الفريق / المؤرشفة; the search reads names and every message's words (hamza / ta marbuta folded) and shows
  the matching line. Phone-only `starnet.chatListPrefs`.
- Next (his brief, in order): statement options (period / type, Excel), disputes centre, member-to-member chats,
  files (Excel / Word / video), message edit / reactions, conversation tabs (المالية / الملفات / المهام / الأجهزة),
  quick replies, scheduled statements.

## 👥 Working together without being thrown out (Nov 9 2026)

- His «ما زال المسؤول عندما يعمل التطبيق وأنا أعمله، يُخرجه مرات ويُخرجني مرات» → all three of: «جهاز Starlink يخرج من
  حسابه», «التطبيق يُغلق أو يرجع للرئيسية», «ما أكتبه يضيع أو يتغيّر», on any device at any time.
- App side - cause: a link round that brought the other member's changes remounted the open page
  (`requestDataReload`), and the idle check only looked for an open dialog / a focused field: an open conversation,
  an opened customer, the chosen tab, the search typed, a draft - all reset. Now (DeviceLinkRunner): a full round only
  after QUIET_MS = 15 s without touch / typing (pointerdown, keydown, input, touchstart) and nothing open
  (`[data-keep-view]`, `.chat-conversation`, the call card, the picture editor); meanwhile his own saves still go out
  at once (send-only rounds). After a round the remount stays immediate (a screen holding old data could write it back
  over the team's change) - and `useKeptState` (lib/dataReload.ts, `markDataRemount`) gives back what was open: chat
  (the open conversation, each conversation's draft), clients (opened customer), money (tab, statement), reports (tab),
  reps (view, focus, panel, period), home (search, day, ring filters, opened customer…). A normal visit starts fresh.
- Starlink side - likely cause: when one phone renews a device's sign-in, Starlink may end the copy the other phone
  holds; that phone still had the cookie (looked signed in), so `sessionsToTake` never gave it the newer one. Now the
  team's newest session of a device is taken by every phone whose own is older (newer than what it took / sent); a
  device signed out here as before. With the immediate send on a new ticket and the live session pulse (Nov 8), the
  newest sign-in reaches every phone in seconds. Not proven - Starlink's rules aren't visible; told him to report a
  device that still signs out.

## 📲 The update banner after installing (Nov 8 2026)

- His «ثبّتّه ولكن يقول اضغط لتنزيل الأحدث - هذه المشكلة دائمًا فيه». Why: `starnet.updateFound` kept the build an
  earlier check found; after he installed a NEWER one, `knownUpdate` still offered the older find (it only compared
  «different»), and the next check waited 3 h. Now the find is stored with the build that found it
  (`<found>|<current>`) - another build here ignores it - and a newly installed build checks at once
  (`starnet.updateCheckedOn`). (On busy days several builds come out an hour apart: a banner right after installing can
  also be a real newer one.)

## 📞 Stable calls: a private relay · reconnecting · quality (Nov 8 2026)

- His «الاتصال غير مستقر أبدًا وغير جيد»: all of «لا تتصل أبدًا / تتصل ثم تنقطع / الصوت متقطع أو متأخر / طرف لا يسمع
  الآخر», on mixed networks. His choice: **a free private relay (metered.ca)** + automatic reconnection.
- lib/callIce.ts (+test) / callIceLoad.ts: Settings ← النسخ الاحتياطي ← «📞 خادم المكالمات» (CallServerSection): he
  pastes metered's API link (`https://<app>.metered.live/api/v1/turn/credentials?apiKey=…` - the relay passwords are
  fetched from it before a call, kept 20 min) or the `iceServers` list - also exactly as «Show ICE Servers Array» shows
  it (JavaScript: `var myPeerConnection = new RTCPeerConnection({ iceServers: [ { urls: …, }, ] })`, `looseJson`). Stored as `starnet.callTurn` (a phone setting -
  never in the code), shared with the team (LINK_SHARED_SETTINGS) and sent to each rep in his copy (`RepCopy.callTurn`).
  Without it: Google STUN + the public Open Relay as before; with it, the public one stays behind his (metered's free
  plan is 500 MB a month - about 10 h of relayed voice; I first told him «20 GB», wrong, corrected the same day). «🧪 اختبار» = a relay-only connection must get a relay
  address within 8 s.
- CallManager: gathering ends at «complete» or 0.7 s after the first relay address (6 s at most, was a fixed 4 s);
  the other side's voice plays from the stream it sent (`e.streams[0]` - one-way voice); a drop (disconnected 2.5 s /
  failed) → ICE restart: the caller writes `reoffer` + `rev` on the call document, the callee answers `reanswer` +
  `rerev` (a callee that sees the drop writes `ask` → the caller restarts); up to 5 times; the call ends only after 25 s
  without voice (`DROP_MS`). «📶 جيد / متوسط / ضعيف · مباشر / عبر خادم الوصل · ms» every 3 s from getStats (RTT > 300 ms or
  loss > 3% = متوسط, > 600 ms / 8% = ضعيف). CONNECT_MS 30 s.

## 🔐 Team sessions arrive at once (Nov 8 2026)

- His screenshot (a device on the Starlink sign-in page): «جهاز سجّله المسؤول YOUBE الآن، وهو عنده مسجّل، ولكن أنا ليس
  مسجّلًا عندي». Why: sessions went only every 30 min (send on one phone, take on the other: up to an hour), and a device
  signed into AGAIN (it was sent before) waited 6 h (`RESEND_MS`, meant for the cookies that change at every visit).
- Now: `ticketFingerprint` (the sign-in ticket alone) is kept with what was sent (`sent[id].t`) - another ticket = a new
  sign-in → sent in the next round at once; other cookie changes still wait 6 h. Rounds also run when he comes back to
  the app (from the device's browser, where he signs in; at most every 20 s), and every phone listens live to the
  members' `sessionIndex` documents (`startSessionPulse`) → a round 1.5 s after another member sent sessions. A device
  signed out here takes it (as before); a browser already open on the sign-in page needs «تحديث». Both phones need the
  update.

## 💬 Chat: rep statement · camera · rep-scoped device search · save to gallery · keep everything (Nov 8 2026)

- His «لكل مندوب أجهزته، يمكنه البحث عن زبونه باسمه أو إيميله أو كيته · إرسال صورة بالكاميرا · إرسال كشوف حسابات
  المندوبين داخل محادثاتهم · تنزيل الوسائط في المعرض · هل المحادثات تُمحى؟». His choices: the statement = a summary +
  a PDF; the operator sends it, the rep asks for it; and «لا تحذف شيئًا من الهاتف أبدًا».
- 🧾 (lib/chatStatement.ts, repBotStatement.ts `repChatStatement`): the header's 🧾 in a rep's conversation. Operator:
  «أرسل كشفه الآن» → a message = «كشفي»'s summary (each account, «الباقي بعد خصم ربحك فقط» / «بعد خصم كل شيء», per
  currency) + one PDF (accounts table, then each account's newest 120 operations), rendered small (pixel ratio 1.5 /
  JPEG 0.7, then 1 / 0.5) to fit `MAX_CHAT_FILE` 600 KB; too big → the summary alone + «اطلب 📄 PDF من بوت الأموال».
  Rep: «اطلب كشفي» → a `statementAsk` message («🧾 أطلب كشف حسابي») with «🧾 أرسل كشفه» on the operator's side.
  A message's `file` = a PDF only (name, size, data URL); tapping it saves it to Download / STAR NET and opens it.
- 📷 camera (`capture="environment"`) next to 🖼️ gallery; the picture goes through the picture editor as before.
- 📡 «أرفق جهازًا» (lib/chatDevices.ts): in a rep's conversation on the operator's phone only devices whose
  `representativeId` is that rep (on the rep's phone his copy holds only his); searched by device name, customer name,
  emails, KIT - the home search's matching (any order, a typo away, closest first).
- ⬇️ Save (native ChatMediaSaver / plugin saveMedia): long press → «⬇️ حفظ في الهاتف», or under the opened picture:
  pictures → Pictures / STAR NET (the gallery), voices → Music / STAR NET, files → Download / STAR NET (Android 10+;
  older Android: opened in a viewer to save from there). On the laptop: a normal download.
- 💾 Nothing is dropped from the phone any more (the 500 messages / 40 media limits are gone). The pictures, voices,
  files and ⏺ call recordings live in their own IndexedDB (`starnet_chat_media`, lib/chatMediaStore.ts; key
  `chatmedia:<id>` / `callrec:<id>`), the message keeps `stored`; ChatRunner moves them out of localStorage 1.5 s after
  a save (and the old ones on first start). Not in the backup file (it would grow without end) - the messages' text is.
  The server copy still goes after 30 days (each phone keeps its own). Call recordings: no limit either, only «🗑️».
  The proofs' orphan cleanup now spares `callrec:` (the first recordings went there).

## 🚩 Reps' warnings reach every phone of the team (Nov 8 2026)

- His «المسؤول 2 عندما يضيف مستعجل أو أي تنبيه يأتي، ولكن تنبيهات المندوبين لا تأتي». Cause: `pullFlags` deleted a
  rep's warning document once read, so the first phone of the team to read it (the laptop, another member - every
  member has the channels, `starnet.repFlagChannels` is shared) ate it; the others (and their background service)
  never saw it. Team alerts were never deleted, which is why they arrived.
- Now (lib/repFlagLink.ts, repFlags.ts): a warning stays on the server `FLAG_KEEP_MS` = 3 days (by its server
  createTime), any phone deletes the older ones. Each phone announces for itself (`flagsToAnnounce`: not yet announced
  on this phone - `starnet.repFlagsAnnounced`, phone-only -, not reviewed «✓ راجعته», reached the server < 2 h ago),
  even when the shared store already has it from the link. The owner bot gets it once (from the phone that stored it
  first).
- His second screenshot (the rep الحافظ's phone: «الدردشة مع المسؤول تحتاج نسخة جديدة»): that rep's phone never opened a
  copy carrying his channel (`RepCopy.flagLink`), so his warnings wait in his outbox and never leave. A copy only lands
  when the rep opens the file from Telegram («فتح بـ STAR NET»). Now the rep's phone says it plainly at the top of
  every page («⚠️ تنبيهاتك والدردشة لا تصل للمسؤول (N تنتظر) - افتح آخر ملف نسخة…»); what waited goes by itself
  once he opens the copy.

## 💬 The chat like WhatsApp · 📷 picture editing (Nov 8 2026)

- His «عدّل الدردشات، ليست جيدة، وإرسال الصورة لا يمكن تعديله - مثل واتساب». His choices: ALL of the look (wallpaper,
  tails, day lines, colored names), ↩️ reply with a quote, long-press copy / delete / forward, ✓✓ read; and for pictures
  ALL of: big preview + caption, crop + rotate, draw + write on it, several at once.
- Model (lib/chat.ts, tested): `reply {id, by, preview}`, `forwarded`, `deleteOf` = a hidden control message («delete for
  everyone», counted only from the message's own sender - `visibleMessages`), `deleted` (delete for me: a contentless
  mark that never comes back from the listener), `dayLabel`, `nameHue`. ✓✓: each reader writes
  `starnet/{space}/chatRead/{who}` {at} when he reads (who = team member id, or «owner» / «rep» with a rep); ChatRunner
  listens (`starnet.chatSeen`); blue when another reader's `at` ≥ the message. ⏳ unsent, ✓ sent, ✓✓ read.
- The conversation is one fixed screen (`html.chat-open`: no bottom bar): header (avatar, name, live state, 📞),
  WhatsApp wallpaper + bubbles (tokens `--wa-*`, light + dark), the field with 📡 / 📷 inside, 🎤 / ➤. Long press (450 ms)
  → ↩️ رد · 📋 نسخ · ↪️ إعادة توجيه (when there is another conversation) · 🗑️ حذف عندي · 🗑️ حذف عند الجميع (mine only);
  a sideways swipe of 60 px = reply; tapping a quote jumps to (and flashes) the original. Background notifications
  skip delete controls.
- 📷 components/ChatImageEditor.tsx: up to 10 pictures (+ to add), each edited alone - ✂ crop (drag the corners / the
  frame), ⟳ rotate 90°, ✏️ draw (6 colors), Aa text (type, then tap where), ↶ undo, its own caption; marks are kept as
  strokes / texts in 0..1 coordinates and baked in on rotate / crop / send; sent as one message each, a JPEG made to
  fit (1280 → 640 px, quality 0.72 → 0.4) under `MAX_CHAT_IMAGE`.

## 🧾 Rep statement rows: the device's email · the payment photo (Nov 8 2026)

- His screenshot (الحسين's «ما عليه الآن · سيفا» table): «اجعل مع اسم الجهاز الذي يُعرض في الكشف تحته الإيميل أيضًا» and «العمليات
  التي جاءت بصورة (مثلًا 19,000) عندما أضغطها تظهر لي العملية مباشرة مع الصورة».
- lib/repRowExtras.ts (tested): `rowDeviceEmail` (a customer operation's / a shipment's device: its Starlink email, else
  the email it was added with) shown small under the row's words and in «العملية»; `rowProofPlan` / `rowHasPhoto` find
  the photo under the record's own id, else under its «📜 السجل» operation (`oplog:<repId>:<serial>`), else the Telegram
  file to fetch. A row with a photo shows 📸; «العملية» shows the photo at once (fetched from Telegram when not kept),
  tap = full size. Every statement table of the rep card (24 h blocks and the period tables).


## 🤖 Claude assistant · support tickets · auto-reply to Starlink support (Nov 9 2026)

- His «كيف أجعل في التطبيق الكلام مع دعم تلقائي ولو بربطه بك أو بشات جي بي تي» (a screenshot of a French Starlink
  support ticket) → service: **Claude**; places: **a chat assistant + the support page only + writing a new support
  ticket**; mode: **«يرد وحده تلقائيًا»**.
- 💳 Paying for the key (Nov 21 2026): refused until the account / billing country was not Mali (Mali is not an Anthropic
  supported region; Mauritania and Niger are) + the KAST card's exact billing address, an empty tax id, a private
  window and 3DS approved in KAST; he paid 5$ credit. A claude.ai subscription gives no API key.
- 🔑 His own Anthropic API key (console.anthropic.com), set in الإعدادات ← البوتات ← «🤖 مساعد Claude» (save / test /
  remove). Phone-only `starnet.claudeKey`: never in the backup, the team link or a rep's copy. The app calls the API
  straight from the phone (no server of ours). Model `claude-opus-5-5` with Anthropic's server-side fallbacks
  ("default") on, so a busy model falls back instead of failing.
- 🤖 «المساعد» (owner only) at the top of the chat list (`components/AssistantChat.tsx`): Arabic questions answered from
  the app's own data through read-only tools (`lib/assistantTools.ts`: search devices, devices overview, find a
  customer, a rep's statement). It never changes data and never sees passwords. Its conversation is phone-only
  (`starnet.assistantChat`, last 60 turns).
- 🎫 New ticket (🎫 inside the assistant): pick the device, write the problem in Arabic → subject + body in French or
  English with the device's facts, plus an Arabic translation to check, then «نسخ» (`lib/claudeAssist.ts` TICKET_*).
- 💬 Auto-reply on the support page (next step, needs a «🧪 لقطة تشخيص» of the Starlink ticket page): Claude reads the
  ticket, writes the reply in the ticket's language + an Arabic translation, and marks `safe_to_send`. **Guardrail
  (told to him):** it sends alone only when the reply is safe (no payment, no cancellation, no new commitment, no
  personal data beyond the device); otherwise it shows him the translation and the reply to send or edit.

## 📋 «قائمة المتابعة» - kept with Claude, not in the app (Nov 10 2026)

- His «أضف هذه الخطوات إلى قائمة التذكيرات… وكل ما لم نكمل تطبيقه» first became a section in «التذكيرات»; then his
  «لا، قائمة المتابعة تكون هنا عندك أنت، تذكّرني بها مرات، وأضف لها كل ما كنا سنفعله ونسيناه أو أجّلناه» → the app
  section was removed (same day, before he used it) and the list is `references/followups.md`, reminded to him
  in the working session by a routine and when a task closes.

## 📈 «ربحه الآن · عمليات آخر 24 ساعة» showed 0 (Nov 10 2026)

- His report: the rep card's profit box said «عمليات آخر 24 ساعة (0)» while «حساب الربح» had today's «حصته» lines.
  Cause: a device share sits on the day Starlink was paid (`shipmentProfitDate`) but its row time was the shipment's
  `createdAt` (days earlier) → the 24 h filter dropped it. Now the row time is `shipmentProfitMoment` (the
  `settledAt`), so a share appears in the 24 h list from the moment it became real (`repStore.buildRepDailyStatement`).

## 🧾 Receipt amount: never the wallet's balance (Nov 10 2026)

- His «خطأ كبير، فهي فعلًا 13500 سيفا»: a Max it «Transfert d'argent réussi» sheet over the wallet screen - the reader
  took the wallet's balance above it (111,163 CFA → «⚠️ لا يطابق») instead of «Montant / Total 67,500 CFA» (= 13,500
  سيفا), because the phone reads the labels column then the values column. `receiptCheck.readAmount` now scores: next
  to «Montant» > printed twice (Montant + Total) > next to «Total»; next to «solde / balance / الرصيد» never; else the
  first. `READER_VERSION` (2) on each read: pending requests read by an older reader are read again once (the rep is
  not told about a duplicate twice).

## ⚡ «التطبيق صار يعمل دائمًا ببطء شديد» (Nov 10 2026)

- His report: every page, every phone, not sure since when. Measured with a big FAKE dataset (300 devices, 12,000
  operations, 4 reps, 3,000 messages) on a production build at 4× CPU slowdown, the team link answered by a fake empty
  Firebase: 11.7 s of blocked main thread per 2 minutes (freezes up to 0.78 s), ~90 % in the team-link round - every
  8-30 s it re-cut ALL stores into records (key-sorted JSON per record), re-hashed every record, rebuilt and rewrote
  the whole baseline, though nothing had changed.
- Fix (`deviceSync.ts` / `deviceLink.ts`): a store whose text is unchanged keeps its records (`FLAT_CACHE`), records
  keep their hashes (`hashesOf`, WeakMap), `merge` copies only the stores it changes, a store already equal to its
  baseline entry is skipped (`IN_STEP`), the baseline is parsed once and not rewritten when nothing moved. The chat's
  op cards (`chatOpsSend`) rebuild the reps' statements only when the business data's size changed. Result: 0.6 s per
  2 minutes (~20× less), longest freeze 0.35 s.
- Rule: anything on a timer must do nothing when nothing changed - measure with `scratchpad/perf.js`-style profiling
  (big fake data, `next build` + `next start`, CPU throttle 4) before adding another background job.

## 🗑️ Deleted operations stay in the statements (Nov 10 2026)

- His «في كشف حساب أي زبون أو مندوب، عندما نحذف أي عملية أو مبلغ تظهر في كشف حسابه». His answers: it shows **as the
  newest operation at the moment it was deleted** («لا تظهر فوق، كأنها آخر عملية، وعندما أضيف عملية أخرى تظهر فوقها»),
  in **every** statement (app, PDF, bot, chat), with **«↩️ استرجاع»**.
- `lib/deletedOps.ts`: the ledger / rep-settlement / له-عليه saves log what disappeared (`starnet_deleted_ops_v1`, backed
  up, team link, not in a rep's copy). Not logged: a record posted with another (`invoiceId` / `sourceId`), an entry
  moved to another device (still in the ledger), a clean-up of more than 20 at once. A record back in its store no
  longer shows (derived). Rows: customer `PartyStatementRow` type "deleted" (`clientDeletedRows`, delta 0); rep
  `RepStatementRow` type "deleted" (`repDeletedRows`: his settlements, his devices' shipments → «ربحه», his
  customers' devices → «ما عليه»; after his reset only) in the table, the PDF, `repWallets` (bot «كشفي», chat
  statement). Restore: `deletedOpsStore.restoreDeletedOp` (then the page remounts).

## 🛑 The euro at ~1.01 per dollar (Nov 12 2026)

- His «كل العمليات الحسابية لليورو خاسرة» + a device browser showing «عليه EUR 86.29 · 85.38 $ · 37,566 أوقية · 10,386
  سيفا»: the registry's EUR rate was ~1.0107 per USD (real ~0.86), so every euro bill turned ~15 % cheaper in $ /
  أوقية / سيفا than it is - customers charged under the cost. Most likely learned from a card payment of a D
  (`starlink/page.tsx recordRealRate`: foreign paid ÷ dollars typed) with a dollar figure close to the euro amount.
- Fix: `currencyStore.RATE_BANDS` (EUR 0.75-0.98, GBP, CHF, CAD, AUD per $) → «💱 العملات» shows a red «⚠️ هذا السعر
  خطأ على الأغلب» under a currency outside its band; a card payment moves a rate only by ≤ 10 % and never into an
  impossible band (`rateStepIsBelievable`), otherwise the toast says «⚠️ لم أغيّر سعر …». His rate itself is his to
  correct (rate «1 USD = 0.86 €»); past records keep their locked rates unless he decides otherwise.

## ⏳ «شحن بانتظار الفاتورة» filled with the customer's usual price (Nov 12 2026)

- His «اجعل دائمًا السعر يأتي تلقائيًا، مثلًا الزبون كان يدفع بسيفا أن يأتي تلقائيًا بسيفا» (on the device browser's
  ⏳ window): it opens with the device's **last charge** - its amount and currency (`lib/chargeDefault.ts`
  `lastChargePrice`, a previous owner's debt / another currency skipped), passed as `chargeDefault` when the browser
  opens (`EXTRA_CHARGE_DEFAULT`). No charge yet → empty, the currency he used last (as before). He can change both.

## 💬 WhatsApp Business ↔ the app (Nov 12 2026)

- His «أريد اقتران التطبيق مع الواتساب، لأن بعض الزبائن يرسلون لي الإيميلات… أحتاج تثبيتها تلقائيًا… وأحتاج أن يسأل الزبون عن
  جهاز أن يعطيه معلومات عنه هناك». His answers: an API connected to WhatsApp - then, offered the Meta Cloud API (Meta
  Business verification + a webhook server on Firebase Blaze) vs. the phone's notifications: **«من الإشعارات أولًا»**
  (the API later if needed); an email **creates a new device by itself**; a question is **answered by itself**;
  he uses **WhatsApp Business**.
- Native: `KastNotificationListener.handleWhatsApp` (same «Notification access» as KAST / banks) reads
  `com.whatsapp.w4b` / `com.whatsapp`: never a group (`@g.us`), a summary or his own message; the sender's number from
  the chat's shortcut id. An email → `WhatsAppStore` pending → the app (`lib/whatsappLink.ts drainWhatsApp`) makes a
  «غير مفعّل» device with `expectedEmail` on the customer of that number (a new customer with the WhatsApp name when
  none); an email already on a device makes nothing. A question (`WhatsAppMessage.asksAboutDevice`: جهاز، اشتراك،
  ينتهي، متى، تجديد، حالة، رصيد، كم علي، دين، انترنت، ستارلينك…) from a **registered number** → his ready answer
  (`whatsappDesk.customerAnswer`: each device's state + renewal, what he owes, «— رد آلي من STAR NET») sent through the
  notification's «رد», **at most once per 30 min per customer**. Answers are prepared by the app and pushed to the
  phone only when the data changed (`pushWhatsAppAnswers`). Switch: الإعدادات ← البوتات ← «💬 واتساب بزنس»
  (`starnet.whatsappAnswer`, on by default - his choice), with the last answers sent.
- **Twins (his Nov 13 2026 report «حسابان على هذه الحالة، واحد ثبّته المندوب وواحد ثبّته أنا»)**: an email came on
  WhatsApp before the account was added by hand → a «غير مفعّل» device («🧾 بِيع» today, KIT ناقص) next to the real
  one. Now: WhatsApp devices carry `fromWhatsApp`; `trashWhatsAppTwins` (every runner minute) moves one whose email is
  on a hand-added device to the trash (one made the day before the mark: «غير مفعّل» with no sale invoice since Nov 12);
  messages from a rep's number make nothing; the card says «💬 من واتساب» instead of «بِيع».
- **A rep with no number on his card (his Nov 14 2026 screenshot «المندوبين عندما يسجلون جهاز صار يظهر عندي بهذه
  الطريقة»: a «غير مفعّل» device and a customer «الحسين», 💬 من واتساب)**: الحسين's card had no phone, so his message
  counted as a customer's. Now `repSender` knows a rep by his number **or his WhatsApp name** (folded, «ال» ignored,
  «مندوب» beside it allowed - «الحسين» = «حسين»); his number is then saved on his card if it had none
  (`repNumbers`). `trashRepWhatsAppDevices` (every drain) moves a WhatsApp «غير مفعّل» device whose customer is a rep
  to the trash, and removes the customer made with it at the same moment when no other device is his.
- **Nothing is added by itself any more (his Nov 14 2026 ask «اجعل التثبيت من واتساب إشعارات فقط: إن أضفتها تُضاف وإن
  لم أضفها لا تُضاف»)** - this replaces «يُنشئ جهازًا جديدًا وحده». An email (not on a device, not already waiting, not
  from a rep) becomes a suggestion (`suggestionsFromWhatsApp`, phone-only `starnet.whatsappSuggestions`) + a phone
  notification «📧 إيميل من واتساب - هل أضيفه؟» (`notifyPhone`, opens the app). A badge «📧 N إيميل من واتساب»
  on every page (owner only, `WhatsAppSuggestionsBadge`) opens the list: «➕ أضف» makes the «غير مفعّل» device (and
  the customer of that number when new) exactly as before (`addWhatsAppSuggestion`); «✕ لا تضف» forgets it. One
  added meanwhile by hand / a rep leaves the list (`liveSuggestions`). The notification comes when the app drains
  (open or in memory); a closed app shows them on its next open.
- His «أضف الحذف لهذا النوع من الأجهزة» (Nov 13 2026): the «غير مفعّل» card (`PendingDeviceCard`) has «🗑️ حذف» beside
  «شحن / تفعيل» and «تعديل» - after a confirm, to the trash (`handleSoftDelete`, restorable), owner only.

## 🔎 Search: an archived device found and said so (Nov 13 2026)

- His «الجهاز يظهر أنه موجود ولكن لا يظهر أنه موجود أيضًا» (a screenshot: the suggestion «Ibrahi kit4m…@gmail.com»
  above «لا نتيجة لـ …»): the suggestions read every device not in the trash, archived ones included, while the list
  holds active devices only. Now an archived suggestion says «· 🗄️ في الأرشيف», and under the search every archived /
  trashed device matching the query shows («🗄️ في الأرشيف» / «🗑️ في المحذوفات») with «↩️ أعده إلى الأجهزة»
  (`HomeView hiddenMatches`, owner only).

## ⚠️ A rep's device with two shares in one month (Nov 13 2026)

- His «ربح المندوب لا ينزل للجهاز في شهر مرتين… لاحظت أن عدة أجهزة ينزل لها ربح مرتين». The cause: every charge
  (debit) on a rep's device gives the rep his share once its Starlink cost lands - a renewal plus a ROM / 100G / a
  second month paid the same month = two shares.
- His choices: «لا تغيير، نبّهني فقط» (the share math stays; nothing is merged or removed by itself) and for the
  past ones «اعرضها عليّ أولًا».
- `lib/repDoubleShares.ts` `doubleShareGroups`: the rep's landed shares grouped by device + the month the profit
  landed (`shipmentProfitDate`), groups of 2+. The rep's statement shows a banner «⚠️ N أجهزة لها حصتان في نفس
  الشهر - راجعها» (owner only) → a sheet listing each device and its shares (the first 1️⃣, the others ⚠️); each
  opens the shipment sheet to edit or delete it (a deletion shows in the statement as «🗑️ حُذفت» with restore).
  The second share's statement line ends « · ⚠️ حصة ثانية لهذا الجهاز في نفس الشهر».

## 💾 Every rep backs up to his phone and Google Drive (Nov 14 2026)

- His ask: «أضف لكل المندوبين إمكانية نسخ البيانات وكل شيء إلى Google Drive والهاتف». `data:backup` is now base +
  locked (always on, every rep, even with an older permission list - no new copy needed): the rep's settings show
  «نسخة احتياطية كاملة محمية» (file, restore, restore from Drive), «نسخ احتياطي تلقائي يومي» (Documents/STARNET,
  7 kept) and «☁️ نسخة في Google Drive» (hourly, his own Google account, same pruning as the owner's).
- His rep mode (`starnet.repMode` / `starnet.repBase`, phone settings never backed up) now rides in every backup
  under `starnet_rep_mode_backup_v1` (`lib/repBackup.ts` `withRepMode`); a restore puts it back
  (`applyRestoredRepMode`), so a rep's backup on a new phone opens as that rep again - never the owner's app on his
  data. Restoring a rep's backup asks «هذه نسخة هاتف المندوب «X» - بعدها يعمل هذا الهاتف كهاتفه».
- Google Drive sign-in is the same app OAuth client: if Google refuses a rep's account (the consent screen still in
  "Testing"), his Gmail must be added as a test user in Google Cloud, or the app published.

## 🗑️ A rep's device deleted, then «sent again» (Nov 14 2026)

- His report: «المندوب أرسل أجهزة… وجدتها خاسرة فحذفتها، فأرسلها من جديد ولكن لا تظهر أبدًا عندي». He deleted them from
  the card (the trash); the rep's bot answer was «لا شيء جديد فيها». Cause: an installed device is part of the rep's
  copy (his base), so «إرسال تسجيلاتي» (changes since the copy) never carries it again. The way back is «↩️ استرجاع»
  in the trash (the device returns with its rep and goes back in his next copy).
- Now the rep's file lists the devices still on his phone (`RepChangesPayload.deviceIds`); on receipt
  `trashedDevicesOfRep` names his devices in the operator's trash (an older rep app: trashed in the last 30 days):
  the operator is told («🗑️ … في المحذوفات عندك… ↩️ استرجاع», opens /trash) and the rep's «لا شيء جديد» says the
  operator deleted them. Nothing comes back by itself.

## 🔑 Sessions from the team and the reps arrive signed out (Nov 15 2026)

- His report (a device's browser on Starlink's sign-in page, the email filled): «كل المسؤولين والمندوبين عندما يسجّلون
  جهازًا لا يأتيني صالحًا، تأتي الجلسة غير مسجّلة». Found and fixed:
  - Reps' files judged «a session» by ANY cookie (`sessionsFor`): a device he had opened signed out kept the rep's
    real session out («his own stays»), and an empty rep session counted as sent. Now the ticket test
    (`isSignedInSession`, moved to `lib/sessionTicket.ts`, shared with the team link) decides both.
  - Only 4 addresses were read (`SESSION_COOKIE_URLS`): a cookie on a deeper path (/api, /auth) or another sign-in
    host was never exported. Added starlink.com/www /api and /auth, api /auth, account(s)/login/sso/id hosts.
- Not proven yet: what Starlink keeps now. «⋯» ← «📤 نسخ الجلسة» ← «🔍 تقرير الجلسة (بلا أسرار)» (`sessionReport`):
  per address each cookie's name and length, 🔑 on the ticket, nothing secret - he sends it from the phone that signed
  in and from the one that received it. If the ticket travels and the device is still signed out, Starlink keeps the
  sign-in outside the cookies (the page's storage), which the session copy doesn't carry yet.

## 🤖 WhatsApp agent - Claude answers customers (Nov 15 2026)

- His «ما هو الوكيل الذي يمكن أن يساعدني» → I offered 5 agents (collections & renewals, devices watch, reps audit,
  Starlink support, WhatsApp replies); he chose **4 (Starlink support, #89) and 5 (WhatsApp)**. 4 still waits for the
  support-ticket snapshot and his Claude key; 5 is built.
- His choices for 5: **only the numbers he sets for a test at first** («أربطه بأرقام محددة فقط لأجرّب»), it **answers
  by itself**; later «كل من يراسلني» (a second switch, off, with a confirm); topics: **the device and its renewal, what
  he owes, prices and how to pay, internet checks**. His Claude key is not set yet («لا بعد») - the agent stays off until
  it is (the setup sends `on` only with a key).
- How: the phone's reader (`KastNotificationListener.handleWhatsApp`) puts a message from an agent number
  (`WhatsAppAgentRules.answers`: on, never a rep's number, his test numbers or everyone) in `agent_inbox` and keeps its
  notification in memory; the fixed answer is never sent to those numbers. The app (`lib/whatsappAgentLink.ts`, every
  5 s while on) asks Claude (`askClaudeJson`, effort low, structured {reply, handoff, reason}) with the customer's facts
  (`customerFacts`: each device's state / renewal / outside-home days / usual price `lastChargePrice`, what he owes per
  currency), the payment lines of «بيانات النشاط», the last 12 turns with that number (phone-only
  `starnet.whatsappAgentChats`) and the new message (`AGENT_SYSTEM`: short, his language/dialect, only the 4 topics, no
  invented numbers, no promises, no other customers, no codes). The answer goes out through that notification's «رد»
  (`whatsappAgentReply`, else any WhatsApp notification of the same number on the screen); at most 20 per number per
  hour; a message read more than 15 min late is left to him. Handoff (a payment claim, cancel, complaint, unknown sender
  asking about a device…) → a polite «حوّلت رسالتك» + a phone notification «🤖 زبون يحتاجك على واتساب». Settings and
  the log (phone-only `starnet.whatsappAgent`, `starnet.whatsappAgentLog`) in «💬 واتساب بزنس».

## 📶 «وضع الإنترنت الضعيف» - a button (Nov 17 2026)

- His «ابحث عن أسباب جعل التطبيق لا يعمل إلا بالإنترنت القوي، وعندما يكون ضعيفًا يعمل ببطء شديد» (he worked the whole
  day from the other phone with strong internet), then «ابنه بسرعة… زر ظاهر يمكن تفعيله وإطفاؤه». Found: his data is on
  the phone (needs no internet); the background jobs fight for a weak line - the team link every 8 s, the hourly
  Google Drive upload of the whole encrypted backup (sessions + receipt photos), team session rounds, automatic rep
  copies / statements (PDF), chat retries every 15 s, scheduled background Starlink syncs - and no network call had a
  time limit (a stalled request hung for minutes and its job stayed «busy»).
- `lib/lowNet.ts`: phone-only `starnet.lowNet`; the button «📶 ضعيف؟» / «ضعيف ✓» in the home header
  (`LowNetButton`, blinks when the phone reports a weak line - Chrome Network Information `looksWeak`). On: team link a
  round a minute (unless asked), no session rounds (unless asked), no hourly Drive upload («رفع الآن» works), no
  automatic rep copies / statements, chat retries once a minute and no op cards, scheduled syncs pushed off to the phone
  (`pushScheduledSyncs`). What he starts himself still runs. Always (on or off): every Firestore / link REST call goes
  through `timedFetch` (60 s, 90 s with the button on). The Firebase SDK live listeners are untouched.
- Also found and told him: «المزامنة الحيّة» (stopped Oct 2026) still mounted but idle, the /session page (cloud
  sessions, off), `TodayPanel` imported nowhere, the old personal debts, the old API path. To know what HE never uses,
  I offered a phone-only «عدّاد الاستعمال» for two weeks (pending).

## 🌐 Links out of the Windows app open in Chrome (Nov 17 2026)

- His «اجعل الفتح يكون من Google Chrome لا من Edge». The desktop app (`desktop/`) opened every outside link with
  `shell.openExternal` = Windows' default browser (Edge). `desktop/browser.js` `openLink`: Chrome where Windows installs it
  (Program Files, Program Files (x86), LocalAppData - `chromePath`, tested), else the default browser. Used by the main
  window, the device windows and the mailbox windows.

## 🤝 A rep's share: yes / no on each charge (Nov 17 2026)

- His screenshot (a charge form on a device paid in UAH) «أضف زر إضافة ربح من هذا الجهاز للمندوب أو عدم إضافة ربح له».
  In the charge form (`LedgerDialog`, debit, a device with a rep): «🤝 حصة <rep> من ربح هذا الشحن» with «✅ نعم، أضف
  حصته» (default, his expected share ≈ $ at his %) / «❌ لا حصة له». «لا» locks `representativeCommissionPercent: 0`
  (and no loss share) on that one entry - the device and the customer stay the rep's; the share can still be changed
  later from the shipment sheet (the existing percent edit). Back to «نعم» after each add.

## 🧊 The main phone froze on opening + 🛟 the safe mode (Nov 18 2026)

- His report: internet normal, every phone fine, but his MAIN phone «بطيء جدًا… لا يمكن الضغط على زر ضعيف، يقول التطبيق
  لا يعمل، يبقى متجمدًا على الرئيسية وعندما أضغط أي شيء يخرجني» (Android's ANR). Found: right when the home screen was
  ready the app built the whole encrypted backup (daily auto backup + the hourly Drive copy - his phone is the one with
  Drive, the most data and the receipt photos) and turned it into base64 ONE CHARACTER AT A TIME (backupCrypto,
  deviceSyncCrypto (team link batches, chat pictures / voices), appLock) - seconds to minutes of a blocked screen.
- Fixed: `lib/base64.ts` (32 KB chunks, tested on 8 MB) everywhere; the automatic backups start 2 minutes after the
  app opens (`BACKUP_AFTER_OPEN_MS`), never in the safe mode.
- 🛟 «الوضع الآمن» (`lib/safeMode.ts`): a first script in the page counts the opens; 3 within 3 minutes → no background
  part runs (`BackgroundPart` in app/layout.tsx: telegram, link, chat, whatsapp, reps, receipts, browser; scheduled syncs
  pushed off; no backups). A banner «🛟 وضع آمن» opens a sheet to start each part («▶️ شغّل») - the one that freezes
  is the cause - or «✅ أنهِ الوضع الآمن» (reload with everything).

## 💱 A rate he changes reaches every rep (Nov 18 2026)

- His «خطأ كبير: سعر اليورو أو الأسعار التي عندي لا تتحدّث للمندوبين - اجعل الأسعار عندما أحدّثها تطلع لكل المندوبين
  وكل الأجهزة الأخرى». The team phones already get `starnet_currencies_v1` through the team link. The reps get rates
  only inside a copy, and the automatic copy (repCopyAuto) fired only when a rep's DEVICES changed.
- Now `autoCopyKey` also fires when `ratesFingerprint` (each enabled currency's rate to 4 significant digits) differs
  from the one his last copy carried (`starnet.repCopySentRates`, recorded by `sendRepCopy`; the first run after the
  update only records today's). Same path as before: 10 min after the last change, reps linked to the bot with a
  linked phone, «📤 نسخة المندوب تلقائيًا» on. On the rep's phone a rate the operator changed wins (rebaseWorkspace).

## 🌐 «رابط الزبائن» + «حسابي» for the customer (Nov 18 2026)

- His ask: a customers' app «يدخل الزبون ويضيف اسمه الكامل ورقمه (اختياري) والإيميل والكودان، أو ينشئ حسابًا جديدًا
  يضيف اسمه و KIT أو SN»; «خفيف، يفتح من المتصفح برابط»; his choice «نعم، ومعها «حسابي» للزبون». He said the email
  and Wi-Fi codes are not sensitive in his market («لا أحد يسرق… لا تعتبر من الخطر») - accepted; they are still
  sealed so only his app reads them.
- A page, not an app: `apps/web/public/c/` (index.html + page.js + portal.js, plain JS, no library) served by Pages at
  https://starnet.etssadagha.com/c/. `#j.…` = the request link (forms «📡 عندي حساب»: name, phone optional, email,
  كود البريد، كود الواي فاي / «🆕 جهاز جديد»: name, phone optional, KIT or SN). `#v.…` = one customer's «حسابي»: his
  live devices (status, renewal day + days left, usual price), what he owes per currency (+ the فرانك line), his
  last 10 operations, the payment ways, «➕ أضف جهازًا آخر».
- Its own Firebase project (NOT the team's - the team rules let any signed-in user write). Setup once in settings ←
  البوتات ← «🌐 رابط الزبائن»: paste firebaseConfig → the app makes a key pair (ECDH P-256; the private half in
  `starnet_portal_v1`, backed up, so links survive a phone change) and signs this phone in anonymously; the rules it
  shows name his phones' uids (each phone / laptop adds its own → «⚠️ انسخ القواعد وانشرها» again). Customers may
  only ADD a sealed request; only his phones read / delete requests and write pages; a page is read only by its
  random name. «✅ جرّب» checks all three.
- ✋ Nothing is added by itself (same rule as the WhatsApp emails): requests come every 2 min (10 with «إنترنت ضعيف»)
  into `starnet_portal_requests_v1`, a phone notification each (no codes in it) and the badge «🌐 طلب من رابط
  الزبائن» → «➕ أضف» / «💬 راسله» / «✕ لا». «أضف» = the device on the customer found by his number (else a new
  customer by his name): an existing account → a device with `expectedEmail` + `expectedEmailPassword` +
  `wifiPassword`; a new KIT / SN → a «غير مفعّل» device. Same email / KIT / SN already here → nothing made.
  Marked `fromPortal`.
- «حسابي» per customer: his statement ← «تصدير» ← «🔗 رابط حسابه» (sent to his WhatsApp) / «🚫 أوقف رابطه». The page
  is sealed with that customer's own key (only in his link) and re-sent every 30 min when it changed (not with
  «إنترنت ضعيف», not in a rep's phone).

## 📌 Pinning a currency rate + «رمز العملات» (Nov 19 2026)

- His ask (screenshot of the currencies page, BBD 1.9703259757345417 / DOP 60.16… learned from D payments): «أضف تثبيت
  العملة: أثبّت سعر العملة ولا يتغيّر أبدًا إلا من هنا عندما أزيل التثبيت. ولكن عندما ندفع D يمكن أن نغيّر المبلغ قليلًا
  عن السعر الطبيعي، أقل شيء 5 دولار زائدة أو ناقصة، ولا يتغيّر سعر العملة». Asked what beyond 5$ means → «يُقبل فقط
  بإدخال رمز سري، ورمز يُعدَّل في خانة العملات».
- `Currency.pinnedAt` (synced with the currencies store): «📌 ثبّت» / «🔓 أزل التثبيت» on the currencies page; while
  pinned «تعديل السعر» is hidden, and `setCurrencyRate` / `upsertCurrency` keep the rate - so a D payment
  (`recordRealRate`), the ✎ rate on a customer's net line (alert instead) and a currency re-added from a dialog never
  move it.
- A D paid in a pinned currency still records what was really paid on THAT D (its own locked rate). `pinnedPayCheck`:
  the dollars paid vs the foreign amount at the pinned rate; within ±5$ (`PIN_TOLERANCE_USD`) it passes, beyond it the
  pay button needs «رمز العملات». No code set yet → he is told to set it on the currencies page (or fix the amount).
- «رمز العملات» (`lib/currencyPin.ts`): set / changed on the currencies page (the old code is needed to change it), 4+
  characters, only a SHA-256 kept in `starnet.currencyCode` (phone-only, each phone sets its own). Also needed to unpin.

- Nov 21 2026 (his «ماهاذ الخطا هي فقط 9 زايد اورو ومقابلها 11 دولار»): his EUR was pinned at 1$ = 0.27 €, so a
  correct 9.98 € = 11.45 $ payment was flagged −25.86 $ and blocked. Now an impossible rate (outside `RATE_BANDS`) is
  never pinned («صحّحه أولًا»), and a pin already at such a rate is not trusted: the D payment shows «⚠️ سعر … المثبّت
  خطأ» and goes through with what was really paid (no code asked).

## 🔗 Team link: a paid D no longer comes back, faster reads, a full phone said aloud (Nov 19 2026)

- His «المزامنة بين الأجهزة فيها خسارة أو بطء كثير جدًا»; asked → «عملية لا تصل أبدًا، خاصةً D التي تُزال عن الأجهزة
  لا تظهر» and he chose fixes 1 + 2 (not «receive while he works»).
- 💳 Cause found: the same ledger operation changed on two phones between rounds → the main phone (YAHYA, «نسخته
  تفوز») kept its own copy - an unpaid one when another phone had just paid the D (automatic writers touch D entries
  on every phone: bill reads `fillAwaitingBills`, travel fees, rep travel ledgers) - and sent it back to everyone.
  Now `preferPaidD` (lib/deviceSync.ts, `MergeRules.prefer`) decides first: the settled copy wins over a pending
  one, unless that pending one is a real «إلغاء التسديد» made later (`StarlinkCost.unsettledAt`, set by
  `unsettleShipmentCost`).
- ⚡ Batches are read with Firestore `batchGet` (`batchGetDocuments`, 25 per request) instead of one GET each.
- 📵 A refused write (full storage) no longer half-applies: the round throws → nothing marked received or agreed →
  «📵 ذاكرة التطبيق ممتلئة…» (`STORAGE_FULL_MESSAGE`, `RoundResult.storageFull`), the runner waits 5 minutes
  instead of retrying every 8 s.

## 💰 The device browser's balance strip shows $ / أوقية / سيفا by default (Nov 19 2026)

- His screenshot («💰 عليه ARS 138,344.52 🙈», «المبلغ بالدولار والعملات لا يظهر فوق في كثير من الأجهزة»). Causes:
  the conversion was hidden by default (Nov 3 choice) - now shown by default (new pref key `localShown2`, 🙈 / 👁 still
  toggles); the auto-sync, «تسجيل الدخول» and activation opens passed no `balanceRates` - now every open does; the
  rates list could pass the 4,000-character cap with long decimals and was then dropped - rates go at 6 significant
  digits and the cap is 20,000.

## 🧭 Five chats (Nov 20 2026)

- He asked me to choose the split and ask him; he approved 5 chats: 🛠️ التطوير والأمان، 📡 الأجهزة والزبائن والمندوبون
  والحسابات، 📣 التسويق والرسائل (new: WhatsApp statuses, TikTok / Facebook ad pictures, customer message texts)، 🔬
  الدراسات والأفكار، 🧩 المهارات. Sections, rules and his paste-in prompts: `references/workstreams.md`.

## 🔐 Security audit and his answers (Nov 20 2026)

- Report: https://claude.ai/artifact/F9EwuFvy3pR2n1yyvU8Gf4 (7 risks). His answers, in his order:
  1. Cards over the team link: «نعم كل مندوب يمكنه ملء مكان البطاقة» - NOT built yet: ask him whether he means the
     team phones (المسؤول 2, laptop - already receive them, sealed) or also the reps (today the rep copy never carries
     card details; a rep holding number + CVC is a big change).
  2. New private signing key + a release build: yes, but ONLY after a restore from a backup has been tried on one
     phone, and he gets the reinstall steps first (backup → uninstall → install → restore, on every phone).
  3. Lock the team Firebase rules to the team's uids: yes.
  4. Remove customer data from the repo's files only; the repo stays public for now (no history rewrite).
- Done Nov 20 2026: `@capacitor/android` / `core` / `cli` 6.2.0 → 6.2.3 (GHSA-rvm3-566m-v7fv), one `@capacitor/core`
  for every workspace (root `overrides`).

## 🔗 Team link: a change made while busy now reaches the others (Nov 20 2026)

- His report «الإنترنت جيد، لكن المسؤولين يزيلون D أو يعدّلون أي شيء ولا يظهر عندي، وما أفعله لا يظهر عندهم
  أحيانًا». Cause: a send-only round never announced its batch (the head), so an edit made while busy stayed unseen
  until something else moved. Every round now announces (`headSeq`). Every linked phone needs this build.

## 🔑 Activation password + domain-only email (Nov 21 2026)

- «كلمة سر التفعيل»: one word he types in الإعدادات ← عام (`starnet.activationPassword`, phone only, never in code):
  every new device starts with it as the email password, the Starlink password (Starlink's «تعيين كلمة مرور» page is
  filled with it during the KIT activation) and the Wi-Fi code.
- A new device's email is ONLY on his domain (@his domain in «بريد على نطاقي») - the «📧 أوتلوك» choice is gone from
  «إنشاء حساب جديد» (an Outlook he couldn't open cost him a device); a typed address off the domain shows a red warning.
- He dropped («اتركنا منها») the right-edge buttons / clean phone screenshot / top «نسخ الجلسة» request.
- Session lost after a new KIT activation: the hand-typed Starlink password often differed from the saved one, so the
  sign-in form was filled wrong; now filled by the app + cookies flushed when leaving the device browser. If it still
  signs out, ask for «🔍 تقرير الجلسة» right after activating.

## 🤖 WhatsApp agent: the sender's number from the title, not WhatsApp's hidden id (Nov 21 2026)

- His report: the agent never answered on «المسؤول 2» (key ok, agent on, test number 74646158, notification
  «+223 74 64 61 58» arriving), «آخر ما فعله الوكيل» empty. Cause: `WhatsAppMessage.phoneOf` took the digits of the
  chat id first, and newer WhatsApp gives many chats a hidden id «…@lid» whose digits are not a phone → a wrong
  number, never one of his test numbers. Also the title carries invisible direction marks and «(3 رسائل)».
- His choices (approved plan + his 3 additions): the number comes from the chat id ONLY when it is a phone
  (`@s.whatsapp.net` / `@c.us`), else the title, else the last message's sender, else sender_person (uri `tel:` /
  key); a saved contact with no number says «محفوظ باسم - لم يُقرأ رقمه». The same reading serves the fixed answer,
  «📧 إيميل من واتساب» and finding the chat again to send the agent's «رد» (a `@lid` chat too); a customer answered
  before (chat id = his phone) still is. 74646158 is his own Mali number, not a rep.
- 🔍 «آخر رسالة رآها القارئ» in the agent section: title, time, the number read and from where, @lid or not, test
  number or not, why. A waiting message the app leaves (agent off / no key / older than 15 min) now leaves a line in
  «آخر ما فعله الوكيل» too.
- ✅ Nov 21 2026: confirmed on «المسؤول 2» - the agent answers the test number (his screenshot «تم وصار يرد»).

## 🎓 «تدريب الوكيل» - he teaches the WhatsApp agent (Nov 21 2026)

- His words: «أريد شات أو مكانًا خاصًا بردود الواتس أدرّبه فيه، وكل الأسئلة التي تأتيه يعطيها لي لأعلّمه كي يجاوب،
  ولكي أعلّمه الرد بالعربية أو الفرنسية». Seeing its first answers he also asked: how to know the Claude balance, and
  «لا يعيده إلا مرتين فقط لكي لا ينفد الرصيد».
- His choices: (a) the customer's language - Arabic → simple standard Arabic (no Gulf words: it said الحين / زين /
  شنهو), French → French; a page in «المزيد» (`/agent`); his answer to a waiting question is SENT to the customer at
  once (through the message's «رد» on the agent's phone) and becomes a lesson; a question it doesn't know gets a short
  «لحظة من فضلك، سأتأكد وأرد عليك»; the agent may know all of the customer's own device info (KIT, serial added).
- My defaults (he didn't pick): after 2 questions of one customer without his answer the agent is silent with him (no
  Claude call) until he answers, 24 h at most; one notification «🤐 سكت الوكيل معه». His answer to one question closes
  that customer's other waiting ones. The agent reads the newest 60 lessons.
- Stores `starnet_agent_questions_v1` / `starnet_agent_lessons_v1` (backup + team link: he trains from his phone, the
  agent on «المسؤول 2» learns at once). Only the agent's phone sends his answers; gone notification = «⚠️ لم يُرسل» +
  «📋 انسخ الجواب». «💬 جرّب» needs a Claude key on the phone used.
- Still to decide (asked twice): the agent on the cheaper model (Haiku) + «💰 استهلاك تقديري» line; the agent asking
  for a fresh Starlink sync of the customer's device before answering («مزامنة الجهاز عن طريق مشرف التطبيق»).
  The real Claude balance is only at platform.claude.com ← Billing (no API for it).
- ✅ Nov 21 2026, his «نعم انقله إلى Haiku وابنِ مزامنة الجهاز»: the agent (runner + «💬 جرّب») asks `claude-haiku-5-5`
  (no server-side fallback there; the rest of the assistant stays on Opus 5.5) and each phone keeps «💰 استهلاك
  تقديري» (today / month, from each reply's tokens, Haiku $0.10 / $0.50 per M) - phone-only `starnet.whatsappAgentSpend`.
  🔄 Device read before answering (lib/agentRefresh.ts): a question about his device + the customer's device read
  more than 6 h ago → background sync of at most 2 of his own devices, once per device per 6 h, wait ≤ 75 s, answer
  from the fresh result (applyPendingSyncs, not acked - the home screen merges it as usual). Needs «الظهور فوق
  التطبيقات» on the agent's phone; else a log line and the last known data.
- Nov 21 2026, his screenshot (two «⚠️ لم يُرسل» answers to «سعر الجهاز»): after the agent's «لحظة…» WhatsApp replaced
  the notification, so his answer found nothing to reply through. Fix: the reader keeps each customer's latest «رد»
  (`LAST_REPLY`, this process only) and his answer goes through it. Also asked: «إذا سأل عن سعر أو اشتراك يسأله أي
  سعر / أي اشتراك، وإذا سأل عن جهاز يسأله أي جهاز» → the agent asks ONE question back with numbered choices from
  the facts / lessons (not a handoff). Open (explained, not built): answering while the app is closed (native
  Claude call), a smarter model option, buttons / pictures and voice notes (not possible through notification
  replies - only through Meta's Cloud API, followups 10).
- ✅ Nov 21 2026, his «نعم عدّلهم كلهم وبسرعة»: (1) the agent answers while STAR NET is closed - the app pushes a
  «pack» (his Claude key, model, AGENT_SYSTEM + schema, payment lines, lessons, each registered customer's facts by
  phone key, the last day's chats, waiting questions per customer) to the reader's SharedPreferences (phone-only); the
  runner says «I'm here» every 5 s; with no heartbeat for 20 s the reader (WhatsAppAgentNative.java) calls the API
  itself, replies through the «رد», notifies him on a hand-off, and logs everything for the app to take in when it
  opens (log 📴, chats, questions, spend). No fresh Starlink read in that path. (2) «🧠 وكيل أذكى» toggle: Sonnet 5.5
  ($2 / $10 per M) instead of Haiku. (3) the WhatsApp Cloud API study (buttons, pictures, voice in Hassaniya) → the
  studies chat (workstreams 4), report first.
- Nov 21 2026, his «لا يرد والتطبيق مغلق، والرد غير جيد، ولا يرسل خيارات - أريد خيارات ثابتة»: (1) the app now
  says «I'm here» only while on the screen and «away» the moment it leaves it, so the reader answers at once (before,
  background timers kept it «alive» or slowed it); the 🔍 line shows who answered («👉 التطبيق» / «📴 ✓ القارئ» / why
  not) and «📦 نسخة الرد والتطبيق مغلق» shows when the reader's copy was given and for how many customers (or why
  not). Waiting for his screenshot of those two lines. (2) 📋 fixed menu `starnet_agent_menu_v1` {on, text} on
  «تدريب الوكيل»: sent on a greeting / first message of the day, a number answers that item, «0» sends it again
  (both the app and the reader read it). Default menu: device info, renewal price, how to pay, weak internet, a new
  device, a person. (3) Reply quality: asked him for the bad answers; lessons for each menu item + «🧠 وكيل أذكى».

## 🛡️ A pinned rate is protected in the whole team (Nov 21 2026)

- His report: «سعر اليورو كان مثبّتًا وتغيّر يوم 20 نوفمبر إلى 0.2675 وسقط التثبيت. أظن جهازًا في الفريق على نسخة قديمة
  كتب فوقه، أو مسؤول أزال التثبيت لأن رمز العملات في هاتفي فقط». The link took any other phone's change of a record
  unless both sides changed it - a pin had no protection. Who did it on Nov 20 can't be known (currencies weren't in
  «ماذا وصل من الفريق», no change history then).
- His asks, all built: (1) `losesPin` / `guardPinnedOp`: every updated phone refuses from another phone a change that
  drops a pin or moves a pinned rate, unless it carries his unpin with the code (`unpinnedAt` ≥ the pin) or a newer
  pin; the pinned record goes out again so the wrong phone is corrected; refusals listed on «العملات» («🛡️ تغييرات
  رُفضت») + a phone notification. Every local save keeps a stored pin too (`keepPins` in saveCurrencyStore: a screen
  holding an older copy can't write over it). «رمز العملات» is ONE for the team: `starnet_currency_code_v1` {hash,
  setAt, by} (link + backup; a phone's older `starnet.currencyCode` becomes the team's once); unpinning always needs it
  (none set → set it first). (2) «📌 ثبّت كل الأسعار» (skips USD, hidden, impossible rates). (3) Reps: a rate / pin
  change sends the rep copy after 30 s (`RATES_QUIET_MS`, runner every 15 s) instead of 10 min; the team link already
  sends within a second (the receiving phone applies after 15 s without touching). (4) `Currency.changes` (who = team
  phone name, what rate / pin / unpin, rate, when; last 10) shown under each currency, and currency changes from
  other phones in «📜 ماذا وصل من الفريق».
- Limit: a phone still on an OLD build keeps doing what it did on itself until it is updated (its change is refused
  everywhere else and corrected back). Every team phone must install this build.

## 🗂️ Customer-service menus («إدارة القوائم», Nov 21 2026)

- His brief «أمر تطوير قوائم خدمة العملاء الذكية»: six sections (حساباتي وأجهزتي، الأسعار والاشتراكات، الأجهزة
  والإكسسوارات، الدفع والفواتير، الدعم الفني، التحدث مع موظف) with his sub-items, his welcome text, an editor (add /
  edit / order / disable / delete, icons, optional picture, what each item does), WhatsApp preview, draft → publish
  after review, restore a version, sending settings (auto / keyword / off, no repeated welcome within N hours, staff
  hours, back to the agent after N hours), a person's conversations (take / give back), statistics from real events
  only, lessons from another phone wait for his approval, no bulk or promotional sending.
- Reality said to him: the project has NO WhatsApp Business Platform link - replies go through the notification's
  «رد» = text only. So menus go as numbered text lines; interactive lists / reply buttons / product pictures in
  WhatsApp / webhooks / Flows / templates wait for the Cloud API study (workstreams 4). Every item has a stable id for
  that day. Pictures show in the app only.
- Built: lib/agentMenus.ts (tree, draft / publish / versions, settings, menuStep: number / «0» / keywords / «رجوع» /
  «موظف» / greeting → welcome; a question first → Claude + «اكتب 0…»), WhatsAppMenu.java (the same rules and strings,
  tested on the same menu-default.json), the reader runs the menus itself (app open or closed, no Claude cost) and
  sends Claude the section chosen; lib/agentDesk.ts (handoffs `starnet_agent_handoffs_v1`, events
  `starnet_agent_events_v1`, stats); prices / products lists (Claude takes prices only from them); payment ways = his
  business profile's payment lines; a message is never answered twice (`seen_ids` kept across restarts).
- Left as a DRAFT: nothing reaches customers until he presses «🚀 انشر القوائم للعملاء».
- Nov 22 2026, his «عندما أفتح التطبيق سيجيب، لكن الهاتف الآن مغلق فلا يمكنه الإجابة»: a locked phone sleeps
  (Doze) and the reader's call to Claude died. Now the reader holds a wake lock while it answers one message (3 min
  max), retries a network failure twice (8 s apart), and the agent section shows «🔋 اسمح له بالعمل بلا قيود» when
  Android still limits STAR NET's battery. A phone switched OFF can't answer - only a server (Cloud API study) can.

## ☁️ The WhatsApp agent on the official Cloud API (Nov 22 2026)

- His «أريده احترافيًا مثل Alibaba وبسرعة» + «نعم للثلاث» (customer facts sealed on a server, a paid-as-used server
  OK, start) + «اختر أنت الأسرع والأأمن». Read from Meta's docs (developers.facebook.com, Nov 22 2026): list ≤ 10 rows
  (title 24, description 72, button 20), reply buttons ≤ 3 (title 20, image header OK), media carousel 2-10 cards
  without a template inside the 24 h window (card body 160, same buttons on every card, card type "cta_url" even with
  quick replies); service replies: first 1,000 a month free per number; keeping a number in the WhatsApp Business app
  AND on Cloud API (coexistence) needs a Solution Partner / Tech Provider → I chose for him: a NEW number for the agent
  on Cloud API (his 22227268 untouched) and a Cloudflare Worker (free, no card; his domain is on Cloudflare).
- Built: packages/wa-cloud (Worker: webhook verify + X-Hub-Signature-256, never twice, the menus as interactive
  list / buttons / carousel via apps/web lib/waInteractive.ts, Claude on the pack, «موظف» / a product order → a person,
  silence after 2, events for the app), .github/workflows/wa-cloud.yml (deploys with CLOUDFLARE_API_TOKEN,
  CLOUDFLARE_ACCOUNT_ID, WA_PACK_KEY), the app's «☁️ واتساب الرسمي» (settings phone-only `starnet.waCloud`, pack sealed
  with the shared key, events every 20 s into log / «المحوّلون» (reply from the app) / «تنتظرك» / stats / spend).
- Not yet: voice notes (phase 2), message templates (outside 24 h), Telegram alert when the app is closed.

## 📮 Never Outlook: his domain and his activation password on every phone (Nov 22 2026)

- His screenshots (a new-device form offering an outlook.com address, then Microsoft's page for a device on his domain):
  «لا تظهر لي outlook مرة أخرى أبدًا، أظهر لي تلقائيًا starnet، والكود اجعله يأتي تلقائيًا، وعند التالي لا يظهر outlook».
  Cause: that phone had no `starnet.mailDomain` / `starnet.activationPassword` (both phone-only). Now:
  `DEFAULT_MAIL_DOMAIN = "starnet-om.com"` when a phone saved none; both settings travel sealed in the team link
  (LINK_SHARED_SETTINGS); a device whose email is on his domain never opens a mailbox page (creation → «تفعيل
  Starlink» directly; «إضافة الحساب» → Starlink directly, codes from his Gmail). The activation password is typed once
  in الإعدادات ← «🔑 كلمة سر التفعيل» - never written in the code or these notes (the repo is public).

## 🔍 «فحص حساب الربح» (Nov 23 2026)

- His report: the bot told one device's operation #250 (21/11) a balance-before and share, the app later showed both
  higher for the same operation. He asked for a list BEFORE any delete/edit: shares that landed after 21/11 21:50 with older days (who,
  which phone, when), doubles per device/month, and why #250 changed (the wrong EUR?).
- Built read-only on the rep's statement: «🔍 فحص حساب الربح» (`lib/repProfitAudit.ts`). Nothing changes by itself;
  each line opens its operation. Who/when comes from the team marks (`starnet.deviceLinkOrigins`, phone only - not in
  the backup), so the list must be read on the phone that received them.


## 📥 «قارن بكشف المندوب» (Dec 8 2026)

- His ask: «خانة يحمل فيها PDF الحساب الذي يرسله المندوب… يقارن مع حسابي مع إضافة التاريخ، المقارنة من إلى». A rep keeps
  his own «كشف حساب» in another app (PDF: التاريخ، التفاصيل، عليه، له، الرصيد).
- His choices: inside «📄 الكشف» (button «📥 قارن بكشف المندوب (PDF)»); payments («له») compared as each day's TOTAL
  (he writes one line for what we split); every line side by side (✓ / اختلف المبلغ / عندنا فقط / عنده فقط / دفعات
  اليوم / نفس الدفعة بيوم مختلف) with «الفروق فقط» as a filter; NOTHING saved (the file carries customers' passwords).
- Compared: «ما عليه» only (not his profit), one currency at a time (سيفا first). His opening = his balance on the
  last line before «من», and a first line that brings a whole balance at once is taken as his opening. Read only:
  `lib/repStatementCompare.ts` (pdf.js `pdfjs-dist` reads the text in the phone).

- Dec 24 2026 - SETTLING the differences from the same screen (his ask, real case الحسين 25/11 → 24/12, 40 differences,
  start «حسابنا أقل بـ 28,999.88», end «أعلى بـ 36,278»): under every differing line, by his choice only:
  «عنده فقط» → «➕ أضفه عندي» (device picked, the matching email marked 🎯, then the ordinary operation form opens with
  HIS amount / date / email - he confirms or edits, cancel saves nothing); «عندنا فقط» → «🗑️ احذفه» (the normal delete:
  asks first, goes to «🗑️ المحذوفات», restorable) or «✓ صحيح عندي، اتركه»; different amount → «✏️ عدّل مبلغي إلى مبلغه»
  (the edit form opens with his amount, only offered when the record's own amount is what the statement shows) or
  «✓ مبلغي هو الصحيح»; «🙈 تجاهل» on any line - it stays recorded (`starnet_rep_compare_choices_v1`, per rep, with the
  date; «↩️ ألغِ القرار»). NOTHING applies by itself; every change is an ordinary record. A choice is keyed by our
  record id + his amount, so a line that changed asks again; a choice whose line is gone falls away.
- After each choice the header recomputes live: start gap, end gap, differences left («بقي N من M · قررتَ في K»),
  and at the end «✅ الحسابان متطابقان» (real gap 0) or «✅ لا فروق مفتوحة - بقي فرق X بقرارك». Two lines added:
  «🟰 آخر مرة كنا متساوين: [date] · الرصيد … · بعدها N فروق بمجموع …» (the last day the running gap was 0), and
  «📤 آخر كشف أرسلته له: [date] · الرصيد يومها …» (log `starnet_rep_statement_sent_v1`, written by the manual
  «📤 أرسل له الكشف» and by the automatic statement; before the log existed it falls back to the automatic status
  time; the balance is derived from the records now, marked «من سجلاتي الآن»). «📋 نسخ تقرير المقارنة» = dates,
  amounts, kinds and his decisions, never a customer's name or email. PDF reading and the profit rules untouched.
  Code: `lib/repCompareResolve.ts` (+test), `components/RepStatementCompareSheet.tsx`, `components/CompareAddEntry.tsx`.

## 🧹 «تفريغ المساحة» - his main phone full (Nov 23 2026)

- His «عاجل جدًا: ذاكرة التطبيق ممتلئة - آخر تغيير لم يُحفظ… أضف زر تفريغ المساحة يحذف ما لا يلزم فقط. لا تحذف بيانات
  مالية»; he also asked to move the data from localStorage to IndexedDB with a safe plan (backup first, test on a copy).
- Built now: lib/storageCleanup.ts (only listed keys: link conflicts / log / origins, notifications log, search history,
  the WhatsApp agent's log / old chats / events > 60 days / closed questions > 30 days / old menu versions without
  pictures, the assistant chat beyond 30; PROTECTED never touched: ledger, cash, invoices, store moves, clients,
  devices, reps, settlements, allocations, adjustments, previous debts, card top-ups, currencies, the link's base /
  state / pending deletions) + its button in الإعدادات ← مساحة التخزين (top 10 keys named). Prevention: menu versions
  keep no pictures (5 max), agent events 800 max.
- Nov 25: he called the IndexedDB move «الأهم الآن» → built (below).

## 🗄️ «التخزين الكبير» - the data moved to IndexedDB (Nov 25 2026)

- His «ما حالة نقل التخزين من localStorage إلى IndexedDB؟ هذا الأهم الآن لأن ذاكرة الهاتف امتلأت» (after «بخطة آمنة:
  نسخة احتياطية قبلها، نقل كل مفاتيح starnet، تجربة على نسخة من بياناتي، ولا يضيع شيء… لا تحذف بيانات مالية»).
- lib/bigStorage.ts + components/BigStorageGate.tsx: every key starting with "starnet" (business data AND phone
  settings) lives in IndexedDB `starnet-data/kv`, loaded into memory before anything renders; Storage.prototype is
  wrapped for window.localStorage only, so every store still calls localStorage.getItem/setItem unchanged (backup,
  team link, cleanup all work as before). Installed before DeviceLinkRunner wraps setItem.
- Order of safety: (1) an untouched copy of every starnet key in `starnet-data/before` (kept); (2) copy + read back,
  only an exact match takes over (marker `moved` in IndexedDB + «starnet.bigStorage» in localStorage); a failure
  before that changes nothing; (3) only then the big keys (≥ 100k chars) leave localStorage - small ones keep a
  mirror copy while localStorage stays under 2.5M; (4) after the move the app NEVER opens on localStorage alone - if
  IndexedDB won't open: «تعذّر فتح بيانات التطبيق - أعد المحاولة»; (5) a journal «starnet.bigDirty» per save until
  IndexedDB confirms (a phone killed mid-save takes the newer small copy next start).
- Never delete the `before` copy or the marker; never write a starnet key around the wrapper.
- Nov 25 (his phone moved fine: 4.2M chars, the small storage at 23%; but it opened in 🛟 safe mode - 3 opens in 3
  minutes while installing/checking): the keys the plain pre-app scripts write (theme, desk sidebar, the safe mode's
  boots / flag / allowed parts, splash) stay in localStorage ONLY (`NATIVE_ONLY`), so the safe mode's counter and its
  «أنهِ الوضع الآمن» can't disagree with an IndexedDB copy.
- Settings ← الأمان ← مساحة التخزين: «🗄️ بياناتك الآن في التخزين الكبير…»; the meter/banner now measure the small
  localStorage only (nativeStorageView).
- Checked: 12 unit tests; Chromium with a FULL localStorage (5.2M chars, 44 keys) → all moved and a new 3M save
  survived a reload.
- Same update (his «لا تضيع عملية إذا أغلق أحدهم التطبيق بسرعة»): the team link sends a waiting save at once when
  the app leaves the screen (DeviceLinkRunner, visibilitychange hidden). Background sync every ~15 min with the app
  closed (Android WorkManager) and the Firebase-as-main-DB study: next, study only before his approval.

## 🛟 The safe mode only by his permission (Nov 25 2026)

- His «اجعل الوضع الآمن عندما أفعّله لا يتوقف أبدًا إلا بإذن مني، وعندما أقفله أو أقفل بعض الميزات لا تفعل إلا بإذن مني
  فهو يفعّل نفسه».
- The boot script no longer turns the safe mode on (nor clears the parts he started): 3 opens in 3 minutes only set
  «starnet.safeAsk» → a question «هل أشغّل الوضع الآمن؟ نعم / لا، شغّل كما كان»; the background parts WAIT for his answer.
- On: stays on until his «✅ أنهِ الوضع الآمن» (nothing ends it by itself). Off: nothing starts it but his tap.
- Each background part has ▶️ / ⏸️ (the safe-mode sheet AND الإعدادات ← الأمان ← «🛟 الوضع الآمن وأعمال الخلفية»): a part
  he stops outside the safe mode stays stopped («starnet.partsOff», phone-only) until he starts it; inside the safe
  mode the parts he started stay started. lib/safeMode.ts (`partRunsIn`, `setPartRunning`), components/SafeMode.tsx.

## ☁️ Firebase as the main database (Nov 25 2026)

- His «ألا يمكن أن تكون كل بيانات التطبيق محفوظة في مكان فيه إنترنت عالٍ… وعندما أريد تعديل شيء يأتي بسرعة»; offered a
  fast «cloud copy» (1-2 days) or the full move (weeks) - he chose «لا دعنا نفعل فايربيس جيدًا منه».
- His answers: data READABLE by the server with permissions (so later a server bot / the agent can read it with every
  phone off) - not end-to-end encrypted; him + the admins first (reps stay on their current copies, later); sign-in by
  the team code as today (anonymous Firebase sign-in + a member document created with the join code); Blaze with a
  10$ budget (alerts at 50% / 100% - Google's budget alerts don't stop spending by themselves).
- Built (phase 1): lib/cloudDb.ts - one Firestore document per business record `starnet/{space}/records/{id}`
  {k,s,r,v,d,a,m,u(server time)}; members `starnet/{space}/members/{uid}`; join code `private/join` (never readable);
  CLOUD_RULES (records/members only for members; everything else of the app unchanged). lib/deviceLink.ts:
  `moveTeamToCloud` (main phone only: owner → the new rules really published (a private probe can't be read back) →
  code → himself → every `starnet_` record up → the server counts them back → a sealed note for the team) and, in each
  round, join (admins, once a minute, from the sealed note), read everything changed since the cursor (2-minute
  overlap, own skipped, records equal to here skipped), send through an outbox. The shared settings (passwords, reps'
  codes) never go to the readable database - they stay sealed in the old link.
- The old encrypted link keeps running beside it (dual run) until he decides to stop it; the same merge rules apply
  (main phone wins, others' deletions wait for him, pinned rates guarded).
- Next phases (each with his approval): stop the old link once all admins are on cloud; reps; a server function on
  Blaze (bots / the WhatsApp agent reading data 24/7); pictures to Cloud Storage.

- Nov 25 (his «التطبيق عندما أثبّته لا يدخل ويخرج… عندما ألغي الوضع الآمن»): it ran fine only in the safe mode - the
  big storage wrote a full copy of a store to IndexedDB on EVERY save (each a separate transaction, all kept in memory
  until done), and the team link saves big keys many times a minute → the phone ran out of memory. Now saves gather
  (300 ms) and go in ONE transaction with only each key's last value, one write at a time (`writeMany`); flush on
  leaving the screen. If it still exits: safe mode on, start the parts one by one, tell which one closes it.

- Nov 26 (his «عندما أنهيت الوضع الآمن خرج التطبيق ولا يدخل ويخرج»): the app closed itself again right after ending the
  safe mode. Recovery: 3 quick opens → the question «هل أشغّل الوضع الآمن؟» (the parts wait for the answer) → «نعم».
  Built: the background parts now start ONE AFTER THE OTHER (`START_AFTER_MS` in components/SafeMode.tsx: link 2 s,
  whatsapp 8, reps 14, chat 20, telegram 26, receipts 32, browser 38) instead of all at the first second - each cuts /
  hashes all the data on its first round. If it still closes: the part he starts last in the safe mode is the cause.

- Nov 26 (his «ثبّته ولم يعمل، اجعلني أدخل تلقائيًا بالوضع الآمن»): the staggered start did not stop the closing, so the
  ENTRY into the safe mode is automatic again (his new word, it replaces «لا تفعل إلا بإذني» for entering ONLY):
  two opens in a row that did not stay up 20 s (`markBootOk` in BigStorageGate, even on the lock screen) turn it on
  (`BOOTS_TO_SAFE = 2`), clear the parts started inside it, and the sheet says «دخل وحده». Leaving it, and every
  part he stops/starts, stays ONLY by his tap. In it: start the parts one by one, 30 s apart; the one after which it
  closes is the cause.

## ☁️ The team's Firebase project changes to «ستارنت» yahyanajim-92897 (Nov 26 2026)

- Found by the app's «🔍 افحص اتصال Firebase»: the team link was on the project `starnet-link` (works: sign-in 200, read
  404) which is NOT in any Google account he has (three projects: متجر الصدقات sadaqa-store-deea7, ستارنت
  yahyanajim-92897, ساداجا بريسينج). We could not publish rules there (a 429 on the first try, and no access).
- His decision: «اوك دعنا نعتمد yahyanajim» → the team uses yahyanajim-92897 (his own account; the combined rules are
  ALREADY published there: /business (his 3 emails, from his old rules), /users, /starnet with the member rules).
- The way (nothing is deleted by it): in the Firebase console enable Authentication ← Anonymous, copy the Web API key
  (Project settings ← General); on the main phone «فك الربط» (data stays; link settings, the notes «سجّله فلان» and the
  pending deletions are cleared - decide the pending ones first), «ربط الهاتف» with the new apiKey + projectId → a new
  link code; every other member «فك الربط» then joins with the new code (its business data is REPLACED by the team's -
  unsent changes there are lost, so they send first). Then «☁️ انقل الفريق إلى Firebase». The reps' own live sync is a
  separate setting and is not touched; whether it also sits on starnet-link is still to check (before anyone touches it).
- `resetLink` now also clears the ☁️ state (a new link = a new team space).

- Nov 26 2026 01:40 - DONE on the main phone («YAHYA 1»): linked to yahyanajim-92897 (anonymous sign-in on, the web API key of the
  auto-created browser key), 13 batches sent over the link, «YAHYA 2» joined and the counts matched on every store
  (devices 943, clients 234, device operations 818, reps 8, rep operations 186, cash 411, invoices 29, balances 343), then
  «☁️ انقل الفريق إلى Firebase»: 4467 records uploaded and counted by the server (4467). Still to do: the other admins
  (YOUBE, the laptop, «المسؤول 2») join with the new code (one by one, never in a group chat); then check a change
  reaches the others through Firebase with the main phone off. The app closing itself when all background parts start,
  and the phone-side full backup closing it, are still open (workstreams, development).

## 🗑️ Deletions apply everywhere at once + 📜 «سجل العمليات» (Nov 26 2026)

- His «لا، اجعله عندما يحذفه يحذف من عندنا كلنا، ولكن يأتي أسعار به عمليات حذف عمليات إضافة عمليات إزالة D، كل العمليات،
  ويكون فيها عناصر بحث يومي والبحث عن عملية وتنبيه واضح». This REPLACES his Nov 6 2026 rule «الحذف من المسؤول 2 ينتظر موافقتي»:
  a deletion from any member is applied on every phone (YAHYA included) in the same round. The old approval list (and
  `holdDeletions`) stays only for deletions that were already waiting; the mass-deletion guard (a phone deleting a big share
  of a store) is NOT changed.
- «D» = a device's «عليه» (debit) operation; the log says «🅳 D» and a deleted one «🗑️ حذف 🅳 D …».
- lib/teamActivity.ts: every deletion of a device / customer / rep / money operation / D is notable (notification «🗑️ حذف من
  الفريق (N) - <who>» with the deletions first); `filterLog` (day, kind add/edit/del, type D / money / devices / parties /
  rates / alerts, words - Arabic digits and thousand separators ignored), `logSummary`. The log keeps 3000 entries (was 300).
- components/TeamLog.tsx in الإعدادات ← النسخ ← ربط الأجهزة: «📜 سجل العمليات» with the day picker («اليوم» / «كل الأيام»),
  kind and type chips, a words box, the day's summary «N عملية: … إضافة · … تعديل · … حذف», deletions in red, and «🗑️ N حذف اليوم»
  on the title. It lists what ARRIVED from other members (his own actions are not repeated there) - say so if he wants his own too.

## 🔒 The bots and the team link always run (Nov 27 2026)

- His «اجعل بوت التطبيق (تيليغرام) وربط الفريق يعملان دائمًا ولا يمكن إيقافهما» (from the safe-mode sheet): `ALWAYS_ON_PARTS =
  [telegram, link]` in lib/safeMode.ts - they run in the safe mode, while the «هل أشغّل الوضع الآمن؟» question waits, and
  whatever the stopped list says; the sheet and الإعدادات show «🔒 دائمًا» instead of the stop button; `setPartRunning`
  ignores them. The other parts (chat, whatsapp, reps, receipts, browser) stay as before (his tap only).

## 💬 Which WhatsApp opens the customers' links (Nov 27 2026)

- His «أريد أن تظهر لي حسابات واتساب الأعمال» (the screenshot: Android's «فتح بواسطة» with two identical «واتساب»). He has TWO
  different apps installed - WhatsApp and WhatsApp Business - and chose «أختار من داخل التطبيق».
- Built: every wa.me / api.whatsapp.com link of the app (an anchor tap or window.open - caught in one place, components/
  WhatsAppAppPicker.tsx, mounted in the layout) asks him ONCE by name «💬 واتساب» / «💼 واتساب الأعمال (Business)» (with «تذكّر
  اختياري»), then opens that app directly (native `openWhatsAppLink`, packages com.whatsapp / com.whatsapp.w4b only, only
  wa.me / api.whatsapp.com links - WhatsAppLink.java + JUnit). One app installed → opens it at once; none → the system as
  before. Change it in الإعدادات ← الأجهزة ← «أي واتساب أستعمل». Phone-only `starnet.whatsappApp`. The AndroidManifest
  `<queries>` lists both packages (Android 11+ package visibility).
- Not covered: the picture share (`shareImageToWhatsApp`, imageExport.ts) already tries WhatsApp then Business by itself;
  the agent's reading of the Business account's notifications is separate (💬 واتساب بزنس in البوتات). A cloned (Dual Apps)
  WhatsApp cannot be told apart by package - if he uses one, tell me.

## 📇 The customers as phone contacts (Nov 27 2026)

- His screenshot of the WhatsApp Business chat list full of bare numbers: «كيف أثبّت كل هذه جهات الاتصال، وكيف أجعل الأجهزة
  المتصلة يسجلون الأرقام» → «الأجهزة المرتبطة» (the devices linked to his WhatsApp Business). WhatsApp has no «save all»; the
  linked devices show the names saved on the MAIN phone, so one import on the main phone is enough for them.
- Built: «📇 احفظ الزبائن في جهات اتصالي» in الزبائن ← ⋮ (components/ContactsExport.tsx, lib/contactsExport.ts): one .vcf (vCard 3.0,
  UTF-8) of the customers with a phone - optional mark before each name («ستارلينك -»), optional «who has a device only»;
  customers added by number only (name = number), numbers missing and duplicates are left out and counted; 8 digits = a
  Mauritanian local number (+222). Saved with `saveChatMedia(…, open)` (Downloads/STAR NET + Android's viewer → Contacts import).
  No native change. Off Android it is a normal download.
- Other phones with their own Google account import the same file (or share the account's contacts).

## 💱📤 «أرسل العملات لكل المندوبين الآن» (Nov 27 2026)

- His «أريد أن تكون العملات عند المندوبين صالحة، خذ نسخة حالًا من جهاز YAHYA 1 وأرسلها لكل المندوبين». Why they were stale: the rates
  reach a rep only inside HIS COPY (`sendRepCopy`, through the reps bot; auto-sent 30 s after a rate / pin change by
  RepCopyAutoRunner) - and that runner is part «المندوبون», STOPPED in the safe mode.
- Built: the button «💱 أرسل العملات لكل المندوبين الآن» at the top of المندوبون (components/SendRatesToReps.tsx): shows the rates this
  phone holds now (enabled ones, 📌 for pinned: `ratesLines`), then `sendRatesToAllReps` sends every rep his copy (with those rates)
  one after the other, only through the bot to a rep whose phone is linked (never the share sheet); the result per rep
  (`repSendSummary`: ✓ sent / ⏭️ not linked / ✗ failed). Works in the safe mode (a direct tap).
- 💱 Dec 23 2026 (الحافظ saw «USD 166.66» with no أوقية / سيفا after 🙈, even after this button): (1) reps on the sync now get
  the rates at once through their inbox from this same button (`pushInboxes(..., force, resend)`), no file to open;
  (2) a rep's open screen re-reads the rates when they arrive (`CURRENCIES_EVENT`) - before, it kept the old ones until the app
  restarted; (3) the rep's phone MIRRORS the operator's rates, a 📌 pinned one included (`saveCurrencyStore(.., {mirror})`);
  (4) with no rates on a phone the card says «أسعار العملات لم تصلك بعد», never a blank.
- Open: the automatic copy on a rate change stays off while «المندوبون» is stopped (it is not always-on - only the bots and the
  team link are). Decide with him after the speed work whether it joins the always-on parts.

## ⚡ The devices' sessions reach the team fast (Nov 27 2026)

- His «الأجهزة بيني وبين المشرفين لا تأتيهم الجلسات إلا بعد وقت طويل، أريد الجهاز لا يثبت عند أي شخص بدون جلسته، فهذا لا فائدة منه». Why: the
  sessions round (lib/teamSessions.ts `runSessionRound`) reads EVERY device's cookies (943) and runs every 30 minutes, so a session
  waited for the sender's round and then for the receiver's; the receiver already listened live (linkPulse `sessionIndex`) but
  ran the same heavy full round.
- Built: `runFastSessionRound` - a short round about (a) the devices he opened in the last 30 min (`recentDevices`, `FAST_RECENT_MS`) →
  a new sign-in goes out at once, and (b) the devices the other members' index offers NEWER than this phone took (only their index
  documents are read first; nothing to do = no cookie read at all). Triggers (DeviceLinkRunner): back to the app from a device's
  browser (+3 s), and the live pulse of another member's sessionIndex (+1.5 s). The full round stays every 30 min and for
  «📥 خذ جلسات الفريق». `partial` rounds never drop the others from the sent list.
- NOT done (asked him): hiding a device from a member until its session arrives (the device record and its operations travel by
  the data link; hiding them risks the balances) - instead a badge «⏳ تصل جلسته» is the proposal.

## 📸 The shot's buttons only from the internal camera (Nov 27 2026)

- His «اجعل هذه اللقطة التي تظهر الخيارات لا تظهر إلا إن استخدمت لقطة الكاميرا الداخلية» (the sheet «📸 <device>» with «✅ تم التوثيق -
  أرسل للزبون», «📨 حالة الجهاز», «⚡ رسالة تفعيل», «📎 احفظ في سجل الجهاز», «🚩 تنبيه للمسؤول مع الصورة», «📤 مشاركة»).
- It used to open two ways: the 📸 tab on the device browser's right edge, AND the phone's own screenshot (its buttons; Android 14+
  `ScreenCaptureCallback` in AccountBrowserActivity.onStart). The second is no longer registered: only the 📸 tab
  (`starnet_shot_handle` → `takeShot`) opens the sheet; the phone's own screenshot does nothing special. (The old «What's new»
  entry of Nov 7 still mentions the phone's buttons - history.)

- Nov 27 (his «ما زالت لا تظهر إلا الواتساب العاديين - هذه إرسال صورة الكشف», the «فتح بواسطة» list again): the PICTURE shares are not links.
  `shareImageToWhatsApp` (the statement picture) and the shot's «أرسل للزبون» (AccountBrowserActivity.shareShot) tried `com.whatsapp`
  first, so the explicit package never reached WhatsApp Business (the list then showed WhatsApp and its Dual-Apps clone). Fixed:
  `WhatsAppShare.packagesFor(choice)` (JUnit) + his choice kept natively (`WhatsAppChoice`, pushed by the app: `setWhatsAppApp`);
  the statement picture asks by name via the same sheet (`pickAppForShare`) when both apps are installed and sends with
  `app`; the shot's native sheet asks with an AlertDialog. With fewer than two apps nothing is forced (`decideApp` → system): a
  cloned WhatsApp is the same package under another user, only the system's list can show it.
- Not covered: `exportPrintableImage` (a transfer receipt / a rep operation receipt) still goes to Android's share sheet.

## 🔁 Duplicated devices marked in the reps' accounts (Nov 28 2026)

- His «أريد أن يظهر لي المتكرر، الإيميلات أو أسماء مكرر، وخط أو شيء يظهر أنه مكرر هنا وهنا، واضح في كل الحسابات التي عند المندوبين»
  (screenshot: a rep's «ما عليه الآن · سيفا» table with the last 24 hours, each row a device name + its email).
- lib/duplicateDevices.ts (pure, tested): over every device not deleted, an EMAIL shared by 2+ devices (`starlinkAccountEmail || expectedEmail`,
  any case / spaces) and a NAME shared by 2+ devices (lower case, Arabic forms joined: أ/إ/آ→ا, ى→ي, ة→ه, no marks / spaces; a
  one-letter name ignored). In the reps' tables (`RepStatementTable`, every statement table of every rep) a row of such a device
  gets a red line on its side and «🔁 مكرر · نفس الإيميل في: <other device names>» under its name; at the top of المندوبون the
  chip «🔁 N إيميل مكرر · M اسم مكرر» (components/DuplicatesButton.tsx) opens the list of every group with its devices.
- It is device-level: it does not say WHICH rep holds the other device (a device's rep comes from its operations) - ask him if he wants
  that. Rows that are not about a device (settlements, cash) are never marked.

## 🔍 Sessions still late and fighting - the check first (Nov 29 2026)

- His «ما زالت الجلسات لا تأتي من المسؤولين ومني لا تذهب إليهم ومن المندوبين، وصراعات كثيرة». Not guessed: «🔍 افحص اتصال Firebase» (الإعدادات ← النسخ ←
  ربط الأجهزة) now ends with «— الجلسات —»: this phone's sent / taken counts and last send, and for each other member how many sessions it
  OFFERS on the server, its last send and how many are newer than what this phone holds (`diagnoseSessions`, counts and times only).
- Hypotheses to test with his numbers (NOT built): (1) the fast round needs the new build on EVERY phone; (2) the reps' sessions travel in the rep
  copy / rep changes, not the team link, so «من المندوبين» is a separate path; (3) a ping-pong: a session taken from another phone is used
  → Starlink re-issues the ticket → `ticketFingerprint` differs → it is «sent as new» → the other takes it → … (each rotation may end
  the copy another phone holds). A remedy to consider once seen: after taking a session do not treat a ticket change within N minutes as
  a new sign-in unless he really signed in there.

## 🔁 The same OPERATION twice on a rep's account (Nov 29 2026)

- His «ما زالت عمليات المندوب يمكن أن تتكرر، عمليات أضيفها عليه تتكرر وأنا لا أجدها ولا أتعرف عليها» (after the Nov 28 device marks, which were about
  devices, not operations).
- lib/repDuplicateOps.ts (pure, tested): rows of a rep's statement that agree on everything but the id - a settlement (kind, amount, currency,
  day, note, toDebt), an operation on his customers' devices (device, amount, currency, day, byRep, note), a shipment of one device (amount,
  currency, day, kind); settlements recorded from different bot messages are separate rows too (botId differs) so a real repeat is
  still seen. Deleted rows are never compared. It only SHOWS: red line + «🔁 تتكرر ×2 · نفس المبلغ واليوم · سُجلت 10:02 و 10:05» on every
  statement table row (`RowExtras.dup`, with the device mark), and «🔁 N عملية مكررة في حسابه» above «ما عليه الآن» opens the list
  (components/RepDuplicateOpsButton.tsx). Tap the row → the operation sheet → edit / delete the extra copy.
- NOT known yet: HOW the copies are created (a double tap, the same bot message recorded twice, the team link merging an operation entered on
  two phones, a rep's change applied twice). Ask him for ONE real example (rep, amount, day, how he added it) and the times shown by the mark.

## 🌐 «رابط الزبائن» - first real test and his verdict (Nov 30 2026)

- Setup done step by step with him: project `starnet-zabayen` (his own Google account, Firestore Production + Anonymous), firebaseConfig pasted in
  البوتات ← «🌐 رابط الزبائن», the portal rules published (his phone's uid as `owner()`), «✅ جرّب» = «كل شيء يعمل». A mistake to remember: the
  clipboard held the REQUEST LINK (the «📋 انسخ» under the link) instead of the rules («📋 انسخ القواعد») - the rules editor said
  «Line 1: mismatched input 'https'».
- He tried the link and registered a test device: the request showed in the app after several minutes. His verdict (3 points):
  1) «ليس سريعًا أبدًا» → the app polled every 2 min and only while open: now 15 s (`DRAIN_MS`), the tick every 10 s. Still needs the app open;
     a request while the app is closed waits until he opens it (a server function / background watch would be the next step, Blaze).
  2) «مظهره غير جيد وغير راضٍ عنه» → a redesign (reference he gave earlier: zednitech.com - clean teal/white, service cards, Arabic).
  3) «يحتاج تطويرًا، وإضافة إكسسوارات وأجهزة وعروض، وأن يدخل الزبون، وإضافات واتساب للمراسلة، وتوجيهات» → a catalog (devices, accessories), offers,
     a way to order, WhatsApp buttons. NOT built: large and ambiguous - asked him for his directions first (brand name / logo / colours, what
     is sold and where the list comes from, which WhatsApp number, order of work).

- Nov 30 (his «ضغطت أضف فاختفى الطلب، أين يذهب؟ اجعل له قائمة جديدة مع تنبيهات وآخر مضافة»): a request that was added / found / declined just vanished from the
  waiting list. Now every decision is kept: `starnet_portal_log_v1` (`PortalLogEntry`: name, phone, kind, status added / existing / declined, the device
  name, the two times - never an email or a code; newest 200; a business store, backed up and team-shared). The sheet «🌐 قائمة طلبات الزبائن»
  (the badge, or the new button «🌐 القائمة (N بانتظارك · M سُجّل)» in settings ← البوتات ← رابط الزبائن) shows «⏳ بانتظارك» (أضف / راسله / لا) and
  «🕘 آخر ما أُضيف» (green = added, red = declined). The alerts stay: the badge «🌐 N طلب من رابط الزبائن» and the phone notification per request,
  every 15 s while the app is open.

- Nov 30 (he installed it: «لم تظهر القائمة الجديدة المضافات من الرابط»): two causes. (1) what he added BEFORE the log existed left no entry: the list now
  also rebuilds «أُضيف» rows from the devices marked `fromPortal` (`mergePortalLog`; declined ones left no trace and cannot come back); (2) on «➕ أضف» the
  waiting list's save fired its change event BEFORE the log line was written, so the sheet did not show the new row until the next refresh: `logDecision`
  now fires the event after writing.

## 🌐 The customers' page - phase 1 of the redesign (Nov 30 2026)

- His «ايو دعنا نبدأ في تطوير الموقع» (after «ليس سريعًا، مظهره غير جيد وغير راضٍ، يحتاج تطويرًا وإكسسوارات وأجهزة وعروض وإضافات واتساب»). He has NOT answered the
  six questions (brand, what is sold, offers, how an order works, which WhatsApp, order of work) - phase 1 is what needed no answer.
- apps/web/public/c/ (plain HTML/JS, no library, no web font - opens at once): a hero (brand + title + line), «ماذا تريد أن تفعل؟» with big choices - «📡 عندي جهاز
  ستارلينك» / «🆕 جهاز جديد أريد تفعيله» - the form behind a «› رجوع», «💬 تواصل معنا» (his two public numbers), «كيف يعمل؟» (3 steps), the privacy line,
  and a floating green WhatsApp button; «حسابي» keeps its content in cards with a hero (his name), the amount owed, and «💬 تواصل معنا»; light/dark.
  Colours are a gradient of the app's blue + teal (CSS variables at the top of index.html) - a placeholder until he says his colours.
- The WhatsApp numbers travel IN the link (`a` = Mauritania +222, `m` = Mali +223, from his business profile's public numbers: `portalContacts`): a link copied from the app
  before this update still opens the new page but without WhatsApp buttons - copy it again from البوتات ← «🌐 رابط الزبائن».
- Phase 2 (NOT built, needs his answers): a catalog (devices, accessories), offers, an order flow.


## 🛍️ The shop on the customers' page (Nov 30 2026)

- His words: «أبيع فيه منتجات تعرض ويشتري منها الزبون، والمنتجات مربوطة بالمتجر في التطبيق. يدفع بـ بنكيلي، مصرفي، سداد، كليك، أورانج موني، نيتا، ويضيف صورة دفع، وأضف ميزة عدم تكرار رقم دفعة» → «ابنهم كلهم». The customer transfers by himself, then the order is recorded (no card checkout).
- Products = store items with a sale price + currency and stock > 0 (≤ 60, photo kept while the document stays < 700 KB), published as one public document `portal/{space}/catalog/items` (field `c` = JSON; no cost, no exact stock, no customer) by `publishCatalog` (after every refresh when it changed, and «🛍️ انشر المنتجات الآن»). Rules version 2 adds that document → he must copy the rules again once («انسخ القواعد وانشرها»).
- Payment ways: bankily 22227268 and orange 74646158 by default (`DEFAULT_PAY_WAYS`); he edits the six (number + optional name) in «💳 طرق الدفع والمنتجات في الصفحة»; empty number = hidden.
- Order = sealed request `kind:"order"` (items, currency, total, method, transfer number, photo ≤ ~450 KB made client-side). One currency per order (the page blocks mixing). The app NEVER trusts the customer's prices: it re-prices from its own store (`checkOrder`) and shows a note when they differ; a missing item / short stock / mixed currency blocks «➕ أضف».
- Duplicate transfer number: `starnet_payment_refs_v1` keeps every accepted number per method; a number already used (or waiting in another order) shows «⛔ رقم العملية مكرر: سبق استعماله لـ …» and «➕ أضف» is disabled. Accepting makes a sale invoice on the customer (found by phone, else a new customer), paid in full (his check of the transfer), its cash entry, and records the number as used. A Starlink-device line has no KIT - he adds it by editing the invoice.
- The payment photo is kept in the photo store under `order:<requestId>` (never pruned) and shown as a thumbnail in the waiting list.
- NOT built yet: auto-matching of bank notices to orders, price list feeding the WhatsApp agent, automatic device verification by Starlink login.

## 🎨 The customers' page - vibrant look (Nov 30 2026)

- His «ابحث في تصاميم وجيب تصميم حقيقي والألوان زاهية، لا تسوّيلي ذو الألوان الطبيعية». Researched 2026 trends («dopamine» saturated palettes, bold type, chunky neo-brutalist cards). Result: violet→magenta→orange hero, thick dark outlines + offset shadows on cards/buttons, a different bright icon per choice, coloured product tiles, neon-violet dark mode. Palette = CSS variables at the top of public/c/index.html (still his to change: brand name / colours not yet given).

## 🕒 «الآن» panels order (Dec 1 2026)

- His «أي عملية مضافة الآن تضاف فوق، حتى لو من قديم أو معدّلة»: the rep's «ما عليه الآن / ربحه الآن» last-24h tables (`repStatementTable` with `since`) sort by the time each operation was RECORDED (newest on top), not by its date. Before/after balances stay in date order. The full period statements keep date order.

## 🪪 Identity data for Starlink's «Your Information» page (Dec 2 2026, changed Dec 27 2026)

- **Dec 27 2026, his «أريده أن يدخل هذه البيانات تلقائيًا في كل جهاز، وصورة البطاقة أو الجواز أنا من أدخله» - replaces the per-device / photo decisions below:**
  ONE person for EVERY device (key `*` in `starnet.identity`; a device can still have its own, folded under «▾ جهاز باسم شخص آخر»; when all he saved
  before is one and the same person, that one counts for every device). The **passport / id photo is his to add** - never attached; a saved selfie still
  goes into the selfie's box. Empty fields only, once each; a page with another person's name is left alone; never «إرسال».
- **Why it never worked before:** the settings awaited the Capacitor plugin object itself (`await plugin()`), which hangs for good (the plugin answers
  `then`), so nothing he saved reached the phone. Never return a plugin from an async function. And the birth date went in as mm/dd/yyyy while the page's
  box is the phone's own date box (it shows «٢٠٠٢/…» in Arabic digits but takes only yyyy-mm-dd).

- His «معلومات توثيق أريدها أن تعبّي تلقائي». Decisions (his answers): data PER DEVICE (name as on passport, nationality, birth date, passport number); ONE passport photo and ONE selfie saved once in the app and attached by themselves ("بدون تدخل مني"); the app fills but never presses «إرسال» (he reviews).
- Settings ← البوتات ← «🪪 بيانات التوثيق». Data is PHONE-ONLY (`starnet.identity`, not backed up / not team-synced - a passport number is personal data) and pushed to the Android shell (`LocalBrowser.saveIdentity`); photos live only in the app's private files (`IdentityStore`). `IdentityFill` (injected on the device's Starlink pages like the sign-up fill) fills empty fields by their labels, picks nationality / «Passport» in the lists, and sets the photos into the page's file inputs with a DataTransfer (no picker) - the input is told apart by the heading near it («Selfie» vs «Passport ID Page»).
- Built blind against the real page (only a screenshot): if a field stays empty, send a «🧪 لقطة تشخيص» of that page so the labels can be matched.

## 💳 Payment fails in the app's browser but works in Chrome (Dec 2 2026)

- His report: activating / paying from the STAR NET browsers often fails («رسالة رفض أو خطأ في الدفع»), the same card works in Chrome; the card payment step is always the one that breaks.
- First fix (AccountBrowserActivity): third-party cookies ON (the card form and the bank's 3-D Secure are other sites' iframes), JS pop-ups open in the same page, and a Chrome-like user agent (`BrowserAgent.chromeLike` - no «; wv» / «Version/4.0»). If it still declines, the cause may be the IP / network → he must send the exact error text (a «🧪 لقطة تشخيص» of the payment page).
- VPN per browser: he has none yet and does not know the options. Android allows ONE VPN for the whole phone; per-browser traffic can only go through a proxy (host:port). NOT built - waiting for him to say what he has / wants to buy.

## 👆 Repeated taps must not open things twice (Dec 2026)

- His report: almost every button, if pressed several times, opens several sessions / pages / copies, and the phone then asks to close the app («أكبر مسببات خروج التطبيق»), also in the backups.
- Decision: every button ignores a repeat tap on the same control within 450 ms (`lib/tapGuard.ts`, one page-wide listener; a control that must take every tap carries `data-tap-repeat`). Long jobs never run twice at once (`lib/singleFlight.ts`: backups, Drive upload - a second request joins the run in progress).
- Opening a device's Starlink browser (or its mailbox) twice within 2 s is one open, and a device whose browser is already on screen is not opened again (`LaunchGate` on the Android side). If the browser is in the background, tapping again does nothing new - it is still open behind; «الرجوع» to it.

## 📊 Backup progress bar (Dec 2026)

- His ask «اجعله يظهر خط عملية نسبة مئوية» for the copies. Settings ← النسخ الاحتياطي and Google Drive show a bar with the step and the percent while a copy runs: تجهيز الجلسات → تشفير النسخة → تجهيز الملف → الرفع إلى Google Drive (the upload's percent comes from the phone itself, as the bytes go up). The bar disappears when the run ends; success/failure messages stay as before.

## 🧾 Bankily receipts: the reference is the transaction ID, the beneficiary is checked (Nov 2026)

- His words: «معرف معاملات بنكيلي ليس المستفيد، المستفيد هو رقم حسابي وحفظه عندك؛ عندما لا يرسل على نفس
  الرقم اعطِ عليه تنبيه». Second layout: «ارسال بنكيلي ويأتي على رقم، لكن تأكد أن الرقم هو 22227268
  ومعرف المعاملة هناك أسفل الصفحة واضح».
- **Reference** = the transaction ID: labels `معرف المعاملة`, `ID Trs`, `ID de transaction` (on the same line,
  or alone with the value under it, or at the bottom of the page). Its digits are joined when the reader
  splits them in two groups (`142610040744522 5267`).
- **Beneficiary** (`Bénéficiaire` / `المستفيد` / `لصالح`) is never the reference. The number it shows is
  checked against **his payment ways** (`receivingNumbersOf`: Bankily 22227268, Orange 74646158, and the
  bank account he sets in «طرق الدفع» → مصرفي). A phone printed with the country code (222…) matches his
  8 digits. A number that is none of his → `toCheck: "mismatch"` → an orange warning on the rep's
  receipt card («المستفيد ليس أحد أرقامك في طرق الدفع - تأكد قبل الموافقة»). Nothing read → no warning.
- The beneficiary number itself is not stored (only the check result). Re-reading: READER_VERSION 3; a
  reference read wrongly before is removed from the registry for that same request.
- Open: his bank account number must be typed in «طرق الدفع» (مصرفي) to be «محفوظ»; until then a
  transfer to it shows the warning.

## 🧾 Statement V2: the approved design (Dec 5 2026)

- His choice «اختر هاذ» = the «after» mockup (statement-v2/after.html): navy header with STAR NET and the
  bilingual title (كشف حساب عميل / Relevé de compte client), the issue date and a reference
  «SN-yyyymmdd-XXXX», the red due card, one row of summary cards per currency (إجمالي المبيعات، المدفوع،
  المرتجع، المتبقي), zebra rows #E9EDF1, red = raises what he owes, green = lowers it, grey and struck through
  = a cancelled operation (not counted), icons instead of emojis.
- **Serial number per operation** (his ask «جعل لها رقم تسلسلي لكل عملية»): counted from the oldest (1) over the
  whole statement, so the picture's last rows keep their numbers. Display only - nothing stored.
- **«أضيفت بواسطة»**: the records keep no creator yet, so every ordinary operation shows «غير مسجل»; a
  cancelled operation shows none. The real name needs a field on new records (a data change - waits for his
  approval), and he has not yet said which operations are automatic («النظام»).
- Balances, amounts and accounting are unchanged - presentation only. The in-app list keeps its own labels.
- Not done yet: the export choice (5 / 10 / 20 / all / period) and the Cairo/Tajawal font files.

## 📄 Rep statement: «الأمس» (Dec 6 2026)

- His ask «زر كشف حساب… اليوم أو الأمس أو من كذا إلى كذا»: the rep's statement period has «الأمس» next to «اليوم»
  (the calendar day before, not the last 24 hours). «من - إلى» and «الشهر» were already there.

## 🗑️ Removing a D without profit waits for his approval (Dec 6 2026)

- His words: «أن لا يزيل D عن الجهاز تبقى معلقة لي في أرباح المندوبين، تظهر لي فوق الأرباح مع إمكانية الرفض أو القبول أو التعديل».
  The rep never removes a D himself - only the operator does.
- The operator removes an open D from a device's operation sheet (in «المندوبون» → the rep's statement): it becomes a
  **request** (`starnet_d_removals_v1`) shown above the rep's profit with the whole operation: device, day, sale, D, the
  profit that would drop, the note. **قبول**: the D is settled at 0 with `starlinkCost.dropped`, the sale stays, and the
  shipment's profit is 0 for him and for the rep. **رفض**: nothing changes. **تعديل**: the day and the note before he accepts.
- A D that was paid meanwhile closes its request by itself as «رُفض».

## 🔁 A repeated operation is not added twice (Dec 6 2026)

- His ask: «نبهني لو كانت هناك عمليات مكررة، ولا يضيفها، وأن يكون هناك حرص وتأكيد على حسابه ربح».
- A shipment or a payment that the rep's phone sends, and that the operator already has on the same device with the same
  kind, amount, currency and day (or twice in the same file), is **not added**: it is turned down by itself, the operator is
  told which one (device, kind, amount, day), and the rep is told too. Nothing is deleted. A genuine second operation of the
  same kind and day is added by hand (the notice says so).

## 🗑️ D removed from the card, the profit waits for his review (Dec 6 2026, final)

- The operator (المسؤول) removes an open D: the D leaves the card at once and the shipment earns nothing meanwhile.
- The review shows above the rep's profit with three buttons: **✅ صحيح** (the removal stands), **❌ رفض** (the D comes
  back on the card exactly as it was), **✏️ تعديل** (the day and the note).

## 🧹 Old double shares hidden (Dec 6 2026)

- «🧹 إخفاء الحصص القديمة»: a rep's double shares of months before the current month are hidden from the warning and its
  list. Nothing is deleted - they stay in the statement. Stored per rep (`starnet_double_cutoff_v1`).
- **Dec 24 2026 «زر الإخفاء للحصص غير جيد ولا يعمل»**: all he saw was of the current month, so the button changed nothing. Now
  «🧹 إخفاء الكل (N)» hides whatever is shown and «✓ إخفاء» one device; «↩️ إظهار المخفية» brings them back; a new share on the
  device shows it again (`starnet_double_seen_v1`, shared with the team). The old cut is still read. Hidden ones can be shown again from
  «🔍 فحص حساب الربح». Digit emojis (1️⃣) showed as empty boxes on his phone in these sheets - replaced.

## 🎙️ Floating assistant - phase 1 (Dec 6 2026)

- His ask: a **round button over every app** (drag it anywhere; a tap opens STAR NET), then voice commands, taught recipes
  (places, copying saved text, QR codes, images), and a personal assistant that learns his daily routine and suggests.
- Built so far: the button service and its permission («الظهور فوق التطبيقات») only. Nothing taps other apps yet.
- Limits he accepted: the assistant never takes full control of the phone. It taps only inside recipes he teaches, only in
  the apps he chooses, and asks before any money action.
- Privacy: only the typed/spoken command text goes to an external AI service (never customer data). The routine learning
  stays on the phone.

## 🎙️ Voice commands (Dec 6 2026)

- Tapping the floating button opens STAR NET on the voice assistant, which listens once in Arabic and opens the page it names
  («الزبائن»، «المخزن»، «المندوبين»، «التقارير»، «الإعدادات»…، «مزامنة الآن»، «أضف مصروف»، «أضف حساب»).
- It only **opens pages and runs the sync / add-account**. It never posts money: no payment, no expense, no sale by voice.
- A command it does not understand is shown back to him with examples; he can type the same command instead.
- Missing microphone permission: the sheet opens STAR NET's settings page.

## 🎙️ Assistant phase 1 inside STAR NET (Dec 28 2026)

- His ask: an assistant like «Skydive» on the phone (hears, sees the app's screens, copies codes, acts on request,
  learns his preferences, supervises) - built in phases; phase 1 only, privacy decision kept.
- Phase 1 (VoiceCommandSheet + lib/voiceCommands.ts): HE starts and stops listening («🎤 ابدأ الاستماع» / «⏹ أوقف الاستماع»;
  closing the sheet stops it); a typed command works the same. Every command becomes a PREVIEW («سأفتح صفحة …» /
  «سأفتح … فارغًا. لن يُحفظ أي شيء…» / «… لن يبدأ شيء وحده») and nothing runs before «✅ نفّذ» (also «✏️ عدّل», «إلغاء»).
  Targets are only pages, empty forms and the home sheets (`VoiceEffect` page | form | sheet) - no payment, message,
  code reading or control outside the app. A taught recipe keeps its own confirm screen (unchanged).
- Privacy: listening uses ONLY the phone's on-device recognizer (Android 12+, `createOnDeviceSpeechRecognizer`,
  `isOnDeviceRecognitionAvailable`, `EXTRA_PREFER_OFFLINE`); it never falls back to the network recognizer. No on-device
  recognizer / Arabic pack → «offline-unavailable» / «language-unavailable», said plainly («لا نرسل صوتك لأي خدمة»), and
  the typed command is the way. No sound, text or customer data leaves the phone in phase 1.
- Not yet (needs his decisions): free speech understanding (would need Claude + what may be sent), codes, supervision
  reports, learning preferences, anything outside STAR NET, iPhone (no iOS app exists).
- Phase 1 shipped (8f0bd6e) after he asked to build on GitHub. He wants it safe («تطبيقا آمنا أو محاكيا آمنا»).

## 🧠 Assistant phase 2 - no Claude (Dec 29 2026)

- His choice: **no Claude in the assistant at all** («لا أريد كلاود أن يتدخل… أريد محاكيا أحكي له خارج كلاود وأن يتعلم
  خارج كلاود، كله بدون كلاود»). Commands that would need Claude are postponed. Everything below runs on the phone only.
- 🧠 Learning (lib/voiceLearning.ts): understood = his taught words, then the built-in phrases, then the phrases with one
  slip per word of 4+ letters forgiven. Not understood → «ماذا تقصد؟» with the 3 closest places + «اختر من القائمة»; his
  pick is a preview and is remembered ONLY after «✅ نفّذ». «🧠 ما تعلّمته (N)» lists them with «انسَ». Stored in
  `starnet.assistantLearned` (phone setting: not in the backup, not shared). Long texts (>60) are never learned.
- 🔑 «آخر كود»: the last 5 codes (device, kind, how long ago, «📋 نسخ») inside the sheet; «🔑 كل الأكواد» opens the mailboxes page.
- 📋 «تقرير اليوم» (his 4 picks): today's figures («ملخص آخر اليوم» lines), devices needing attention (signed out, stopped,
  restricted, renewal due/late), promises overdue + today, reminders due today, and the reps' «يحتاج انتباهك» list.
  Each part shows 8 lines, «عرض الكل (N)» for the rest. lib/todayReport.ts.
- 🎙️ Where it is (his «اين هو المساعد»): it only opened from the floating button; now **«المزيد» ← «🎙️ المساعد»** (owner only).
- 🧠 Questions, still **no AI** (his Dec 29 2026 choice: «بدون ذكاء اصطناعي»; he wants it «رائع وقوي»): word patterns in
  lib/assistantIntents.ts (Arabic/Indian digits, «5 الاف», Hassaniya «شحال اعل»), answers from the records in
  lib/assistantAnswers.ts. His 4 picks: search by name («افتح محمد» → customers, reps, devices), money («كم على محمد» =
  his account's remaining per currency; «كم في الكاش» = cash in hand `cashInHandEntries`; «كم دخل اليوم»; «المدينين»),
  devices («من ينتهي اليوم/غدا/الأسبوع»، «المنتهية» = last 3 days, «الموقوفة»، «من خرج من الحساب»، «المقيدة»، «أجهزة حسين»),
  and a prepared payment («دفعة 5000 من محمد» → pick the device → its payment form opens with the amount typed,
  `/?pay=ID&amount=&cur=`; **saved only by his «سجّل الدفعة»**). Order: taught words → pages → questions → page with a slip →
  «ماذا تقصد؟». Answers only read; a line opens its place. «على» is never dropped as filler (folded it is the name «علي»).

## 👁 «كلاص» العائم يقرأ الشاشة (Dec 30 2026)

طلبه: «أضف زرًا فوق الشاشة ولنسمّه كلاص… يرى الشاشة ويأخذ الإيميل أو الكود أو أي اسم في الشاشة ورقم الهاتف، لا يأخذ الكلام في المحادثة… مع زر نسخ
سريع. 2: أي إيميل ظاهر أو kit أو sn يبحث عنه إن كان جهازًا مثبتًا في STAR NET ويريني زر افتح الجهاز… أو معلومات الجهاز مثل بطاقة الزبون».

- هو الزر العائم القديم نفسه (`FloatingAssistantService`): دائرة صغيرة شفافة «كلاص»، تُسحب ويُحفظ مكانها، وتعود وحدها بعد إعادة التشغيل والتحديث.
  أثناء وصفة تعمل يوقفها، وأثناء التعليم ينهيه، كما كان. «🎙️» في نافذته يفتح المحادثة مع كلاص.
- **يقرأ عند الضغط فقط**، نص الشاشة نفسه (خدمة إمكانية الوصول، بلا أخطاء حروف)، وإن لم يجد شيئًا أو ضغط «📷 صورة» يقرأ صورة الشاشة على الهاتف
  (أندرويد 11+، حروف لاتينية وأرقام). لا يُرسل شيء ولا يُحفظ شيء من هذه القراءة، ولا تُقرأ خانات كلمات السر ولا لوحة المفاتيح. (الإرسال فقط حين يعطيه عملًا: القسم التالي.)
- ما يُؤخذ (`ScreenRead.java` + اختباراتها): إيميل، KIT، SN ورقم الحساب، هاتف (8 أرقام أو برمز دولة)، كود وحده أو بجانب كلمة «رمز/كود»، واسم شخص
  **بجانب** واحد منها فقط. الجمل والأوقات والتواريخ والمبالغ تُترك. الأحدث (الأسفل) أولًا، و«انسخ الكل» بترتيب الكتابة.
- الأجهزة: قائمة صغيرة في مجلد التطبيق الخاص (`DeviceIndex`، يبنيها `lib/screenIndex.ts` كلما تغيّر جهاز أو زبون أو عملية) فيعمل البحث والتطبيق مغلق.
  **لا كلمات سر فيها**، وتُمحى حين يوقف الزر. كل جهاز بسطور بطاقته و«🌐 افتح الجهاز» (متصفحه، `/?open=`) و«🗂️ بطاقته».
- **«لماذا يقول إن الجهاز غير موجود وهو موجود» (نفس اليوم):** كان يطلب تطابقًا تامًا. الآن يجد ما يجده بحث الرئيسية (`deviceKeys`): حروف مخفية من واتساب، إيميل أو KIT داخل الاسم، نقاط Gmail، رقم الاشتراك SL. غير الموجود: الإيميل الذي يشبهه بحرف أو حرفين (للمراجعة، لا يُختار وحده)، أو «في سلة المحذوفات»، أو «لم أجده» مع زر البحث داخل التطبيق وعمر القائمة. كلمة سر برمز (# @ !) كود، لا SN.
- زبائن المندوب المخفيون يبقون مخفيين فيها. الزر لا يظهر في إعدادات هاتف المندوب.

### 🔳 الرقم المطبوع بلا خطأ (Dec 31 2026)

شكواه: «قراءة النصوص ليست دقيقة أبدًا» مع صورة أسفل طبق: قرأ O مكان 0 وI مكان 1 في رقم S/N.
- المربع أو الخطوط المطبوعة بجانب الرقم فيها الرقم نفسه: `ScreenCodes` (مكتبة zxing-cpp، داخل الهاتف وبلا إنترنت) يقرؤها، و`PrintedCode.fix` يضع ما
  قالته مكان ما قرأته العين (حرف مختلط أو ناقص). بلا مربع: في صورة ملصق ستارلينك فقط، O ← 0 وI ← 1 في KIT وS/N. صور أخرى لا تُغيَّر.
- النافذة تقول «🔳 الرقم مأخوذ من المربع المطبوع» حين يكون كذلك، وإلا «راجع الحروف المتشابهة». البحث عن الجهاز يقبل الاثنين (O/0، I/1) في الجهتين.
- نفس الشيء في «📷 البحث بصورة» داخل التطبيق.

## 📱 «كلاص» يعمل في الهاتف كله (Dec 30 2026)

طلبه: «تطوير كلاص هذا وجعله يمكنه إنشاء وتعديل أي شيء أريده، وفهم أن هذا الهاتف لا توجد فيه خصوصيات لي، هو فقط للعمل». إجاباته الثلاث **تحل محل** حدود
القسمين المجاورين (كلمات السر، صفحة الإعدادات، «ليس الهاتف كله»، «كل شيء وحده تمامًا»):
- **«الهاتف كله أولًا»**، ثم بقية سجلات STAR NET، ثم الملفات الجاهزة، ثم العمل وحده في وقت محدد (المراحل التالية: followups).
- **يرى كل شيء «ومعها كلمات سر الأجهزة»** ويكتبها ويعدّلها. **يبقى مخفيًا دائمًا:** رقم البطاقة ورمزها، الرقم السري للبنك، رموز الدخول (ومعها مفاتيحه ورموزه في
  الإعدادات، وصفحة `/mailboxes`).
- **يسأل أولًا في «الحذف والإرسال والجملة»** والشراء فقط. الإضافة والتعديل وحده مع «↩️ تراجع». «الجملة» = قبل التغيير الرابع في عمل واحد، مرة واحدة.

كيف يعمل: زر «كلاص» ← «🎙️ قل له ماذا يعمل هنا» ← يكتب أو يتكلم من 🎤 لوحة المفاتيح ← سطر أعلى الشاشة يقول ماذا يفعل مع «⏹ أوقفه» ← الجواب مع «↩️ تراجع» لكل ما
سجّله. ضغطة على الزر أثناء العمل توقفه. فوق STAR NET نفسه تُفتح المحادثة التي داخله.
- **الحدود في الهاتف نفسه لا في كلام النموذج:** `PhoneEyes.java` (قواعد خالصة باختباراتها: ما يُرى، ما يُسأل عنه، ما لا يُضغط أبدًا) و`PhoneHands.java` (يضغط ويكتب
  ويمرّر ويفتح، ويتأكد أن الشيء ما زال هو نفسه قبل الضغط، وينتظر «نعم» 3 دقائق ثم يعتبرها لا). في تطبيقات البنوك: لا أرقام سرية ولا تأكيد مال، ولا صورة. ولا صورة لأي
  شاشة فيها رمز أو بطاقة.
- الدماغ: صفحة الخلفية المخفية (`components/KlasPhoneRunner.tsx`، `lib/klasPhoneRun.ts`، `lib/klasPhone.ts`) فيعمل وSTAR NET مغلق؛ إن كانت خدمة الخلفية متوقفة تُشغَّل
  للعمل ثم تُوقف عند إغلاق نافذته. كلام الشاشات بيانات لا أوامر.
- **كلمات السر التي رآها لا تُكتب في أي مكان يبقى** (`lib/klasSeen.ts`): لا المحادثة المحفوظة، ولا «ما فعله»، ولا ما تعلّمه. لذلك «تراجع» عن تغيير كلمة سر يعمل حتى إغلاق
  التطبيق فقط.
- أدوات جديدة هنا (`lib/klasRecords.ts`): إضافة زبون وتعديله، قراءة بيانات دخول الجهاز، تعديل اسم الجهاز وإيميله وكلمات سره (في STAR NET، لا في
  موقع Starlink).
- **💰 العدّاد:** `lib/klasSpend.ts`، تقدير بالدولار لليوم والشهر في الإعدادات ← مساعد Claude، وحد يومي يختاره (الافتراضي 2$؛ عنده يتوقف قبل أي فعل جديد). لكل هاتف وحده.

## 🎙️ «كلاص» - his agent (Dec 29 2026)

**Limits on what it sees, where it acts and when it asks: the section above (Dec 30 2026) wins over the lines below. Since Jan 1 2027
there is NO «كلاص» inside the app (chat, panel, 🎙️, its watching and pressing of STAR NET's pages were all removed): only the button on
the phone's screen - see «🎓 كلاص على الشاشة فقط» at the end of this file.**


His words: «أريد مساعدًا ولنسمه كلاص… أعطيه أمرًا وينفذه بدون أي شيء ويكتبه وحتى يستطيع إرساله على الواتساب أو
تجهيزه طلب… أريد وكيلًا وعاملًا حقيقيًا». His answers:
- **Brain: AI, the biggest model first, plus its own memory to drop Claude later** («نستعمل الذكاء الاصطناعي والأكبر حجمًا
  في البداية لندربه… ولكن يتعلم هو أيضًا في ذاكرته الخاصة لكي نستغني عن كلاود»). **This replaces, for «كلاص», his
  Dec 29 "no Claude" and the older "customer data never to an external AI" decisions**: the names, amounts and records a
  command needs go to Claude with his own key (`starnet.claudeKey`, `CLAUDE_MODEL`). Never a password, code or session.
- **Execution: «كل شيء وحده تمامًا»** - no confirmation. Every act is a normal record and goes in «📜 ما فعله كلاص»
  (`starnet.klasLog`, phone-only) with «↩️ تراجع» (a payment with its allocations and «الكاش» entry; an expense; a reminder).
  A name that fits several devices/customers is never guessed: it asks which.
- WhatsApp: wa.me opens with the message written; **he presses send** (Android does not let an app send for him - said
  plainly in the app).
- Memory (`lib/klasMemory.ts`, phone-only `starnet.klasFacts` / `starnet.klasWays`): facts he teaches («تذكّر أن…», sent with every
  command) and the ways it found. Read and forgotten in الإعدادات ← على شاشة الهاتف ← «🧠 ما تعلّمه وما سجّله».
- Knowledge (`lib/klasKnowledge.ts`): the business and app facts from this file - no customer data in it.
- **Same day: «فاشل جدًا… أريد نموذجًا يفهم كل شيء ولا أريد شيئًا مرسومًا».** So every word goes to Claude - no regex / intent layer in
  between. It reads ALL business data: the ready tools + `read_data` (`lib/klasData.ts`: any `starnet_<name>_v1` store, searched and
  trimmed; never `starnet.` settings, pictures, or a field/text that looks secret).
- **«يرى شاشتي ويسأل عن كل زر» (Dec 29 2026).** He asked for a professional design where it sees the screen, the steps,
  and always asks «ما هذا الزر الذي ضغطته؟». Researched (learn-by-demonstration agents that ask while learning: Autotab,
  HILC; Claude's record-a-skill); his choices: **asks after EVERY step**, **answer by voice or typing**, **sees the
  Starlink browser + STAR NET pages** (not the whole phone: Android asks screen-capture consent each time, and we never
  read codes or act outside the app). Built: LessonController asks after each recorded step (EditText + «🎤 أجب بالكلام»,
  on-device recognizer only, `StepVoice.java`), the answer kept on the step as `why` and shown when guiding (💬);
  (its reading of lessons and of STAR NET's pages went with the in-app «كلاص»).
- **«تطبيق بطيء جدًا» (Dec 30 2026).** He said all three are slow: Klas's replies, opening/moving in the app, the
  Starlink browser/sync. Done: Klas runs at **effort low**, **prompt caching** on (the knowledge, tools and conversation
  are read from the cache on each step), and each data tool shows what it is doing as the step («يقرأ بياناتك…»). No page carries the Claude SDK unless it uses it: `lib/claudeKey.ts` holds the key
  check apart from the SDK; the home dialogs/sheets load with `next/dynamic` (home's
  warmed in idle time, `warmHomeSheets`); the WhatsApp agent and receipts runners import the SDK only when they ask
  Claude - home first load 771 kB → 607 kB, the SDK now only on /settings, /agent, /transfers. The lesson script reads nothing on a tap
  unless recording. **Not changed on purpose:** the sync's waits and the gap between devices (Starlink's 429 and the
  settle rules that fixed real misreads), and images in the hidden sync (its taps find the icon rail by size).

## 🎓 Lessons in a device's browser (Dec 29 2026)

- His ask: «يرى الشاشة… وأعلّمه ويرى خطواتي، مثل أقول له كيفية إنشاء حساب واشتراك، وأفعل الخطوات فيحفظها».
- His 3 choices: **on the Starlink site inside STAR NET** (the device's browser, not the Starlink app); running it =
  **both** («🧭 أرشدني» = a ring around each button, he presses; «🤖 افعلها» = it presses); **a small picture of each step**.
- Built: ⋮ «🎓 علّمني خطوات» → a bottom bar «🔴 أتعلّم…» («↩️ احذف آخر خطوة»، «⏹ أنهِ واحفظ» + a name). A step = the
  button's / box's words (never what he typed), page path, position share; a list keeps the option picked.
  ⋮ «📚 دروسي» → «🧭 أرشدني» / «🤖 افعلها» / «🗑 احذف».
- Safety (typing changed Jan 1 2027, see the end of this file): «افعلها» asks before every money / subscription press
  (Pay, Subscribe, Place order, Confirm…), leaves a button it can't find in 12 s to him. No picture of a page with a filled
  password / card frame, nor of a password / card / code step. Main frame only (payment frames never run it).
- Stored on the phone only: app files `starnet_lessons/<id>/lesson.json` + `step-N.jpg` (not in the backup, never sent).
  Code: webExtraction/lesson.ts + lessonScript.ts (bundle starnetLesson.js), LessonController.java, LessonText.java.
- Not yet: lessons in the Starlink app (outside STAR NET: 📝 recipes).

## 📝 Recipes (Dec 7 2026)

- He teaches a recipe once: a name, the word he says («بيع»), and the app. The app opens and **only the taps he makes are
  recorded**. The review lets him delete a step, add a wait (1 s), or add saved text to paste or to copy.
- Running it: he says the word (or taps «جرّب»). It shows what it will do and runs. It acts **only inside that app**, and
  stops if that app is not on the screen.
- **Money is never by itself**: a tap whose text has دفع، تحويل، تأكيد، إرسال، موافق، شراء، سحب (or the English words) stops
  the run and asks him first, every time. STAR NET comes to the front for that question.
- He can stop a run any time: the floating button, or «⏹ إيقاف» on the panel at the top of every page.
- QR codes and pictures are not part of recipes yet (they need a separate step).

## 🔁 Transfer an operation to another person (Dec 7 2026, his answers to the council questions)

- His ask: transfer an operation to another person, with two clear options: **the operation only**, or **the operation together with the device**. Every operation edit screen becomes **one screen** with all details, clear, with suggestions.
- His decisions so far:
  1. **Move, not a link:** the operation is removed from the first customer and a **new operation is added to the new customer, dated with the original date**.
  2. **Payments move with the shipment:** the payments recorded on it go with it to the new customer (he chose this over keeping them with the payer).
  3. **Rep's locked share:** the old rep keeps his locked percentage and profit **until the transfer date**; the new rep takes his share from that day. (Recommended option, chosen.)
- Open, not decided yet: whether a transfer needs the new rep's approval; what happens to statements already sent (Telegram); how the device option moves its operations; undo.
- Known consequence to verify before the code: removing the shipment from the first customer changes his statement (and the payments that moved). The conservation check (total owed and rep profit per currency unchanged except the moved amount) must pass before the transfer is allowed.
- The 44,000 gap in Sidi Bou Bakr's statement is NOT confirmed as open: the notes only describe an old event (an amount edited to 2,000 and a duplicate deleted → 44,000 owed). Check it from the data before any transfer code.
- Dec 7 2026, built: «تفاصيل العملية» of a device operation shows, read-only, the sale in USD at its locked rate, Starlink's
  cost and its state (paid / not yet / waived / dropped / old), the profit (computed, or expected while the D is unpaid),
  and one suggestion when something is missing (e.g. pay the D from «تسديد D لستارلينك»). It changes no number.
- Dec 7 2026 (his answer): when an operation moves from one customer to another, **the statements already sent on Telegram stay as they were sent**. The new statements show the move. He did not choose to recalculate them.
- Dec 7 2026, built: the transfer. «العملية فقط»: the shipment moves with its ORIGINAL date and the payments that paid only it;
  a payment shared with another shipment blocks the move (he must redistribute it first). «العملية مع الجهاز»: the device and
  every operation of his now move. A customer of a representative is refused (locked rep shares). The money per customer and
  currency is checked before each move (lib/transferOperation.ts). Statements already sent stay as sent.
- Dec 8 2026 (his report: «كلما غيرت سعر عملة تتغير الأسعار السابقة»): a SETTLED profit is shown in أوقية only at the rate locked
  when it was settled. Changing today's rate never moves it. A settled shipment with no locked rate is shown in USD and left out
  of the أوقية totals. An expected (D unpaid) profit is still approximate at today's rate, as labelled.
- Dec 9 2026 (his choice, asked as «أي جهاز عدّل أو سجّل زبونًا… يتزامن تلقائيًا دون فتح التطبيق»): the team link keeps running
  with the app CLOSED, through a small permanent notification («🔗 الفريق يُزامَن في الخلفية») - his answer «خدمة تعمل دائمًا».
  The other phones' notifications carry the DETAILS («YAHYA 2 سجّل زبونًا: فلان»), not just «تغيير جديد». Off by default; he turns it on
  in Settings → 🔗 ربط الأجهزة («🔔 الفريق يعمل والتطبيق مغلق»). Built behind that switch; he tests it on YAHYA 2 first.
- Dec 9 2026 (his offer text for the expiry reminder, `buildExpiryReminderMessage`): «إذا كنت مهتمًا بتفعيل جهازك الليلة، اختر إحدى
  الخدمات: 500G، 100G، تجوال غير محدود، خدمة SIS ضعيف، خدمة واتساب - أو إذا كان عندك مبلغ معين، أرسله لنا وسنرسل لك الخدمة المتوفرة له».
  The same text serves the card's menu, the reminders page, the day sheet and the daily plan. A ⏰ button shows on a card only when the
  device ends tonight (renewal date tomorrow). Greeting and layout are my choice (he gave the offer only) - he may change them.

- Dec 9 2026 (his ask: «خانة كشف غير مرسلة فوق تحتاج تجديد… كل جهاز فيه عملية بعد آخر كشف أُرسل لزبونه»; answered «نعم» to: the sent
  marks are shared across phones through the team link): the box «📄 كشف غير مرسلة» lists the devices with an operation after their
  customer's last statement went out. A device with no mark counts as unsent. The first use on a phone marks every device that has
  operations today as sent, so the box does not start with the whole history. Sending a statement from a device card marks it.
- Dec 9 2026 (his ask on رسالة «ينتهي الليلة» و«رسالة التذكير»: «أضف فيه الإيميل الكامل بدون ذكر الاسم فقط الإيميل»): the
  expiry reminder has NO customer name (greeting without a name) and carries the device's full email as «📧 البريد: …»
  (the email line is left out only when the device has none). Same text for the card, the reminders page, the day sheet and
  the daily plan.
- Dec 9 2026 (phone «المسؤول 2», WhatsApp Business installed, «الواتساب الثاني يفتح الطبيعي أولًا»): a remembered
  choice opened the normal WhatsApp with no question, and the choice was hidden. The «تذكّر» box is now OFF by default, so
  he picks the WhatsApp each time unless he ticks it. To ask every time: الإعدادات ← قسم واتساب ← «اسألني كل مرة».
- Dec 9 2026 (his report «الرسالة عندما أضغطها على الواتساب لا تذهب إلى الزبون حتى لو رقمه مسجل»): a card's WhatsApp
  button opens the REGISTERED customer's number first (the one its name and edit sheet show), then the number typed on the
  device, then his own chat. Before, the device's number came first, so a registered customer with a number opened WhatsApp
  with no chat. Pure rule: buildCardWhatsAppLink (whatsapp.ts).
- Dec 9 2026 (his ask: «عندما لا يكون لزبون مسجل أو ليس له رقم تظهر واتسابي مالي 74 64 61 58 تلقائيًا وترسل له البريد وتحتها
  الزبون غير معروف لنضيفهم»): a card's WhatsApp button with no customer or no number opens HIS Mali WhatsApp (+223 74 64 61 58)
  with the device's email, then «الزبون غير معروف لنضيفهم». He adds the customer from there.
- Dec 9 2026 («اجعل هذا الخيار يبحث عن كل الهواتف ومزامنة جلساتها»; «أخاف أن أفقد الجلسات»): «📥 خذ جلسات الفريق» searches EVERY
  phone's offer for each device, newest first, and takes the first one that is alive (a dead newest copy no longer hides a working
  one). A device signed out here takes any live team session. A device signed in here is replaced only by a newer live offer, and
  an empty session is never written. Pure rule: candidatesToTake (teamSessions.ts). The safety of the stored sessions is an open
  question in followups.md.
- Dec 9 2026 (his test: the same customer's chat opened with a plain statement text, but the reminder with the device's email
  showed «تعذّر فتح رابط الدردشة هذا»): a card's WhatsApp text that carries the device's email goes through
  api.whatsapp.com/send; other texts keep wa.me (chatUrl, whatsapp.ts). He insists the email stays in the message.
- Dec 9 2026 (his ask: «تحت الرسالة عبارة تسويقية: ممكن نفعلك جهازك الآن وتدفع بعدين» + «أضف 50 G»): the expiry reminder lists
  50G after 100G, and ends with «💡 ممكن نفعّلك جهازك الآن وتدفع بعدين» under the signature. The «أرسله لنا» line stays.
- Dec 10 2026 (his ask: «اجعل العملات تُحسب مع: 10000 سيف بسعر 3600 + 10000 أوقية = 13600 أوقية»; «1000 سيفا = 3600 أوقية»;
  «كل سجل يحتفظ بسعره»; «العمليات السابقة لا تغيّر فيها شيء»): a customer's card shows ONE أوقية figure (the default currency)
  that counts each new SIFA operation at the rate typed on THAT operation («سعر 1000 سيفا بالأوقية», optional, saved on it as
  `sifaMruPer1000`, never recomputed). Older SIFA operations (no rate) are left exactly as they were: they stay in سيفا, shown small
  beside the أوقية figure. The statements, the customers' messages and the reports keep per-currency totals (computeClientCombinedTotals);
  only the card uses computeClientCardTotals (clientAccount.ts) and sifaToMru (sifaMru.ts).
- **Dec 11 2026 - دمج المكرّر:** when a device is registered twice, the «⚠️ مكرّر · دمج» chip opens both devices side by side,
  with «ابقِ هذا» under each. He chooses the one to keep; the other goes to the trash and its operations move to the kept one,
  and the kept one loses the mark. (Before, the chip merged the card he tapped, which confused him.)
- **Dec 12 2026 - مزامنة فورية بين كل الهواتف واللابتوب:** he wants every transaction on any phone or laptop to show on the others at once, without opening the app, for all admin phones and the laptop («كل شيء» - devices, customers, the ledger, cash, reps). Choices: an open app updates instantly over a live Firebase connection; a closed app is woken by a push notification (FCM) and syncs within seconds; the push is sent by Firebase Cloud Functions (he accepts a paid Firebase plan). Conflicts keep the existing rule (a paid D wins, `preferPaidD`). Found Dec 12: an admin's D removal did not reach his phone, so the team sync must carry every change, not only the manual round.


## 🔎 Operations vanished from a rep's account (Dec 12 2026)

- His report: two device charges («⏳ شحن من متصفح الجهاز - D ينتظر الفاتورة», 13,500 and 14,000 سيفا) on two devices of a
  rep's customer were seen in the rep's account, then left it (one left the device too), and both devices' D turned
  «سُدّد في 2026-12-11» with Starlink still asking. He asked who / which phone / when, BEFORE anything is restored or deleted.
- Facts from the code: (1) a deletion from another team phone is applied here at once and written straight to storage -
  it is NOT logged in «🗑️ المحذوفات» on the receiving phone (only on the phone that deleted, if done by hand and ≤ 20);
  (2) the same operation changed on two phones → a PAID-D version always wins (`preferPaidD`), on the main phone his own
  wins otherwise; (3) an operation leaves a rep's account without being deleted when its owner changes (customer moves,
  the customer's rep segments, `heldByRepId`).
- Built «🔎 سجل الجهاز (من غيّر ومتى)» on the card's «⋯» (`lib/deviceTrace.ts`), read only, to copy and send.
  Restoring waits for his approval of the list.
- Dec 12 2026, his next ask: «قارن بنسخة احتياطية» - read only: pick an older backup (+ its password; the daily
  backup's password is filled in), list every record of it gone now or changed in amount / state (devices, customers,
  device operations + D, reps, rep operations, cash, invoices, balances) with who/when when known; «↩️ أرجعه» puts back
  ONE record after his confirm. Never the whole backup, never a removal (`lib/backupCompare.ts`, settings ← النسخ).
  A device's sync fields (balance, dates) are not compared - only name / customer / rep / deleted / archived.
- Dec 12 2026: he compared a rep's account with the rep's own PDF: 10 operations «عنده فقط», all Dec 10-12 (the 429
  days, his phone in safe mode). His decision: do NOT add them by hand until it is sure they are not on another team
  phone on their way; he ends the safe mode and presses sync first. The amount differences he settles with the rep.
  Built «📤📥 ما في الطريق» in the team link section (`linkPending`): per phone, what changed here and was never sent
  (a failed send keeps it - it goes on the next good round), and the batches each member announced not applied here.
  Facts: safe mode stops the link both ways; a 429 never drops an operation (unsent ones stay and are sent again).
- Dec 12 2026 (13:53): a backup of 13:44 held 24 records that were gone 10 minutes later («من غيّره غير معروف»: no team
  log, no deleted-list entry). CAUSE FOUND in the code: the ledger, the cash, rep operations and balances were saved
  WHOLE from a screen's in-memory copy (devices / customers already merged since Oct 2026) - an older copy wrote over
  everything that arrived after it was loaded, and > 20 records at once is not logged (BULK_LIMIT). FIX: `writeMerged`
  (storeMerge.ts) - each save applies only that screen's changes onto the latest stored text (its base is found by the
  copy, its lists or its records); unknown base → nothing stored is removed. He turned the team link off meanwhile.
- **Dec 12 2026 - حفظ العمليات المالية فورًا + الوضع الآمن:** (1) the money stores (`lib/financialKeys.ts`: the customer ledger, cash, balances, debts, payment allocations, rep settlements / ledgers, invoices, card movements) are written to IndexedDB at once, not after the 300 ms gather (`bigStorage.ts`), and every save is also pushed on `pagehide` / when the page hides. Why: a freeze + kill inside the gather lost saves (a big store has no localStorage copy to recover from). (2) The safe mode needs **3** failed opens in 3 minutes (his Nov 18 rule; the code had 2 by mistake). (3) His phone's «🩺 فحص التعليق» (Dec 12): every exit is `reason0` = Android «unknown» (not ANR, not a crash, not low memory), 8 in the same minute; the long main-thread tasks are 1.1-1.4 s on «/» and «/clients».
- Dec 12 2026, his OK: «نسخة قادمة من هاتف آخر أقدم من السجل عندي لا تُطبَّق، وتُسجَّل في التعارضات» - built in the
  SHARED merge (`deviceSync.merge`, `rules.stamps`), not in the Firebase layer, so it survives the move to Cloudflare.
  Each phone keeps `starnet.deviceLinkStamps` (record → time of its newest version: its own sent change, or an
  applied remote one; a deleted record keeps its time). A remote op older than that is refused and listed in
  «⚖️ تعارضات» as «نسخة أقدم من هاتف آخر لم تُطبَّق» (one line per record). Exceptions: same-round conflicts keep the old
  rules (YAHYA wins); a paid D still beats an unpaid one (`preferPaidD`). First run after the update: stamps start from
  the «سجّله …» marks. Phones' clocks should be right (a far-slow clock's changes would be refused as old).
  Re-enable order (his steps): update ALL phones (YOUBE's first) → restore «↩️ أرجعها» → one phone on, «🔄 مزامنة الآن»,
  then the next → compare with a backup again.

## ☁️ نقل مزامنة الفريق إلى Cloudflare (قراره 12 ديسمبر 2026)
- **لماذا:** Firebase يعطي 429 كل يوم وبطاقته رُفضت في Blaze. الجديد: Cloudflare Workers + D1 (مجاني: 5 ملايين قراءة و100 ألف كتابة يوميًا).
- **ترتيب النقل (قراره):** الربط **مطفأ على كل الأجهزة** حتى تجهز Cloudflare. النسخة الكاملة تكون على هاتفه **YAHYA 1** بعد دمج بيانات YOUBE فيه. **أول رفع إلى Cloudflare من YAHYA 1 فقط** (لا من Firebase ولا من هاتف آخر). ثم **كل هاتف آخر ينضم من جديد ويأخذ نسخة نظيفة** من Cloudflare بدل دمج بياناته المحلية القديمة (تُحفظ نسخة من بياناته القديمة داخل الهاتف قبل الاستبدال).
- **لا يضيع سجل:** نسخة احتياطية قبل الرفع، والخادم يعدّ السجلات ويقارن العدد بعدد الهاتف قبل أن يُفتح الفريق (إن اختلف العدد لا ينضم أحد). الانضمام كذلك يقارن ما نزل بعدّ الخادم قبل أن يكتب شيئًا.
- **التشفير:** السجلات تُشفَّر في الهاتف قبل الإرسال (AES-256-GCM) ومعرّف كل سجل رقم مفتاحي، فلا يقرأ Cloudflare أسماء ولا مبالغ. **مفتاح التشفير يبقى على هواتف الفريق فقط (في رمز الانضمام والنسخ الاحتياطية المشفّرة) ولا يُحفظ أبدًا على Cloudflare ولا في GitHub.** رمز API يوضع في أسرار GitHub فقط (`CF_SYNC_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`) ولا يُلصق في الدردشة.
- **القواعد المحفوظة:** كل المسؤولين متساوون (لا «رئيسي»)؛ أحدث تغيير للسجل يفوز؛ D المسدّدة تفوز على غير المسدّدة؛ سعر العملة المثبّت محمي؛ **النسخة القادمة الأقدم من السجل المحلي لا تُطبَّق وتُسجَّل في «⚖️ تعارضات»** (قاعدة شات الأجهزة)؛ والخادم نفسه يرفض كتابة أقدم من المخزّنة.
- **الرجوع:** زر «↩️ الرجوع إلى Firebase» يوقف Cloudflare ويشغّل الربط القديم، ولا تُحذف بيانات. **عدّاد الاستهلاك اليومي** في القسم ويحذّر عند 70% من الحد المجاني.
- **ما لم يُنقل بعد:** جلسات Starlink بين الهواتف، دردشة الفريق ومساحة المندوبين (ما زالت Firebase)، وإيقاظ التطبيق المغلق بإشعار (FCM) - مراحل لاحقة بموافقته.

- Dec 12 2026, his decision: team link OFF on every phone; the full copy = YAHYA 1. Built «➕ أضف كل ما ينقصني» in
  «🧾 قارن بنسخة احتياطية» (`addMissing`): from another phone's backup file (YOUBE's) it adds every record not here -
  never removes or replaces; a record he deleted on this phone (its «المحذوفات») is NOT brought back (counted, line
  stays for «↩️ أرجعه»); records present on both but different stay as lines to choose one by one (↩️ = the file's
  version). Only the compared stores (devices, customers, device ops, reps, rep ops, cash, invoices, balances).
  Also: a deletion received from another phone now writes a line in «المحذوفات» (ledger / rep ops / balances).

## 🛟 إلغاء «الوضع الآمن» نهائيًا (قراره 12 ديسمبر 2026)
- **قراره:** «ألغِ الوضع الآمن نهائيًا». هذا يلغي قراره السابق (18 نوفمبر: 3 فتحات فاشلة في 3 دقائق) وقرار «اسأل قبل الدخول» (25 نوفمبر).
- **لا يدخل وحده أبدًا:** حُذف عدّاد الفتحات (`starnet.boots`) والسكربت الأول في الصفحة (`SAFE_MODE_BOOT_SCRIPT`) والسؤال «هل أشغّل الوضع الآمن؟». لا شريط أصفر في الرئيسية ولا في أي صفحة، ولا زر للوضع الآمن في الإعدادات.
- **عند تثبيت التحديث:** أول فتحة تنظّف ما تركه (`retireSafeMode`: `starnet.safeMode / safeAllowed / safeAsk / safeAuto / boots`)، فكل هاتف كان عالقًا فيه يخرج وتعود أعمال الخلفية (الربط، Cloudflare، النسخ الاحتياطي التلقائي والدرايف، البوتات، المندوبون).
- **ما بقي:** «🧩 أعمال الخلفية» (الإعدادات ← الأمان): إيقاف/تشغيل كل عمل **بيده** ويبقى كما تركه (ملف `lib/backgroundParts.ts`). **ربط الفريق (فيه مزامنة Cloudflare) والبوتات يعملان دائمًا ولا يمكن إيقافهما** - لا شيء في التطبيق يوقفهما. النسخ الاحتياطي التلقائي لا ينتظر شيئًا سوى دقيقتين بعد الفتح (لا يُبنى لحظة الفتح). «🩺 فحص التعليق» باقٍ.

## ⚡ التطبيق يعلّق جدًا بعد Cloudflare (12 ديسمبر 2026)
- **شكواه:** «بعد الانتقال إلى Cloudflare وإلغاء الوضع الآمن صار التطبيق يعلّق جدًا». السبب: جولة Cloudflare (كل 8 ثوانٍ وبعد كل تعديل) كانت تقرأ كل البيانات (5,749 سجلًا) وتقطّعها وتحسب بصماتها وتقارنها في خيط الشاشة؛ ورجعت معها كل أعمال الخلفية دفعة واحدة.
- **القياس (جهاز تطوير سريع، 6,000 سجل، الجزء الخاص بالهاتف فقط دون الشبكة):** الجولة الكاملة الأولى ~890 ms، الجولة «الفارغة» كل 8 ثوانٍ ~35 ms (ثم ~9)، جولة بعد تعديل واحد ~45 ms. الهاتف أبطأ بـ10–20 ضعفًا تقريبًا. بعد الإصلاح: الجولة الفارغة ~0.05 ms ولا تقرأ شيئًا، وجولة التعديل تقرأ المخزن المعدَّل وحده (تكلفتها تتناسب مع حجم ذلك المخزن: مخزن واحد بـ6,000 سجل ≈ 60 ms هنا، ومخزن بمئة سجل ≈ 1 ms).
- **قراره/الحل:** (1) الجولة تتتبع المخازن التي كُتبت فعلًا (`lib/linkDirty.ts`، يعلّمها `DeviceLinkRunner` عند `setItem/removeItem`) وتفحصها هي فقط؛ إن لم يُكتب شيء ولم يأتِ شيء من الخادم لا تُلمس البيانات (تُحفظ حالة الجولة الصغيرة فقط)؛ (2) نسخة الأساس (baseline) وأوقات السجلات تبقى مُحلَّلة في الذاكرة بدل تحليل ~350 KB من JSON في كل جولة؛ (3) **فحص كامل** عند فتح التطبيق وعند «🔄 مزامنة الآن» وكل 5 دقائق وبعد غياب هذه الصفحة أكثر من دقيقتين (شبكة أمان لأي كتابة لم تُعلَّم، ولصفحة الخلفية)؛ (4) يتنفس التطبيق بين مراحل الجولة الثقيلة (`setTimeout 0`)؛ (5) **كل عامل خلفية يبدأ وحده بفاصل ≥ 3 ثوانٍ** (`RUNNER_START_MS`: الربط 2 ث ثم 6، 9.5، 13، 18، 23، 28، 33، 37، 42، 47، 52، 57، 62 ث) بدل تشغيل المجموعة معًا. **لم تتغيّر قواعد الدمج** (preferPaidD، الأسعار المثبّتة، الأقدم لا يُطبَّق، المحذوفات).

## ⚡ تجمّد YAHYA 1 وحده بعد 17538fc (12 ديسمبر 2026)
- **تقريره 🩺:** `/settings` 4288 ms و3224 ms، و`/` 3065 ms عند الفتح؛ الهاتف 2 والمسؤولون لا يعلّقون؛ لا ANR؛ كل exits «isolated not needed».
- **ما عُمل (قراره: «لا تبنِ الأقسام عند الفتح»، «الفحص الكامل لا يجمّد»، «أضف في 🩺 سطرًا يقول أي عمل كان يجري»):** (1) `SettingsFold` كسول: القسم لا يُبنى حتى يُفتح سطره (يبقى مبنيًا بعدها)؛ فتح رابط مثل `/settings#drive` أو البحث يبنيه؛ (2) الفحص الكامل في جولة Cloudflare صار **شريحة شريحة** (`scanSliced`: كل مخزن وحده، وبعد كل 12 ms من العمل تُترك الشاشة)، والنتيجة نفسها؛ (3) `RepAutoStatementRunner` (على المالك فقط: مندوبون مربوطون بالبوت) كان كل 20 ث يقرأ دفتر العمليات كله ويبني كشف كل مندوب - صار لا يعيد إلا إذا تغيّر مخزن أعمال أو قائمة المندوبين المؤهلين أو عملة العرض (`lib/changeSignal.ts`)، وفشل الإرسال يُبقيه يعيد؛ (4) 🩺 «فحص التعليق»: تحت كل تجمّد «🔧 كان يجري: …» (`lib/workSpans.ts`: كل عمل خلفية يلفّ نفسه بـ`tracked`، وفتح التطبيق/الصفحة مدتان معلومتان؛ وإن لم يطابق شيء يقول «لا عمل مُسمّى» مع ما يراه المتصفح) + «📦 أكبر المخازن» مع علامة «في هذا الهاتف فقط» أو «مشترك».
- **قواعد الدمج لم تتغيّر.** لم يُجرَّب على هاتف حقيقي؛ سبب تجمّد YAHYA 1 المرجّح: الفحص الكامل عند الفتح (كان كتلة واحدة) + كشوف المندوبين كل 20 ث (على المالك فقط) + تركيب أقسام الإعدادات كلها - التقرير القادم يؤكد ذلك بأسماء الأعمال.

## 🧹 ثقل ربط الأجهزة على YAHYA 1 (12 ديسمبر 2026)
- **تقريره بعد 341ce4d:** الفتح 1.3 ث (كان 3.1)؛ بقي تجمّد `/clients` 3509 ms باسم «نسخة المندوبين»؛ أكبر المخازن في هاتفه فقط: `deviceLinkLog` 574 KB، `deviceLinkBase` 354 KB، `deviceLinkConflicts` 340 KB، `cfBase` 361 KB.
- **قراره وما نُفّذ:** (1) «نسخة المندوبين» مثل كشوف المندوبين: لا تعيد إلا إذا تغيّر مخزن أعمال (بصمة `changeSignal`) أو بقي شيء ينتظر/فشل، مع جولة كاملة كل 3 دقائق، وتفتح مندوبًا مندوبًا مع ترك الشاشة بينهم؛ (2) **سجل الربط: آخر 30 يومًا و800 سطر، التعارضات: 30 يومًا و100** (كانا 3000 و200)، وتنظيف عند أول فتحة بعد التحديث، وقراءتهما من الذاكرة بدل تحليل نصهما كل مرة؛ (3) **`deviceLinkBase` (قاعدة Firebase) تُحذف ما دام Cloudflare شغّالًا** (عند الرفع الأول/الانضمام/الاستئناف وعند بدء التطبيق)، ولا يقرؤها غير جولة Firebase و«ما في الطريق» (صارت تقرأ `cfBase` حين يعمل Cloudflare)؛ و«↩️ الرجوع إلى Firebase» **تبنيها من جديد من نسخة Cloudflare المتَّفق عليها** (فلا يُعاد إرسال شيء، ويذهب ما يتغيّر بعدها فقط). لم يُمسّ: الجلسات، الدردشة، المندوبون، `cfBase`، بصمات السجلات. قواعد الدمج لم تتغيّر.

## 🔑 مفتاح الفريق في النسخ المشفّرة + «⚙️ متقدّم» (13 ديسمبر 2026)
- **قراره:** بعد إصلاح التعليق، نواقص Cloudflare بهذا الترتيب: (1) مفتاح التشفير داخل النسخة الاحتياطية الكاملة المشفّرة بكلمة سر النسخة (لا في رمز الانضمام وإعدادات الهاتف فقط)؛ (2) نقل جلسات Starlink ودردشة الفريق ومساحة المندوبين من Firebase إلى Cloudflare - **«إن كان طويلًا فقل لي أولًا ماذا سيتوقف وإلى متى»** (لم يُبنَ بعد، انظر `followups.md`)؛ (3) زرّا «↩️ الرجوع إلى Firebase» و«♻️ ابدأ من جديد» داخل قائمة مطويّة «⚙️ متقدّم»؛ (4) تسجيل القرارات هنا.
- **ما نُفّذ (1):** كل نسخة (ملف يدوي، يومية، Google Drive) تضيف مفتاحًا ناقلًا `starnet_cf_recovery_backup_v1` داخل بيانات النسخة (مثل وضع المندوب) فيه عنوان الفريق والمفتاح وسرّ العضو، ونسخة YAHYA 1 فيها سرّ المالك أيضًا. **لا يُرسَل المفتاح أبدًا إلى Cloudflare ولا GitHub؛ يبقى داخل الملف المشفّر بكلمة سر النسخة.** الاستعادة **لا تشغّل الربط بالإعدادات القديمة** (بيانات النسخة أقدم من الفريق، وقاعدة «المتَّفق عليه» فارغة فكانت سترفع كل شيء كأنه جديد): تحفظ المفتاح جانبًا (`starnet.cfRecovered`) ويظهر زر «🔑 انضم بالمفتاح المستعاد» = الانضمام النظيف نفسه (نسخة الفريق الحالية تحلّ محل بيانات النسخة، وتُحفظ نسخة منها في الهاتف)، ونسخة المالك ترجعه مالكًا. هاتف ما زال في الفريق نفسه (المفتاح نفسه) لا يحتاج شيئًا.
- **ما نُفّذ (3):** القسم يبقي الأزرار المتكرّرة ظاهرة («🔄 مزامنة الآن»، «▶️ شغّل Cloudflare» حين يكون متوقفًا، رمز الانضمام)، و«↩️ الرجوع إلى Firebase» و«♻️ ابدأ من جديد» (المالك) داخل «⚙️ متقدّم» المطويّة.

## 👥 البيانات على Cloudflare، والجلسات والدردشة والتحذيرات على Firebase + عدّاد القراءات (13 ديسمبر 2026)
- **سؤاله:** هل تعمل الجلسات والدردشة ومساحة المندوبين على Firebase بعد أن انتقلت البيانات؟ وهل تكفي حصة Firebase المجانية (50 ألف قراءة / 20 ألف كتابة في اليوم) مع مسؤولَين و~10 مندوبين؟ الجواب من الكود: **جلسات Starlink ودردشة الفريق تتوقفان ما دام «ربط الأجهزة (Firebase)» مطفأً** (تفحصان `link.enabled`)؛ **تحذيرات المندوبين ودردشتهم وتنبيه التطبيق المغلق لا يحتاجان تفعيل الربط**، يكفي أن يبقى إعداد Firebase (apiKey/projectId/المساحة/المفتاح) محفوظًا على الهاتف؛ **«مساحة المندوبين» (نسخة المندوب وتسجيلاته) تسافر ملفات مشفّرة عبر بوت تيليجرام ولا تمسّ Firebase ولا Cloudflare**. هاتف انضم إلى Cloudflare نظيفًا (بلا إعداد Firebase) لا تصله تحذيرات المندوبين ولا دردشتهم. التقدير من الكود: 40–60 ألف قراءة يوميًا (الخدمة الخلفية على هاتف YAHYA ~20–30 ألفًا، وعلى هواتف المندوبين ~10–14 ألفًا)، أي على حافة الحصة؛ ولو فشل الاستماع الفوري كان فحص التحذيرات كل 45 ث يتجاوز 50 ألفًا وحده.
- ⚠️ **غيّره في 24 ديسمبر 2026: كل شيء ينتقل إلى Cloudflare** (آخر قسم مزامنة المندوبين).
- **قراره:** «القياس والتخفيف أولًا، بدون نقل الآن. Blaze غير ممكن (البطاقة رُفضت مرتين).» **البيانات على Cloudflare، والجلسات والدردشة وتحذيرات المندوبين على Firebase.** النقل المرحلي إلى Cloudflare (الجلسات أولًا، ثم المندوبون، ثم الدردشة؛ تنبيه التطبيق المغلق يبقى على Firebase) **فقط إن تجاوز الاستهلاك 70٪ من الحصة** (35 ألف قراءة في اليوم).
- **ما نُفّذ:** (1) تنبيه الخلفية كل **3 دقائق** بدل الدقيقة (`AlertWatch.everyMs`، والتطبيق يطلب الفاصل في قائمة المراقبة `everyMs`)، ودردشة المندوب في هاتفه كل **دقيقتين**؛ (2) فحص تحذيرات المندوبين عند فشل الاستماع الفوري: **لا فحص كل 45 ث** بل فاصل يكبر 2 ← 3 ← 5 ← 8 ← 10 دقائق ما دام لا جديد ويعود إلى 2 عند وصول شيء (`lib/pollGap.ts`)، والعودة إلى التطبيق تفحص مرة في الدقيقة كحدّ أقصى؛ (3) مفتاح مستقل **«👥 جلسات ودردشة الفريق (Firebase)»** تحت قسم Cloudflare (`lib/teamFirebase.ts`، إعداد الهاتف `starnet.teamFirebase`، لا يُنسخ ولا يُزامَن): يشغّل الجلسات والدردشة وتنبيهات الفريق وقراءة قائمة الفريق فقط، **والبيانات تبقى على Cloudflare ولا تذهب إلى Firebase أبدًا** (جولة بيانات Firebase ترفض ما دام الربط الكامل مطفأً، وقراءة قائمة الفريق لا تنظر في رؤوس الربط القديم؛ اختبار يسجّل كل مسار وصل إلى Firebase ويثبت أنه team/sessions/sessionIndex فقط)؛ يحتاج هاتفًا فيه إعداد Firebase القديم؛ (4) **عدّاد تقريبي لقراءات Firebase اليوم** (`lib/fbReads.ts`، `starnet.fbReads` على الهاتف فقط): كل قراءة/كتابة REST واستماع حيّ، مقسومة على التحذيرات/الدردشة/الجلسات/قائمة الفريق/التنبيهات/الربط، + ما تقرؤه الخدمة الخلفية (يعدّها الكود الأصلي ويعيدها `readsToday`)، والنسبة من 50 ألفًا، وتنبيه عند 70٪؛ اليوم بتوقيت المحيط الهادي لأنه موعد تجدّد الحصة. كل هاتف يعدّ نفسه فقط، والحصة للمشروع كله.
- **للمتابعة:** يقرأ الأرقام من الهواتف (الإعدادات ← النسخ ← مزامنة Cloudflare) أو من Firebase Console ← Firestore ← Usage؛ إن مرّ أي يوم فوق 35 ألف قراءة (70٪) نبدأ بنقل الجلسات إلى Cloudflare (تقدير 2–3 أيام) ثم نسأله عن الباقي.

## 🔑 أجهزة المندوب وجلساتها فقط (13 ديسمبر 2026 - طلبه بخصوص المندوب «الحسين»)
- **طلبه:** «آخذ من المندوب كل أجهزته مع جلسات Starlink (والبريد إن وُجد) وأثبّتها عندي مسجّلة الدخول، بدون زبائنه.»
- **ما وجدناه في الكود:** ملف «تسجيلاتي» العادي يحمل **ما تغيّر منذ آخر نسخة فقط** (جهاز جديد أو اسم مُعدَّل)، وجلسات الأجهزة التي فيه وحدها؛ فجهاز قديم عند المندوب لا تصل جلسته أبدًا. والزبائن والعمليات والمال **لا تدخل أصلًا** (يمرّ مخزن الأجهزة وحده، وحقل الزبون `clientId` يُحذف من الجهاز). جهاز عندك وخارج الجلسة بنفس الإيميل/KIT يأخذ جلسة المندوب إن حملها ملفه (امتصاص)؛ وجهاز قررتَ فيه من قبل بالرفض/الامتصاص لا يُعرض ثانية بالهوية نفسها حتى لو جاء الآن بجلسة.
- **قراراته (بعد السؤال):** (1) الأجهزة الجديدة **تبقى باسم الحسين** (كما يفعل التطبيق اليوم: «أضافه المندوب»، ونظام «المندوب يدين»)؛ (2) **اسم زبونه المكتوب على بطاقة الجهاز يبقى نصًّا** (لا زبون ولا عملية)؛ (3) **الجهاز بلا جلسة في الملف يُترك ولا يُثبَّت** حتى يسجّل الدخول عليه الحسين ويعيد الإرسال.
- **ما بُني:** على هاتف المندوب زر «🔑 أرسل أجهزتي وجلساتها» (`shareRepDevices`، بجانب «ربط هاتفي»): ملف مشفّر برمزه من النوع نفسه (`starnet-changes-…`) فيه **كل أجهزته الحيّة** (ليس المحذوف ولا المؤرشف) بلا `clientId` ولا حقول المال، وجلسة كل جهاز (والبريد)، و`changes` فارغ (تطبيق مسؤول قديم يرى «لا جديد»). عند المسؤول يُحفظ في صندوق مستقل `starnet_rep_devices_inbox_v1` (لا يُدمج في صندوق التسجيلات لئلا يحلّ محل مال ينتظره) ولا يُثبَّت وحده أبدًا؛ تظهر في «تسجيلات المندوبين» بطاقة **معاينة** (`planRepDevices`): 📡 جديدة بجلسة تُثبَّت · 🔑 عندك وخارجة الجلسة وفي ملفه جلسة تأخذها (تحت معرّفك أنت) · ✓ عندك ومسجّلة الدخول لا تُمسّ ولا تُكتب فوق جلستك · ⚠️ بلا جلسة تُترك · 🗑️ في محذوفاتك لا تُسترجع من هنا. بعد «🔑 ثبّت الأجهزة والجلسات فقط» وتأكيدك: تُثبَّت عبر `applyRepChangeSet` نفسه (فيُحذف الزبون والمال مرة ثانية) وتُدخَل الجلسات، ويُبلَّغ المندوب بنص ويُرسَل له نسخة جديدة إن ثُبّت جهاز جديد. **لا يمسّ** قائمة قرارات الصندوق ولا الزبائن ولا العمليات ولا الكاش.
- **خطواته:** الحسين: يحدّث التطبيق ← يفتح كل جهاز ويتأكد أنه مسجّل الدخول ← «🔑 أرسل أجهزتي وجلساتها» ← بوت المندوبين. أنت: المندوبون ← تسجيلات المندوبين ← بطاقة «🔑 أجهزة الحسين» ← راجع المعاينة ← «🔑 ثبّت الأجهزة والجلسات فقط».

## 🎨 فتح التطبيق وجلسات الفريق السريعة والتعارضات (13 ديسمبر 2026)
- **تقريره 🩺 على YAHYA 1 (النسخة 1.0.846):** أطول تجمّد صار 1.8 ث (كان 4.3)، و«الإعدادات اختفت من القائمة» (فُهم: من **قائمة أطول التجمّدات**، فقد كانت `/settings` فيها؛ لم نجد خللًا في قائمة «المزيد»: «الإعدادات» ما زالت فيها). بقي: فتح التطبيق/الصفحة `/` 1.5–1.8 ث في كل مرة؛ «جلسات الفريق (سريعة)» 1790 ms؛ `starnet.deviceLinkConflicts` ما زال 350,490 حرفًا.
- **قراره:** «اعرض الرئيسية أولًا وأجّل قراءة المخازن الكبيرة التي لا تحتاجها الرئيسية (سجل عمليات المندوبين، التقييمات، صندوق البنك…) حتى بعد الرسم أو اقرأها شرائح»، «قسّم جلسات الفريق (السريعة) على شرائح مثل الفحص الكامل»، «حدّ التعارضات (آخر 30 يومًا أو 300 سطر)». **قواعد الدمج لا تتغيّر.**
- **ما نُفّذ:** (1) سبب بقاء التعارضات 350 KB: الحد كان بالعدد فقط (100 سطر × 3.5 KB للنسخة المفقودة في كل سطر)، فلم ينقص شيء فلم يُعَد الكتابة؛ صار **حدّ حجم** أيضًا (`CONFLICTS_CHARS` = 100 ألف حرف، و`LOG_CHARS` = 150 ألفًا للسجل، الأحدث أولًا، ويبقى سطر واحد على الأقل) إلى جانب 30 يومًا والعدد (أبقينا 100 سطرًا لا 300: المشكلة في الحجم لا العدد). (2) **الفتح:** `lib/afterPaint.ts` (إطاران ثم وقت فراغ): شارة 🚨 «غير جيد» وشارة إيميلات واتساب وأعلام المالك وسجل الفريق على الرئيسية تُقرأ بعد الرسم؛ `loadOpRatings` (حتى 600 رسالة × 2.5 KB = 3 MB) تُحلَّل مرة لكل تغيّر نصها (كانت تُحلَّل عند الفتح ثم في كل حدث `storage`)؛ `ensureStatementSent` لا تقرأ الدفتر إلا إن كانت تزرع العلامات لأول مرة (كان الدفتر يُحلَّل مرتين عند الفتح). لم نجد في مسار الفتح قراءة لسجل عمليات المندوبين ولا صندوق البنك (تُقرآن عند فتح شاشتيهما فقط). (3) **الجلسات السريعة:** `sessionPacer` في `teamSessions.ts` (شريحة 12 ms ثم `setTimeout 0`؛ ودائمًا بين المراحل: بعد التصدير وقبل/بعد كل قراءة فهرس عضو وقبل الاستيراد)، و`loadLiveAccountIds` تعيد أرقام الأجهزة من ذاكرة مرتبطة بنص مخزن الأجهزة بدل تحليل ملف الأجهزة كله (عدة ميغابايت) في كل جولة سريعة وكاملة. (4) **قياس بدل تخمين:** `lib/slowParse.ts` يلفّ `JSON.parse` للنصوص ≥ 60 ألف حرف ويسجّل ما أخذ ≥ 20 ms مع **اسم المخزن وحجمه والصفحة** (آخر 30، على الهاتف فقط، أسماء وأحجام فقط) ويظهر في «🩺 فحص التعليق» تحت «🐢 أبطأ قراءات المخازن الكبيرة» وفي التقرير المنسوخ، ليقول التقرير القادم أي مخزن أبطأ الفتح.
- **لم يُجرَّب على هاتف حقيقي.** قياس الجهاز السريع: تحليل 3 MB من التقييمات 13 ms (×2)، والمتوقع على الهاتف 10–20 ضعفًا؛ باقي 1.5 ث في الفتح غير محسوم الاسم حتى يصل تقرير «🐢».

## 🍰 النص الضخم بلا اسم (104 مليون حرف) وبوت تيليجرام وأسماء الإعدادات (13 ديسمبر 2026 - تقرير 🩺 1.0.847)
- **تقريره بعد 25 دقيقة:** «القراءات البطيئة»: `؟ x2 279ms (أسوأ 149ms) 104102071 حرف` - مخزن بلا اسم ولا يظهر في «أكبر المخازن»؛ و`20:40 2518ms /clients` باسم «جلسات الفريق (سريعة)»؛ و`20:57 1923ms` باسم «بوت تيليجرام، تنبيهات المندوبين»؛ و`/settings` 1676/1388 ms «لا عمل مُسمّى» عند فتح قسم.
- **قراره:** (1) سمِّ المخزن في 🩺؛ (2) قل لي ما هو **قبل أن نحذف أو ننقل أي شيء**، وإن كانت فيه بيانات أو صور حقيقية فلا تُحذف بل تُنقل خارج طريق الفتح والجولات (تخزين منفصل لا يُقرأ إلا عند فتح ما يخصّه)؛ (3) أضفه إلى «أكبر المخازن»؛ (4) الجلسات السريعة ثقيلة بعد الشرائح؛ (5) اقفل بوت تيليجرام وتنبيهات المندوبين مثل كشوف المندوبين؛ (6) سمِّ القسم عند فتحه في الإعدادات.
- **ما وجدناه (استنتاج من الكود، لم يُثبَت بعد على هاتفه):** النص **ليس مخزنًا في `localStorage`** (لو كان لسمّاه الفحص كما سمّى التقييمات). مؤهّلان: (أ) **ردّ الأندرويد لتصدير الجلسات**: Capacitor يقرأ كل ردّ من الجهة الأصلية بـ`JSON.parse` واحد على خيط الصفحة، وتصدير جلسات **كل الأجهزة (943 × ~110 KB كوكيز ≈ 104 مليون حرف)** في الجولة الكاملة للجلسات (عند +30 ث ثم كل 30 دقيقة وعند العودة بعد غياب) يطابق «مرتان في 25 دقيقة» وسرعة 149 ms (نص ASCII)؛ (ب) نسخة احتياطية كاملة فيها صور الدفع (مفتاح `starnet_payment_proofs_v1` ليس في `localStorage`: صور الدفع في IndexedDB). استبعدنا: وسائط الدردشة (كل واحدة ≤ 600 ألف حرف)، النسخ التلقائية (الصور فيها ≤ 16 مليون)، وتسجيلات المندوبين. **لا حذف ولا نقل لشيء: لم نمسّ أي بيانات أو صور.**
- **ما نُفّذ:** (1) **تصدير الجلسات على دفعات** (`lib/sessionChunks.ts`، `exportAccountSessions`): 40 جهازًا في كل استدعاء (~4 MB للـ`parse`) مع ترك الشاشة بين الدفعات، والنتيجة نفسها؛ دفعة تفشل لا تُسقط غيرها. (2) **تسمية النص المجهول في 🩺** (`lib/slowParse.ts`): «جسر أندرويد: exportSessionCookies» إن كان ردًّا من الأندرويد، وإلا «نص خارج المخازن (قائمة/كائن، أول حقل …، من ملف page-xxxx.js:سطر)» - شكله وملف السكربت فقط، لا بيانات. (3) **قسم «🗄️ مخازن الصور والوسائط (IndexedDB)»** في 🩺 وفي التقرير المنسوخ: عدد وحجم صور الدفع/الإثبات ووسائط الدردشة وتسجيلات المكالمات (`lib/idbUsage.ts`، مؤشر قراءة واحد بواحد). (4) **بوت تيليجرام:** إعادة بناء كل الردود (كانت كل دقيقة من كل البيانات) صارت مشروطة بتغيّر مخزن أعمال أو مرور 10 دقائق أو مغادرة التطبيق (`refreshDue` في `lib/changeSignal.ts`). «تنبيهات المندوبين» لم تُقفل: دورها شبكة فقط (قراءة قنوات Firebase)، وظهر اسمها في التقرير لأن مدّتها (انتظار الشبكة) تقاطعت مع التجمّد. (5) **تسمية أقسام الإعدادات:** فتح كل قسم أو مجموعة يسجّل اسمه («فتح قسم الإعدادات: …»، «فتح مجموعة الإعدادات: …») فيظهر في «كان يجري».
- **قواعد الدمج لم تتغيّر.** لم يُجرَّب على هاتف حقيقي. الخطوة التالية: تقرير 🩺 جديد - سطر «🐢» سيقول «جسر أندرويد: exportSessionCookies» إن صحّ (أ)، وقسم IndexedDB يقول حجم صور الدفع.

## 💾 النسخ الاحتياطي لا يجمّد الشاشة (13 ديسمبر 2026 - تقرير 🩺 1.0.848)
- **تقريره:** `/` تجمّد 3497/3252/2756/2092 ms («لا عمل مُسمّى» و«فتح صفحة /») بينما النسختان (اليومية وDrive) تعملان معًا («تجهيز الجلسات…»)؛ و8 exits بسبب `reason0` عند 23:07؛ وتصدير الجلسات صار 2.1 مليون حرف (أُصلح ✅).
- **قراره:** (6) سمِّ «النسخ الاحتياطي (يومي / Drive)» في «كان يجري»؛ (7) بناء النسخة لا يجمّد الشاشة (الضغط والتشفير خارج خيط الشاشة، Web Worker أو CompressionStream/WebCrypto غير المتزامنة على شرائح)، **ولا تُبنى نسختان معًا: Drive يستعمل ملف اليومية إن كانت من الساعة نفسها**؛ (8) زر «🔄 حدّث» في 🩺: «جارٍ التحديث…» ثم «✓ حُدّث التقرير الساعة HH:MM».
- **ما نُفّذ:** (6) `tracked("النسخ الاحتياطي (يومي)")` و`("النسخ الاحتياطي (Drive)")` و`("بناء النسخة (ضغط وتشفير)")`. (7) **لا Web Worker** (لا أستطيع تجربة تجميعه في تطبيق الأندرويد هنا؛ خطر صامت)، بل الخيار الثاني: `createEncryptedBackupFileSliced` يبني الملف **قطعًا** (`envelopeParts`: نص JSON نفسه قطعة قطعة)، يكتبها في `CompressionStream` قطعة قطعة (الضغط خارج خيط الصفحة)، ثم التشفير AES-GCM غير المتزامن، ثم base64 على شرائح 24 KB مع ترك الشاشة كل 12 ms (`lib/pacer.ts`)؛ **الملف نفسه** ويُقرأ بقارئ النسخ العادي (اختبار). والكتابة على الهاتف قطعًا (512 KB) بدل نص واحد عبر الجسر، في اليومية أيضًا. **نسخة واحدة:** `lib/backupShared.ts`: من يبدأ أولًا يبني ومن يبدأ بعده يشاركه البناء الجاري، وملف بُني قبل أقل من **20 دقيقة** (لا ساعة: نص النسخة عشرات الميغابايت ولا نبقيه في الذاكرة أطول) وبالكلمة نفسها وعدد الأجهزة نفسه يُسلَّم ثانية؛ «نسخ الآن» و«رفع الآن» تبنيان جديدة دائمًا؛ يُنسى النص بعد 20 دقيقة أو بعد حفظ اليومية إن لم يكن Drive مربوطًا. (8) تم.
- **`reason0`:** على الأرجح ضغط ذاكرة (نسختان معًا + 100 مليون حرف جلسات قبل إصلاحها)؛ لم نغيّر شيئًا آخر - إن تكرر بعد هذه النسخة نفحص أنفسنا بتقرير جديد.
- **لم يُجرَّب على هاتف حقيقي.** قواعد الدمج لم تتغيّر.


## 🗓️ توقيت النسخ الاحتياطي التلقائي، وتسمية كل عمل دوري، وقياس الذاكرة (14 ديسمبر 2026 - تقرير 🩺 على YAHYA 1، النسخة 1.0.849)
- **تقريره:** النسخ التلقائي «لا يعمل وحده تقريبًا» (جدولته في الرئيسية فقط)، و«تجهيز الجلسات… 0%» عالق، و`11:41 5385ms /` بلا اسم (التطبيق مفتوح منذ ~11:00)، و8 exits «killedByOS» الساعة 12:07.
- **قراراته:** (1) الجدولة تخرج من `HomeView` إلى مشغّل في `layout` يعمل في أي صفحة (`components/BackupRunner.tsx`، منطق نقي `lib/backupSchedule.ts`). (2) «تجهيز الجلسات…» يتقدم مع كل دفعة من الـ40 (`exportInChunks` يخبر بالعدد المنجَز). (3) في الإعدادات سطور منفصلة: **آخر نسخة تلقائية (يومية)**، **آخر نسخة تلقائية إلى Drive**، **آخر نسخة يدوية** + تنبيه «⚠️ فشلت آخر محاولة تلقائية» (`lib/backupLog.ts`؛ التلقائي = تشغيل مجدول، واليدوي = ضغطه على «نسخ الآن» / «رفع الآن» / تصدير ملف). (4) **Drive كل 6 ساعات** (كان كل ساعة) **وفقط إن تغيّرت البيانات منذ آخر رفع ناجح** (بصمة `lib/dataFingerprint.ts` لكل مفاتيح `starnet_` + قائمة الأجهزة، تُحسب **قبل** البناء وتُحفظ بعد نجاح الرفع فقط؛ المفتاح `starnet.driveDataHash` للهاتف فقط، ليس في النسخة). (5) **اليومية وDrive لا تبدآن إلا بعد 60 ثانية دون لمس الهاتف** (و2 دقيقة بعد الفتح كما كان)؛ إن لمسه أثناء البناء **يكمل بهدوء** (شرائح 4 ms وتنفّس 24 ms بدل 12 ms/0) ولا يعيد من الصفر (`lib/userIdle.ts`، `Pace.slice`). (6) **«نسخ الآن» و«رفع الآن» اليدويان فوريان** (لا انتظار ولا بصمة). المحاولة الفاشلة تنتظر 15 دقيقة، و«البيانات لم تتغيّر» تُعاد بعد 30 دقيقة.
- **Drive والتطبيق مغلق عبر `LinkBackgroundService` و`/linkbg`: غير ممكن (وأخبرناه لماذا).** `/linkbg` صفحة داخل WebView عادي مخفي ليس فيه جسر Capacitor، فلا `Filesystem` ولا `LocalBrowser.exportSessionCookies` (جلسات الأجهزة) ولا تفويض Drive ولا الرفع من الملف. يلزم لذلك مُنشئ نسخة **أصلي** (Java) يقرأ `localStorage`/IndexedDB ويصدّر الكوكيز من خيط الواجهة ويشفّر بالصيغة نفسها (PBKDF2 210k + AES-GCM + gzip)؛ مخاطرته عالية (لا نستطيع ترجمته ولا تجربته هنا، وخطأ صغير يُنتج نسخة لا تُفتح) فلم يُبنَ، ولم نغيّر الصيغة ولا التشفير. البديل المعتمد: الرفع عند فتح التطبيق بعد 60 ثانية خمول.
- **تسمية الأعمال الدورية (بند 8):** `quickTracked`/`namedInterval` في `lib/workSpans.ts` (لا يترك أثرًا إلا إن استغرق العمل ≥20 ms حتى لا تُغرق نبضات الـ5 ثوانٍ قائمة الأعمال)؛ سُمّيت: دمج نتائج المزامنة، قائمة المزامنة، إعادة فحص الجلسات، إرسال تغييرات المندوب، بريد/إيداعات KAST، صندوق البنك، صندوق المندوبين (الرئيسية)، إعادة رسم الرئيسية (ساعة المزامنة)، بطاقات العمليات/إعادة المحادثة، ربط الفريق عند الخمول، جدولة النسخ، وكل تحديث دوري لأقسام الإعدادات (واتساب، Cloudflare، Firebase، المزامنة الحية، الوكيل…). **لم نعرف بعدُ ما الذي جمّد `/` 5385ms** (لا بيانات تكفي)؛ التقرير القادم سيذكر الاسم.
- **الذاكرة (بند 9):** `lib/memTrace.ts` + `components/MemTraceRunner.tsx`: عيّنة كل دقيقة وعند خروج التطبيق من الشاشة (JS heap من `performance.memory` حيث يتوفر، وطريقة أصلية جديدة `LocalBrowser.memoryInfo()` تُرجع ذاكرة التطبيق PSS وكومتَي Java/native وذاكرة الهاتف الحرة وحدّ القتل)، تُحفظ آخر 48 في `starnet.memTrace` (ليست في النسخة) فتبقى آخر قيمة قبل كل إغلاق؛ 🩺 يعرضها تحت كل exit («الذاكرة قبله») وفي التقرير المنسوخ. **الطريقة الأصلية لم تُترجَم ولم تُجرَّب** (CI يترجمها).
- **لم يُجرَّب على هاتف حقيقي.** قواعد الدمج وصيغة النسخة وتشفيرها لم تتغيّر.

## 🛑 زر STOP والتنبيه الثابت في متصفح الجهاز (14 ديسمبر 2026)
- **طلبه:** (1) زر «🛑 STOP» بين الأزرار الجانبية لمتصفح الجهاز يشغّل خطوات الإلغاء الموجودة (`cancelSubscriptionStep`) على هذا الجهاز بعد تأكيد «إلغاء اشتراك هذا الجهاز؟» مع اختيار السبب؛ (2) الأزرار الجانبية أصغر بنحو 80%؛ (3) زر 🚩 يصير «تنبيه ثابت على الجهاز»: نص يبقى حتى يُحذف، رقم أحمر بعدد التنبيهات على الزر، يظهر لكل المسؤولين (عبر Cloudflare) ولكل مندوب عنده الجهاز (في نسخته)، في المتصفح وعلى بطاقة الجهاز، و«🚩 تنبيه للمسؤول» الحالي يبقى خيارًا داخل الزر نفسه.
- **تحقق من الخطوات مقابل لقطاته 14/12:** Manage ← Cancel service ← Cancellation reason + Please describe ← Continue To Cancel ← Before you cancel (Standby محدّدة مسبقًا ولا تُغيَّر: الخطوة تضغط «Continue To Cancel» فقط) ← Continue To Cancel ← Let us make things right ← Confirm & Cancel Service ← «scheduled to end on 1/14/2027» / «Ending ٢٠٢٧/١/١٤». الكود يطابقها كما هو؛ أُضيفت اختبارات للصيغتين (الشريط شهر/يوم/سنة والرقاقة بأرقام عربية) ولخطوة «Before you cancel». بعد النجاح يُسجَّل `pendingCancellationDate` على الجهاز بالطريقة نفسها كزر البطاقة.
- **قراراته (بعد السؤال):** (أ) **أي مسؤول** في الفريق يحذف التنبيه الثابت (والمندوب لا يحذف)؛ (ب) المندوب يرى **كل** تنبيهات أجهزته، **قراءة فقط**؛ (ج) سبب STOP: **سبب ثابت `Service is too expensive` + نص حر** يُكتب في خانة «Please describe your reason» (اختياري، وإن تُرك فارغًا يُكتب السبب نفسه كما يفعل زر البطاقة)؛ (د) زر STOP **للمسؤولين فقط**، لا يظهر في متصفح المندوب.
- **ما بُني:** `lib/deviceAlerts.ts` (مخزن أعمال `starnet_device_alerts_v1` = `{accountId: [{id,text,by,at}]}`، في النسخة الاحتياطية، يدمجه الربط سجلًا سجلًا فيصل الحذف والإضافة لكل المسؤولين)، حتى 10 تنبيهات للجهاز و200 حرف؛ بطاقة الجهاز فيها سطر أحمر 🚨 واحد (+N) يفتح `DeviceAlertsSheet`، وفي ⋯ «🚨 تنبيه ثابت»؛ المتصفح يستلم التنبيهات عند فتحه (`deviceAlerts`) فيُظهر الرقم الأحمر ويُدير القائمة، وما يكتبه أو يحذفه يُرحَّل كقراءة مرحلية (`fields.deviceAlert` / `deviceAlertRemove`) يأخذها `BrowserActionsRunner` في أي صفحة (بمعرّف `browser-<syncId>` فلا يتكرر). للمندوب: المخزن في `REP_STORES` (groups) و`COPY_STORES` وتقطيع `repStoreSlice` لأجهزته فقط؛ وإضافة تنبيه أو حذفه على جهازه يعيد إرسال نسخته تلقائيًا (بصمة `copyExtrasFingerprint`، ولا تتغير بصمة من لا تنبيه عنده فلا تُرسل له نسخة بسببها).
- **لم يُبنَ:** إشعار هاتف للآخرين عند إضافة تنبيه ثابت (يختلف عن «تنبيه للمسؤول» الذي يُشعر)؛ والرقم الأحمر في المتصفح لا يتحدّث بتنبيه كتبه مسؤول آخر والمتصفح مفتوح (يتحدّث عند فتحه من جديد). **كود أندرويد (الأزرار والحوارات) لم يُترجم ولم يُجرَّب على هاتف** - يترجمه CI.
- Dec 14 2026, his confirmation: الحسين's percent is **50%**. Test case he gave from «كشف حساب الحسين»: the operation of
  the device amar746815 - correct share 50% × 3,887 = **1,943.5 سيفا**, shown **7,090.27**, excess **5,146.77**. The
  shown figure is not any percent of 3,887 (7,090.27 / 3,887 = 1.824), so the cause is the profit BASE (the cost's
  currency/rate or his own rates), not the locked percent - the check must show the base, rates and percent of the line.
  (Open: waiting for that operation's record - «🔎 سجل الجهاز» of the device - to see which base the share used.)
- Dec 14 2026, his decisions on the amar746815 case (cause: a device marked «🔥 محروق» + «لن أدفع D» drops its D → cost 0
  → the whole sale is profit; and the share converted at the payment day's rate 127.77 instead of the sale's 121.64):
  1. A burned device (D dropped, `starlinkCost.waived`): rep's share = percent × (sale − the ORIGINAL dropped cost). He
     never earns from an invoice that is not paid. (Original cost is kept in `waived`.)
  2. The rep's profit in the sale's currency uses the rate LOCKED ON THE SALE (`saleRate`), never the payment day's:
     profit in سيفا = sale in سيفا − the cost at the operation's own rate.
  3. Not paid by the customer + D waiting for the invoice: no change.
  Case: sale 13,500 سيفا (110.98 $ at 121.64), dropped D 9,613 سيفا (75.23 $) → profit 3,887, share at 50% = 1,943.5;
  shown was 7,090.27 (excess 5,146.77). Built `lib/repShareRules.ts`: «🔎 فحص أرباح المندوبين» (reps page, read only: shown /
  correct / diff / reason + the base under each line + «📋 نسخ التقرير»; real duplicate = same everything, recorded < 1 minute
  apart) and the two rules in the statement FROM 2026-12-15 (`RULES_FROM`): the past is never rewritten by itself.
  NOT built yet: «صحّح الكل» / per-line correction (each correction its own deletable record, nothing overwritten) - after
  he reads the report; and the reason «تكلفة فاتورة سابقة» (needs Starlink's reading on the device).
- Dec 14 2026 (his report after reading the 169-line audit): contradiction - the audit said amar746815 (op 2026-11-17)
  has locked percent **10%**, shown 1,418.05, while his statement «ربحه الآن» showed +7,090.27 (= 1,418.05 × 5 = 50%)
  the day before. Facts from the code: a rep's percent is COPIED onto each operation when it is recorded (the rep's
  `commissionPercent` of that moment, or set by hand on one shipment: «احسب حصته من ربح هذه الشحنة» / edit); «محروق» and
  loss-sharing never change it. The statement and the audit read the same rows, so they cannot differ today: either the
  percent of that operation changed after he saw 7,090.27 (no history of percent edits is kept; a team phone's change shows
  as «👤 آخر تغيير من …» on the line) or the statement line was another operation (my 12-10 date in the previous test was a
  fixture, not his data). Added to the audit: header «ربحه الآن» (his statement) vs statement's device-share total vs the
  audit's total of all shown shares (✓/⚠️), ⚠️ percent-differs reason with «الصحيح بنسبته الآن», list of locked percents ≠ his
  current, twins with both recording times (< 60 s = real duplicate). Nothing corrected.


## 🔐 الجلسات تصل خارج الجلسة بين الهاتفين: المقارنة وسطر الحالة (Dec 15 2026)

- His report (urgent): devices move between YAHYA 1 and phone 2 (data on Cloudflare, sessions over Firebase through «👥 جلسات ودردشة الفريق»
  on both phones) but the device always arrives signed out. **Decisive fact he gave:** the manual «⋯ ← 📤 نسخ الجلسة» on one phone and «📋 لصق جلسة» on the
  other works and the device opens signed in - so the cookies are enough; Starlink's page storage (followups 8's worry) is NOT needed.
- Compared by the code: the manual path and the automatic round call the SAME two native functions (`exportAccountSessions` /
  `importAccountSessions`, the same cookie lines per address, the same `CookieStringUtil` restore). What differs is everything around them:
  (1) the round sends/takes a session only when `isSignedInSession` finds a sign-in ticket by NAME (`Starlink.Com.Access` / `Starlink.Com.Sso`) or a ≥1,000-character
  cookie - the manual copy has no such test, so a session whose ticket is named otherwise works by hand and is never sent; (2) a session goes out only in the FULL round,
  which first exports every device (943) before the first write, and is cut at 4 minutes; (3) a skipped round (weak-internet mode, switch off, team of 1) and a refused export chunk
  left no trace (the chunk's error was swallowed into «{}») - that is why the counter showed only 5 reads.
- The cause is NOT confirmed yet - it needs the new line below (or his «🔍 تقرير الجلسة») from the two phones. Not changed: the ticket test, the timing, the format.
- Built (reading only, no change to what is sent): under «👥 جلسات ودردشة الفريق» a block «🔐 حالة جلسات الأجهزة بين الهواتف»: last send (how many devices, when), last take (offered /
  fetched / kept by the phone / which failed and why), last round (full or fast, where it stopped, a stated reason when skipped) with how many devices have cookies, how many carry a
  ticket, how many have cookies but no ticket (never sent) + the cookie NAMES and lengths of one of them. Phone-only `starnet.teamSessionsStatus` (never in a backup or the link).
  `lib/sessionsStatus.ts`, `teamSessions.ts` (`runSessionRound`), `DeviceLinkRunner.tsx`.
- Next, by what the line shows: «بلا تذكرة» > 0 with names → add that ticket's name to `SIGN_IN_COOKIE`; rounds always «تخطّتها» → fix that gate; «دفعة تصدير رفضها الهاتف» → smaller chunks;
  «لم يثبّتها الهاتف» → look at the native import; a full round that never ends → send the signed-in devices as soon as each export chunk returns.

### 🔐 الجلسة تصل ولا تُثبَّت: السبب في الكود والإصلاح (Dec 15 2026, بعد قراءات الهاتفين)

- His numbers (both phones, the day): YAHYA 1 sessions 1,026 reads / 1,006 writes; phone 2 193 reads / 1,226 writes → the round runs, sends and reads on both; the switch is on; the manual copy works. So the failure is at RECEIVING/INSTALLING.
- **Confirmed by the code (a test reproduced it on the old build):** (1) «has a session here» was judged by cookie NAMES only (`isSignedInSession`), and a restored session is written with a 1-year Max-Age, so a dead session still counts; (2) the round SENT before it TOOK: a device never sent from here, with old ticket-bearing cookies, was sent as «new» with `at = now`; (3) the take rule for a device that looks signed in is «offer newer than what I took AND newer than what I sent» - so the offer (older than `now`) was refused for ever; worse, the stale copy, newer than the sender's, was then taken by the sender over its good one. (4) Device ids: the same record id on both phones after Cloudflare (record-by-id merge; `sessionPath` uses the same `safeId`) - not the cause; the card now counts offers for ids this phone doesn't have («جهاز مكرر بمعرّف آخر؟»).
- **Writes (1,226):** the same ping-pong: each phone re-sent sessions it had only just taken (its own export after the restore is shaped differently from the incoming one, so the ticket fingerprint looked «changed»; the fingerprint also counted duplicates across addresses), and old never-sent sessions went out as new.
- **Fix (`lib/teamSessions.ts`):** the offers are read FIRST and the take is decided BEFORE the send (`planTakes`); a device with no ticket takes the offer as before; a device that LOOKS signed in and has a newer offer is checked in its own browser (`checkAccountSession`, ≤5 per round, an answer kept 15 min): **loginRequired → the incoming session is installed over the dead one with the same import «📋 لصق جلسة» uses; loggedIn → never written over (declined, not asked again until a newer offer); no answer → the copy stays and the card says «لم يُتحقق بعد»** (the older Nov 9 «the newest sign-in follows» rule survives only when the check is not available). A device being taken is never sent. A session never sent from here goes out only for a device opened or read by the sync in the last day (`isFresh`, `loadAccountScanTimes`). After an install the phone's own re-export is stored as what it holds (`sent[id]`), the fingerprint ignores duplicates - so nothing taken is sent back.
- Card: «📥 آخر استقبال: وصل X، ثُبّت Y، رُفض Z (والسبب)» with the devices named. NOT tried on a real phone; the check opens a hidden Starlink page per device (≤5 per round), so on the first rounds ~5 devices a round resolve (devices with no old cookies at all install at once).

## 🤲 المبلغ الذي يسلّمه المندوب مرة واحدة = سطر واحد في الكشف (Dec 15 2026)

- His decision: a sum the rep hands over in ONE go shows as ONE line with the whole amount in his statement, not scattered lines.
  His example (the «الحسين» statement, 2026-12-15): he handed 1,800 once and it showed «+600» (a payment for a device, tagged «جزء من مبلغ واحد
  سلّمه: 1,800») and «+1,200» («استلمت منه نقدًا») → now ONE line «🤲 سلّمها المندوب +1,800».
- **Rule:** the parts that share one `handoverId` (a payment he brought for his customer's device + the rest as cash into his account) are joined
  into one line: movement = the sum, «بعد» = the newest part's balance, «قبل» = that minus the whole sum. Tapping it opens the details: how much went
  to each device and how much stayed cash (each part still opens on its own to edit/delete: they remain separate records).
- **Everywhere the same:** the in-app statement («ما عليه الآن» 24 h table + the period tables), the PDF («🖨️ تصدير الكشف» and «📄 كشف بعد كل
  عملية»: «🤲 سلّمها المندوب» + «🛰️ جهاز X: 600 · 💵 نقدًا في حسابه: 1,200»), the rep's own app (the line opens read-only, nothing editable), the money
  bot's statement pages / search / PDFs / chat statement (`foldHandoverLines`). The single-operation bot message «🔔 عملية جديدة» was already one
  message per sum (Nov 5 `mergeHandoverOps`).
- **Display only:** no record, distribution, rate or balance changes; the closing balance is the same number (test `repHandoverMerge.test.ts`
  compares the closing with and without the ids). Parts are joined only when all are plain handover parts in ONE currency; a 💱 swap's mixed records,
  two currencies, a lone part, and records WITHOUT a `handoverId` are never joined (no guessing by time on the screen).
- «+13,400 (inteldin457)»: by the code's rule it is a separate payment unless it carries the same `handoverId` as the 1,800 (his data is only on his
  phone). Its sheet now says «🤲 دفعة مستقلة - ليست جزءًا من مبلغ أكبر» when it has no id. If he says it was part of a bigger sum, the records must be
  fixed (a shared id), not the display.

## 🔎 عملية لا تصل والهاتف يقول «متزامن» (Dec 15 2026، YOUBE → YAHYA 1)

- His report: YOUBE (Cloudflare «✓ متزامن») recorded 3 operations on الحسين; two arrived, the third (a 13,500 «browser-charge-…» created by the device's
  browser, D pending) never reached YAHYA 1, though the device update of the same read did. No conflict, no deletion. «ما عليه» differed by exactly 13,500.
- **Causes found in `cfSync.ts` `cfRound` (reproduced by `cfSyncGap.test.ts` before the fix):** a record could enter the agreed copy (`cfBase`) without being
  sent in two ways. (1) The store was WRITTEN WHILE THE ROUND RAN and the round also brought a change to the same store: the round re-read the store «fresh»,
  merged the server's change into it and then took the whole result as the new agreed copy - the late record was never in `outgoing` - and `onWrote` also
  cleared its «dirty» mark. (2) A change from the server landing in a store the round was told not to look at (an unmarked write: the background page has its own
  marks) - the store was read only for the merge, never compared with the agreed copy. The 5-minute full scan could not find it afterwards because the
  agreed copy already contained it («no difference»). The device drain (`HomeView` → `saveLedgerStore`) does mark the store via `Storage.setItem`; it is
  the timing (a round in flight, another phone changing the same ledger) that absorbed it.
- **Fixed (no merge rule touched):** what was written meanwhile is taken OUT of the agreed copy (the next round sends it) and its mark is kept; a store the
  server touched is compared with the agreed copy in the same round. A record the server REFUSES (it holds a newer `at`) is remembered (`rejected`), told once
  in «⚖️ تعارضات», and the next full round takes the server's version instead of staying different for good.
- **The self-check (his ask):** «🔄 مزامنة الآن» (and once a day by itself) reads the server's whole copy and compares every record with this phone's: a record
  the server lacks (or a different one whose time here is not older) is SENT - «⚠️ X سجل كان ناقصًا وأُرسل الآن»; one the server holds newer is applied;
  different with no way to know which is newer is only counted; records only the server has are counted and NEVER pulled back or deleted by it (a deletion
  made here would come back). Shown under «☁️ مزامنة Cloudflare» (`state.audit`). Cost: one read of all rows (~6,000) per press, not twice within 30 s.
- **YOUBE's «خطأ من Firebase (429)»:** not the business data (that is Cloudflare). A Cloudflare phone still talks to Firebase for the team list and the
  sessions / chat (`refreshTeam`, `teamSessions`, the live listener); 429 = Firestore's free daily quota for reads/writes is used up. It stops by itself after
  midnight Pacific; nothing of the data is lost by it.

## 📧 بريد نطاقه بلا كلمة سر في رسالة الزبون (Dec 16 2026)

- His decision (change to «تم تفعيل جهاز Starlink»): when the device's email is on his own domain (**@starnet-om.com**) the line «كلمة مرور البريد
  الإلكتروني» is NEVER written; in its place: «📧 هذا بريد على نطاق STAR NET الخاص. إن أردت أن تصلك رسائله، أرسل لنا بريدك الشخصي (Gmail أو غيره)
  ونحوّلها إليه.» (`lib/ownMail.ts` `OWN_MAIL_NOTE`). Any other domain (gmail / outlook…) is exactly as before.
- Same rule in EVERY message that carries the account's data: the activation message (`buildActivationMessage`), «📋 معلومات الجهاز»
  (`buildDeviceInfoMessage`, the card's WhatsApp menu) and «إرسال البيانات» (`buildFullDeviceMessage`), extra emails included. The rep's own
  bot/app views of the device (`repDeviceMenu`) are not customer messages and keep the code. Only the fixed domain `starnet-om.com` counts (not a
  domain typed in settings).
- **«📨 حوّل بريده إلى…» (he said «ابنه الآن»):** in the card's ⋯ list, only for a device on `@starnet-om.com` (not in a rep's own app): saves the
  customer's personal address on the device (`starnet_mail_forwards_v1`, backed up; an address on his own domain or a non-address is refused) and
  shows the rule to add in Cloudflare → Email → Email Routing → Routes («device@starnet-om.com ← personal@…», the destination needs the customer's
  one-time confirmation), with «📋 انسخ السطر» and a «✅ أضفته» tick. The routing itself is done in Cloudflare by hand - the app never talks to
  Cloudflare for it and never stores a password or token (`lib/mailForward.ts`, `MailForwardSheet`).

## 🤝 زبون مربوط بمندوب ← الإرسال اختياري في كل مرة (Dec 19 2026 - يعدّل قرار 16 ديسمبر أدناه)

> **التعديل (قراره 19 ديسمبر):** «الزبون المربوط بمندوب: الإرسال اختياري في كل مرة، لا للمندوب تلقائيًا.» القسم التالي (16 ديسمبر) يبقى مرجعًا لـ**ما** يُرسل و**أين**، لكن «تذهب إلى المندوب دائمًا» لم تعد صحيحة.
> 1. كل رسالة/ملف عن زبون مربوط بمندوب يسأل أولًا بخيارين واضحين، **المندوب أولًا**: «📤 إلى المندوب lobn» و«📤 إلى الزبون نفسه (اسم الزبون)». **لا يُرسل ولا يُفتح شيء قبل أن يختار.**
> 2. في «تصدير كشف …»: الخياران لكل نوع (🖼️ صورة الكشف، 📄 PDF). الصورة تُرسل لمحادثة الجهة المختارة مباشرة؛ الـPDF يمرّ بقائمة المشاركة في أندرويد (لا يُعنوَن لرقم) فالسؤال يقول «اختر المندوب/الزبون من قائمة المشاركة».
> 3. **نفس الخيارين في كل رسائل زبون المندوب (جوابه «نفس الخيارين فيها كلها»):** رسالة تفعيل Starlink، إعادة إرسال بيانات الحساب، «📄 كشف غير مرسلة» (نص وصورة)، تذكيرات التجديد/الدين/الوعود، سندات القبض، الفواتير، الرسائل الجاهزة (والإرسال الجماعي: كل زبون يسأل عند دوره)، توثيق السفر، رابط «حسابي». تبقى مباشرة للزبون: استرجاع الزبائن، «شكرًا لثقتك»، عروض الأسعار. وتطبيق المندوب نفسه (`isRepWorkspace()`) كما هو.
> 4. جهة بلا رقم: زرها **معطّل** ومكتوب تحته السبب - «لا رقم للزبون» أو «أضف رقم واتساب للمندوب X». لا رجوع لرقم الجهة الأخرى ولا فتح واتساب بلا محادثة.
> 5. علامة «أُرسل» على الكشف (`starnet_statement_sent_v1`) تسجّل **لمن** أُرسل: `starnet_statement_sent_to_v1` (جهاز ← «rep» | «customer»)، وتظهر في «كشف غير مرسلة» «· أُرسل للمندوب/للزبون». تُسجَّل بعد اختياره لا قبله.
> 6. الزبون الذي لا مندوب له: لا تغيير (زر واتساب كما كان).
> بناؤه: `lib/sendChoice.ts` (الخيارات + `choiceHref` = رابط `#starnet-send=…` تلتقطه `SendChoiceHost` في `layout.tsx` وتفتح الورقة السفلية) و`MessageTarget` يحمل الآن `customer: {name, phone}`.

## 🤝 زبون مربوط بمندوب ← رسائله تذهب إلى المندوب (Dec 16 2026 - عُدّل في 19 ديسمبر أعلاه)

- His decision: a customer linked to a rep (the device's rep, else the customer's current rep - `shipmentRepId`) gets nothing directly: «أرسل كشف
  الحساب» (image / PDF / text), «رسالة تفعيل Starlink» and the resent account data open a WhatsApp chat with the REP's number (from the rep's record)
  with the message / file ready; the customer's number is not used. The button says to whom: «📤 إلى المندوب الحسين» (not «إلى الزبون»). A rep with
  no saved WhatsApp number: the alert «أضف رقم واتساب للمندوب X» - and NEVER a fallback to the customer. A customer with no rep: no change. Applies
  everywhere these are sent: the device card, the customer's page, «📄 كشف غير مرسلة», the ready messages.
- **Scope (his answer «كل ما فيه حساب الزبون أو بياناته»):** to the REP: account statement (text / picture / PDF), activation, resent data, expiry /
  balance / debt reminders (cards, «التذكيرات», «خطة اليوم», ديون الأعمار), payment receipts, store invoices, payment-promise reminders, the ready
  messages («رسائل جاهزة» from the card and the bulk tool), travel-registration messages, the «حسابي» link. They stay DIRECT to the customer (promotion
  only): «استرجاع الزبائن» (win-back), «شكرًا لثقتك» (Leaders), quote / price offers. The rep's OWN app is the sender, so nothing is rerouted there.
- How it is built: `lib/repMessageTarget.ts` (`resolveMessageTarget` / `resolveClientTarget` → customer | rep | repNoPhone; `routeLink`,
  `openRepChat`, `targetLabel`, `missingRepPhoneAlert`). A customer whose rep was deleted is treated as no rep. A customer's own page uses his
  current rep, else the rep of the first of his devices that has one.
- **Files / pictures:** the statement PICTURE opens the rep's chat directly (the existing share to a number, with the rep's number). A **PDF** can
  only go through Android's share list (a PDF can't be addressed to a number without native work) - the button says «📄 PDF (اختر المندوب X من القائمة)»,
  and a rep with no number is the alert before anything is built. Not done: addressing a PDF to the rep's chat (needs a native change).

## 💼 «السعر للمندوب» و🧾 «الضريبة» (Dec 17 2026)

قراره (8 نقاط) وبناؤها (`lib/repPrice.ts` + `repPrice.test.ts`):
1. في «➕ إضافة شحنة» (تحت عملة/مبلغ تكلفة D) خانة **«💼 السعر للمندوب»** لكل شحنة فقط (دولار). فارغة = التكلفة الحقيقية كما كان. تظهر للجهاز الذي له مندوب وحصته «نعم». تُعدَّل عمدًا من «✎ تعديل الشحنة» ولا تتغيّر وحدها أبدًا.
2. إن كُتبت والحقيقية أقل: **حصة المندوب = نسبته × (البيع − السعر للمندوب)**. حصتي من الربح المشترك كما هي. **🧾 الضريبة = السعر للمندوب − التكلفة الحقيقية**: لي وحدي 100%، خارج حصته وخارج تقاسم الخسارة. مثال الاختبار الإلزامي: بيع 101.74$، حقيقي 25$، للمندوب 80$، 50% ← حصته 10.87$، ضريبتي 55$، مجموعي 65.87$، ربح الشحنة الكلي 76.74$.
3. يُقفل على الشحنة يوم تسجيلها (`LedgerEntry.representativePriceUsd`) ولا يتغيّر إن تغيّرت التكلفة الحقيقية. مع D «لم أدفع بعد»: حصته تُحسب على السعر للمندوب (متوقعة)، والضريبة «(متوقعة)» حتى يُسدَّد D بالتكلفة الحقيقية فتتأكد (بتاريخ يوم الدفع).
4. **المندوب لا يرى إلا «السعر للمندوب»** (كـ«التكلفة») في كل مكان: كشفه، PDF، تطبيقه، البوت، ملف نسخته، «فحص أرباح المندوبين». التكلفة الحقيقية والضريبة لا تخرجان من هاتف المشغّل أبدًا: ملف النسخة (`buildRepCopy`) يمرّر كل شحنة عبر `entryForRep` (السعر مكان التكلفة بالدولار، بلا سعر صرف/ملاحظة/تكلفة محروقة أصلية/خانة السعر)؛ اختبار التسرّب في `repPrice.test.ts` يثبت ذلك (الأرقام الحقيقية والضريبة والربح الحقيقي غائبة عن النسخة وكشفه وفحصه).
5. عندي: «🧾 الضريبة» سطر منفصل في بطاقة العملية (شارة)، كشف الجهاز، تفاصيل الشحنة في كشف الأرباح (+ «(متوقعة)» لـ D)، وجزء «🧾 الضريبة» في بطاقة «صافي ربحك» بالتقارير للفترة المختارة (شهرية). صافي ربحي يشملها أصلًا.
6. «🔎 فحص أرباح المندوبين» يفهمها: تكلفة الشحنة فيه = السعر للمندوب، فلا «تكلفة أقل من المعتاد» ولا خطأ.
7. السعر أقل من التكلفة الحقيقية ← `window.confirm` تنبيه قبل الحفظ (إضافة وتعديل)، ويمكن الحفظ (الضريبة بالسالب).
8. دين الزبون والبيع لا يتغيّران أبدًا.

جواب قراره عن جهاز «🔥 محروق / لن أدفع D» له سعر للمندوب: **حصته من (البيع − السعر للمندوب)، وبلا ضريبة**. وD المحذوفة (`dropped`) لا ربح فيها لأحد ولا ضريبة.

افتراضاتي (لم يسألها): السعر بالدولار فقط؛ يغلب «سعر المندوب» (أسعاره بالدولار) في تلك الشحنة؛ تغيير مندوب الشحنة أو حذفه يمسح السعر (`setShipmentRepShare` / `planRepDeletion`)؛ سعر أقل من التكلفة يُحفظ بعد تنبيه.

## 💱 سعر سيفا للزبائن منفصل، و🟠 الفرنك يظهر فرنكًا (Dec 18 2026)

طلباه في عمليات الزبائن (وبناؤهما: `lib/customerSifaRate.ts`، `components/CustomerSifaRateLine.tsx`، `lib/opMoney.ts`):
1. **سعر سيفا ↔ أوقية للزبائن منفصل وحرّ.** في «إضافة رصيد» (زبون) وفي كل عملية جهاز (`LedgerDialog`، «💵 دفعة من زبون» السريعة) سطر «1,000 سيفا = X أوقية» يغيّره في أي وقت، **ولا يُثبَّت أبدًا** (لا 📌 ولا رمز). «✓ حفظ» هناك يحفظ «سعر سيفا للزبائن» فقط (`starnet_customer_sifa_rate_v1`، مُنسَخ) ولا يغيّر سعر سيفا في «💱 العملات» ولا أي معاملة خارج الزبائن (المندوبون، الكاش، Starlink، التقارير). يفتح النموذج بسعر الزبائن، وقبل أن يكون لهم سعر بسعر العملات اليوم (نسخة لا ربط). **كل عملية تُقفل السعر الذي سُجّلت به** (`sifaMruPer1000` على القيد وعلى `PartyAdjustment`)، فتغيير السعر لاحقًا لا يمسّ الماضي. القيود القديمة بلا قفل تبقى بالسيفا كما كانت.
2. **الفرنك يظهر فرنكًا (عرض فقط).** عملية سيفا بأورانج/نيتا تظهر «15,000F» لا «3,000 سيفا» في: قائمة عمليات الجهاز وكشفه، كشف الزبون (البطاقة وتفصيل الحركة)، صورة/PDF الكشف، سند القبض (نص وPDF)، رسالة كشف الحساب في واتساب؛ ومعها مقابلها بالأوقية **بسعر تلك العملية المقفل** «15,000F ≈ 10,800 أوقية» إن كان لها سعر. الأرصدة والأرقام لا تتغيّر (سيفا = 5F، لا خلط بالأوقية) - اختبار يثبت ذلك (`francDisplay.test.ts`، `opMoney.test.ts`).
3. **جوابه عن سؤالي:** رصيد زبون يتعامل بالفرنك يظهر **«سيفا + الفرنك بجانبه»**: «عليه 8,000 سيفا (= 40,000F)» (بطاقة الجهاز، رصيد نافذة العمليات، الكشف، السند). «يتعامل بالفرنك» = له عملية واحدة على الأقل بأورانج/نيتا (`dealsInFranc`).
4. **جوابه الثاني:** أسطر «≈ أوقية» و«الصافي بعملته» (بطاقة الزبون، الكشف، PDF، واتساب) **تبقى بسعر «العملات» كما كانت**؛ سعر الزبائن للخانة في العملية فقط (يُقفل عليها).
لم يُغطَّ: فواتير المتجر بالسيفا، دفعات البوت/المندوبين (`bankSuggestionSave`, `RepRequestsSection`, `repClientsSave`) لا تحمل قفلًا بعد (تبقى بالسيفا).

- **Dec 31 2026 - عملة الزبون وسيفا على سيفا** (صورته: «إضافة رصيد» لزبون سيفا فتح على سطر «1,000 سيفا = 3640 أوقية»): (1) «إضافة رصيد»
  يفتح دائمًا على **عملة الزبون** («عملته» المختارة، وإلا الغالبة في عملياته - `loadExpectedCurrency`)، ويستطيع تغييرها. (2) **زبون حسابه سيفا: سيفا
  تُضاف على سيفا مباشرة بلا سعر بديل** - لا سطر سعر ولا «≈ أوقية» ولا قفل سعر في «إضافة رصيد» وعملية الجهاز و«💵 دفعة من زبون»، وبطاقته لا تحوّل
  أي عملية سيفا إلى أوقية حتى لو كان عليها سعر مقفل قديم (عرض فقط، السجلات لم تتغير). زبون حسابه أوقية يبقى كما كان (السعر يظهر إن دفع سيفا).

- **Jan 1 2027 - «لا ترجعوني فوق»** (صورته: قائمة الزبائن): بعد إرسال كشف أو أي تعديل لزبون في أسفل القائمة كانت الصفحة تقفز إلى الأعلى (المتصفح
  يتبع البطاقة التي صعدت). قراره: **الزبون يصعد إلى الأعلى كآخر عملية كما كان، لكن الشاشة تبقى حيث كان** ليكمل من مكانه
  (`lib/reorderAnchor.ts` + `useKeepScrollOnReorder`، و`overflow-anchor: none` على القائمة).

## 🔄 مزامنة المندوبين عبر Cloudflare - الخطة والقرارات (Dec 20 2026) - ✅ الخطة موافَق عليها بمرحلتيها؛ المرحلتان مبنيّتان (الحسين وحده أولًا) وتنتظران تجربته على هاتف حقيقي

> الحالة: وافق على الخطة بمرحلتيها وأجاب عن أسئلتها (آخر القسم). يبدأ البناء بالمرحلة 1 مع الحسين وحده؛ المرحلة 2 بعد أن يجرّب الأولى.

**المرحلة 1 - من المندوب إلى هاتفي (قراره):**
1. كل جهاز يسجّله المندوب أو يعدّله (إيميل، KIT، اسم، بلد…) + جلسة Starlink للجهاز (والبريد إن وُجد) يصل هاتفي **تلقائيًا ويدخل مباشرة دون موافقتي**، بقواعد «🔑 الأجهزة والجلسات فقط»: لا يكتب فوق جلسة صالحة عندي، ولا يغيّر زبونًا ولا مالًا.
2. **المال لا يمرّ في هذه المزامنة أبدًا** (شحنات، دفعات، تسويات): يبقى عبر بوت المال. اختبار يثبت أن لا سجل مالي يُرسل ولا يُقبل في هذا المسار.
3. الأمان: لكل مندوب **رمز خاص** على Cloudflare يسمح له فقط بإرسال أجهزته وجلساته إلى «صندوق» خاص به ولا يقرأ شيئًا من بياناتي ولا من مندوب آخر؛ الجلسات مشفّرة قبل أن تخرج من هاتفه (برمز المندوب، لا يراه Cloudflare). **إلغاء رمز مندوب بضغطة من هاتفي.**
4. «🔑 أرسل أجهزتي وجلساتها» و«أرسل تسجيلاتي» عبر تيليغرام **يبقيان احتياطيًا**.
5. بطاقة المندوب عندي: «آخر مزامنة: متى، كم جهازًا وصل، كم جلسة ثُبّتت، كم رُفض ولماذا».

**المرحلة 2 - من هاتفي إلى المندوب، قراءة فقط (قراره):**
1. لكل مندوب «صندوق وارد» على Cloudflare مشفّر برمزه يملؤه هاتفي تلقائيًا **بأجهزته فقط**: بيانات الجهاز (اسم، إيميل، KIT، بلد، تاريخ التجديد، الحالة)، حالة D (عليه / ينتظر الفاتورة / سُدّد)، رصيد زبون الجهاز معه، آخر دفعة (مبلغ وتاريخ)، آخر شحنة.
2. **لا يخرج أبدًا إلى المندوب:** التكلفة الحقيقية، «🧾 الضريبة»، ربحي، بيانات البطاقة، أي جهاز أو زبون لغيره. يرى «السعر للمندوب» فقط (`entryForRep`). اختبار يثبت ذلك على الملف الخارج.
3. في تطبيق المندوب هذه البيانات **قراءة فقط**: لا إضافة دفعة أو شحنة، ولا إزالة D، ولا تعديل زبون أو جهاز (الأزرار مخفية)، ومعها سطر «آخر تحديث من المسؤول: منذ X».
4. حماية ثانية عندي: أي سجل مالي أو تعديل زبون يصل من مسار المزامنة **يُرفض** (مع اختبار).
5. ✅ **موافق عليه (20 ديسمبر):** زر **«🔁 اطلب تجديد»** على كل جهاز عند المندوب: لا يغيّر شيئًا ولا يسجّل مالًا؛ يرسل لي طلبًا فقط عبر صندوق المندوب: «الحسين يطلب تجديد جهاز X» (اسم الزبون + تاريخ التجديد + الحالة). عندي: **تنبيه فوري** وقائمة **«🔁 طلبات التجديد»** فيها «✅ تم التجديد» أو «❌ رفض» (مع سبب يصل للمندوب). عند المندوب: حالة الطلب على الجهاز (⏳ أُرسل / ✅ جُدّد / ❌ رُفض). **طلب واحد مفتوح لكل جهاز** (لا تكرار).

**التجربة:** المندوب «الحسين» وحده أولًا، ثم الباقون.

**ما وجدته في الكود ويؤثر على المرحلة 2:** «نسخة المندوب» الحالية (`repCopy.ts`) تحمل كل عمليات الأجهزة وحصته وجلسات التطبيق، ويسجّل المندوب دفعاته وشحناته في تطبيقه ويرسلها عبر «تسجيلاتي». المرحلة 2 (قراءة فقط) تغيّر هذا لذلك **سؤال مفتوح** أدناه.

**أجوبته (20 ديسمبر) على أسئلة الخطة:**
1. **المندوب يتوقف تمامًا عن تسجيل الدفعات والشحنات في تطبيقه: كل ماله عبر بوت المال فقط. تطبيق المندوب قراءة فقط لكل المال.** ⚠️ الشحن من متصفح الجهاز عند المندوب (شحنة «⏳ D ينتظر الفاتورة» التي ينشئها المتصفح تلقائيًا) لا يجب أن يسجّل مالًا عنده - طلب أن أقترح عليه البديل **قبل بناء المرحلة 2** (مثلًا تنبيه عنده «الحسين شحن جهاز X من المتصفح» فيسجّلها هو أو تُسجَّل عنده بانتظار موافقته). لا يُبنى شيء من هذا قبل جوابه.
2. تعديل المندوب جهازًا موجودًا عندي **يُطبَّق فقط إن لم أعدّل الحقل بعد آخر تعديل منه**، وإلا تبقى قيمتي ويظهر لي تنبيه.
3. حذف المندوب جهازًا = **تنبيه فقط، لا يُحذف عندي**.
4. هاتفان يسحبان الصندوق: **يطبّقه أول هاتف، وتصل النتيجة للآخر عبر الفريق، دون تثبيت مرتين.**

## 📱 قراره النهائي لتطبيق المندوب (Dec 20 2026) - يستبدل أي قرار سابق يخالفه

> الحالة: القرار مسجّل؛ **لم يُبنَ بعد**. قبل البناء يرسل Claude له قائمة كل شاشة وزر في تطبيق المندوب («يظهر / مخفي / قراءة فقط») ليراجعها. يخالف (ويستبدل): «المندوب يسجّل دفعات وشحنات في تطبيقه»، و«الزبائن لا يمرّون في مزامنة المندوب»، وقائمة «🔑 صلاحيات المندوب» القديمة (التقارير/المتجر/حسابي/الأرشيف/السلة صارت ممنوعة كلها).

**❌ لا يستطيع المندوب أبدًا:**
- تسجيل أي مال: لا شحنة، ولا دفعة، ولا تسوية، ولا إزالة D. **الشحن من متصفح الجهاز عنده لا يُنشئ أي سجل مالي، لا عنده ولا عندي** (هذا يحسم سؤال «⏳ D ينتظر الفاتورة»: لا شحنة تلقائية من متصفح المندوب أصلًا). المال كله عبر بوت المال فقط.
- حذف أي جهاز.
- «إنشاء حساب جديد» (حساب Starlink جديد).
- رؤية: التقارير، ومكان «المندوبين» وتقاريرهم، وأرباحي، و«🧾 الضريبة»، والتكلفة الحقيقية، وأجهزة غيره.

**✅ يستطيع المندوب:**
- على كل جهاز: فتح المتصفح، والمزامنة، وإضافة بطاقة. (الأزرار الأخرى مخفية.)
- «إضافة حساب» موجود (جهاز موجود بإيميله)، وإضافة زبون له. حين يضيفه يظهر عندي الجهاز **مع زبونه تلقائيًا**.
- تعديل بيانات الزبون (الاسم، الرقم) فقط. يصلني التعديل تلقائيًا **بنفس قاعدة الحقول** (لا يكتب فوق تعديلي: يُطبَّق فقط إن لم أعدّل الحقل بعد آخر تعديل منه، وإلا تبقى قيمتي ويصلني تنبيه).
- يرى «💱 العملات» **قراءة فقط**، بنفس أسعاري بالضبط (تتحدّث منّي تلقائيًا)، ولا يعدّلها.
- يرى أرباحه هو فقط (حصته)، إن أمكن.
- الإعدادات: فقط المزامنة، والتحديث، وقفل التطبيق، وما يخصّه. كل الباقي مخفي.

**تعديل على المرحلة 1:** الزبائن (الاسم والرقم فقط، بلا أي مال) صاروا يمرّون في مزامنة المندوب مع الجهاز الذي أضافه. **المال يبقى مرفوضًا كليًا** (اختبار يثبت).

**المرحلة 2 (منّي إليه، قراءة فقط) كما اتفقنا** وتشمل: العملات (أسعاري) وحالة D ورصيد الزبون (+ زر «🔁 اطلب تجديد» الموافَق عليه).

**الحماية مرتان:** (1) الأزرار مخفية في تطبيقه؛ (2) هاتفي يرفض أي شيء ممنوع يصل منه حتى لو تلاعب أحد بتطبيقه (اختبار).

**✅ موافقته على قائمة الشاشات والأزرار (Dec 20 2026)، مع تعديلاته وأجوبته:**
- **✎ تعديل البيانات:** بيانات الجهاز قراءة فقط عند المندوب (لا اسم ولا إيميل ولا KIT ولا بلد). يعدّل **الزبون فقط (الاسم والرقم)**. **هاتفي يرفض أي تعديل جهاز يصل منه** (يستبدل قاعدة «تعديل المندوب لجهاز موجود يُطبَّق إن لم أعدّل الحقل» في المرحلة 1: لا تعديل جهاز يمرّ أبدًا؛ تعديل الزبون وحده يمرّ بقاعدة الحقول).
- **🔧 متعطل: مخفي** عند المندوب (لأن «محروق» يُسقط D وهو مال). يبلّغني بالدردشة.
- **الإعدادات عنده:** المزامنة، تحديث التطبيق، قفل التطبيق، المظهر، النسخ الاحتياطي، وضع المندوب (الربط والخروج). **«بيانات النشاط» و«الإشعارات» مخفيتان.**
- **«تقاريري»:** حصته من الأرباح فقط. حسابه معي (ما عليه وما له) لا يراه.
- **الأدوات:** «خطة اليوم» فقط (لا دفعة سريعة ولا وعود الدفع).
- **«رسالة للزبون» و«رسالة التفعيل»:** تبقيان، **بلا أي مبلغ أو ربح أو سعر**.
- **«📱 أجهزة للإرسال»:** تبقى احتياطيًا.
- الصفحات الممنوعة لكل مندوب مهما اختير في «🔑 صلاحيات المندوب»: التقارير، المتجر، ستارلينك والبطاقة، حسابي، الأرشيف، سلة المحذوفات، تدريب الوكيل.
- الترتيب: الحسين وحده أولًا؛ الرابط بعد انتهاء البناء كله (القفل + إصلاح المرحلة 1 + المرحلة 2).

**👤 زبائن المندوب (قراره، Dec 20 2026) - تأكيد وتفصيل:**
- زبائنه يظهرون عنده **بمبالغهم** (الرصيد، آخر دفعة، آخر شحنة) **قراءة فقط**، تتحدّث منّي تلقائيًا (المرحلة 2).
- يستطيع تعديل **الاسم والرقم فقط**، ويصلني التعديل تلقائيًا؛ لا يكتب فوق تعديلي إن عدّلت الحقل بعده (قاعدة الحقول الثلاثية، مع تنبيه).
- **المبالغ لا يمسّها أبدًا**: تتغيّر فقط عبر بوت المال أو منّي. **هاتفي يرفض أي مبلغ يصل منه** (اختبار: أي `changes` غير فارغ يُرفض الملف كله؛ ما يُقرأ من الزبون اسمه ورقمه فقط).
- حين يضيف «حسابًا موجودًا» يضيف زبونه (اسم ورقم) فيظهر عندي **الجهاز مع زبونه**.
- المبني (المرحلة 1 المعدّلة): الزبون يسافر مع جهازه (`syncClients`)، يُنشأ عندي للمندوب، يُربط بالجهاز إن لم يكن له زبون، وأي تعديل لبيانات جهاز يُرفض. رؤية المبالغ عنده = المرحلة 2.

**🛠️ ما بُني من قراره (Dec 20 2026):** (1) المرحلة 1 + إصلاحها: الزبون (الاسم والرقم) يمرّ مع الجهاز في `syncClients`؛ المال مرفوض كليًا (`changes` يجب أن تكون فارغة)؛ أي تعديل لبيانات جهاز يُرفض ولا يُطبَّق (يُبلَّغ فقط). (2) قفل تطبيق المندوب: أزرار المال/الحذف/التقارير/المتجر/الأرشيف/المصروفات مخفية (`REP_FORBIDDEN_PATHS` لا تفتحها أي قائمة صلاحيات)، «إنشاء حساب جديد» مخفي، الإعدادات بلا «الإشعارات» و«بيانات النشاط» و«المزامنات المجدولة»، «متعطل» مخفي، الأدوات «خطة اليوم» فقط، رسائل «paid0» و«burned» مخفية عنده، والشحن المنشأ من المتصفح عند المندوب يُثبَّت فقط ولا يسجّل مالًا. (3) المرحلة 2: صندوق وارد مشفّر لكل مندوب على الخادم (`rep_inbox`) يبنيه هاتفي (عملات، حالة D، زبائن المندوب بأرصدتهم، حصته فقط، حالة طلبات التجديد) مع اختبار تسرّب يمنع خروج التكلفة والنسب والربح والضريبة والجلسات. (4) «🔁 اطلب تجديد» وقائمة «🔁 طلبات التجديد» عندي (✅ تم / ❌ رفض بسبب). (5) لم يُجرَّب على هاتف حقيقي.

**📋 قراره (Dec 20 2026، بعد أن اختفى جهاز جديد للحسين بصمت):** عدّ المزامنة يكون كاملًا دائمًا: وصل = ثُبّت + أخذ جلسة + بلا تغيير + رُفض، وسطر لكل جهاز في السجل (بماذا طابق: الإيميل/KIT/المعرّف، أو سبب الرفض باسمه). الجهاز الجديد يُثبَّت عندي حتى بلا جلسة ويُكتب «بلا جلسة» (لا يُرمى). بعد التحديث يعيد المندوب إرسال كل أجهزته مرة واحدة (الرسائل القديمة حُذفت من الصندوق بعد معالجتها ولا يمكن إعادة معالجتها).


**🗑️ قراره (Dec 20 2026):** المحذوفات لا تظهر أبدًا في بحث الرئيسية (كان يعرض «🗑️ في المحذوفات» مع «أعده إلى الأجهزة»). تبقى في صفحة المحذوفات فقط؛ الأرشيف يظهر كما كان.

**🇬🇧 قراره (Dec 20 2026):** متصفح كل جهاز يفتح Starlink بالإنجليزية فقط مهما كانت لغة الهاتف (كان يتبع لغة الهاتف: إسبانية/عربية/إنجليزية). مبني بترويسة Accept-Language وnavigator.language في `EnglishPages.java`؛ غير مجرَّب على هاتف حقيقي (الكود الأصلي لا يُترجم إلا في CI).

**🧯 قراره بعد الفحص الشامل (Dec 21 2026):** طلب «البحث عن كل ثغرات التطبيق وما يبطئه وكل الخطأ» → تقرير خاص (Artifact، لا يدخل المستودع لأنه عام). اختار: (1) **البيانات والمال أولًا ثم السرعة**؛ (2) **مفتاح توقيع التطبيق: لاحقًا** (يبقى مفتاح debug الحالي الآن)؛ (3) **كلمة سر كل حساب جديد: أبقِ الطريقة الحالية** (البادئة الثابتة + 4 أرقام) - لا تُقترح مرة أخرى. أول دفعة مبنية: «تعديل» حركة الشحن لا يمسح الدفع بالبطاقة ولا التسوية ولا أسعار الربح المحفوظة، و«إضافة عليه» تبقى بلا تكلفة (`ledgerEdit.ts`)؛ شاشة متعطلة تظهر «تعذّر عرض هذه الشاشة» بدل تطبيق أبيض، وتُكتب في تقرير 🩺؛ حذف هاتف الفريق عبر الربط السريع (Cloudflare) يظهر في «المحذوفات»؛ ملفّا مندوبَين في اللحظة نفسها لا يمحو أحدهما الآخر.
**🔗 مبني من الفحص الشامل - مزامنة الفريق (Dec 21 2026):** (1) جولة كُتب فيها شيء أثناء القراءة تضع على النسخة الجديدة ما قررته الجولة فقط (`overlayDecided`) - لا تعيد ما خسر. (2) كل تغيير يحمل وقت أول مرة رآه الهاتف (`starnet.cfChangeTimes`، `datedOps`) لا وقت الإرسال. (3) المخزن المحفوظ كسجل واحد (دفتر أماكن المال، نقل العمليات، مراجع الدفع) يُدمج من الهاتفين مقابل آخر نسخة متفق عليها (`combineSingle`، `starnet.cfSingleBase`) ويُرسل المدموج كأحدث نسخة؛ وإن رفضه الخادم يُقرأ ويُدمج في الجولة الكاملة التالية. (4) صفحة المزامنة في الخلفية تقرأ ما كتبه التطبيق (والعكس) عبر `starnet.bigWrites` (`syncFromOthers`) قبل كل جولة وعند العودة للتطبيق، دون إعادة تشغيل.
**⚡ مبني من الفحص الشامل - السرعة (Dec 21 2026):** الرئيسية تبني 40 بطاقة في كل مرة (`PagedList`، الباقي يأتي عند النزول أو «⬇️ عرض المزيد»، والعدد يبقى بعد تحديث الفريق)؛ القائمة تتبع البحث بقيمة مؤجلة (`useDeferredValue`)؛ «⚠️ مكرّر» بمرور واحد؛ تحذيرات البطاقات تُقرأ مرة (`openFlagsOf`)؛ نسخ المندوبين تُبنى حين تتغير المخازن أو كل 30 دقيقة؛ جلسات الفريق لا تعمل في صفحة الخلفية. قياس على 1,045 جهازًا وهميًا: حرف في البحث 4.9 ث ← 0.8 ث، KIT كامل 14 ث ← 1.4 ث، عناصر الصفحة 71 ألف ← 3.7 ألف.
**📲 مبني من الفحص الشامل - المندوب (Dec 21 2026):** حالة هاتف المندوب مربوطة بعلامة (رمز الربط + رمزه، `linkMark`/`stateForLink`، لا يُحفظ أيّهما مرتين): نسخة جديدة منك فيها ربط أو رمز جديد تمسح «أُلغي الربط» وترسل كل أجهزته وجلساتها من جديد. رسالة لا يفتحها رمزه عندك تبقى تُحذف من الصندوق (ترك الرسائل فيه يسدّ أول 20 رسالة فلا يُقرأ ما بعدها) لكن يظهر لك تنبيه مرة في الساعة «أرسل له نسخته من جديد». طلب تجديد لجهاز ليس له عندك (أو لم يصلك بعد) يُحفظ مرفوضًا (`refuseRenewal`، `refused: true`) فيصله «❌ رفض» مع السبب ويستطيع الطلب من جديد، ولا يظهر في قائمة طلباتك.
**🔎 بلاغه «مازالت المزامنة لا تعمل بيني وبين المندوبين» (Dec 21 2026):** لا دليل بعد على السبب (لم يرسل لقطة). مبني: (1) «🔎 افحص المزامنة» في نافذة «🔄 مزامنة» على بطاقة المندوب (`repSyncCheck.ts` + `checkRepSync`): Cloudflare على هذا الهاتف، أعمال الخلفية «🤝 المندوبين»، «📶 ضعيف»، ربطه على الخادم (`/v1/rep/list`: فعّال/ملغى/غير موجود)، آخر اتصال من هاتفه، الرسائل المنتظرة في صندوقه، آخر سحب على هذا الهاتف (`starnet.repPullState`) - أول سبب يوقفها في الأعلى. (2) هاتف المندوب يخبر الخادم أنه حي كل 30 دقيقة (`/v1/rep/me`) حتى بلا شيء يرسله - كان «آخر اتصال» لا يتحرك إلا بالإرسال. (3) نسخة تصل المندوب بلا ربط لا تمسح ربطه (`keepSyncLink`) - فقط «🚫 إلغاء رمزه» يوقفه. (4) «🔄 أرسل الآن» عند المندوب يقول ماذا حدث (`sendResultText`)، وتنبيه عنده إن كان «📶 ضعيف» أو أعمال الخلفية متوقفة. انتبه: المزامنة لا تعمل إلا والتطبيق مفتوح على الهاتفين (ليست في صفحة الخلفية)، والرموز ورموز الربط تنتقل بين هواتفه عبر ربط الفريق (`LINK_SHARED_SETTINGS`).
**🔔 قراره (Dec 21 2026): «مسار واحد في الخلفية» لمزامنة المندوبين** - سأل «لماذا لا نربطه مثل ربط المسؤولين… تعمل حتى الهواتف مطفأة ويكون مسار عملها واحدًا». شُرح له أن ربط المسؤولين يعطي كل هاتف مفتاح الفريق وكل البيانات (التكلفة، الضريبة، ربحه، كل الزبائن والمندوبين) ويسمح بتعديل كل شيء - يخالف قراره «لا يخرج أبدًا إلى المندوب». اختار **(مقترح) مسار واحد في الخلفية: يبقى باب المندوب المحمي، ويعمل مع ربط الفريق في الخدمة الخلفية**؛ لا يُقترح ربط المندوب بالفريق مرة أخرى. مبني: (1) الخادم: نوع رسالة «sessions» و`/v1/rep/box?skip=sessions` (إضافي). (2) هاتف المندوب يرسل سجل الجهاز وحده أولًا ثم جلسته في رسالة ثانية (`splitPicks`)؛ في صفحة الخلفية يرسل السجلات فقط (لا وصول للمتصفحات) والجلسات حين يفتح التطبيق. (3) هاتفه يأخذ ما في صندوق المندوبين في صفحة الخلفية (الأجهزة، الزبائن، طلبات التجديد) ويترك رسائل الجلسات للتطبيق (رسالة قديمة فيها جلسة تُفتح مرة وتُترك)؛ والتنبيه يصل إشعارًا على الهاتف (`announce`). (4) `RepSyncRunner` مركّب في `/linkbg` بجانب ربط الفريق (part «link»، ويحترم إيقافه «🤝 المندوبين»)؛ التطبيق في المقدمة يعمل وحده، والخلفية حين لا يكون. (5) هاتف المندوب يشغّل «🔔 المزامنة تعمل والتطبيق مغلق» وحده مرة واحدة حين تصله نسخة فيها الربط (`starnet.repBgAuto`)، ومعه مفتاح في سطر المزامنة عنده. (6) «🤝 حالة مزامنة المندوبين» في قسم «☁️ مزامنة Cloudflare» (`RepsSyncOverview`، `repsOverview`). غير مجرَّب على هاتف حقيقي.
**✍️ قراره (Dec 22 2026): «من أضاف» على كل شيء** - طلب «اضف ميزة تعرف علي مضيف العملية… كل شي يكون معروف من اضافه بي اسمه يكون صغير جدا». اختار: (1) **على كل شيء (مقترح)** حتى ما يسجّله هو؛ (2) **من أضاف + من عدّل المال** (لا «من أضاف فقط» المقترح): «✏️» يظهر على العمليات المالية فقط إذا غيّر شخص آخر غير من أضافها مبلغها أو عملتها أو نوعها أو تاريخها أو تكلفتها؛ (3) **القديم: ما يُعرف فقط (مقترح)** - لا نخمّن. مبني (`authorMark.ts`، `authorName.ts`، `AuthorMark.tsx`): الاسم يُقفل على السجل حين يُنشأ (`by`) فيسافر مع ربط الفريق وفي النسخة الاحتياطية؛ `editedBy` آخر هاتف/مندوب غير المضيف غيّر المال (حفظ يغيّر مال أكثر من 5 سجلات مرة = إصلاح، لا يُكتب)؛ السجل الجديد القديم التاريخ (استرجاع، سلة) لا يُنسب لهذا الهاتف. الاسم = على هاتف المندوب اسمه، وإلا اسم الهاتف في ربط Cloudflare («اسم هذا الهاتف» عند الانضمام)، وإلا ربط Firebase القديم (`starnet.authorName` يحفظ آخر اسم). المخازن: الأجهزة، الحركات، الكاش، تسويات المندوبين، أرصدة له/عليه، الفواتير، الصرف، مصاريف العمل، الزبائن. يظهر: آخر سطر الزبون في بطاقة الجهاز (يختفي إن ظهر «📱 أضافه المندوب»)، صفوف «الحركات» وكشف الجهاز والكاش والفواتير والصرف والمصاريف وبطاقة الزبون، و«سجّلها» في تفاصيل عملية كشف الزبون والمندوب. القديم يأخذ علامة «🔗 سجّله» إن كانت على هذا الهاتف ويُكتب «🔗» لا «✍️». لا يظهر في أي شيء يُرسل للزبون.
**👆 طلبه (Dec 22 2026) «عدل زر فتح الحساب لكي يكون بكل ضغط يفتح»** - السبب: حارس الضغط المكرر (`LaunchGate`) كان يتجاهل الضغطة صامتًا حين تكون صفحة الجهاز مفتوحة في الخلفية. الآن تأتي الصفحة نفسها إلى الأمام (بلا `FLAG_ACTIVITY_MULTIPLE_TASK` - لا تُضف أبدًا، فهي تفتح نافذة جديدة كل مرة وهي سبب تعليقه السابق)، ولا يحجز الحارس إلا الضغطتين المتتاليتين أثناء الفتح.
**🔑🧾 بلاغه عن الحافظ وقراره (Dec 22 2026)** - «أي جهاز أرسله ثبته… لا تأتيني جلسته، يأتي الجهاز بلا جلسة» و«في تطبيقه لا تظهر العمولات، لا يعرف الجهاز عليه كم من الدين». السبب الأول: رسالة الجلسة كان يأخذها أول هاتف في الفريق يفتح التطبيق (قد يكون هاتف المسؤول 2) فتدخل متصفحه هو، والسجل يصلك بربط الفريق بلا جلسة؛ وهاتف المندوب لا يقرأ جلسة جهاز سجّل عليه الدخول إلا بعد ربع ساعة. اختار: (1) **كل هواتف الفريق (مقترح)** - رسالة «sessions» لا يحجزها هاتف: الخادم يكتب من أخذها (`rep_taken`) بدل حذفها، فيأخذها كل هاتف مرة؛ لا تُعدّ «منتظرة» بعد أن يأخذها هاتف، وتُحذف بعد يومين من إرسالها (ما لم يأخذه أحد يبقى 14 يومًا كالباقي)؛ الهاتف الذي يأخذها بعد غيره يدخل الجلسة فقط (`sharedSessionPlan`) - لا يعيد سجل الجهاز ولا الزبون، وجهاز لم يصله بعد ينتظر ربط الفريق، والمسجّل الدخول عنده لا تُستبدل جلسته؛ ردّ تطبيق قديم بلا اسم الهاتف يحذفها كما كان. هاتف المندوب يقرأ جلسة كل جهاز فتحه في آخر 30 دقيقة (حتى 10) في كل جولة (`openedRecently`) وجولة فورًا حين يعود للتطبيق. (2) **الدين + عمولته (مقترح)** على بطاقة الجهاز عند المندوب، قراءة فقط: «🧾 الدين: …» = ما عليه عن هذا الجهاز (`owedByDevice`، بكل عملة كما سُجّلت، «✓ له» إن دفع أكثر)، و«💰 عمولتك: …» = حصته من **آخر شحنة** للجهاز بعد تصفيره (`latestDeviceShares`؛ «المتوقعة» حتى يُسدَّد D، ولا تُعرض شحنة أقدم مكان آخر شحنة لا تُعرف حصتها). لا تكلفة ولا ربحك ولا الضريبة (اختبار التسرّب).

**🔄 طلبه وقراراه (Dec 24 2026): «اتعبتني هذه المزامنة، أحتاج إلى إصلاح شامل للمزامنات ومزامنة المندوبين لتكون دقيقة وبدون البوت»** - مع لقطة «🔄 مزامنة الحسين»: «لم يصلك منه شيء بعد» وآخر اتصال من هاتفه منذ يوم. سُئل سؤالين واختار:
1. **المال وحده يبقى في بوت المال كما هو الآن** (دفعة، تسليم، سلفة). الأجهزة والجلسات والزبائن والأسعار والصلاحيات تترك البوت كلها. لا يُقبل مال على مسار المزامنة، ويبقى تطبيق المندوب قراءة فقط للمال.
2. **«نعم، الكل على Cloudflare (مقترح)»**: جلسات Starlink بين هواتف الفريق، ودردشة الفريق، وتحذيرات المندوبين تنتقل من Firebase إلى Cloudflare في نظام واحد مع البيانات، بلا حاجة إلى Firebase بعدها - **يلغي قرار 13 ديسمبر «البقاء على Firebase حتى 70٪»**. كل هاتف يحدّث التطبيق فقط.

**ما بُني (الجزء الأول، Dec 24 2026):** ربط جديد مع هاتف المندوب بدل الصندوق والنسخة:
- **دقيق:** هاتف المندوب يرسل قائمة ما فيه فعلًا (كل جهاز ونسخته وهل هو مسجّل الدخول)، وهاتفك يقارنها جهازًا جهازًا بما عندك. لا يُقال «متطابق» إلا من قائمة هاتفه. «🔎 قارن وأصلح» يأخذ ما أرسله ويعيد له الناقص والقديم.
- **بلا بوت:** «🔗 اربط هاتفه» = رسالة واتساب واحدة (كود يصلح ليوم ولمرة واحدة)، يلصقها في أول صفحة من تطبيق جديد، أو في الإعدادات ← «🔗 المزامنة مع المسؤول» على هاتف مربوط. الربط يعمل على هاتف واحد: هاتف جديد يوقف القديم. لا يُفتح الكود أبدًا على هاتف من الفريق أو هاتف فيه أجهزة.
- الهاتف المربوط من قبل (نسخة البوت) **يحدّث التطبيق فقط**: تبقى أجهزته وزبائنه وجلساته، وتُمسح منه تكلفة المسؤول التي كانت تصل مع ملف البوت.
- لا تُمسح أجهزة مندوب دفعة واحدة: أكثر من 5 وأكثر من خُمس أجهزته تنتظر موافقته من «🔄 مزامنة» (أُضيفت حمايةً، لم يطلبها).
- هاتف واحد من الفريق يأخذ ما أرسله المندوب في كل مرة (دور على الخادم)، والجلسات تصل كل هواتف الفريق. مندوب بلا ربط يبقى على نسخة البوت حتى يُربط.
- أول ما يُجرَّب: الحسين والحافظ (مربوطان)، ثم الباقون بالكود.

**ما بُني (الجزء الثاني، Dec 24 2026):** جلسات الفريق، ودردشة الفريق، وتحذيرات المندوبين انتقلت من Firebase إلى Cloudflare، في نظام واحد مع بيانات الفريق وربط المندوبين (مستندات مختومة على الخادم، `docsRound.ts`/`docsState.ts`، تُقرأ كلها في طلب واحد). **فترة الانتقال:** هاتف فريق لم يُحدَّث بعد يبقى يُخاطَب عبر Firebase القديم، والمحدَّث عبر Cloudflare فقط؛ تنتهي وحدها حين تتحدّث كل الهواتف، وبعد أسبوعين على الأكثر (`OLD_WAY_MS`). الإعدادات ← «👥 جلسات ودردشة الفريق» تسمّي الهواتف التي لم تُحدَّث. **لم يُنقل ولم يُطلب نقله:** «🌐 رابط الزبائن» (مشروع Firebase مستقل) وقسم المزامنة الحيّة القديم للمندوبين (`LiveSyncSection`).

**🔎 مراجعة مستقلة قبل الشحن وجدت 17 عيبًا فعليًا، وأُصلحت كلها ولكل واحد تجربة دائمة** (لم يُجرَّب على هاتف حقيقي بعد). أهمها:
- لا يضيع شيء حين تُفتح صفحتان معًا (التطبيق وصفحة الخلفية) أو يُغلَق الهاتف قبل أن يُحفظ - الهاتف لا يقول «وصلني» إلا بعد أن يصير على القرص فعلًا.
- جلسة أو سجل من مندوب لا يُتجاوز نهائيًا بسبب خطأ مرة واحدة؛ يُعاد حتى ينجح أو يُحسم.
- جهازان مختلفان (KIT) على بريد Starlink واحد يُعاملان جهازين، لا جهازًا واحدًا.
- جهاز في أرشيفك أضافه المندوب من جديد: يُقال لك وله، ولا يُثبَّت وحده.
- إن اختفت أجهزة كثيرة من هاتفك دفعة واحدة (ملف ناقص، نسخة قديمة رجعت): يسألك هل حذفتها، ولا يُخرج من المندوبين شيئًا حتى تجيب.
- «متطابق» لا يُقال أبدًا إلا إذا كان صحيحًا فعلًا: وُجد وأُصلح أن الصفحة كانت تقول «متطابق» بينما أجهزة أخرجتَها لم تخرج بعد من هاتفه، والشريحة الصغيرة على البطاقة كانت تقول شيئًا والصفحة شيئًا آخر.
- الهاتف لا يستهلك أكثر من حصته من الحد المجاني على Cloudflare (100,000 طلب باليوم لكل الهواتف معًا): كل هاتف الآن يسأل كثيرًا حين يتغيّر شيء، وقليلًا حين لا يتغيّر - حساب ليوم كامل بفريق ٨ هواتف و١٢ مندوبًا (اختبار `repSyncPace.test.ts`) يعطي ~72 ألف طلب، تحت الحد بهامش جيد لا كبير؛ يحتاج إعادة نظر إن زاد عدد الهواتف كثيرًا. وحين تُستنفَد فعلًا يقول ذلك بوضوح بدل أن يبدو كأنه معطّل.
- على إنترنت بطيء: البيانات تُقسَم إلى قطع صغيرة بدل دفعة واحدة كبيرة كانت تفشل كلها إذا انقطع الاتصال؛ ما وصل يُحفظ، والبقية تُكمَل وحدها.

أُضيفت بعد المراجعة، في نفس الدفعة: صفحة المندوب تبقى مفتوحة وتُظهر نتيجة «🔎 قارن وأصلح» بدل أن تُغلَق فجأة؛ وأقسام الإعدادات المفتوحة تبقى مفتوحة حين يصل تحديث من الفريق.

**السرعة كما قيست** (ثلاث صفحات تطبيق في متصفح على خادم واحد، لا على هاتف): جهاز يضيفه المندوب وصل أول هاتف لك بعد 4.5 ثانية وثاني هاتف بعد 12 ثانية؛ واسم غيّرته وصل هاتف المندوب بعد 4.5 ثانية (قبل الإصلاح 14 إلى 26 ثانية). والتطبيق مغلق: حتى دقيقة عند المندوب، وثلاث دقائق بعد هدوء طويل.

**كم يسأل الهاتف** (`repSyncPace.ts`): مفتوح ويُستعمل: كل 8 ثوانٍ (المندوب 15)، بلا لمس دقيقتين: 24 (المندوب 30)، مغلق: 16 إلى 64 (المندوب 60 إلى 180). كل حفظ يُرسل خلال ثانية أو اثنتين. انتهى الحد اليومي: راحة 10 دقائق ورسالة واضحة. لا تُسرّع هذه الأرقام بلا إعادة حساب اليوم كله في `repSyncPace.test.ts`.

## 🍁 Canadian dollar accounts (Dec 23 2026)

- His report («CA$91.78» showed as «عليه USD 91.78»; Rizon: 91.78 CAD = 64.68 USD): the reader took the «$» inside «CA$».
  Fixed for every prefixed dollar. **CAD** is now in «العملات» from the start at 1$ = 1.419 (his card that day) - he edits it like
  any rate. A device read before the fix corrects itself on its next «مزامنة»; records he made from the wrong figure don't.
  (He wrote «دولار تشادي»; the page is Canadian - Chad uses the CFA franc.)

## 🤝 تبسيط «المندوبون» وتطبيق المندوب (Dec 24 2026)

سأل «ماذا تقترح في تعديلات حول المندوبين وتطوير واجهتهم وتبسيطها»، فأُرسل له رسم ومقترح من 3 أجزاء ووافق عليها كلها: **«عدّل كل هذه الأشياء»**. بُنيت كما في الرسم:
- **تطبيق المندوب:** الرئيسية «أجهزتي» (بحث، 3 خانات «تنتهي قريبًا / عليها دين / تحتاج دخولًا»، سطر مزامنة واحد، الأقرب انتهاءً أولًا)، «🔁 اطلب تجديد» على البطاقة، و4 أزرار أسفل: أجهزتي، زبائني، أرباحي، المزيد. لا يظهر له وعود ولا ديون زبائن المتجر ولا تنبيهات D (`lib/repHome.ts`).
- **بطاقة المندوب عنده:** رقم واحد من حساب «ما عليه» («عليه لك» أحمر / «له عندك» أخضر / «متوازن ✓»)، وإن كان صفرًا فمن ربحه ويقول ذلك؛ حسابان منفصلان وكل عملة وحدها كما قرر من قبل (`lib/repCards.ts`). ثلاثة أزرار: «📄 الكشف»، «💵 تسوية»، «⋯». سطر واحد لحالة هاتفه.
- **«🔔 يحتاج انتباهك»** فوق القائمة (طلبات تنتظر، هاتف لم يتصل منذ يوم، أجهزة ناقصة)؛ طلبات التجديد والتسجيلات تُفتح منها، ولا تظهر حين لا شيء. مندوب بلا ربط، أو أوقف هو ربطه، ليس تنبيهًا.
- **صفحة لكل مندوب** `/representatives?rep=<id>&tab=account|devices|clients|more`: لا تكبر البطاقة بعد اليوم. كل الفحوص والمقارنة في «🔍 مراجعة (N)».
- وُعد وبقي كما هو: الأرقام والحسابات، المال في بوت المال، ما لا يراه المندوب. لم تُحذف ميزة عنده، انتقلت فقط.

## 💱 سيفا / فرنك داخل رصيد الأوقية (Dec 26 2026)

قراره: **الزبون الذي حسابه بالأوقية**، إن دفع (أو سُجّل له «تسوية رصيد») بالسيفا أو الفرنك **بسعر مقفل على العملية**، تُخصم من رصيده بالأوقية بهذا السعر، **ولا يُفتح له رصيد سيفا منفصل**. مثاله الحقيقي: «محمد ديداد» حسابه بالأوقية عليه 290,900؛ «تسوية رصيد · له» 38,000 سيفا (190,000F) بسعر 1,000 سيفا = 3,599.94 أوقية.
- سطر العملية: «قبل 290,900 أوقية · المخصوم 38,000 سيفا (190,000F) = 136,797.62 أوقية · بعد 154,102.38 أوقية» (لا «قبل 0 / بعد −38,000 سيفا»). البطاقة: سطر الأوقية وحده «المتبقي عليه 154,102.38» وتحته «منه 38,000 سيفا خُصمت بسعر 3,599.94». نفس الشيء في كشف الزبون (القائمة وتفصيل السطر) وصورة/PDF الكشف ورسالة واتساب.
- السجل يبقى بالسيفا مع سعره المقفل (لا يُحوَّل ولا يُعاد كتابته)؛ التحويل للرصيد والعرض فقط، **بسعر العملية لا بسعر اليوم**.
- عملية سيفا **بلا سعر مقفل**: تبقى في سطر سيفا منفصل كما كان، مع «⚠️ بلا سعر - أضف سعرًا» (`noRate`). الزبون الذي حسابه بالسيفا: لا تغيير.
- «حسابه بالأوقية» = عملته المختارة، وإلا الغالبة من عملياته، وإلا أوقية (`clientFoldsSifa`، نفس قاعدة «الصافي بعملته»).
- الكود: `lib/sifaFold.ts` (+`sifaFold.test.ts`)، وسيط `foldSifa` في `computePartyStoreTotals` / `buildPartyStatementRows` / `computeClientCombinedTotals` / `computeClientCardTotals` / `buildClientCombinedStatement`؛ السطر المطوي يحمل `foldedFrom`، والمجموع `foldedSifa`. اختبار: الرصيد النهائي = «الصافي بعملته» حين يساوي سعر العملات سعر العملية.
- ملاحظة حساب: 38,000 × 3,599.94 = 136,797.72، أما 136,797.62 في مثاله فيطابق السعر المخزّن بكسوره (3,599.9374)؛ الكود يحسب بالسعر المخزّن كما هو.
- لم يُغطَّ بعد: عمليات سيفا من البوت/المندوبين بلا قفل تبقى سطرًا منفصلًا (كما في قرار 18 ديسمبر).

## 🔑 أعد تسجيل الدخول تلقائيًا (Dec 26 2026)

طلبه: 212 جهازًا خرجت من Starlink على كل الهواتف، فلا جلسة تُنقل. زر يسجّل الدخول فيها واحدًا واحدًا في الخلفية.

**قراراته:**
- الأجهزة: غير المؤرشفة وغير المحذوفة، بلا دخول هنا ولا عند الفريق، حتى المتوقفة. الأقرب انتهاءً أولًا. الإيميل على نطاقه وكلمة سر **Starlink** محفوظة (لا تُجرَّب كلمة سر أخرى).
  بلا كلمة سر: يُترك ويُذكر بالاسم.
- الإيقاع: أول ضغطة 3 أجهزة للتجربة، ثم «ابدأ الكل»: 25 جهازًا، راحة 20 دقيقة، ويكمل وحده. عند 429 يرتاح ثم يعيد الجهاز نفسه.
- شاشة لا يعرفها: يترك الجهاز ويكمل، ويكتبه في «فشل» مع عنوان الصفحة. 3 متتالية، أو فحص «أثبت أنك إنسان» مرة واحدة: يتوقف كل شيء. **لا يُتجاوز فحص الإنسان أبدًا.**
- لا يضغط إلا: التالي، المتابعة بكلمة السر، تسجيل الدخول، تأكيد الرمز. لا Google ولا Apple ولا مفتاح مرور.
- أجهزة المندوبين: لا ندخل فيها. رسالة واحدة في دردشة كل مندوب «🔑 سجّل الدخول في جهازك X» بأسماء أجهزته، مع «ابدأ الكل» أو بزر «🔔 نبّه المندوبين»، ولا يتكرر الجهاز نفسه خلال 3 أيام.
- في الآخر على البوت: نجح X، فشل Y ولماذا، والأسماء المتروكة.
- **أخذ جلسات الفريق وحده دائمًا، حتى والتطبيق مغلق**: كل هاتف فريق على Cloudflare يشغّل خدمة الخلفية وحده مرة واحدة (إشعار ثابت، `starnet.teamBgAuto`)؛ من يطفئها تبقى مطفأة.

**التنفيذ:** أندرويد `SignInRunService` (الدفعات، الإشعار، التقرير)، `SignInRunner` (جهاز واحد)، `SignInStep` / `SignInRunPlan` (قرارات مجرّبة بـ JUnit)، `SignInRunStore` (النتائج، بلا أسرار).
كلمات السر في ذاكرة الهاتف أثناء العمل فقط، والرمز يُقرأ من «بريد الرموز» لعنوان الجهاز نفسه. الويب: `lib/signInRun.ts` (من يدخل ومن يُترك)، `signInRunNative.ts`، `components/SignInRunSheet.tsx`.
التطبيق مغلق: `lib/bgSessions.ts` (جسر `StarnetLinkBg.sessions`)، `docsRound.ts` `lookAtSessions` (الجلسات وحدها، حين يتحرك رقم الخادم)، والجولة **السريعة** فقط في `DeviceLinkRunner`؛
الجولة الكاملة لكل الأجهزة تبقى للتطبيق المفتوح. ما بقي بعد حد 5 فحوص في الجولة يكمل بعد دقيقة وحده.

## 🛒 STAR NET POS - المتجر الجديد (Dec 26 2026)

طلبه: مراجعة PR #5 (تصميم ChatGPT) والاستفادة منه ثم تطويره على بنية التطبيق الحقيقية. **لم يُدمج الكود كما هو**: كان يسجّل النقل كحركة بيع في الهواتف
القديمة، ويمنع الإرجاع ونقل الأجهزة، ويتجاهل السعر الثابت للمندوب. أُخذت منه الأفكار: المخازن، الكلفة المقفلة، SN، شاشة اللابتوب بعمودين.

**قراراته الأربعة:**
- **العمولة** = نسبة المندوب × ربح البيعة (شراء 800، بيع 1,000، 20% ← 40)، تظهر في السلة قبل الحفظ، وتُغيَّر لكل بيعة: نسبة أخرى أو مبلغ ثابت. الخسارة ← 0.
  من له «سعر ثابت» على صنف يبقى سعره. الفواتير القديمة لا تتغير.
- **نقود البيع من مخزن المندوب** عنده حتى يسلّمها: «عليه لك» في حسابه الموجود، ولا تدخل الكاش إلا بـ«استلمت منه». في السلة زر «استلمتها أنا» لكل بيعة.
- **السلة وحدها** للبيع والشراء، والنموذج القديم أُزيل؛ كل ما كان فيه في السلة أو «⚙️ خيارات».
- **الإرجاع**: يختار كل مرة «أعدت له النقود» (من الكاش أو مما عند المندوب) أو «اخصمها من حسابه». المخزون يعود إلى المخزن نفسه والعمولة تنقص بقدر المرتجع.

**شروطه:** لا حسابات موازية، لا حذف ولا تغيير لسعر مسجل، نسخة احتياطية قبل الاستعمال، التوافق مع المزامنة.

**التنفيذ:** `lib/posCart.ts` (السلة، الحساب، المرتجع)، `lib/storeSave.ts` (كل حفظ: يقرأ من جديد، يفحص، يسأل عن الشهر المقفل، ويحفظ الكل أو لا شيء)، `lib/warehouseStore.ts`
(`starnet_store_warehouses_v1`، `starnet_store_transfers_v1`؛ النقل ليس بيعًا ولا يلمس المال)، `components/pos/*`، `lib/storeInvoicePdf.ts` (لا كلفة ولا ربح ولا عمولة للزبون).
على الفاتورة: `repShare` (قاعدة العمولة المقفلة)، `paidTo: "rep"`، `refund`/`refundFrom`، `warehouseId`، وعلى السطر `unitCost`، وعلى القطعة `serial`. `starnet.posBackup` = أُخذت النسخة قبل أول استعمال.
السلة غير المحفوظة في `starnet.posCart` (إعداد هاتف). المخزون السالب يُمنع من الهاتف نفسه؛ هاتفان بلا إنترنت قد يبيعان القطعة نفسها ← يظهر المخزن بالسالب بتحذير ولا تضيع أي بيعة (`posSim.test.ts`).
**من مراجعة Dec 26:** حذف مندوب لا يُخرج نقود المتجر من الكاش: ما كان عنده من مبيعات المتجر يصير نقدًا على الفاتورة نفسها (نافذة الحذف تقول المبلغ)، ومخزنه يصير لنا.
مخزن مغلق عادت إليه بضاعة يظهر بزر «افتحه». رابط الزبائن يعرض ما في المخزن الرئيسي وحده. «مصادر المال» في التقارير كانت تعدّ كل بيعة متجر نقدية مرتين (خطأ قديم) - صُحّح.
**قراره بعد النشر (Dec 26 2026):** «البيع دائمًا من الهاتف الرئيسي فقط» - فبيع القطعة نفسها من هاتفين بلا إنترنت لا يقلقه، ولا يحتاج منعًا أو قفلًا إضافيًا. لم يطلب إخفاء البيع في الهواتف الأخرى.

### 🏬 الأمر 002: كل مخزن وحده، والسعر من السلة (Dec 27 2026)

رفض التصميم الأول («غير مقبول من ناحية سهولة الاستخدام واستقلالية المخازن»). قراراته العشرة، وما بُني لها:
- **السعر والكمية داخل السلة مباشرة** «دون فتح إعدادات أو نوافذ إضافية»: السلة مثبتة تحت المواد على الهاتف (`components/pos/CartLine.tsx`)، فيها الكمية وسعر البيع وسعر الشراء. مادة بلا سعر: الخانة محمرّة والمؤشر فيها فورًا.
- **سعر تغيّر**: «هذه العملية فقط» أو «للمبيعات / للمشتريات القادمة». الافتراضي: هذه العملية فقط إن كان للمادة سعر مسجّل، ويُحفظ إن لم يكن لها سعر. السعر المحفوظ للمخزن الرئيسي هو سعر المادة؛ ولغيره `StoreItem.warehousePrices[id]`. سطر «هذه العملية فقط» يحمل `priceOnce` فلا يصير سعرًا مقترحًا. بعملة غير عملة السعر المسجّل: لهذه العملية فقط.
- **المخازن بطاقات في أول صفحة المتجر** (`StoreHome`)، وداخل المخزن (`#w/<id>/<tab>`) كل شيء له وحده: يُقرأ عبر `warehouseView` (`lib/warehouseReports.ts`). سلة لكل مخزن: `starnet.posCart.<id>`.
- **مندوبه وحسابه المالي وعمولته** في إعداد المخزن: `Warehouse.money` = حساب المندوب (الافتراضي) أو الكاش. مخزن لنا: كاشه جزء من الكاش العام ويظهر وحده. لا رصيد جديد مخزَّن - كله محسوب من السجلات. ربط مخزن ببنك أو محفظة لم يُبنَ (يمسّ «حسابي»، وقد قال لا تعدّل أقسامًا أخرى).
- **الكلفة لكل مخزن من مشترياته هو** وما نُقل إليه (`lib/storeCost.ts`)، وتُقفل على سطر النقل (`unitCost`).
- **النقل** صفحة مستقلة بسجلها (`#transfers`)، بلا فاتورة ولا كاش.
- **مصروف المخزن**: حركة كاش عادية عليها `warehouseId`. المصروف العام بلا مخزن يظهر في سطر وحده في لوحة الإدارة.
- **لوحة الإدارة** (`#admin/<tab>`): كل مخزن سطر، والإجمالي وحده يجمع، وكل عملة في جدول. حلّت محل «تقرير المتجر» (`StoreReportsSection` حُذف: ربحه كان يتجاهل العمولة فيخالف اللوحة).
- **الربح** = المبيعات − كلفة ما بيع − العمولة − المصاريف. المشتريات بضاعة لا خسارة.
- **البيع النقدي ضغطتان** من داخل المخزن: المادة ثم «💵 نقدًا».
- الروابط القديمة (`#sell`, `#stock`, `#invoices`, `#accounts`) ما زالت تعمل.

### 🏬 لأي مخزن نشتري؟ وبضاعة المندوب عليه (Dec 27 2026)

طلبه: «اجعل كل مخزن يعرض منتجاته وحده، وعند البيع والشراء هناك مكان لإضافة المخزن الذي اشترينا له، ويكون المندوب الذي عنده البضاعة… عليه المبلغ واضح». سُئل متى وكم، فاختار: **«فور دخولها مخزنه، بسعر الشراء»**.

- **اختيار المخزن فوق المواد** (`PosRegister` → `.pos-for`): «نشتري لمخزن / نبيع من مخزن» مع اسم مندوبه. يظهر إن كان هناك أكثر من مخزن. عند الشراء تنتقل السلة إلى المخزن المختار (إن كانت سلته فارغة)؛ وعند البيع تبقى سلة كل مخزن فيه.
- **البضاعة عليه** (`lib/repGoods.ts`، صف `goods` في كشفه): ما اشتُري لمخزنه أو نُقل إليه = «عليه» بسعر الشراء؛ ما خرج أو بيع أو رُدّ للمورد ينزل عنه. البيع يضع نقوده هو على حسابه كما كان، فالمجموع بعد بيع قطعة 15,000 بـ 20,000 هو 20,000 لا 35,000، وله عمولته. بيع دخلت نقوده الكاش أو بقيت دينًا على الزبون: تنزل البضاعة ولا يُكتب عليه شيء.
- **لا يُخزَّن شيء**: كله محسوب من حركات المتجر، فإلغاء العملية يزيل سطرها. «عليه عن البضاعة» = قيمة ما في مخزنه الآن دائمًا، وكل عملة وحدها. قطعة بلا سعر شراء لا تُحسب، ويُكتب تحذير.
- **التصفير**: البضاعة التي ما زالت في مخزنه تفتح حسابه الجديد بسطر واحد. مخزن قائم أُعطي لمندوب (أو نُقل من مندوب لآخر): بضاعته عليه من ذلك اليوم (`Warehouse.repSince`).
- **على شاشات المسؤول فقط**: حسابه في المتجر (القسم التالي)، صفحة المخزن، «حسابي» (لك عند المندوبين)، التقارير. **لا تصل إلى المندوب** (تطبيقه، البوت، الكشف المرسل له، ملخص واتساب) لأنها تكشف سعر الشراء، والقاعدة القديمة أنه لا يرى التكلفة. اختبار يمنع أي ملف يصنع ما يصل إليه من قراءتها. قراره (Dec 27 2026): تبقى عنده فقط.

### 🏬 حساب المندوب في المتجر وحده (Dec 27 2026)

طلبه بعد أن رأى 365,900 للأجهزة تصير 1,340,900 مع البضاعة: «اجعل حساب المندوبين في المتجر تكون عندها حساب خاص بها». اختار: **العمولة داخل حساب المتجر**، **رقمان منفصلان على البطاقة**، **عندك فقط** (المندوب لا يراه).

- `lib/repStoreAccount.ts`: رصيد واحد لكل عملة = − بضاعة عنده بسعر الشراء − ما قبضه من المبيعات + عمولته + ما سلّمه − ما دُفع له ± له/عليه بيدك. كله بعملة السجل، بلا تحويل ولا رصيد محفوظ.
- ما ينتمي إليه: صفوف البضاعة والفواتير دائمًا، والتسوية إن حملت `RepSettlement.store`. الباقي = حساب الأجهزة (`deviceDays`): «ما عليه»، «ربحه»، «حساباته»، الترتيب بالدين، الصافي، وبطاقة الموافقة على دفعة من البوت.
- تسليم نقود المتجر («💵 سلّمني») لا يُوزَّع على أجهزة زبائنه. تسليم قديم يخص المتجر يُنقل من نافذة تعديله: «على أي حساب؟»؛ والعكس من حساب المتجر.
- يُفتح من: المتجر («🤝 حسابات المندوبين في المتجر»، وحساب المخزن)، وبطاقته، وصفحته، و«حساباته».
- **ما يصل إلى المندوب لم يتغير**: بلا ثمن البضاعة، وما قبضه من مبيعات المتجر وعمولته يبقيان في كشفه وتطبيقه كما كانا. فقد يختلف كشفه عن «ما عليه» عند المسؤول بقدرهما.
- «حسابي» (لك عند المندوبين) والتقارير يجمعان الحسابين، لأنهما مال له عندهم.
- التصفير يبدأ الحسابين معًا؛ البضاعة التي ما زالت عنده تفتح حساب المتجر.

## 📌 خط الرصيد على الشاشة (Dec 30 2026)

طلبه: «خط في يمين الشاشة ثابت أو كإشعار، أضيف المبلغ الذي عندي في البطاقة أو في البنك أو حساب أريد، ويتم ينقص ويزيد ويظهر لي في الخط، لا أحتاج إلى رجوع إلى التطبيق كل وقت».

- **اختياراته:** الخط والإشعار الثابت معًا (كل واحد يُطفأ وحده)؛ الرقم من «حسابي» **ومن إشعار البنك فورًا**، بعلامة حتى يؤكد العملية في «حسابي».
- **أين:** «حسابي» ← «📌 أظهر رصيدي على الشاشة دائمًا». يختار حتى 7 حسابات ويرتبها. للمسؤول فقط، والاختيار لكل هاتف وحده (`starnet.moneyLine`، ليس في النسخة).
- **القاعدة:** لا يُسجَّل شيء وحده. الرقم = رصيد المكان + ما قاله البنك أو بطاقة KAST ولم يدخل الدفتر بعد. كل عملة وحدها.
- **لا تُحسب مرتين:** الإشعار يسقط إذا أكّده أو رفضه، أو كتب نفس المبلغ في نفس المكان بيده (البنك: من 10 دقائق قبله؛ البطاقة: من 12 ساعة قبلها، لأنه يسجّل التجديد قبل الدفع أحيانًا)، أو صحّح الرصيد بعده. وما قبل تشغيل الخط لا يُضاف: الرصيد الذي رآه في «حسابي» وقتها هو البداية.
- إشعار لم يُفهم اتجاهه لا يغيّر الرقم. حساب لم يُكتب رصيده الحقيقي يقال عنه ذلك.
- **صار أيقونات (طلبه في نفس اليوم):** «اجعله يتسع لـ7، كل بنك في أيقونة ملونة صغيرة جدًا وشفافة، ويمكن نقلها إلى أي مكان، وإضافة عملية منها على الشاشة، وشراء usd لمحفظة بينانس من بنكيلي وسداد ومقابلها كم استلمت من usdt». لكل مكان أيقونته (حتى 7). الحجم والشفافية 3 درجات.
- **ضغطة على الأيقونة = نافذة صغيرة:** مصروف، دخل، نقل بين حساباته، شراء USDT (من بنكيلي أو سداد أو الاثنين معًا، مع السعر ومتوسطه)، شحن البطاقة من بينانس (−0.01 $). ما قاله البنك ولم يُسجَّل يظهر زرًا يملأ المبلغ، وتُغلق عمليته في «عمليات البنوك» بعد التسجيل. مال المندوب لا يُكتب منها (له حسابه).
- **«الأيقونات اجعلها تكون معًا، كلها في مكان واحد، وإضافة أموال أو عملية لأحدها من هنا، من الشاشة لا من داخل التطبيق» (Dec 30 2026):** صارت كتلة واحدة تُسحب معًا من أي مكان فيها (لا أيقونات متفرقة)، تحتها المجموع ثم زر «＋». «＋» = اختر الحساب ثم العملية، ومن أي نافذة ينتقل بين حساباته. إذا ضاقت الشاشة (الهاتف مائل) صارت عمودين.
- **«👤 دفعة زبون» من الشاشة:** يبحث بالاسم أو الهاتف أو الإيميل أو KIT ويختار الجهاز (يرى الزبون وما عليه)، فتُكتب في دفتر ذلك الجهاز كالدفعة السريعة تمامًا: طريقة الدفع من الحساب، ومن «الكاش» تدخل الكاش، وسعر سيفا الزبائن مقفل عليها، ورسالة تيليجرام نفسها. من حساب مربوط بطريقة دفع أو الكاش فقط. قائمة البحث هي قائمة «كلاص» (`DeviceIndex.java`) وتُرسل ما دام أحدهما يعمل، بلا كلمات سر، وتُمسح حين يُطفآن.
- **التسجيل:** نفس سجلات «حسابي» تمامًا، تُراجع وتُحذف منه. رقم العملية هو رقم السجل فلا تُكتب مرتين. الشراء من حسابين = سجلان، والدولار يُقسم بنسبة ما دُفع. ما لا يُكتب يبقى في «📌» مع السبب ولا يضيع.
- **«لا تجعل الخط يظهر لباقي المشرفين ولا الأجهزة»:** هاتفه الرئيسي وحده (أو هاتف بلا فريق)، حتى الزر في «حسابي» (`lineAllowed`).
- **لقطة الشاشة:** طلب «إذا أخذت لقطة شاشة لا تظهر المبالغ»، فحُميت الأيقونات (FLAG_SECURE)، فرفض هاتفه كل لقطة في أي تطبيق: «لا أستطيع التقاط لقطة للشاشة في أي مكان». **أُزيلت الحماية نهائيًا (Dec 30 2026) ولا تعود**: لا FLAG_SECURE على أي نافذة فوق التطبيقات. قبل لقطة سيرسلها: ضغط طويل يخفي الأيقونات.
- **«أضف تحتهم المجموع بالأوقية»:** مجموع الأيقونات الظاهرة بأسعار صفحة «العملات». طلب صريح للتحويل، للعرض فقط. عملة بلا سعر تُسمّى («مجموع ناقص») ولا تُخمَّن. ضغطة عليه تعرض من أين جاء.
- الضغط الطويل يخفي الكل وتبقى نقطة ترجعها (وكذلك من الإشعار). تختفي داخل STAR NET نفسه. شاشة القفل لا تعرض المبالغ.
- تشغيله يشغّل «العمل في الخلفية» (الرقم يُحسب في صفحة الخلفية والتطبيق مغلق). المنطق `lib/moneyLine.ts`، القراءة `lib/moneyLineRun.ts`، كتابة العمليات `lib/moneyLineOps.ts`، الأصلي `MoneyLineService.java` و`MoneyPanel.java`.

- **⚪ الأيقونات نفسها تختفي (Jan 1 2027):** «أريد الأيقونات أن تختفي وقت اختفاء الرصيد، تتحول إلى تلك الكرة الصغيرة». بعد 10 ثوانٍ تصير كلها كرة واحدة، وضغطة على الكرة تُظهر الأيقونات مع الأرصدة 10 ثوانٍ. الأسماء وحدها لا تبقى أيضًا. حافة الكرة: خضراء/حمراء = رصيد تحرّك، صفراء = عملية قالها البنك ولم تُسجَّل. (يغيّر بقاء الأسماء في السطر التالي.)
- **المبالغ مخفية دائمًا (Dec 30 2026):** «اجعل الأيقونات دائمًا تخفي، عندما أضغط عليها يظهر رصيدها لمدة 10 ثوانٍ فقط ويختفي». الأسماء وحدها على الأيقونات؛ أول ضغطة تُظهر أرصدة الكل 10 ثوانٍ (`PEEK_MS`)، وضغطة ثانية خلالها تفتح نافذة الكتابة، و«＋» يفتحها فورًا. حساب تحرّك وهو مخفي: حافة خضراء أو حمراء بلا رقم.

## 💳 بطاقة KAST: طيّ العمليات وإيقاف القراءة (Dec 30 2026)

طلبه: «حسّن البطاقة لتكون يمكن أن تُطوى العمليات، وزر إخفاء كل العمليات أو حذفها، وزر إيقاف قراءة عمليات كاست أو تشغيلها… فيها أشياء غير واضحة ومختلطة».

- **اختياراته:** **إخفاء فقط** (لا حذف: أغلبها تسديدات أجهزة، وحذفها يرجع D ويغير الأرباح)؛ الإيقاف **لقراءة إشعارات KAST وحدها**؛ والإشعارات المنتظرة بزر **«تجاهل الكل»**.
- **العمليات** (`components/CardOperations.tsx`, `lib/cardOps.ts`): سطر لكل شهر بمجموعه، بحث وتصفية، و«🙈 إخفاء العمليات» يُحفظ على الهاتف (`starnet.cardOpsHidden`).
- **«✏️ صحّح الرصيد»** (`correctCardBalance`): قيد واحد بالفرق (`via: "reset"`, `fix: true`)، ليس مصروفًا، يُحذف وحده، و«تراجع» البداية من جديد لا يمسّه. الرصيد السالب يُعلَّم «غير حقيقي».
- **الإيقاف** (`KastWatch.reading`, لكل هاتف): لا دفعة ولا شحن جديد، لا من الإشعار ولا من البريد. يبقى تنبيه رفض الدفع الذي يأتي من **بريد** KAST. البنوك والواتساب لا تتأثر.
- **«تجاهل الكل» / «الأقدم من شهر»**: تختفي من القائمة فقط (`ignoreNotices`, `ignoredAt`)، و«↩️ تراجع» يرجع آخر دفعة أسبوعًا. التي تجاهلها لا تحسبها أيقونة KAST.
- **الاسم:** «بطاقة KAST» في كل الشاشات بدل «بطاقة كاش»، لأنها كانت تختلط بـ«الكاش». التصنيف المحفوظ على قيود الكاش القديمة بقي كما هو.

## 🧾 «كلاص» مطولًا يفحص الإيصال (Dec 30 2026)

طلبه: «أضف لي زر كلاص عندما أضغط عليه مطولًا يعني أنني سأريه صورة إيصال بنكي… يحفظ دفعته ورقمها التسلسلي ويتأكد أنها غير مزورة… ولكن كيف سنفرّق أن
هذا الإيصال لم يفحصه أحد أعضاء الفريق من قبل».

- **قاعدته لبنكيلي (منه، بصورة إيصال):** رقم العملية 19 رقمًا: نوعان، ثم اليوم (سنة شهر يوم)، ثم الساعة (ساعة دقيقة ثانية)، ثم 5. يطابق المكتوب على
  الإيصال (10 دقائق) ← سليم. يوم آخر ← مزوّر. الساعة وحدها تختلف، أو طول آخر، أو مستلم ليس من أرقامه، أو **ليس من اليوم** (قراره Dec 31 2026: «إيصال 30 واليوم 31 يعطي تنبيهًا»؛ كان: أقدم من يومين؛ وما صُنع قبل منتصف الليل بأقل من ساعتين يُعدّ من اليوم) ← «انتبه» فقط. هذا في «كلاص» وحده. «أعرفها فقط في
  بنكيلي»: البنوك الأخرى يُفحص فيها التكرار فقط ويقال ذلك. القاعدة نفسها في `ReceiptRead.java` و`lib/bankilyRef.ts`، وفي «لقطات التحويل» من أول إيصال.
- **اختياراته:** «الفريق أولًا» (هو والمسؤولون، والمندوبون لاحقًا بعد التجربة)؛ السليم الجديد «يحفظه وزر سجّل دفعة»؛ غير المطابق «🔴 غالبًا مزوّر» مع
  السبب وطلب النظر في بنكيلي قبل الرفض (قد يخطئ الهاتف في قراءة رقم).
- **لا مال يُسجَّل وحده.** الزر يفتح اختيار الزبون ثم نموذج الدفعة بالمبلغ والطريقة، ويحفظ رقم الإيصال على الدفعة (`receiptRef`). نفس الرقم بعدها:
  «مستعمل من قبل، سُجّلت به دفعة على كذا». حذف الدفعة يحرّر الرقم. الفرانك يُسجَّل سيفا (÷5).
- **«فُحص من قبل»** = فحص سابق من أي هاتف للفريق (من ومتى)، أو جاء مرتين على واتساب. ومجيئه مرة على واتساب سطر للعلم فقط (قد تكون هذه الرسالة نفسها).
  و«مستعمل» = دفعة مسجلة أو طلب مندوب أو طلب زبون. ورقم آخر في نفس الثانية = «يشبه إيصالًا آخر». وإشعار البنك بمبلغ آخر = «لا يطابق البنك».
- **كل أشكال بنكيلي وسداد (Dec 31 2026، 15 صورة منه: «احفظ كل إيصالات بنكيلي»، «هذا كله سداد»)**، في `ReceiptRead.java` و`lib/walletPage.ts` معًا:
  - بنكيلي: نافذة النجاح عربية (الهاتف لا يقرأ العربية، فتُقرأ بالمكان: الوحدة قبل المبلغ، والتاريخ **سنة-شهر-يوم**) وفرنسية؛ رسالة البنك (الرقم مقطوع على سطرين)؛
    «Notifications» و«Comptes» (كل عملية وحدها، والرسوم والضريبة بنفس الرقم ليست تحويلًا)؛ صورة مائلة أو مقلوبة. القوائم يوم-شهر-سنة.
  - سداد: «TR» + 11 رقمًا، المبلغ `4.320,00`، التاريخ في صفحته، ولا رقم في إشعاره. أرقامه **تكبر مع الوقت**: رقم أصغر من رقم أقدم منه ← «انتبه» فقط.
  - صفحة فيها عمليات كثيرة: يختار هو العملية من القائمة، ولا يُحكم على الصفحة كلها.
- **🏛️ مصرفي (Jan 1 2027، 3 صور منه)**، في `MasrviRead.java` و`lib/masrviPage.ts` معًا:
  - «تفاصيل التحويل»: **بلا رقم عملية**، وتاريخه بأرقام عربية لا يقرؤها الهاتف. يُعرف من الحساب: ما خرج (بالسالب) = ما وصل + الضرائب والرسوم؛ لا يتساوى ← «انتبه». رقم
    المستلم قد يأتي مقلوب المجموعات. علامته عندنا `MV…` (المبلغ والمجموع وآخر الرقم ودقيقة إرسال الصورة في واتساب)، لا تُعرض أبدًا كرقم: «بلا رقم عملية».
  - «تحويل إلى حساب»: المرجع 9 أرقام، والمبلغ هو الأصغر (الثاني شامل للرسوم)، والمستلم **بالاسم فقط**.
  - إيصالا مصرفي بنفس المبلغ خلال 25 يومًا وأحدهما بلا رقم ← «انتبه، قارن»، ولا نقول مزوّر.
- **أسماؤه في البنك** (`starnet_my_names_v1`، في نفس «أرقامي وحساباتي»): يضيفها هو وحده («✅ هذا اسمي»)، ولا يُكتب اسمه في الكود أبدًا. اسم غيرها ← تحذير.
- **أرقامه وحساباته** (`starnet_my_numbers_v1`، «🔢 أرقامي وحساباتي» في `/transfers`): يضيفها هو وحده، والمستلم من غيرها ← تحذير. رقم الحساب البنكي 8 أرقام داخل
  RIB من 23 رقمًا. رقم حسابه الحقيقي لا يُكتب في الكود أبدًا.
- أول فحص هو المحسوب، والفحص المكرر لا يُحفظ. النافذة تقول كم عمر أخبار الفريق، وتتغير وحدها إن وصل فحص زميل وهي مفتوحة.
- الفحوص في `starnet_receipt_checks_v1` (نسخة احتياطية + ربط الفريق، 180 يومًا)، وتُعرض في `/transfers` ← «🧾 فحوص كلاص». القائمة على الهاتف
  `ReceiptDesk.java` تُمحى حين يوقف الزر. لا تُحفظ الصورة ولا تُرسل.

- **💸 التسجيل من «كلاص» والأيقونات (Dec 31 2026).** طلبه: «أضف إمكانية إضافة دفعة على زبون من هنا أو إزالة دين عنه. إذا كانت الإيصالات أكثر من واحد يختار كل الذين بعثوا لي رقمي. كلاص: إضافة المبلغ بعد الفحص إلى بنكيلي أو لزبون أو إزالته عن زبون، وإن كان رقم غير رقمي تكون إضافته على زبون، يعني عليه أكبر».
  - نافذة الأيقونة: تبويب «📈 دين على زبون» (`debt`) بجانب «👤 دفعة زبون». الدين `PartyAdjustment` ‏`owesUs`: يخرج المال من البنك أو الكاش ويزيد ما على الزبون. جهاز بلا زبون لا يقبل دينًا.
  - بعد الفحص: وصل إلى رقمه أو لم يُقرأ المستلم → «دفعة من زبون · ينقص دينه» أو «أضف إلى بنكيلي فقط». إلى رقم آخر → «على زبون · يزيد دينه» أو «مصروف من بنكيلي». لا أزرار لإيصال مزوّر أو مستعمل أو يخالف إشعار البنك.
  - **💱 إيصال خرج = شراء USDT (Dec 31 2026):** «أضف إمكانية شراء USDT لبينانس، وسداد أيضًا، إن أضفت إيصالًا مرسلًا لشخص آخر تظهر مثل إضافة، USDT شراء قيمته يعني البديل». زر «اشتريت به USDT · يزيد بينانس» بعد الفحص وفي كشف البنك، وتبويب «💱 شراء USDT» بجانب «مصروف». المدفوع من الإيصال، وهو يكتب كم استلم. عدة إيصالات = شراء لكل إيصال والمستلم مقسوم بنسبة ما دُفع. ينقص البنك ويزيد بينانس، ويحمل الشراء `receiptRef`. لا يظهر لإيصال وصل إليه.
  - صفحة فيها عدة عمليات: مربع لكل عملية، والمختار أولًا كل ما وصله ولم يُسجّل. الواصل والخارج لا يُسجَّلان معًا. **سجل لكل إيصال** برقمه ومبلغه ويومه.
  - الإيصال يصير مالًا مرة واحدة: `receiptRef` على السجل (دفعة، دين، دخل، مصروف، نقل، شراء عملة)، و`receiptMoney.ts` يرفض الثانية؛ حذف السجل يحرّره. إشعار البنك لنفس العملية يُعلَّم «تم» معه.
  - **الوحدة:** الإيصال يطبع MRU الجديدة، والتطبيق يحسب بالأوقية القديمة: ×10 دائمًا (`receiptOuguiya`، `MoneyLineRules.receiptAmount`). «كلاص» يعرض الاثنين.
  - **على كل هواتف الفريق (Jan 2 2027، سؤاله: «لماذا عندما أضغط سجل يأخذني إلى هذا المكان؟ حتى الهاتف الآخر»):** كان على الهاتف الرئيسي والأيقونات مفعّلة فقط. الآن يُسجَّل فوق واتساب على كل هاتف مسؤول، والأيقونات مطفأة أو لا. هواتف الفريق تستلم **أسماء البنوك فقط بلا أي رصيد** (`recordPlaces`)، وتسجّل مال الزبائن والمندوبين فقط، لا مصروفًا ولا نقلًا ولا بينانس. إن لم يكن البنك في «حسابي» تُفتح قائمة التطبيق على أجهزة الزبون الذي عرفه كلاص. لا يُسجَّل شيء وحده: هو يختار ويضغط «سجّل».

## 📥 لقطات التحويل من واتساب (Dec 30 2026)

طلبه: «أداة تأخذ كل لقطات إرسال الأموال التي تأتيني على الواتساب وتحللها مثل التي عند المندوبين، تعرف رقم العملية، إن كان جاءنا سابقًا تنبهني عليه، وأريد تدريبه لاكتشاف لقطات البنك المزوّرة».

- **اختياراته:** تلقائيًا فقط (لا زر مشاركة)؛ تطبيقات البنك على نفس هاتف الواتساب؛ الهاتف يفحص أولًا وClaude للمشكوك فيها فقط؛ **تنبيه فقط** (لا تسجيل ولا اقتراح دفعة).
- **أين:** `/transfers` من «المزيد» ومن أسفل «حسابي». للمسؤول فقط، ممنوعة على المندوب.
- **القاعدة:** لا يقال «وصل المال» إلا بإشعار البنك (نفس رقم العملية، أو نفس المبلغ في وقته، والإشعار الواحد للقطة واحدة). ولا يقال «مزوّرة» إلا بحقيقة: البنك ذكر مبلغًا آخر لنفس الرقم («لا تطابق البنك»)، أو علّمها هو. الباقي «مشكوك فيها» مع السبب.
- **صمت البنك** لا يصير شكًا إلا بعد 15 دقيقة، وعلى الهاتف الذي تصل إليه إشعارات هذه العملة، وقارئ الإشعارات يعمل.
- **المكررة:** نفس رقم العملية، أو نفس الصورة، أو رقم موجود في طلب مندوب أو طلب زبون. أرقام واتساب لا تُكتب في سجل المندوبين (حتى لا تقفل طلبًا صحيحًا). الرسالة نفسها على هاتفين للفريق لقطة واحدة.
- **التعلّم** لكل بنك بعد 8 لقطات سليمة على الأقل: طول الرقم، التاريخ داخله، كلمات اللقطة، حجم خط المبلغ. وصور قليلة سليمة ومزوّرة تبقى على الهاتف وحده (`lib/waShotSamples.ts`) تُعرض على Claude بجانب المشكوك فيها. 40 صورة لـ Claude في اليوم كحد أقصى.
- أول تشغيل يقرأ آخر 7 أيام بصمت. المنطق `lib/waReceipts.ts`، الدورة `lib/waReceiptsRun.ts`، الأصلي `WhatsAppShots.java` (إذن «الصور»، قراءة فقط).

## ☁️ نسخة Drive لا تظهر في حسابه (Dec 29 2026)

- **سؤاله:** «هو قال ان نسخة رفعت ولكن لا تظهر هنا». مجلد STARNET في حسابه المكتوب في الإعدادات توقف عند 1 أكتوبر 22:26 UTC، وهي دقيقة صدور «بريد الرموز يطلب حساب المحل».
- **السبب (من الكود والتواريخ، لم يُؤكَّد من Drive المحل):** رفع Drive لم يكن يسمّي الحساب، فيعطيه Google آخر حساب استعمله التطبيق.
- **القاعدة:** كل طلب رمز من Google يسمّي حسابه (`authorizeDrive({account})`)، بلا اسم ← يختار هو من القائمة ولا يُطلب بصمت أبدًا. قبل الرفع يُسأل Drive لمن هو، ولا تُقال «رُفعت» إلا للحساب المربوط (`wrongDriveAccount`). النسخة التي لا يُعرف حسابها لا تُحسب، فتُرفع غيرها (`driveCopyElsewhere`).
- النسخ القديمة في الحساب الآخر لا يحذفها التطبيق.

## 🗂️ تعطّل هاتف المندوب: لا يضيع شيء (Dec 28 2026)

- **سؤاله:** «المندوبين هل إذا تعطلت هواتفهم تضيع حساباتهم، إن كان كذلك فاجعلها تنسخ هواتفهم على Google Drive». **اختياره:** «عندك تلقائيًا» (لا Google Drive ولا كلمة سر ولا ضغطة من المندوب). نسخة Google Drive في إعدادات المندوب باقية كما هي، اختيارية.
- **ما يعود من المسؤول على الهاتف الجديد:** الأجهزة، والحساب (المال عند المسؤول أصلًا)، والجلسات (خلال نصف ساعة تقريبًا)، وأسماء زبائنه على أجهزتهم (`lib/repCustomersBack.ts`، من لقطته للقراءة).
- **ما كان على هاتفه وحده، وصار يُحفظ وحده** (`lib/repOwnCopy.ts`): ملاحظاته على الأجهزة والزبائن، وعود الدفع التي كتبها، زبائنه (وبلا جهاز أيضًا)، وفئاتهم. وثيقة واحدة مشفّرة `r/<المندوب>/own` على Cloudflare المسؤول، تُكتب كلما تغيّر شيء.
- **القاعدة:** لا مال ولا أجهزة في هذه النسخة، ولا تدخل بيانات المسؤول ولا تُعرض له؛ سطر واحد في «🔄 مزامنة» يقول إنها محفوظة. الهاتف الجديد يقرأ المحفوظ **قبل** أن يكتب فوقه؛ يضاف الناقص فقط، والأحدث يبقى، وما حذفه المندوب لا يعود.
- **«إلغاء الربط» يمسح كل ما بينهما على الخادم**، فهاتف المسؤول يضع النسخة جانبًا قبله (`t/repOwn`، بمفتاح الفريق) ويعيدها عند الربط التالي (`lib/repOwnKeep.ts`). فشل ذلك لا يمنع إيقاف هاتف ضائع.

## 🔎 لا قائمة طويلة بلا بحث (Dec 28 2026)

- أرسل صورة قائمة «اختر الزبون» في «تحويل العملية» (مئات الأسماء بلا بحث): «كيف يبحث شخص هنا».
- **القاعدة:** كل اختيار لزبون أو جهاز يكون بـ `components/SearchSelect.tsx` (بحث بالاسم أو رقم الهاتف، والرقم بجانب الاسم)، لا بقائمة الهاتف `<select>`. هذه تبقى للقوائم القصيرة فقط (عملة، طريقة دفع، مندوب).
- وُضع في: تحويل العملية، زبون/مورد الفاتورة، الوعود، جهاز طلب المندوب، تخصيص الدفعة، جهاز بيانات التوثيق، وتصفية الزبون على اللابتوب.

## ⏰ تذكير على الزبون أو الجهاز (Dec 28 2026)

- **طلبه:** «اريد يكون هناك تذكير اضيفه عل الزبون او الجهاز، احدد تاريخ الذي يظهر فيه تذكير والملاحظه. وان تكون مكان تذكيرات الفوق، يظهر كاشعار علي الهاتف ايضا».
- **اختياراته:** يظهر **أعلى الرئيسية فقط** (لا في كل الصفحات)، **يختار الساعة كل مرة** (لا ساعة افتراضية)، **لكل هواتف المسؤولين** ومن يضغط «✓ تم» يختفي عند الجميع. المندوب لا يراه ولا زر له عنده.
- **كيف:** سجل واحد لكل تذكير في `starnet_reminders_v1` (`lib/myReminders.ts`): النوع (زبون / جهاز)، الوقت، الملاحظة، من كتبه، ومن أنهاه. يظهر من **بداية يومه** حتى «✓ تم» أو «⏭ غدًا»، وسطر واحد على بطاقته قبل ذلك. كله أيضًا في «التذكيرات ← ⏰ تذكيراتي».
- **من أين:** بطاقة الزبون ← «⏰ تذكير»؛ الجهاز بضغطة مطوّلة أو ⋯ ← «⏰ تذكير» (`components/ReminderSheet.tsx`). الشريط `components/HomeReminders.tsx`.
- **الرنين:** منبّه أندرويد نفسه (`DeviceReminderStore.syncShared`)، فيرن والتطبيق مغلق وبعد إعادة التشغيل. كل هاتف يضبط منبّهاته من التذكيرات المفتوحة (`lib/reminderAlarms.ts`)؛ وتذكير كُتب على هاتف آخر يصل والتطبيق مغلق فقط إن كان «الفريق يعمل في الخلفية» شغّالًا، وإلا حين يُفتح التطبيق. ما مضى عليه أكثر من 12 ساعة عند وصوله لا يرن، يظهر فقط. اللابتوب يعرضه ولا يرن.
- تذكير متصفح الجهاز القديم (Oct 30) باقٍ كما هو، على الهاتف الذي كتبه وحده.
- دمج جهازين مكررين ينقل تذكيراتهما إلى الجهاز الباقي.

## 📞 رقم ملصوق من واتساب: المفتاح إلى مكانه وحده (Dec 28 2026)

طلبه: «أضف عندما أضيف رقمًا منسوخًا من الواتساب أن يُضاف تلقائيًا، تذهب مفتاح الدولة إلى مكانها ويبقى الرقم».

- خانة واحدة في كل مكان: `components/PhoneField.tsx` (زبون، جهاز، مندوب، مورد). القاعدة `detectPhone` في `lib/phoneCountryCodes.ts`: رقم فيه «+» أو «00»، أو طويل يبدأ بمفتاح معروف، يختار دولته؛ رقم محلي من 8 أرقام يبقى محليًا.
- دولة غير موجودة في القائمة ← «رقم دولي آخر»: الرقم كاملًا بلا +222 أمامه.
- الأرقام المحفوظة من قبل بمفتاحين (222223…) تُقرأ صحيحة على البطاقة وفي واتساب وعند التعديل (`dropDoubledCode`)، والمحفوظ نفسه يُصحَّح حين يُحفظ الزبون من جديد.

## 🤝 إضافة المندوب على الزبون وحذفه من بطاقته (Dec 27 2026)

طلبه: «أضف إمكانية حذف المندوب من على الزبون وإمكانية إضافة مندوب على الزبون». كان التغيير داخل «البطاقة» فقط، والاسم يبقى ظاهرًا بعد السحب لأن بطاقة الزبون تعرض مندوبيه السابقين أيضًا (قرار 30 أكتوبر).

- اسم المندوب على بطاقة الزبون زر، والزبون بلا مندوب عليه «＋ مندوب»: نافذة `ClientRepSheet` (ونفس اللوحة داخل «البطاقة»). المنطق في `lib/clientRepLink.ts`.
- **الحذف** يعيد أجهزة هذا الزبون من ذلك المندوب إلى المسؤول ويزيل الاسم. إن كان الزبون زبون المندوب يُسأل كل مرة: ما عليه ينتقل إلى الزبون أم يبقى على المندوب. إن كان الاسم من الماضي فقط يزول الاسم وحده.
- **الإضافة** تتبع خيار المندوب: «👥 زبائنه يبقون عندي» ← الزبون يبقى للمسؤول وما عليه له، والمندوب له أجهزته (اختياري) ونسبته؛ غيره ← يصير زبون المندوب مع سؤال الرصيد.
- لا يتغير شيء مسجّل: المندوب ونسبته مثبتان على كل عملية، وصاحب الدين من `repSegments` المؤرخة. `Client.repLinks` اسم فقط، بلا مال: `true` أُضيف بيده، `false` أُزيل بيده (فلا يعود الاسم من الماضي؛ يعود إن أُعطي المندوب جهازًا من جديد).
- «↩️ تراجع» 8 ثوانٍ بعد كل تغيير، يرجع الزبون وأجهزته كما كانوا.

## 💳 قائمة البطاقات في متصفح الجهاز (Dec 27 2026)

طلبه: «كل زر أضغطه تظهر لي خانة البطاقات، لا تجعلها تظهر دائمًا إلا في خانة البطاقة: الاسم أو رقم البطاقة، وطوّرها… آخر بطاقات مستخدمة فوق، والتي لا تُستخدم كثيرًا مطوية، وأضف زر إظهار معلومات البطاقة مع إمكانية نسخ كل جزء منها».

- **السبب:** كانت القائمة تتبع «التركيز» (focus) على أي خانة في النموذج (العنوان، الرمز البريدي، الهوية أيضًا)، والتركيز يعود وحده عند إغلاق أي نافذة أو الرجوع إلى التطبيق أو الضغط على زر.
- **الآن** (`webExtraction/cardFieldTap.ts`): لمسة إصبع حقيقية على خانة رقم البطاقة أو الاسم عليها، وهي **فارغة**. الخانة المملوءة يصححها بيده فلا تظهر. بعد إغلاق القائمة بلا اختيار تسكت 15 ثانية، وبعد نسخ جزء من بطاقة دقيقتين (ليلصقه). زر «💳 تعبئة» يفتحها دائمًا.
- **الترتيب** (`CardPickList.java`): آخر استخدام من هذا الهاتف أولًا، ثم الأكثر أجهزة. فوق: ما استُخدم خلال 30 يومًا (5 كحد أقصى، 3 على الأقل)، والباقي تحت «▾ بطاقات أخرى». 4 بطاقات أو أقل لا تُطوى. المنتهية دائمًا آخرًا ومكتوب عليها «منتهية». وقت الاستخدام على الهاتف نفسه فقط (`CardFillStore` → `used`: المعرّف والوقت، بلا أي رقم).
- **«👁 المعلومات»** (`CardFillSheet.java`): الرقم، الاسم، التاريخ، رمز الأمان، الرمز البريدي، العنوان، الجواز/الضريبي، خانة DNI - لكل جزء «نسخ». المنسوخ يُعلَّم «حسّاس» فلا يعرضه الهاتف في معاينة النسخ، ولا يُظن أبدًا أنه رمز الدفع (`copiedFromCard`).
- الضغط على البطاقة نفسها يضيفها للجهاز وحده كما كان. لا تصل البطاقات إلى المندوب ولا إلى المساعد كما كان.

## 💬 «المتابعات» و«رد عليه» (Dec 31 2026)

- **طلبه:** «أريد إضافة ميزة رد الآلي، يرد على العملاء… يرد على دعم الفني سواء ستارلينك أو أي شيء آخر، يسألني ماذا نريد ويتم الرد عليه، ويحفظ بيانات الجهاز الذي كنا نرد عنه، ويذكرني أين توقفنا وماذا يقترح، وتذكير الأجهزة أيضًا تكون فيه».
- **اختياراته:** الزبائن والدعم معًا. «البسيط وحده والمهم بعد موافقتي». الدعم في متصفح الجهاز داخل STAR NET وفي Chrome أيضًا. موعد التذكير يختاره كل مرة (اليوم ثم الساعة).
- **لا يقرر وحده أبدًا:** دفع، إلغاء اشتراك، سعر أو خصم، كلمة سر أو بطاقة.
- **من يقرر «بسيط» أو «مهم»:** الهاتف نفسه (`ReplyRules.java`) لا كلام النموذج، ويميل إلى السؤال: مال، إلغاء، موافقة أو وعد، سر، رقم من 3 خانات، رابط، رد طويل، بلا ترجمة، أو جواب عن سؤال فيه مال أو إلغاء → ينتظر «✅ أرسله». البسيط يظهر 3.5 ثانية قبل ذهابه مع «⏹ أوقفه». الإذن لضغطة إرسال واحدة، وما دام النص في الخانة هو نفسه.
- **الملف** (`lib/followUps.ts`، المفتاح `starnet_followups_v1`، للفريق وفي النسخة، ممنوع على المندوب): المشكلة، نريد، التذكرة، آخر ما قالوا/قلنا، الخطوة التالية، الدور على من. كلمات السر والرموز والبطاقات تُحجب قبل الحفظ (`safeWords`). تذكيره تذكير عادي يحمل `followId`، واحد لكل ملف، وينتهي بانتهاء الملف.
- صفحات STAR NET نفسها لا تُقرأ من «كلاص» العائم إلا متصفح جهاز.
- **الرد الآلي الدائم على كل زبائن واتساب** (والهاتف في الجيب) هو «🎓 تدريب الوكيل» الموجود، وهو متوقف حتى يشغّله. صفحة المتابعات تعرض حالته فقط.

## 🔧 الضغط المطوّل كان يغلق التطبيق (Dec 31 2026)

- **السبب:** قاعدة لقراءة الساعة (`[:.]` وبعدها `:]`) يرفضها محرك أندرويد (ICU) ويقبلها محرك الحاسوب، فيسقط التطبيق ومعه الأزرار. أُصلحت، وكل قراءة لشاشة محمية: الخطأ رسالة لا إغلاق. الحارس: `androidRegex.test.ts`.
- وأُغلق سبب ثانٍ محتمل: إيقاف خدمة الخلفية قبل أن تعرض إشعارها يغلق التطبيق كله (`LinkBackgroundService.restAfterKlas`).

## 🔶 لا ينقص بينانس إلا بموافقته (Dec 31 2026)

- **طلبه:** «أضف زر أن لا يخصم شيئًا من بينانس إلا بإذن مني، موافق، أو تغيير الرصيد، يمكن أن نغيّر العملية». السبب: دفع لجهاز من البطاقة، وسُجّل معه شحن للبطاقة من بينانس لم يقصده.
- **القاعدة:** كل عملية تُخرج مالًا من حساب بينانس (`isBinanceAccount`) تسأله قبل أن تُكتب: كم يخرج وكم يبقى (`lib/binanceGuard.ts`). الرفض لا يكتب شيئًا ويتركه في النموذج. والتعديل يسأل فقط إن أخذ أكثر من قبل.
- تشمل: شحن البطاقة، النقل، شراء عملة، الحوالات، المصاريف (شخصية وعمل)، الدفع لزبون أو مورد أو مندوب، إشعارات البنك، والأيقونات و«كلاص» (`MoneyPanel.ask`؛ و`saveQuickOp` يرفض أي خصم من بينانس بلا `ok`). **أي كاتب جديد لمال يخرج من حساب ينادي `askBinance`.**
- المصروف الشهري من بينانس لا يُسجَّل وحده: يُسأل عنه، وإن رفض يُسأل غدًا (`starnet.binanceLater`).
- تصحيح الرصيد لا يُسأل عنه: هو كلامه نفسه.
- **«✏️ غيّر»** على حركات كشف الحساب: شحن البطاقة، المصروف الشخصي، النقل، شراء العملة. البقية من مكانها.

## 🔶 السحب من بينانس يُكتشف وحده (Dec 31 2026)

- **طلبه (بصورة «جاري معالجة السحب»):** «هذا تنبيه سحب من بينانس، يسجَّل السحب من بينانس تلقائيًا». **اختياراه:** «يظهر وحده وأضغط موافق»؛ «غالبًا KAST ويمكن تغييره».
- الهاتف يرى صفحة «جاري معالجة السحب» في تطبيق بينانس نفسه (`BinanceWatch.java`، خدمة الرؤية)، أو إشعار بينانس أن السحب نجح، فيسأله: المبلغ، يصل KAST ناقص 0.01، والرصيد قبل وبعد. «موافق» تسجّل شحن البطاقة. «ذهبت إلى مكان آخر» تفتح النموذج والمبلغ مكتوب، ولا يُسأل مرة ثانية ما دام المبلغ ليس أكثر. «لا تسجّلها» لا تكتب شيئًا.
- السحب الواحد يُسأل عنه مرة واحدة (الصفحة ثم إشعارها). ضغطة مطوّلة على «كلاص» فوق الصفحة تعيد السؤال. ينتظر جوابه 24 ساعة. وإن كان في الدفاتر خروج بنفس المبلغ قريبًا يُقال له.
- **على هاتفه الرئيسي فقط** (الذي فيه أيقونات الرصيد)، ولا تُقرأ صفحات بينانس في غيره. صفحة سحب قديم أو قائمة أو نموذج السحب: لا شيء. لا يُحفظ مما قُرئ إلا المبلغ والوقت.
- السجل يحمل رقمًا يبدأ بـ`binance-`؛ وإشعار KAST بنفس المبلغ خلال 24 ساعة يُعدّ مسجَّلًا وحده (`settleSeenTopUps`) فلا يُسأل عنه مرتين.
- نص إشعار بينانس الحقيقي عند السحب غير معروف (كُتب بالتخمين الواسع): إن أرسل صورته يُضبط.

## 🏦 فحص كشف البنك (Dec 31 2026)

- **طلبه (بصور كشوف بنكيلي وسداد وأورانج موني):** «أذهب إليهم وأضغط ضغطة مطولة، فيفحص الحساب إن كانت هناك عملية ناقصة، وإن كان نقص صغير فدائمًا يكون من ضريبة العمليات، وأن تُضاف، أو ينبه على العمليات التي لم تُضف اليوم».
- **اختياراته:** «أنا أختار وأضغط» (لا يُسجَّل شيء وحده)؛ الرسوم «في سطر واحد، وبضغطة موافق مصروفًا على حساب البنك»؛ «مكان اسمه الرسوم مع الحسابات، فقط لأعرف الرسوم لا شيء آخر»؛ التذكير «كل ليلة الساعة 9» بأسماء البنوك التي لم تُفحص فقط؛ الكشف الطويل «ينزل في الصفحة وحده».
- **القراءة** (`StatementEyes.java`، `StatementRead.java`): يمرّر الصفحة ولا يضغط شيئًا في البنك إلا اسم الصفحة الرئيسية واسم الكشف في سداد وأورانج (آخر الملف)، حتى عمليات أمس أو آخر فحص (5 أيام كحد أقصى). ما قُرئ يُحفظ على هذا الهاتف وحده (30 يومًا) ليُعرف ما اختفى بعده: القسم «العملية التي اختفت من البنك». ما لم يُفهم يُترك ولا يُخمَّن.
- **المقارنة** (`StatementCheck.java`): برقم العملية، ثم بالمبلغ والاتجاه والوقت، ثم المجزّأ والمجموع. دفاتره تصل الهاتف مع أرقام الأيقونات (`lib/bankBooks.ts`، آخر 6 أيام). ما قبل آخر «تصحيح رصيد» لا يُطلب تسجيله لأنه داخل فيه.
- **Jan 1 2027 «كلاص لا يفحص سجل بنكيلي، وسداد جيد يفحصه»:** تطبيق بنكيلي اسمه الداخلي `mr.bpm.…` بلا كلمة bankily، فلم يُعرف أنه البنك ولم تُقرأ صورته، وعومل الكشف كإيصال. الآن يُعرف من اسمه الداخلي أو اسمه تحت الأيقونة (`BankNotice.bankInFront`)، ويُقرأ أيضًا حين يكتب «Cr» والمبلغ كلامين منفصلين. أورانج وسداد: أكد أن فحصهما جيد.
- سداد وأورانج لا يعرضان رقم عملية: يُصنع لها رقم يبدأ بـ`ST` من الوقت والمبلغ، ولا يُعرض له كرقم إيصال. الرصيد يُقارن في بنكيلي وحده (هو الذي يكتبه في الكشف).
- **الفرق الصغير** (أقل من 1,000 أوقية في البنك، ولا عملية ناقصة ولا زائدة) يُضاف إلى سطر الرسوم بعد «موافق»، مكتوبًا أنه «من رسوم أيام سابقة».
- الرسوم مصروف من الفئة `bank-fees` («رسوم البنك» تحت «الرسوم والإشتراكات») ومعه أرقام الرسوم (`feeRefs`)، فلا تُحسب الرسوم نفسها مرتين. «🧾 الرسوم» في «حسابي» مجموع هذه المصروفات، ولا يدخل في أي مجموع.
- **على الهاتف الرئيسي فقط** (الذي فيه أيقونات الرصيد). صورة كشف في واتساب أو المعرض ليست حسابه: تبقى فحص إيصالات كما كانت.

## 🔑 رموز KAST وRedotPay فوق الشاشة (Dec 31 2026)

- **طلبه:** «أريد كلاص إن جاء رمز من بطاقة كاست أو بطاقة ريدوت بي أن يأخذه ويعرضه لي على شكل إشعار وفيه زر نسخ ويختفي بعد 10 ثوانٍ، اربطه بكل بريد أريده».
- **اختياراته:** كل رموزهما (الدفع، الدخول، فك التجميد…)؛ البريد Gmail؛ بعد الاختفاء «أجده 5 دقائق في كلاص»؛ على هاتفه وهواتف المسؤولين، **لا المندوبين**.
- **طلبه الثاني في اليوم نفسه:** «كلاص لا يجلب رموز no-reply… أريده أن يلصق الرموز تلقائيًا بدون تدخل مني، فقط عندما أكون في المكان»؛ «أربطهم بالبريد من هذا الهاتف ويكون كل المسؤولين يمكنهم رؤية آخر رمز»؛ «خط صغير وشفاف جدا جدا».
  - **no-reply** هو `apata.io`، عنوانه «One Time Passcode». كان يضيع حين يصل مع رمز KAST في الدورة نفسها، وصفحته («Purchase authenticator… Enter the OTP») لم تكن تُعرف. الآن أحدث رمز من **كل نوع** (دفع / KAST / RedotPay).
  - **الكتابة وحدها:** رمز الدفع في صفحة الدفع داخل متصفح الجهاز فقط (ويُضغط Submit كما كان). رمز KAST في KAST ورمز RedotPay في RedotPay (`CodePaste.java`)، وفقط في صفحة تقول إن رمزًا أُرسل، ولا يُضغط بعده شيء. رمز KAST لا يُكتب أبدًا في صفحة دفع، ولو نسخه.
  - **المسؤولون:** البريد في هاتف واحد. آخر رمز يذهب مختومًا إلى `t/cardCodes` (`CardCodeCloud.java`) ويُمحى بعد 5 دقائق. الهواتف الأخرى تسأل عنه فقط حين يُطلب (ضغطة «كلاص»، صفحة دفع، صفحة رمز في تطبيق البطاقة)، فلا يأتيها وحده. مفتاح «👥 كل المسؤولين يرون آخر رمز» في الإعدادات، مفتوح ما لم يغلقه. الهاتف المربوط يقرأ والشاشة مطفأة أيضًا.
  - **Rizon بطاقة ثالثة** (طلبه بعدها: «هناك أيضًا رموز تأتي من Rizon» على أحد بريديه): تطبيقها `com.rizon.app`. عنوان مرسلها لم يُعرف، فيكفي أن يكون الاسم Rizon في المرسل أو العنوان (لا Verizon ولا Horizon). وRedotPay وRizon صارا في `PhoneEyes.isBank` مثل KAST (لا صورة، والرموز مخفية عن Claude).
  - **الشكل:** سطر صغير شبه شفاف لكل رمز، والضغط عليه ينسخه.
  - **📋 يُنسخ وحده (طلبه الثالث: «لا يلصقه ولا أجده إلا بنقر على كلاص، وعندما أضغط تتوقف الوصفة. اجعله يضيفه إلى آخر نسخ… أو يبقى مظهره فوق ثوانٍ وعندما ألمسه ينسخه»):** عمل الاثنان. أحدث رمز يصير آخر ما نسخه (معلّم سريًا فلا يعرضه Android)، والسطر أوضح قليلًا ويبقى 30 ثانية لا 10، وعليه «✓ نُسخ». رمز هاتف مسؤول آخر يُنسخ وحده فقط إن كانت صفحة تنتظره. وأثناء تعليم وصفة: ضغطة «كلاص» والرمز حديث تعرضه وتنسخه والتعليم مستمر؛ الضغطة الثانية تنهيه. والوصفة التي **تعمل** تتوقف من أول ضغطة كما كانت.
- **الربط:** الإعدادات ← عام ← «🔑 رموز KAST وRedotPay» (`CardCodesSection`، `/settings#card-codes`): أي عدد من حسابات Gmail المضافة في الهاتف، قراءة فقط. منفصل عن «بريد رمز البطاقة» (يكتب رمز Starlink وحده) و«بريد الرموز».
- **القراءة** (`CardCodeWatch.java`): و«كلاص» يعمل، كل 20 ثانية (30 والشاشة مطفأة)، وفورًا مع إشعار البريد، وكل 4 ثوانٍ وتطبيق البطاقة مفتوح. لا تُفتح إلا رسائل البطاقتين ورسالة «confirm your payment» من no-reply؛ غيرها يُقرأ مرسلها وعنوانها وأول كلماتها فقط. وإن كان الرمز في الإشعار نفسه (تطبيق البطاقة، البريد، رسالة، واتساب باسم RedotPay) يُؤخذ منه.
- **الرمز** (`CardCode.java`): عنوان المرسل هو الذي يحدد البطاقة لا الاسم: RedotPay = `redotpay.com` (من مركز مساعدتهم)، KAST = نطاق فيه kast. رقم بلا كلمة «رمز/code» قريبة ليس رمزًا.
- **5 دقائق فقط:** في الذاكرة، ومختومًا على Cloudflare للمسؤولين. لا سجل «🔑 الأكواد» (إلا رمز دفع كُتب في صفحة، كما كان)، ولا بوت الأكواد. ويختفي من الشاشة وقت التقاط صورة لـClaude (رموز الدخول مخفية عنه دائمًا).

## 📝 الوصفات: «علمته درسًا ولكن لم يستطع تقليده» (Jan 1 2027)

- **السبب:** التنفيذ لم يكن يفتح التطبيق أصلًا (ينتظره 7 ثوانٍ ثم يتوقف)، ويضغط المكان نفسه إن لم يجد الكلمة ولو كانت الصفحة لم تظهر بعد، وطلب الموافقة كان يوقف الوصفة بعد 7 ثوانٍ، ولا يقول أين توقف.
- **الآن** (`RecipeEyes.java` للبحث، `AssistantAccessibilityService.java` للتنفيذ): التعليم والتنفيذ يبدآن من أول صفحة في التطبيق؛ ينتظر حتى تثبت الصفحة؛ يبحث بالاسم كاملًا ثم بلا أرقام (الرصيد يتغير) ثم باسم التطبيق للزر؛ ينزل في الصفحة إن لم يجده؛ الزر الذي له اسم لا يُضغط بمكانه وحده أبدًا.
- **الموافقة** على كلمات المال تظهر فوق التطبيق نفسه («نعم / لا»)، فلا يخرج من الصفحة.
- **الرمز السري** لا يُحفظ في الوصفة: كل أرقامه تصير خطوة واحدة «تكتب رمزك بيدك»، وينتظره 3 دقائق. الوصفات القديمة تُنظف منه عند فتحها. (كتابته وحده جزء من «هاتف البطاقة»، لم يُبنَ بعد.)
- **أثناء التعليم** يعدّ زر «كلاص» الضغطات (⏹ 3). تطبيق لا يخبر Android بضغطاته لا يزيد العدد: عندها نحتاج طريقة تسجيل أخرى.
- **عند التوقف** ورقة فوق التطبيق: أي خطوة، ماذا لم يجد، والأزرار التي رآها (بلا أرقام) ليصوّرها ويرسلها.

## 🖼️ كشف الزبون بعد كل عملية، والزبون بلا جهاز (Jan 1 2027)

- **طلبه (بصورتين):** زبون أضافه الآن لا يظهر في «دفعة زبون» («لا أحد بهذا الاسم»)، و«أريد ميزة توليد صورة الكشف بعد العملية تلقائيًا، إن ضغطت عليه يُرسَل له كشف حسابه بصورة».
- **السبب:** ليست المزامنة: قائمة الهاتف كانت أجهزة فقط، والزبون بلا جهاز. الآن تدخلها أيضًا الزبائن بلا جهاز مستعمل (`indexClients`، الرقم `client:<id>`)، إلا زبائن مندوب أخفى زبائنه. الدفعة أو الدين عليهم «رصيد» على حساب الزبون نفسه. «كلاص» لا يعرضهم كأجهزة.
- **🖼️ بعد كل دفعة أو دين على زبون** يظهر «أرسل له كشف حسابه»: شريط داخل التطبيق (`StatementOfferBar`، 15 ثانية)، أو فوق التطبيقات إن سُجّلت من الأيقونات أو «كلاص» (`StatementOffer.java`، 25 ثانية). الصورة هي نفسها «🖼️ صورة الكشف» في بطاقته (`clientStatement.ts`).
- **لا يُرسل شيء وحده:** الضغطة تفتح محادثته في واتساب ومعها الصورة، وهو يضغط إرسال. زبون المندوب: زران (للمندوب / للزبون نفسه) كقاعدته. بلا رقم: يختار المحادثة. ليس في تطبيق المندوب.
- إن لم تجهز الصورة خلال 12 ثانية يُفتح STAR NET على الشريط نفسه (`/clients?kashf=<id>`).

## ⛔ العملية التي اختفت من البنك (Jan 1 2027)

- **طلبه:** «في أورانج موني استرداد: الزبون يرسل لك أموالًا ويستعيدها، فتختفي العملية بلا أي رسالة… أن يتأكد أن كل العمليات التي راجعها في المرة السابقة هناك، وإن لم تكن فلينبهني تنبيهًا ثابتًا، وينبهني على الرقم ورقم العملية وأي شيء».
- **كل فحص كشف** (الضغط المطوّل على «كلاص») يتذكر ما رآه (`StatementPast.java`) ويقارنه بما قبله. يعمل إذًا **من الفحص الثاني** بعد التحديث. إن نقص شيء يعود وينظر مرة ثانية في الصفحة قبل أن يقول «اختفت».
- **التنبيه ثابت:** أحمر أول النافذة، وإشعار يعود إن مُسح، حتى يضغط «راجعتها». فيه المبلغ والرقم والوقت ورقم العملية، وما سُجّل بها عنده («مسجّلة عندك…»). لا يُحذف ولا يُعدَّل أي سجل وحده: هو يرجع للعملية.
- إن بدت الصفحة مفلترة أو لحساب آخر لا يجزم: يسأله أولًا. وعملية عادت إلى الكشف يزول تنبيهها وحدها.
- **الإيصال الذي فُحص** (صورة أرسلها الزبون) ولا يوجد في الكشف يُقال أيضًا: «إيصال فحصته ولا أجده في هذا الكشف»، ويُتجاهل بضغطة. لذلك يقرأ الفحص من اليوم الذي قبل آخر فحص.
- المحفوظ: البنك، المبلغ، الرقم، الوقت، رقم العملية. 30 يومًا، على الهاتف الرئيسي وحده، لا في النسخة ولا في رابط الفريق.
- **أرشيف صور الإيصالات حسب اليوم** (طلبه في الرسالة التالية، مع Google Drive، «المهم لا يبطئ التطبيق»): بُني. **أجوبته (Jan 1 2027):** الهاتف + Google Drive (صورة صغيرة في الهاتف ونسخة في مجلد الشهر ثم اليوم، في الخلفية)؛ كل المسؤولين يرون الكل مع اسم من فحصها، والمندوبون أبدًا؛ تبقى في الهاتف شهرًا واحدًا، والأقدم يُفتح من Google Drive في صفحة الأرشيف نفسها. يغيّر القاعدة القديمة «صورة الإيصال لا تُحفظ».
  - **كيف بُني:** `/transfers` ← «🗂️ أرشيف الإيصالات بالصور» (`ReceiptArchive.tsx`, `receiptArchive.ts`, `receiptPics.ts`) يعرض فحوص `starnet_receipt_checks_v1` شهرًا ثم يومًا. الصور في الهاتف (`ReceiptShelf.java`): ملف JPEG صغير باسم رقم العملية، خارج localStorage والنسخة الاحتياطية، وكله في خيط خاص.
  - المسؤولون: وثيقة مختومة بمفتاح الفريق في `t/receiptPics` على Cloudflare، تبقى أسبوعًا (هاتف بقي مغلقًا أكثر من أسبوع لا يأخذ ما فاته إلا من Drive). Google Drive: `STARNET/إيصالات/2027-01/2027-01-31/`، من كل هاتف مربوط، ولا تُرفع الصورة مرتين إلى الحساب نفسه.
  - بعد شهر تُمحى من الهاتف **فقط إن كانت في Drive**؛ هاتف غير مربوط يبقيها 90 يومًا. «وضع الإنترنت الضعيف» يؤجل Drive.
  - لا تُحفظ صورة صفحة بنكه هو (بنكيلي/سداد/أورانج في الواجهة): فيها رصيده. القائمة نفسها تبقى 180 يومًا، والصور في Drive بعدها.
  - حذف الفحص يحذف صورته من هاتفه ومن الخادم؛ نسخة Drive تبقى.

## 🧑‍💼 دفعات المندوبين من «كلاص» والأيقونات (Jan 1 2027)

- **طلبه:** «أضف أيضًا إضافة دفعات للمندوبين في كلاص، يمكن أن تكون دفعة لمندوب أيضًا».
- **«استلمت من مندوب»** هو «استلمت منه» نفسه في بطاقته (`recordRepMoneyHandover`): يسدّد أولًا ما عليه لأجهزة زبائنه، والباقي على حسابه. المال يدخل البنك الذي فُتحت نافذته، أو الكاش.
- **«دفعت لمندوب»** يسأله كل مرة بلا اختيار مسبق: «يزيد ما عليه» (`manualDebit`، كالسلفة) أو «من ربحه» (`commissionPayout`). من الكاش يخرج سطر «سلفة مندوب» ويُحذف مع عمليته (`fromCash`). من بينانس يُسأل أولًا.
- رقم الإيصال يُحفظ على السجل (`receiptRef`) فلا يُسجَّل الإيصال مرتين، والعملية تحمل رقمها فلا تُكتب مرتين. ما قُسم على عدة أجهزة يُقارن مع كشف البنك كمبلغ واحد (`handoverId`).
- لا تُرسل رسالة للمندوب من هنا.

## 👤 «كلاص» يعرف الزبون من محادثته، ونوافذ أصغر (Jan 1 2027)

- **طلبه:** «صغّر أيقونات فحص كلاص للإيصال والكتابات واجعلها شفافة… إن رأى رقم الزبون أو اسمه أو أحد إيميلاته يحاول أن يجلبه تلقائيًا… أظهر أولًا الزبون ثم تحته أجهزته في زر يُطوى، والأحدث أو الذي له أو عليه فوق».
- **كل نوافذ «كلاص» والمال فوق التطبيقات** أصغر وشفافة (`SMALL` و`CARD` في `KlasPanel.java` و`MoneyPanel.java`).
- **من هو؟** (`WhoIsIt.java`) بالترتيب: من سجّل له من هذه المحادثة من قبل، رقم المحادثة، الرقم المطبوع في الإيصال، اسم المحادثة، إيميل أو KIT داخلها، رقم داخلها. رقمه هو لا يُحسب أبدًا. يُختار جاهزًا فقط إن كان الدليل قويًا وواحدًا؛ وإلا يُعرض أولًا ويختار هو. **لا يُسجَّل شيء وحده.**
- صورة الإيصال تغطي المحادثة، لذلك يتذكر «كلاص» آخر محادثة واتساب 10 دقائق في الذاكرة فقط (`ChatEyes.java`)، لا تُكتب ولا تُرسل. المحفوظ على الهاتف: اسم المحادثة ← رقم الزبون في STAR NET، بعد أن يسجّل هو. محادثة سُجّل منها لزبونين مختلفين لا تدل على أحد.
- **ضغطة قصيرة داخل محادثة زبون** تُظهر بطاقته مع «دفعة منه» و«دين عليه»، حيث تُسجَّل الأموال فقط (الهاتف الرئيسي).
- **البحث عن الزبون:** الزبون أولًا بما عليه كله، وزر «📡 العدد» يفتح أجهزته. من له جهاز واحد: دفعته على ذلك الجهاز. من له عدة أجهزة واختير هو: على حسابه كله، وتقول النافذة ذلك. الدين دائمًا على الزبون.

## ⚖️ لماذا رصيد البنك ليس نفس رصيد STAR NET (Jan 1 2027)

- **طلبه:** «عندما يكون في خانة بنكيلي أو أورانج موني وأضغط عليه ضغطة مطولة… ينظر إلى الرصيد الفوق ويقول لماذا الذي مسجل عندي ليس نفس هذا… أن يبحث عن عمليات أو يسألني عن عمليات، أو أضغط عليه ليكون نفس الذي في البنك حالا ليبدأ من جديد». ثم بصورة: «يقول لا عمليات، ولكن الذي في بنكيلي والذي في STAR NET ليس نفس الشيء».
- **لا يقال «لا عملية ناقصة» والرصيدان مختلفان.** يقول «⚖️ الرصيدان مختلفان» والسبب، ويقسم الفرق: لم تُسجَّل، رسوم، مسجّلة وليست في البنك، محسوبة مرتين بعد تصحيح، اختفت من البنك، أقدم من الصفحة. المجموع يساوي الفرق دائمًا (`StatementCheck.weigh`).
- كل عملية مشكوك فيها بطاقة تُفتح على سجلها ليصحّحه، ومعها سؤال («هل وصل هذا المال إلى هذا الحساب فعلًا؟») أو دليل: نفس المبلغ في بنك آخر له.
- **«اجعله مثل البنك الآن»** بعد «موافق» فقط: سطر واحد «مثل البنك (كلاص)» في كشف الحساب، يُحذف من هناك. لا يمسّ ما سُجّل على الزبائن. ممنوع للكاش وبينانس. ما في البنك قبل لحظة القراءة يُعدّ محسوبًا.
- أورانج وسداد لا يظهر رصيدهما في صفحة العمليات: يرجع «كلاص» إلى الصفحة الرئيسية ويأخذه (انظر آخر الملف)، وإن لم يجده يكتبه بيده («اكتب رصيد البنك وأقارنه»).

## 🧾 إيصال مفحوص ليس إيصالًا مسجّلًا (Jan 1 2027)

- **طلبه:** «الإيصال حتى لو كان مفحوصًا من قبل ولكنه غير مسجّل يجب أن يكون هناك خيار لتسجيله، ويوجد تنبيه أنه مفحوص. ولكن إذا كان مسجّلًا فهذا يمنع لأنه مسجّل من قبل».
- **يمنع:** مال سُجّل برقمه، أو طلب مندوب وافق عليه (أو لم يعد الطلب محفوظًا)، أو طلب من رابط الزبائن قُبل. **ينبّه فقط:** فحص سابق، وطلب مندوب ما زال ينتظر (ويقول: لا توافق عليه بعدها حتى لا يُحسب مرتين، ولا يُختار وحده). طلب رفضه لا يُذكر.
- المسجّل يقول أين سُجّل، ومعه «✏️ افتح هذا التسجيل». المسجّل دخلًا يقول إنه «دخل فقط، ولم ينقص به دين زبون». حذف السجل يحرّر الرقم.

## 🏛️ الضرائب والرسوم في إيصال مصرفي ليست له (Jan 1 2027)

- **طلبه (بصورة):** «ما زال لا يميّز المبلغ في مصرفي… رقم هاتفي، وتلك الضرائب الأخرى تابعة للشخص ولست أنا». القارئ لم يلتقط سطر المبلغ فعُرضت الرسوم دفعةً.
- **القاعدة:** ما وصله هو السطر الذي مع رقمه فقط. الضريبة الأولى واحد من ألف من المبلغ. إن فات المبلغ يُحسب من المجموع ناقص الضرائب والرسوم ويقال ذلك؛ وإن لم يثبت يقال «المبلغ غير مقروء». لا تُعرض رسوم كمبلغ أبدًا (`MasrviRead.settle` و`masrviPage.ts` معًا).

## 📇 رقم SL-KIT لكل زبون، ونفس الاسم في جهات الاتصال (Jan 1 2027)

- **طلبه:** «أحتاج أن أربط كل الزبائن بجهات الاتصال… لكل جهة رقم يبدأ من 01 02 03… كل زبون مربوط بجهة اتصاله في واتساب بنفس الاسم ونفس الرقم، ليتعرف كلاص سريعًا على الزبون».
- **الاسم:** «SL-KIT 57 محمد»، الرقم أولًا، في STAR NET وفي الهاتف. كل الزبائن يأخذون رقمًا: الأقدم إضافةً أصغر، ومن جهته تحمل رقمًا من قبل يبقى عليه. **الرقم لا يتغيّر ولا يُعطى لغيره أبدًا، حتى بعد حذف الزبون** (`starnet_client_numbers_v1`، `clientNumbers.ts`). من لا هاتف له: الرقم في بطاقته فقط.
- **التطبيق يغيّر الجهات بعد مراجعته:** قائمة «كان ← صار» وموافقة واحدة، والأسماء القديمة محفوظة وتُرجع بزر. لا تُحذف جهة أبدًا. الهاتف الرئيسي فقط، ولا تخرج الأسماء منه (`contactPlan.ts`، `contactSync.ts`، `PhoneContacts.java`).
- **الاسمان معًا دائمًا** (مفتاح في الصفحة): تغيير الاسم أو الهاتف هنا يغيّر الجهة، والزبون الجديد يُحفظ في الجهات وحده. جهة غيّرها بيده تبقى كما كتبها حتى يتغيّر الزبون هنا.
- **كلاص:** الرقم فوق المحادثة أقوى دليل، حتى على ما سُجّل منها من قبل؛ وبعده هاتف الجهة. محادثة شخص غير معروف: «➕ أضفه زبونًا جديدًا» (الاسم ورقم الهاتف فقط).
- **البحث:** 57 يعطي SL-KIT 57 أولًا في كل اختيار زبون.
- **«غير مربوط»:** بلا رقم هاتف، ورقم واحد عند زبونين (لا تأخذ جهة واحدة اسمين)، وجهات SL-KIT ليست زبائن (رقمها محجوز لها).

## 💰 رصيد سداد وأورانج من صفحتهما الرئيسية (Jan 1 2027)

- **طلبه:** «في سداد وأورانج موني مبلغ البنك فوق ليس مع كشف الحساب، لذلك عندما يكمل قراءة الكشف يرجع إلى الورا ليرى المبلغ الإجمالي في البنك».
- بعد قراءة الكشف: سداد بزر «الرئيسية»، وأورانج برجوع الهاتف مرة واحدة. ثم يقارن وحده. إن أعاد الفحص من الصفحة الرئيسية فتح الكشف أولًا («سجل المعاملات» / «Mes dernières transactions»).
- **هذا وحده يُضغط في البنك:** أسماء هاتين الصفحتين (`HOME` و`LIST` في `StatementEyes.java`)، ولا زر آخر أبدًا. لا يُظهر رصيدًا أخفاه هو: يقول «لم أجد الرصيد» ويستطيع كتابته.

## 🧠 «كلاص ينسى العمليات» في كشف البنك (Jan 1 2027)

- **طلبه (بصورتين):** عمليات سجّلها على أصحابها وقال «كلاص» إنها لم تُسجَّل. «عندما نكمل منه ونقارن بينه وبين تطبيق البنك أن يحفظ كل تلك العمليات السابقة وأن لا يتلخبط عليه فيها».
- **السبب المرجّح:** كل ما أخطأ فيه تحويل بين بنكين («Virement»). رقمه في الكشف «100 - …» وليس رقم الإيصال الذي سُجّل به، والرقمان المختلفان كانا يعنيان عمليتين.
- **القاعدة:** رقمان من نوع واحد مختلفان = عمليتان. رقمان من نوعين لا يقولان شيئًا: يُطابَق بالمبلغ والاتجاه واليوم. التحويل بين بنكين قد يصل بعد إيصاله بثلاثة أيام (`StatementCheck.against`، `wired`).
- **الذاكرة:** ما طابقته مقارنة يُحفظ مع سجله على هذا الهاتف 30 يومًا (`StatementPast.pair`، `VanishedMoney.settled`)، ويبدأ الفحص التالي منه. سجله لا يأخذه غيره ولو خرجت عمليته من الصفحة. حُذف السجل أو تغيّر مبلغه: يُبحث عنها من جديد. لا يُحفظ شيء من صورة، ولا وهو ينتظر دخول ما سُجّل.
- عملية صاحبها مسجّل والبنك لم يزد بها: «➕ أضِف إلى بنكيلي فقط»، لا «دفعة من زبون» حتى لا ينقص دينه مرتين.
- ما سلّمه المندوب إلى حساب بنكي يُكتب «استلمت منه على حسابي»، و«نقدًا» للكاش وحده.

## 🎓 «كلاص» على الشاشة فقط، والتعليم والوصفات منه (Jan 1 2027)

- **طلبه:** «أريد أن يكون كلاص الذي في التطبيق غير موجود أبدًا، تكون موجودة هذه النقطة فقط التي على الشاشة… أضغط على كلاص وتظهر لي تعليمه أو إضافة وصفة، ويبدأ يسجل وينظر إلى الشاشة، ويمكن أن يسألني ماذا تضع هنا، ولماذا… ولو إنشاء حساب جديد: اختصار دائمًا أضغطه وأسجل فيه الاسم والرقم والمندوب والكيت».
- **قراراته:** التعليم في موقع ستارلينك داخل STAR NET؛ يسأل **بعد كل خطوة**؛ الاختصار **في نافذة كلاص**؛ وعند التنفيذ طريقتان: «يفعل كل شيء وحده، يضغط كل شيء وحده»، أو «أكتب فقط وهو يرشدني، يضع لي خطًا في المكان الذي يُضغط». البيانات تُكتب أولًا في نموذج STAR NET ثم ينقله إلى ستارلينك والاسم وKIT مكتوبان.
- **لا «كلاص» داخل التطبيق:** حُذفت المحادثة واللوحة و🎙️. على اللابتوب لا يوجد كلاص. كاتب التذاكر في المتابعات («🎫 اكتب تذكرة لدعم ستارلينك»)، وما تعلّمه وسجّله في الإعدادات ← على شاشة الهاتف.
- **نافذته:** «🎓 علّمني» و«📚 وصفاتي». القائمة: «➕ حساب جديد» أولًا، ثم دروس ستارلينك (تعمل ومتصفح الجهاز أمامه)، ثم وصفات التطبيقات. «🎓 علّمني» فوق متصفح جهاز يسجّل هناك، وفوق تطبيق آخر يعلّم وصفة فيه. ضغطة على الزر تنهي التعليم.
- **«حساب جديد»:** `/?action=new-account[-do|-guide|-teach]` ← نموذج الإنشاء ← «إنشاء» ← البريد ← تفعيل ستارلينك والدرس يبدأ وحده (`lessonHow`). الدرس المحفوظ من حساب جديد يحمل `newAccount`، والأحدث يُستعمل. لا درس بعد: يُعرض التعليم.
- **الخانات:** الدرس يحفظ **أي معلومة** توضع في الخانة (الاسم، KIT، الهاتف، الإيميل، نص ثابت، بيدي)، ولا يحفظ ما كُتب. الواضح منها يُكتب وحده مع «✏️ ليس هذا». الدولة يختارها بيده كل مرة ما لم يقل «نفسها كل مرة».
- **يبقى له دائمًا:** البطاقة والرموز (لا تُحفظ ولا كنص ثابت، ولا أي رقم من 12 خانة فأكثر)، وصفحة تسجيل مايكروسوفت، وفحوص «أنا إنسان». كلمة السر المحفوظة للجهاز فقط تُكتب. الدفع والاشتراك يُسأل عنهما كل مرة.
- خطوة ليست في الصفحة والتي بعدها موجودة: تُتخطّى. لم تُوجد 12 ثانية: إطار وهو يضغط.
- الكود: `lesson.ts`، `lessonScript.ts`، `LessonController.java`، `LessonText.java`، `KlasPanel.java`، `homeActions.ts`.

## ➕ «إنشاء حساب» من محادثة واتساب (Jan 2 2027)

- **طلبه (بصورة):** «أضغط على كلاص في الواتساب ويكون هناك زر اسمه إنشاء حساب، يأخذ الاسم الموجود ورقم الهاتف والإيميل والكيت. الإيميل يُنسخ بدون gmail.com، فقط اسم الإيميل… وإذا لم ير المعلومات الكافية في الشاشة أن يسألني عن الاسم والكيت والمندوب ورقم الهاتف والإيميل إذا كان عنده».
- **أين:** زر في نافذة «كلاص» وفي نافذة الكتابة («قل له ماذا يعمل هنا»)، وكتابة «أنشئ حساب جديد» تفعل الشيء نفسه بلا ذكاء ولا إنترنت. «➕ حساب جديد» في «📚 وصفاتي» يقرأ الشاشة أيضًا.
- **ما يأخذه:** آخر KIT في الشاشة وما معه. KIT آخر فوقه = جهاز غيره، ولا يؤخذ منه شيء. عنوان المحادثة ليس اسم الحساب (قد يكون مندوبًا). رقمه هو لا يؤخذ إلا إن أُرسل وحده، ومع تنبيه. لا KIT مكتوب: يقرأه من الصورة، ومن الصورة KIT وحده.
- **البريد:** ما قبل @ على نطاقه. لا بريد: يُقترح من الاسم كما كان.
- **الناقص:** يُسأل عنه في النموذج نفسه (إطار برتقالي)، لا في نوافذ متتالية. لا يُحفظ جهاز قبل «إنشاء».
- **كيف يُكمل:** أول مرة «🎓 أعلّمه»، وبعد أن يتعلّم «🤖 وحده»، ويبدّل بينها وبين «🧭 يرشدني» فوق النموذج. الدرس واحد: «حساب جديد».
- فوق STAR NET نفسه وتطبيقات البنوك لا يُقرأ شيء. ما قُرئ يبقى في ذاكرة الهاتف 10 دقائق ولا يُكتب في رابط ولا ملف.
- الكود: `NewAccountRead.java`، `seenAccount.ts`، `FloatingAssistantService.account`.

## 🔒 CLASS-001: أساس «كلاص» وأمانه (Jan 2 2027)

- **طلبه:** عاد بالمخطط (`docs/class/CLASS-AI-MASTER-PLAN.md`) وأمر المرحلة الأولى. مرحلة واحدة في كل مرة، على فرع مستقل لا ينشر، ثم تقرير ينتظر المراجعة والأمر التالي.
- **المال بالكلام:** يبقى يسجّل وحده، **إلا** إن وجد مثيلًا (نفس الزبون والمبلغ والعملة حول نفس اليوم) فيسأله. «لا» أو بلا جواب = لا يسجّل. إيصالان برقمين مختلفين = دفعتان بلا سؤال.
- **دفعة السيفا بالكلام** بسعر سيفا للزبائن المقفل. **المصروف بالكلام** سجل «مصروفات» مثل النوافذ. لا يُغيَّر أي سجل قديم.
- **مبدأ إلزامي لكل ما يأتي: «يتعلم مرة، ويعمل محليًا»** بلا استدعاء الذكاء في التكرار.
- **هاتف كلاص** مستقل له وحده، بحسابات عمل محدودة، ولا أوامر له عن بعد.
- كلمات سر الأجهزة: قراره السابق (Dec 30 2026) أن يراها كلاص باقٍ كما هو إلى أن يغيّره. لم تُمسّ في هذه المرحلة.
- **نفس اليوم: «اتركنا من شات جي بي تي».** لا مراجعة ولا أوامر منه بعد الآن: Claude يقترح، وهو يجرّب على هاتفه ويقرر. وطلب نشر CLASS-001 ليجربها.

## 🧠 ذاكرة «كلاص» (Jan 2 2027)

- **طلبه:** «ابدأ بالذاكرة لكي لا ينسى كلاص ما علّمته 2 و4». «2 و4» = المرحلتان بعدها: العقل يعرف كل أدواته ووصفاته، ثم يتعلم مرة ويعيد وحده بلا كلفة. كل واحدة يجرّبها قبل التالية.
- **قراراته:** ما تعلّمه يدخل **النسخة الاحتياطية وهواتف الفريق** (يحل محل «على هذا الهاتف فقط»)، ولا يصل إلى المندوبين. المحادثة تُتذكر **يومًا واحدًا** مع ما سجّله. **ملاحظات لكل زبون وجهاز** يراها ويحذفها.
- ملاحظة الزبون أو الجهاز هي ملاحظة بطاقته نفسها (`clientNotes`، `deviceNotes`) بعلامة `klas`، لا مكان ثانٍ. لا تُرسل مع كل أمر، بل يقرؤها عند البحث عنه.
- الذاكرة الممتلئة (200) لا تحذف القديم وحدها: تقول له. التصحيح يبدّل المعلومة القديمة.
- صور خطوات الدروس تبقى على الهاتف الذي تعلّم، والدرس يعمل بدونها. الدرس لا يُعد محذوفًا إلا إن حُذف فعلًا.
- الكود: `klasMemory.ts`، `klasNotes.ts`، `klasLessons.ts`، `LessonFiles.apply`.
