/**
 * ➕ An operation written on «خط الرصيد»'s small window, over any app (his Dec 30 2026 ask: «إمكانية إضافة عملية منهم على الشاشة، وشراء usd لمحفظة
 * بينانس من بنكيلي وسداد ومقابلها كم استلمت من usdt»). The phone keeps it in a line (MoneyLineService.java) until a page of the app writes it here -
 * as the very record he would type in the app: an expense, an income, a transfer, «شراء عملة», a card top-up, a customer's payment on his device.
 * Reviewable and deletable there.
 *
 * Never twice: the record carries the operation's own id, so an operation handed over again finds itself. A notification he used to fill the
 * amount is marked done in «عمليات البنوك», so it is not asked about again.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { decideSuggestion, ingestBankNotices, loadBankInbox, saveBankInbox, type RawBankNotice } from "./bankNotices";
import { loadCashEntries, postPartyAdjustmentToCash, postRepSettlementToCash, recordCashEntry, removeLinkedCashEntries, saveCashEntries, type CreateCashEntryInput } from "./cashStore";
import { giveNumbers, loadClientNumbers, numbersStarted, parseCode, plainName, saveClientNumbers } from "./clientNumbers";
import { commitClientStore, createClient, getClient, loadClientStore } from "./clientStore";
import { samePhone } from "./contactPlan";
import { internationalPhone } from "./contactsExport";
import { saveClientDevicePayment } from "./clientDevicePaymentSave";
import { getCurrency, loadCurrencyStore } from "./currencyStore";
import { customerSifaRateForForm } from "./customerSifaRate";
import { loadExpenseTree } from "./expenseTreeStore";
import { createExchange, loadExchanges, saveExchanges } from "./exchanges";
import { loadLedgerStore, type LedgerByAccount, type LedgerCurrency, type PaymentMethod } from "./ledgerStore";
import { loadCardDeposits, mergeCardDeposits, saveCardDeposits, setDepositStatus, type CardDeposit } from "./kastCards";
import { accountDisplayUnit, addAccountTransfer, cardFromBinance, isBinanceAccount, loadAccountsBook, matchBank, myMoneyNumbers, saveAccountsBook, toAccountAmount, transferCashEntry, type AccountsBook } from "./moneyAccounts";
import { TAKES, type ActKind } from "./moneyLine";
import { CASH_PLACE } from "./moneyMovements";
import { loadPlaceBalances } from "./placeLedgerData";
import { loadPartyAdjustments, recordPartyAdjustment, savePartyAdjustments } from "./partyBalanceStore";
import { mruQuoteFor } from "./partyNet";
import { normalizeRef } from "./paymentRefs";
import { noticesOf, type ReceiptOp } from "./receiptMoney";
import { receiptMoneyNow } from "./receiptMoneyRun";
import { addIncome, loadIncome, loadIncomeCategories, saveIncome, syncIncomeCash } from "./myMoney";
import { addPersonalExpense, BANK_FEES_ID, loadPersonalExpenses, savePersonalExpenses, syncExpenseCash } from "./personalExpenses";
import type { StatementOf } from "./statementOffer";
import { recordRepMoneyHandover } from "./repClientsSave";
import { loadRepresentativeStore, loadRepSettlements, recordRepSettlement, saveRepSettlements } from "./repStore";
import { clientOfPick } from "./screenIndex";
import { loadCardTopUps, recordCardTopUp, saveCardTopUps } from "./starlinkDebt";

export interface QuickOp {
  id: string;
  /** ms - when he pressed «سجّل». */
  at: number;
  /** «person» = ➕ a new customer from «كلاص». */
  act: ActKind | "person";
  /** `<place>|<currency>` of the icon it was opened from. */
  pick: string;
  /** In the unit he reads (فرانك for أورانج and نيتا). */
  amount?: number;
  /** The kind of an expense or an income; «دفعت لمندوب»: `profit` = out of his profit, else he owes it. */
  cat?: string;
  /** The place the money went to; for «دفعة زبون» the device it is on, or `client:<id>` (a customer with no device); for a rep's money the rep. */
  to?: string;
  note?: string;
  /** USDT: what he paid from each bank, and what came. */
  paid?: { place: string; amount: number }[];
  received?: number;
  /** 🔶 It takes from بينانس, and he pressed «موافق». */
  ok?: boolean;
  /** The notifications he took the amounts from. */
  said?: string[];
  /** 🧾 The checked receipt it is recorded from: its number, its bank, and its printed time. */
  ref?: string;
  bank?: string;
  on?: string;
  /** 🏦 «رسوم البنك» from the statement: the numbers of the fees it pays (empty = a small gap of older days). */
  fees?: string[];
  /** ➕ The new customer, and the name over their conversation («SL-KIT 01» keeps its number). */
  name?: string;
  phone?: string;
  chat?: string;
  /** 🔁 The money came here from `to`. */
  back?: boolean;
  /** ⚖️ «اجعله مثل البنك»: when the bank's page was read (ms). `amount` is the balance on it. */
  seen?: number;
}

/** What a customer's payment was, for the same Telegram message the app sends. */
export interface PaidOp {
  deviceId: string;
  amount: number;
  currency: LedgerCurrency;
  method: PaymentMethod;
  date: string;
  ledger: LedgerByAccount;
}

/** `of`: whose account it was just written on - their statement can be sent (lib/clientStatement.ts). `paidBy`: a payment on a customer with no device. */
export type OpResult = { ok: true; text: string; paid?: PaidOp; paidBy?: { clientId: string; amount: number; currency: string; method: PaymentMethod; date: string }; of?: StatementOf } | { ok: false; text: string };

const round = (v: number) => Math.round(v * 100) / 100;
const good = (v: number | undefined): v is number => typeof v === "number" && Number.isFinite(v) && v > 0 && v < 1e12;

function dayOf(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** One received amount over what was paid from each bank, by its share; the parts always add up to it. */
export function shareReceived(paid: number[], received: number): number[] {
  const total = paid.reduce((s, v) => s + v, 0);
  let left = received;
  return paid.map((v, i) => {
    const part = i === paid.length - 1 ? round(left) : round((received * v) / total);
    left -= part;
    return part;
  });
}

/** The record under the operation's own id. */
const named = <T extends { id: string }>(list: T[], made: T, id: string, more: { receiptRef?: string; feeRefs?: string[] } = {}): T[] => list.map((x) => (x.id === made.id ? { ...x, id, ...more } : x));

function postCash(id: string, entries: CreateCashEntryInput[]): string | null {
  let cash = removeLinkedCashEntries(loadCashEntries(), id);
  for (const e of entries) {
    const posted = recordCashEntry(cash, { ...e, sourceId: id });
    if (!posted.ok) return posted.message;
    cash = posted.entries;
  }
  saveCashEntries(cash);
  return null;
}

/** The rates locked on a rep's record (as on their card). */
function ratesNow(currency: string): Record<string, number> {
  const store = loadCurrencyStore();
  return Object.fromEntries(["MRU", "SIFA", currency].flatMap((c) => (c === "USD" ? [[c, 1]] : store[c]?.rateFromUsd ? [[c, store[c]!.rateFromUsd]] : [])));
}

/** The customers' سيفا rate now, locked on what is written («سعر سيفا للزبائن»). */
export function customersSifaRate(currency: string): number | undefined {
  if (currency !== "SIFA") return undefined;
  const all = loadCurrencyStore();
  return customerSifaRateForForm(mruQuoteFor("SIFA", getCurrency(all, "SIFA")?.rateFromUsd, getCurrency(all, "MRU")?.rateFromUsd)?.mru);
}

/** Its receipt, when it was recorded from one (the amount in the app's own unit). */
export function receiptOf(op: QuickOp): ReceiptOp | undefined {
  if (!op.ref || !good(op.amount)) return undefined;
  return { ref: op.ref, bank: op.bank, on: op.on, amount: op.amount, out: op.act === "out" || op.act === "debt" || op.act === "repout" || op.act === "usdt" || (op.act === "move" && !op.back) };
}

/** The same receipt never becomes money twice: refused when another record holds its number. */
export function usedReceipt(op: QuickOp, names: Map<string, string>): OpResult | null {
  if (!op.ref) return null;
  const used = receiptMoneyNow((id) => names.get(id) ?? "").get(normalizeRef(op.ref));
  return used && used.id !== op.id ? { ok: false, text: `هذا الإيصال ${used.text}` } : null;
}

/** Writes one operation. Safe to call again with the same one. `devices`: needed for «دفعة زبون» only. */
export function saveQuickOp(op: QuickOp, devices: StarlinkAccountSummary[] = []): OpResult {
  if (op.act === "person") return savePerson(op);
  const [place, currency] = op.pick.split("|") as [string, string];
  const book = loadAccountsBook();
  const now = new Date(op.at);
  // a receipt of yesterday is written on its own day; one with no day, or a day still to come, today
  const printed = op.ref && /^\d{4}-\d{2}-\d{2}/.test(op.on ?? "") ? op.on!.slice(0, 10) : "";
  const date = printed && printed <= dayOf(op.at) ? printed : dayOf(op.at);
  const receiptRef = op.ref ? { receiptRef: op.ref } : {};
  const note = op.note?.trim() || undefined;
  const account = book.accounts.find((a) => a.id === place);
  const isCash = place === CASH_PLACE;
  const fail = (text: string): OpResult => ({ ok: false, text });

  if (op.act === "usdt") return saveUsdt(op, book, date, now, note);
  if (op.act === "fix") {
    // only a bank's own account: not الكاش, and بينانس has its own rules
    if (!account || isBinanceAccount(account) || currency !== account.currencyCode) return fail("هذا الحساب لا يُصحَّح من الكشف");
    if (typeof op.amount !== "number" || !Number.isFinite(op.amount) || op.amount < 0 || op.amount > 1e12) return fail("رصيد البنك غير مقروء");
    if (book.adjustments.some((a) => a.id === op.id)) return { ok: true, text: "مسجّلة" };
    const shown = accountDisplayUnit(account);
    const actual = shown ? toAccountAmount(op.amount, shown) : round(op.amount);
    const has = loadPlaceBalances(devices)[account.id]?.[currency] ?? 0;
    saveAccountsBook(matchBank(book, account, actual - has, { id: op.id, date, now, seen: op.seen }));
    return { ok: true, text: `⚖️ ${account.name} مثل البنك` };
  }
  if (!good(op.amount)) return fail("المبلغ غير صحيح");
  if (!op.ok && (op.act === "topup" || (TAKES.includes(op.act) && isBinanceAccount(account)))) return fail("تنقص بينانس ولم توافق عليها. اكتبها من جديد");

  if (op.act === "topup") {
    const binance = book.accounts.find(isBinanceAccount);
    if (!binance) return fail("لا توجد محفظة بينانس في «حسابي»");
    const list = loadCardTopUps();
    if (list.some((t) => t.id === op.id)) return { ok: true, text: "مسجّلة" };
    const made = recordCardTopUp(list, { amountUsd: cardFromBinance(op.amount), paidAmount: round(op.amount), paidCurrency: "USD", date, note, via: "account", accountId: binance.id });
    if (!made.ok) return fail(made.message);
    saveCardTopUps(made.list.map((t) => (t.id === made.topUp.id ? { ...t, id: op.id, createdAt: now.toISOString() } : t)));
    return { ok: true, text: `💳 شحن البطاقة ${made.topUp.amountUsd} $` };
  }

  if (!isCash && !account) return fail("هذا الحساب لم يعد موجودًا في «حسابي»");
  const unit = account && currency === account.currencyCode ? accountDisplayUnit(account) : null;
  const amount = unit ? toAccountAmount(op.amount, unit) : round(op.amount);
  const where = isCash ? {} : { accountId: place };

  if (op.act === "out") {
    const list = loadPersonalExpenses();
    if (list.some((e) => e.id === op.id)) return { ok: true, text: "مسجّلة" };
    if (op.fees?.some((f) => list.some((e) => e.feeRefs?.includes(f)))) return fail("هذه الرسوم مسجّلة من قبل. أعد فحص الكشف");
    const made = addPersonalExpense(list, { categoryId: op.fees ? BANK_FEES_ID : op.cat || "other", amount, currencyCode: currency, date, note: note ?? (op.fees ? "رسوم البنك من الكشف" : undefined), fromCash: isCash, ...where }, now);
    if (!made.ok) return fail(made.message);
    const more = { ...receiptRef, ...(op.fees ? { feeRefs: op.fees } : {}) };
    const expense = { ...made.expense, id: op.id, ...more };
    if (isCash) saveCashEntries(syncExpenseCash(loadCashEntries(), expense, loadExpenseTree()));
    savePersonalExpenses(named(made.list, made.expense, op.id, more));
    return { ok: true, text: op.fees ? "🧾 رسوم البنك" : "➖ مصروف" };
  }
  if (op.act === "in") {
    const list = loadIncome();
    if (list.some((e) => e.id === op.id)) return { ok: true, text: "مسجّلة" };
    const made = addIncome(list, { categoryId: op.cat || "other", amount, currencyCode: currency, date, note, toCash: isCash, ...where }, now);
    if (!made.ok) return fail(made.message);
    const income = { ...made.income, id: op.id, ...receiptRef };
    if (isCash) saveCashEntries(syncIncomeCash(loadCashEntries(), income, loadIncomeCategories()));
    saveIncome(named(made.list, made.income, op.id, receiptRef));
    return { ok: true, text: "➕ دخل" };
  }

  if (op.act === "client") {
    const method = isCash ? "cash" : account!.method;
    if (!method) return fail("هذا الحساب غير مربوط بطريقة دفع للزبائن");
    const clientId = clientOfPick(op.to);
    if (clientId) {
      // 👤 no device: on the customer's own account, as «رصيد ← له» on their card
      const made = onClient(clientId, "weOwe", method, "دفعة");
      return typeof made === "string" ? fail(made) : { ok: true, text: `👤 دفعة زبون: ${made.name}`, ...(made.fresh ? { paidBy: { clientId, amount, currency, method, date }, of: { clientId } } : {}) };
    }
    const device = devices.find((d) => d.id === op.to && !d.deletedAt);
    if (!device) return fail("الجهاز لم يعد موجودًا");
    const rate = customersSifaRate(currency);
    const made = saveClientDevicePayment(
      loadLedgerStore(),
      { id: device.id, name: device.name, email: device.expectedEmail || device.starlinkAccountEmail || undefined },
      { amount, currencyCode: currency, date, note, paymentMethod: method, cashMoved: isCash, entryId: op.id, ...receiptRef, ...(rate ? { sifaMruPer1000: rate } : {}) },
    );
    if (!made.ok) return fail(made.message);
    const text = `👤 دفعة زبون: ${device.name}`;
    return made.alreadyRecorded ? { ok: true, text } : { ok: true, text, paid: { deviceId: device.id, amount, currency: currency as LedgerCurrency, method, date, ledger: made.ledgerStore }, of: { deviceId: device.id } };
  }

  if (op.act === "debt") {
    let clientId = clientOfPick(op.to);
    if (!clientId) {
      const device = devices.find((d) => d.id === op.to && !d.deletedAt);
      if (!device) return fail("الجهاز لم يعد موجودًا");
      // his Oct 31 2026 rule: a debt is always a customer's
      if (!device.clientId || !getClient(loadClientStore(), device.clientId)) return fail(`الجهاز «${device.name}» بلا زبون. اربطه بزبون ثم أعدها`);
      clientId = device.clientId;
    }
    const made = onClient(clientId, "owesUs", isCash ? "cash" : account!.method, "دفعت عنه");
    return typeof made === "string" ? fail(made) : { ok: true, text: `📈 دين على ${made.name}`, ...(made.fresh ? { of: { clientId } } : {}) };
  }

  if (op.act === "repin" || op.act === "repout") {
    const rep = op.to ? loadRepresentativeStore()[op.to] : undefined;
    if (!rep) return fail("المندوب لم يعد موجودًا");
    const rates = ratesNow(currency);
    if (op.act === "repin") {
      const method = isCash ? "cash" : account!.method;
      if (!method) return fail("هذا الحساب غير مربوط بطريقة دفع");
      // as «استلمت منه» on their card: first what they owe for their own customers' devices, the rest on their account
      const made = recordRepMoneyHandover(rep.id, { amount, currencyCode: currency, date, note, rates, paymentMethod: method, opId: op.id, ...receiptRef }, devices);
      return made.ok ? { ok: true, text: `🧑‍💼 سلّمك المندوب ${rep.name}` } : fail(made.message);
    }
    const list = loadRepSettlements();
    const profit = op.cat === "profit";
    const text = `🧑‍💼 دفعت للمندوب ${rep.name}${profit ? " من ربحه" : " · عليه"}`;
    if (list.some((s) => s.id === op.id)) return { ok: true, text };
    const made = recordRepSettlement(list, { id: op.id, representativeId: rep.id, kind: profit ? "commissionPayout" : "manualDebit", amount, currencyCode: currency, date, note, rates, ...where, ...(isCash ? { fromCash: true } : {}), ...receiptRef });
    if (!made.ok) return fail(made.message);
    saveRepSettlements(made.settlements);
    if (isCash) saveCashEntries(postRepSettlementToCash(removeLinkedCashEntries(loadCashEntries(), op.id), made.settlement, rep.name));
    return { ok: true, text };
  }

  /** One «رصيد» on the customer's own account; a text = why not. Not `fresh` = it was written before. */
  function onClient(clientId: string, direction: "owesUs" | "weOwe", method: PaymentMethod | undefined, words: string): string | { name: string; fresh: boolean } {
    const client = getClient(loadClientStore(), clientId);
    if (!client) return "الزبون لم يعد موجودًا";
    const list = loadPartyAdjustments();
    if (list.some((a) => a.id === op.id)) return { name: client.name, fresh: false };
    const rate = customersSifaRate(currency);
    const made = recordPartyAdjustment(list, { partyKind: "client", partyId: client.id, direction, amount, currencyCode: currency, date, note: note ?? words, cashMoved: isCash, paymentMethod: method, ...where, ...(rate ? { sifaMruPer1000: rate } : {}) });
    if (!made.ok) return made.message;
    savePartyAdjustments(named(made.list, made.adjustment, op.id, receiptRef));
    if (isCash) saveCashEntries(postPartyAdjustmentToCash(removeLinkedCashEntries(loadCashEntries(), op.id), { ...made.adjustment, id: op.id, ...receiptRef }, client.name));
    return { name: client.name, fresh: true };
  }

  // move
  const other = book.accounts.find((a) => a.id === op.to);
  if (op.to !== CASH_PLACE && !other) return fail(op.back ? "اختر الحساب الذي جاء منه المال" : "اختر الحساب الذي ذهب إليه المال");
  if (other && other.currencyCode !== currency) return fail("العملتان مختلفتان");
  if (op.back && !op.ok && isBinanceAccount(other)) return fail("تنقص بينانس ولم توافق عليها. اكتبها من جديد");
  if (book.transfers?.some((t) => t.id === op.id)) return { ok: true, text: "مسجّلة" };
  const made = addAccountTransfer(book, { ...(op.back ? { fromAccountId: op.to!, toAccountId: place } : { fromAccountId: place, toAccountId: op.to! }), amount, currencyCode: currency, date, note }, now);
  if (!made.ok) return fail(made.message);
  const transfer = { ...made.transfer, id: op.id };
  const cash = transferCashEntry(transfer, (isCash ? other : account)?.name ?? "");
  const refused = cash ? postCash(op.id, [cash]) : null;
  if (refused) return fail(refused);
  saveAccountsBook({ ...made.book, transfers: named(made.book.transfers ?? [], made.transfer, op.id, receiptRef) });
  return { ok: true, text: `🔁 تحويل ${op.back ? "من" : "إلى"} ${other?.name ?? "الكاش"}` };
}

/** «شراء USDT»: one «شراء عملة» for each bank he paid from, the dollars shared by what each paid. */
function saveUsdt(op: QuickOp, book: AccountsBook, date: string, now: Date, note: string | undefined): OpResult {
  const binance = book.accounts.find(isBinanceAccount);
  if (!binance) return { ok: false, text: "لا توجد محفظة بينانس في «حسابي»" };
  const paid = (op.paid ?? []).filter((p) => good(p.amount));
  if (paid.length === 0) return { ok: false, text: "اكتب كم دفعت" };
  if (op.ref && paid.length > 1) return { ok: false, text: "الإيصال من حساب واحد" };
  if (!good(op.received)) return { ok: false, text: "اكتب كم استلمت من USDT" };
  if (paid.some((p) => !book.accounts.some((a) => a.id === p.place && a.currencyCode === "MRU"))) return { ok: false, text: "حساب الدفع لم يعد موجودًا في «حسابي»" };
  const shares = shareReceived(paid.map((p) => p.amount), round(op.received));
  if (shares.some((s) => !(s > 0))) return { ok: false, text: "المبلغ المستلم صغير جدًا" };
  let list = loadExchanges();
  for (const [i, p] of paid.entries()) {
    // from a receipt it is one payment, under the operation's own id: handed over again it finds itself
    const id = op.ref ? op.id : `${op.id}-${i + 1}`;
    if (list.some((e) => e.id === id)) continue;
    const made = createExchange(list, { date, fromAccountId: p.place, fromCurrency: "MRU", paid: p.amount, toAccountId: binance.id, toCurrency: "USD", received: shares[i]!, note: [note, paid.length > 1 ? "شراء واحد من حسابين" : ""].filter(Boolean).join(" · ") || undefined }, now);
    if (!made.ok) return { ok: false, text: made.message };
    list = named(made.list, made.exchange, id, op.ref ? { receiptRef: op.ref } : {});
  }
  // no الكاش side here: both ends are accounts
  saveExchanges(list);
  return { ok: true, text: `💱 شراء ${round(op.received)} USDT` };
}

/** ➕ «زبون جديد» written over a conversation. One with this phone is not added twice. */
function savePerson(op: QuickOp): OpResult {
  const name = plainName(op.name ?? "");
  const phone = internationalPhone(op.phone)?.replace(/\D/g, "");
  if (!name && !phone) return { ok: false, text: "زبون جديد بلا اسم ولا رقم" };
  const base = loadClientStore();
  const had = Object.values(base).find((c) => (phone ? samePhone(c.phone, phone) : c.name.trim() === name));
  if (had) return { ok: true, text: `👤 موجود من قبل: ${had.name}` };
  const made = createClient(base, { name: name || phone!, phone, ...(name ? {} : { noName: true }) });
  const store = commitClientStore(base, made.store);
  const numbers = loadClientNumbers();
  const n = parseCode(op.chat);
  // his own contact may carry its number already
  if (numbersStarted(numbers)) saveClientNumbers(giveNumbers(numbers, [store[made.client.id] ?? made.client], new Date(op.at).toISOString(), new Map(n ? [[made.client.id, n]] : [])));
  return { ok: true, text: `👤 زبون جديد: ${made.client.name}` };
}

/** The notifications he filled the amounts from are answered: «عمليات البنوك» does not ask about them again. */
export function answerNotices(told: string[], outcome: string, waiting: { notices: RawBankNotice[]; card?: Omit<CardDeposit, "status">[] } | null, receipt?: ReceiptOp): void {
  if (told.length === 0 && !receipt) return;
  const notices = waiting?.notices ?? [];
  let inbox = ingestBankNotices(loadBankInbox(), notices, myMoneyNumbers(loadAccountsBook())).inbox;
  // 🧾 the bank's word on this very receipt is answered with it
  const said = receipt ? [...told, ...noticesOf(receipt, inbox.suggestions)] : told;
  const has = (id: string) => said.includes(id);
  if (inbox.suggestions.some((s) => has(s.id) && s.status === "pending")) {
    for (const s of inbox.suggestions) if (has(s.id) && s.status === "pending") inbox = decideSuggestion(inbox, s.id, "done", outcome);
    saveBankInbox(inbox);
  }
  let card = mergeCardDeposits(loadCardDeposits(), waiting?.card ?? []);
  if (card.some((d) => has(d.id) && d.status === "pending")) {
    for (const d of card) if (has(d.id) && d.status === "pending") card = setDepositStatus(card, d.id, "recorded");
    saveCardDeposits(card);
  }
}

/** What the phone handed over, checked. */
export function cleanOps(v: unknown): QuickOp[] {
  if (!Array.isArray(v)) return [];
  return v.filter((o): o is QuickOp => !!o && typeof o === "object" && typeof o.id === "string" && o.id.length > 5 && Number.isFinite(o.at) && typeof o.pick === "string" && o.pick.includes("|") && ["out", "in", "client", "debt", "repin", "repout", "move", "usdt", "topup", "fix", "person"].includes(o.act) && (o.fees === undefined || (o.act === "out" && Array.isArray(o.fees) && o.fees.every((f: unknown) => typeof f === "string"))));
}

