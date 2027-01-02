/**
 * 📌 Reads the books and the waiting notifications, and shows «خط الرصيد» (lib/moneyLine.ts) through the phone. Browser only.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { ingestBankNotices, loadBankInbox } from "./bankNotices";
import { BANK_CHECK_HOUR_KEY, banksToCheck, cleanCheckHour, placeBooks, recordNumbers, STATEMENT_BANKS } from "./bankBooks";
import { savedToDisk } from "./bigStorage";
import { getClient, loadClientStore } from "./clientStore";
import { computeBalanceByCurrency, loadLedgerStore } from "./ledgerStore";
import { methodLabel } from "./payCurrency";
import { notifyPaymentTelegram } from "./telegram";
import { loadAccounts } from "./telegramCommands";
import { categoryPath } from "./categoryTree";
import { averageCost, loadExchanges } from "./exchanges";
import { loadExpenseTree } from "./expenseTreeStore";
import { loadCardDeposits, mergeCardDeposits } from "./kastCards";
import { inLinkBg } from "./linkBackground";
import { writeCount } from "./linkDirty";
import { statementNow, type ReadyStatement } from "./clientStatement";
import { clientOfPick } from "./screenIndex";
import { offerStatement, statementRoute, type StatementOf } from "./statementOffer";
import { binanceForm, cleanLineSettings, lineChoices, lineForm, lineRows, lineTotal, MONEY_LINE_KEY, notInBooks, openMoves, recordPlaces, shortAmount, usdtForm, type Choice, type LineInput, type LineRow, type MoneyLineSettings } from "./moneyLine";
import { answerNotices, cleanOps, receiptOf, saveQuickOp, usedReceipt, type OpResult, type PaidOp, type QuickOp } from "./moneyLineOps";
import { loadAccountsBook, myMoneyNumbers } from "./moneyAccounts";
import { loadRates } from "./myMoneyData";
import { allIncomeCategories, loadIncome, loadIncomeCategories } from "./myMoney";
import { allCategories, loadPersonalExpenses } from "./personalExpenses";
import { loadMovements } from "./placeLedgerData";
import { loadPartyAdjustments } from "./partyBalanceStore";
import { isRepWorkspace } from "./repMode";
import { loadRepresentativeStore, loadRepSettlements } from "./repStore";
import { teamSelf } from "./teamSelf";
import { askMoneyLine, bankWaiting, type LineState } from "./waShots";

/** His Dec 30 2026 «لا تجعل الخط يظهر لباقي المشرفين ولا الأجهزة»: his own phone only (or one in no team). */
export function lineAllowed(): boolean {
  const me = teamSelf();
  return !isRepWorkspace() && (!me || me.main);
}

export const LINE_EVENT = "starnet:money-line";

export function loadLineSettings(): MoneyLineSettings | null {
  try {
    return cleanLineSettings(JSON.parse(window.localStorage.getItem(MONEY_LINE_KEY) ?? "null"));
  } catch {
    return null;
  }
}

export function saveLineSettings(s: MoneyLineSettings): void {
  try {
    window.localStorage.setItem(MONEY_LINE_KEY, JSON.stringify(s));
    window.dispatchEvent(new Event(LINE_EVENT));
  } catch {
    // storage full - the banner says so
  }
}

/** 🏦 «ذكّرني بفحص الكشف»: the hour on this phone, -1 = off. */
export function checkHour(): number {
  return cleanCheckHour(window.localStorage.getItem(BANK_CHECK_HOUR_KEY));
}

export function setCheckHour(hour: number): void {
  window.localStorage.setItem(BANK_CHECK_HOUR_KEY, String(hour));
  window.dispatchEvent(new Event(LINE_EVENT));
}

/** Every place with its number now. The phone's waiting notifications are read, never taken: «حسابي» takes them as before. */
export async function readLineChoices(since: string): Promise<LineRow[]> {
  return lineChoices(inputFrom(since, await bankWaiting()));
}

function inputFrom(since: string, waiting: Awaited<ReturnType<typeof bankWaiting>>): LineInput {
  const book = loadAccountsBook();
  const movements = loadMovements([], book);
  const inbox = ingestBankNotices(loadBankInbox(), waiting?.notices ?? [], myMoneyNumbers(book)).inbox;
  const card = mergeCardDeposits(loadCardDeposits(), waiting?.card ?? []);
  return { book, movements, moves: notInBooks(openMoves(inbox.suggestions, card, book), movements, since) };
}

const CATS_MOST = 6;
const RECENT_MS = 120 * 24 * 60 * 60_000;

/** The kinds he used most lately, «أخرى» first: nothing is guessed for him. */
export function usualChoices(all: Choice[], used: { categoryId: string; createdAt: string }[], now: number): Choice[] {
  const count = new Map<string, number>();
  for (const u of used) if (now - Date.parse(u.createdAt) < RECENT_MS) count.set(u.categoryId, (count.get(u.categoryId) ?? 0) + 1);
  const other = all.find((c) => c.id === "other");
  const rest = all.filter((c) => c !== other).sort((a, b) => (count.get(b.id) ?? 0) - (count.get(a.id) ?? 0));
  return [...(other ? [other] : []), ...rest].slice(0, CATS_MOST);
}

/** What the small windows need, beside the rows (native MoneyPanel.java draws it). */
function forms(input: LineInput) {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const tree = loadExpenseTree();
  const incomes = loadIncomeCategories();
  const names = (list: { id: string; icon: string }[], of: typeof tree): Choice[] => list.map((c) => ({ id: c.id, name: `${c.icon} ${categoryPath(of, c.id) || "أخرى"}` }));
  return {
    outCats: usualChoices(names(allCategories(tree), tree), loadPersonalExpenses(), now),
    inCats: usualChoices(names(allIncomeCategories(incomes), incomes), loadIncome(), now),
    reps: Object.values(loadRepresentativeStore()).map((r) => ({ id: r.id, n: r.name, p: [(r.phone ?? "").replace(/\D/g, "").slice(-8)], l: [`👤 مندوب${r.phone ? ` · \u2066${r.phone}\u2069` : ""}`], c: 2 })),
    usdt: usdtForm(input, averageCost(loadExchanges(), "USD", day)?.mruPerUnit),
  };
}

// ---- ➕ what he wrote on the screen ----

export const LINE_FAILED_KEY = "starnet.moneyLineFailed";
export interface FailedOp {
  op: QuickOp;
  why: string;
}

/** Operations that could not be written: shown to him, never dropped in silence. */
export function loadFailedOps(): FailedOp[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(LINE_FAILED_KEY) ?? "[]");
    return Array.isArray(v) ? (v as FailedOp[]) : [];
  } catch {
    return [];
  }
}

export function forgetFailedOp(id: string): void {
  window.localStorage.setItem(LINE_FAILED_KEY, JSON.stringify(loadFailedOps().filter((f) => f.op.id !== id)));
}

/** «💵 دفعة جديدة», as when he writes it in the app (his Telegram choices decide). */
function tellPayment(p: PaidOp, devices: StarlinkAccountSummary[]): void {
  const device = devices.find((d) => d.id === p.deviceId)!;
  try {
    notifyPaymentTelegram({
      deviceName: device.name,
      clientName: getClient(loadClientStore(), device.clientId)?.name,
      amount: p.amount,
      currency: p.currency,
      method: methodLabel(p.method, p.currency, p.amount),
      balanceAfter: computeBalanceByCurrency(p.ledger[p.deviceId] ?? [])[p.currency] ?? 0,
      date: p.date,
      representativeId: device.representativeId,
    });
  } catch {
    // the payment is written; only the message is missing
  }
}

/** The same, for a customer with no device: as «حساب المتجر» on their card. */
function tellClientPayment(p: NonNullable<Extract<OpResult, { ok: true }>["paidBy"]>): void {
  try {
    notifyPaymentTelegram({ deviceName: "حساب المتجر", clientName: getClient(loadClientStore(), p.clientId)?.name, amount: p.amount, currency: p.currency, method: methodLabel(p.method, p.currency as PaidOp["currency"], p.amount), date: p.date });
  } catch {
    // the payment is written; only the message is missing
  }
}

/** 🖼️ The picture of that statement, for the phone to send on his tap; without it the phone opens STAR NET for it. */
async function makePicture(id: string, statement: ReadyStatement): Promise<void> {
  let base64: string | undefined;
  try {
    const { drawStatement } = await import("./imageExport");
    base64 = (await drawStatement(statement.data)).base64 || undefined;
  } catch {
    // told below
  }
  await askMoneyLine({ do: "picture", id, ...(base64 ? { base64 } : {}) });
}

/** Writes the operations waiting on the phone into «حسابي». `before`: read what the other page wrote first. Returns how many were written. */
export async function takeQuickOps(before: () => Promise<void>): Promise<number> {
  if (isRepWorkspace()) return 0;
  const ops = cleanOps((await askMoneyLine({ do: "take" }))?.ops);
  if (ops.length === 0) return 0;
  await before();
  // 👤 the devices his customers paid on; not loaded now (no network, signed out) = those payments wait on the phone for the next turn
  const onPeople = (o: QuickOp) => o.act === "client" || o.act === "debt" || o.act === "repin";
  const devices = ops.some(onPeople) ? await loadAccounts() : [];
  const waiting = await bankWaiting();
  const names = new Map(devices.map((d) => [d.id, d.name]));
  const results: { id: string; ok: boolean; text: string }[] = [];
  let last: { id: string; of: StatementOf } | null = null;
  for (const op of ops) {
    if (onPeople(op) && devices.length === 0 && !clientOfPick(op.to)) continue;
    let r: OpResult;
    try {
      r = usedReceipt(op, names) ?? saveQuickOp(op, devices);
      if (r.ok) answerNotices(op.said ?? [], r.text, waiting, receiptOf(op));
      if (r.ok && r.paid) tellPayment(r.paid, devices);
      if (r.ok && r.paidBy) tellClientPayment(r.paidBy);
      if (r.ok && r.of) last = { id: op.id, of: r.of };
    } catch {
      r = { ok: false, text: "تعذّر الحفظ" };
    }
    if (!r.ok) window.localStorage.setItem(LINE_FAILED_KEY, JSON.stringify([...loadFailedOps().filter((f) => f.op.id !== op.id), { op, why: r.text }]));
    results.push({ id: op.id, ok: r.ok, text: r.text });
  }
  // the phone forgets them only once they are on the disk; until then they come again, and find themselves written
  if (await savedToDisk()) {
    // 🖼️ «أرسل له كشف حسابه»: over the apps with STAR NET closed, in its own bar when it is the one on the screen
    const statement = last && inLinkBg() ? statementNow(last.of, devices) : null;
    await askMoneyLine({ do: "done", results, ...(last && statement ? { offer: { id: last.id, name: statement.name, sends: statement.sends, route: statementRoute(last.of) } } : {}) });
    if (last && statement) void makePicture(last.id, statement);
    else if (last && !inLinkBg()) offerStatement(last.of);
  }
  // ➕ a new customer: in his contacts and on «كلاص» at once
  if (ops.some((o) => o.act === "person" && results.some((r) => r.id === o.id && r.ok))) {
    const [contacts, index] = await Promise.all([import("./contactSync"), import("./screenIndexRun")]);
    await contacts.contactRound(true).catch(() => false);
    await index.refreshScreenIndex(true).catch(() => false);
  }
  return results.filter((r) => r.ok).length;
}

/** The stores a place's balance is added up from: a write to any other one (a device read, a chat) costs nothing here. */
const BOOKS = [
  "starnet_customer_ledger_v1",
  "starnet_store_invoices_v1",
  "starnet_party_adjustments_v1",
  "starnet_rep_settlements_v1",
  "starnet_representatives_v1",
  "starnet_rep_ledgers_v1",
  "starnet_cash_entries_v1",
  "starnet_cash_closings_v1",
  "starnet_money_accounts_v1",
  "starnet_card_topups_v1",
  "starnet_card_deposits_v1",
  "starnet_personal_income_v1",
  "starnet_personal_expenses_v1",
  "starnet_personal_debts_v1",
  "starnet_remittances_v1",
  "starnet_exchanges_v1",
  "starnet_bank_inbox_v1",
  "starnet_currencies_v1",
] as const;

let last = { key: "", at: 0 };
/** Without any sign of change the books are added up again this often. */
const ANYWAY_MS = 5 * 60_000;

let placesKey = "";

/** 🧾 With the icons off, or on another manager's phone: «كلاص» still records a checked receipt over the apps, by the places' names alone. */
async function sendPlaces(force: boolean): Promise<void> {
  if (isRepWorkspace()) return;
  const people = !lineAllowed();
  const key = `${people}|${writeCount(["starnet_money_accounts_v1", "starnet_representatives_v1"])}`;
  if (!force && key === placesKey) return;
  const input: LineInput = { book: loadAccountsBook(), movements: [], moves: [] };
  const { outCats, inCats, reps } = forms(input);
  const state = await askMoneyLine({ do: "places", rows: recordPlaces(input.book, people), reps, ...(people ? {} : { outCats, inCats }) });
  if (state) placesKey = key;
}

/** One look: nothing changed → nothing is added up. `force`: he just changed the settings. */
export async function refreshMoneyLine(force = false): Promise<LineState | null> {
  const s = loadLineSettings();
  if (!s || (!s.line && !s.notice) || !lineAllowed()) {
    await sendPlaces(force);
    // told once: a team phone that had it from before loses it, and is not told again every turn
    if (!force && (last.key === "off" || (!last.key && !(s?.line || s?.notice)))) return null;
    last = { key: "off", at: 0 };
    return askMoneyLine(null);
  }
  const waiting = await bankWaiting();
  const key = `${writeCount(BOOKS)}|${(waiting?.notices ?? []).map((n) => n.id).join()}|${(waiting?.card ?? []).map((d) => d.id).join()}|${JSON.stringify(s)}|${checkHour()}`;
  if (!force && key === last.key && Date.now() - last.at < ANYWAY_MS) return null;
  const input = inputFrom(s.since, waiting);
  const choices = lineChoices(input);
  const picked = lineRows(choices, s.picks);
  // 🏦 what the statement of a bank is compared with
  const numbers = recordNumbers({ ledger: loadLedgerStore(), incomes: loadIncome(), expenses: loadPersonalExpenses(), adjustments: loadPartyAdjustments(), transfers: input.book.transfers ?? [], exchanges: loadExchanges(), settlements: loadRepSettlements() });
  const books = (r: LineRow) => (r.bank && (STATEMENT_BANKS as readonly string[]).includes(r.bank) ? { books: placeBooks(input, r.id.split("|")[0]!, numbers, Date.now()) } : {});
  const drawn = (r: LineRow) => ({ ...r, short: shortAmount(r.value), form: lineForm(input, r.id), ...books(r) });
  const rows = picked.map(drawn);
  // 🧾 a checked receipt is recorded on its own bank, on the screen or not
  const more = choices.filter((r) => r.bank && !picked.includes(r)).map(drawn);
  const total = s.total ? lineTotal(picked, input.book, loadRates()) : null;
  if (total) rows.push({ ...total.row, short: total.row.text, form: { acts: [], to: [], said: [], lines: total.lines } });
  // he changed the settings while this was counting: that change has its own look - an old answer must not bring the line back
  if (JSON.stringify(loadLineSettings()) !== JSON.stringify(s)) return null;
  const state = await askMoneyLine({ line: s.line, notice: s.notice, size: s.size, glass: s.glass, rows, more, binance: binanceForm(input, choices, Date.now()), check: { hour: checkHour(), banks: banksToCheck(input.book) }, ...forms(input) });
  if (state) last = { key, at: Date.now() };
  return state;
}
