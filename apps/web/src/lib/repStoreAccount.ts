/**
 * 🏬 The rep's account in the store, apart from the account of the devices (his Dec 27 2026 ask «اجعل حساب المندوبين في المتجر
 * تكون عندها حساب خاص بها»). One balance per currency, in the currency of each record, never converted:
 *   − the goods in his warehouse, at what they cost (repGoods.ts)
 *   − the money he took on the store's sales          + his commission on them
 *   + what he handed over for the store               − what was paid to him for it
 *   ± the «له» / «عليه» written by hand
 * A settlement belongs to it when it says so (`RepSettlement.store`); the goods and the invoices always do.
 *
 * It is on the operator's screens only: what the rep gets (his app, the bot, the statement sent to him) is made as before.
 */

import { askBinance, settlementTakes } from "./binanceGuard";
import { loadCashEntries, postRepSettlementToCash, removeLinkedCashEntries, saveCashEntries } from "./cashStore";
import { getCurrency, loadCurrencyStore } from "./currencyStore";
import type { DeletedOp } from "./deletedOps";
import { restoreDeletedOp } from "./deletedOpsStore";
import { formatAmount } from "./formatAmount";
import { repCollected, type Invoice } from "./invoiceStore";
import { LEDGER_CURRENCY_LABELS, type LedgerCurrency } from "./ledgerStore";
import { buildRepPeriodStatement, keepCurrency, repRowDelta, repRowKey, splitRepRecords } from "./repAccount";
import { goodsRowItems, repGoodsHeld, repGoodsRows, goodsRowLabel, type GoodsBook, type GoodsHeld } from "./repGoods";
import type { RepTableLine } from "./repStatementDoc";
import {
  buildRepDailyStatement,
  deleteRepSettlement,
  loadRepSettlements,
  recordRepSettlement,
  repDeletedRows,
  saveRepSettlements,
  updateRepSettlement,
  type Representative,
  type RepSettlement,
  type RepSettlementKind,
  type RepSettlementList,
  type RepStatementDay,
  type RepStatementRow,
} from "./repStore";

type Money = Record<string, number>;

const cents = (n: number) => Math.round(n * 100) / 100;

export function isStoreRow(row: RepStatementRow): boolean {
  if (row.type === "goods" || row.type === "invoice") return true;
  if (row.type === "settlement") return Boolean(row.settlement.store);
  return row.type === "deleted" && row.deleted.store === "settlement" && Boolean(row.deleted.record.store);
}

function daysOf(days: RepStatementDay[], store: boolean): RepStatementDay[] {
  return days.flatMap((day) => {
    const rows = day.rows.filter((r) => isStoreRow(r) === store);
    if (rows.length === day.rows.length) return [day];
    if (rows.length === 0) return [];
    // the profit of the day is the devices'
    return [{ ...day, rows, ...(store ? { deviceProfitUsd: 0, repShareUsd: 0, ourShareUsd: 0 } : {}) }];
  });
}

/** 📡 The account of the devices alone: «ما عليه» and «ربحه» without the store. */
export function deviceDays(days: RepStatementDay[]): RepStatementDay[] {
  return daysOf(days, false);
}

export function storeDays(days: RepStatementDay[]): RepStatementDay[] {
  return daysOf(days, true);
}

/** The settlements that are not the store's. */
export function deviceSettlements(settlements: RepSettlementList): RepSettlementList {
  return settlements.filter((s) => !s.store);
}

/** The lines of the store's account, newest first: before · movement · after. */
export function storeLines(days: RepStatementDay[], period: { from?: string; to?: string } = {}): RepTableLine[] {
  const statement = buildRepPeriodStatement(storeDays(days), period, keepCurrency);
  return statement.days.flatMap((day) =>
    day.rows.map((row) => {
      const key = repRowKey(row);
      const delta = repRowDelta(row, keepCurrency);
      const after = tidy(statement.balanceAfter[key] ?? {});
      const before = tidy(Object.fromEntries([...new Set([...Object.keys(after), ...Object.keys(delta)])].map((c) => [c, (after[c] ?? 0) - (delta[c] ?? 0)])));
      return { key, row, before, delta: tidy(delta), after };
    }),
  );
}

function tidy(values: Money): Money {
  return Object.fromEntries(Object.entries(values).map(([c, v]) => [c, cents(v)] as const).filter(([, v]) => v !== 0));
}

export interface RepStoreAccount {
  /** + = له, − = عليه. The sum of the parts below. */
  balance: Money;
  /** What is in his warehouses now, at what it cost: on him. */
  goods: GoodsHeld;
  /** What he took on the store's sales. */
  collected: Money;
  commission: Money;
  /** What he handed over / what was paid to him, for the store. */
  handed: Money;
  paid: Money;
  /** «له» less «عليه» written by hand. */
  byHand: Money;
  /** The money he still holds (collected and by hand, less his commission and what he handed over) - only what he owes. */
  toHand: Money;
  lines: RepTableLine[];
}

export interface RepStoreSources {
  invoices: Invoice[];
  settlements: RepSettlementList;
  goods: GoodsBook;
  /** 🗑️ Still-deleted operations. */
  deleted?: DeletedOp[];
}

/** His account in the store since his last reset (what was in his warehouse then opens it). */
export function repStoreAccount(rep: Representative, src: RepStoreSources): RepStoreAccount {
  const active = splitRepRecords(rep, { deviceRows: [], invoices: src.invoices, settlements: src.settlements }, "active");
  const deleted = repDeletedRows(rep.id, src.deleted ?? [], new Set(), rep.resetFrom?.at);
  const days = storeDays(buildRepDailyStatement(rep.id, [], active.invoices, active.settlements, [], deleted, repGoodsRows(rep, src.goods)));
  const { closing, totals } = buildRepPeriodStatement(days, {}, keepCurrency);
  const held = repGoodsHeld(rep.id, src.goods);
  const balance = tidy(closing);
  const byHand: Money = { ...totals.settled.manualCredit };
  for (const [c, v] of Object.entries(totals.settled.manualDebit)) byHand[c] = (byHand[c] ?? 0) - v;
  const toHand: Money = {};
  for (const c of new Set([...Object.keys(balance), ...Object.keys(held.value)])) {
    const owes = cents(-(balance[c] ?? 0) - (held.value[c] ?? 0));
    if (owes > 0) toHand[c] = owes;
  }
  return {
    balance,
    goods: held,
    collected: tidy(totals.cashCollected),
    commission: tidy(totals.commissions),
    handed: tidy(totals.settled.cashHandover),
    paid: tidy(totals.settled.commissionPayout),
    byHand: tidy(byHand),
    toHand,
    lines: storeLines(days),
  };
}

/** Has he anything to do with the store? (a warehouse of his, or any line) */
export function inTheStore(rep: Pick<Representative, "id">, account: RepStoreAccount, goods: GoodsBook): boolean {
  return account.lines.length > 0 || Object.values(goods.warehouses).some((w) => w.repId === rep.id && !w.archivedAt);
}

const money = (amount: number, code: string) => `${formatAmount(amount)} ${LEDGER_CURRENCY_LABELS[code as LedgerCurrency] ?? code}`;

export const STORE_KINDS: { kind: RepSettlementKind; text: string; hint: string }[] = [
  { kind: "cashHandover", text: "💵 سلّمني", hint: "سلّمك من نقود المتجر: ينزل عنه، ويدخل المكان الذي تختاره." },
  { kind: "commissionPayout", text: "💸 دفعت له", hint: "دفعت له عمولته: تُخصم مما له، ويخرج المبلغ من المكان الذي تختاره." },
  { kind: "manualCredit", text: "➕ له", hint: "مبلغ لصالحه في حساب المتجر - لا يتحرك أي مال." },
  { kind: "manualDebit", text: "➖ عليه", hint: "مبلغ عليه في حساب المتجر - لا يتحرك أي مال." },
];

/** One line of the store's account in words. `names`: the items of an invoice. */
export function storeRowText(row: RepStatementRow, names: (invoice: Invoice) => string = () => ""): string {
  if (row.type === "goods") return `${goodsRowLabel(row)} · ${goodsRowItems(row)}`;
  if (row.type === "invoice") {
    const { invoice, commissionAmount } = row.row;
    const held = repCollected(invoice);
    return [
      invoice.returnOfInvoiceId ? "↩️ مرتجع" : "🧾 بيع",
      names(invoice),
      held > 0 ? `قبض ${money(held, invoice.currencyCode)}` : held < 0 ? `أعاد للزبون ${money(-held, invoice.currencyCode)}` : "لم يقبض",
      Math.abs(commissionAmount) > 0.005 ? `عمولته ${commissionAmount < 0 ? "−" : ""}${money(Math.abs(commissionAmount), invoice.currencyCode)}` : "",
    ].filter(Boolean).join(" · ");
  }
  const settlement = row.type === "settlement" ? row.settlement : row.type === "deleted" && row.deleted.store === "settlement" ? row.deleted.record : undefined;
  if (!settlement) return "";
  const label = STORE_KINDS.find((k) => k.kind === settlement.kind)?.text ?? "";
  return `${row.type === "deleted" ? "🗑️ حُذفت: " : ""}${label}${settlement.note ? ` · ${settlement.note}` : ""}`;
}

// ---- Saving (the phone's stores) ----

export interface StoreMoneyInput {
  kind: RepSettlementKind;
  amount: number;
  currencyCode: string;
  date: string;
  note?: string;
  /** The bank / wallet of «حسابي» it went through; none = الكاش. */
  accountId?: string;
  /** Only on an edit: false moves it to the account of the devices. */
  store?: boolean;
}

/** Records (or edits `id`) one operation of his account in the store, with its line in الكاش. */
export function saveRepStoreMoney(rep: Pick<Representative, "id" | "name">, input: StoreMoneyInput, id?: string): string | null {
  const book = loadCurrencyStore();
  const rates: Record<string, number> = {};
  for (const code of ["MRU", "SIFA", input.currencyCode]) {
    const rate = code === "USD" ? 1 : getCurrency(book, code)?.rateFromUsd;
    if (rate) rates[code] = rate;
  }
  const moves = input.kind === "cashHandover" || input.kind === "commissionPayout";
  const value = { ...input, store: input.store ?? true, accountId: moves ? input.accountId : undefined, rates };
  const settlements = loadRepSettlements();
  const result = id ? updateRepSettlement(settlements, id, value) : recordRepSettlement(settlements, { representativeId: rep.id, ...value });
  if (!result.ok) return result.message;
  const refused = askBinance(settlementTakes(result.settlement), `🤝 دفعت للمندوب ${rep.name}`, settlementTakes(settlements.find((s) => s.id === id)));
  if (refused) return refused;
  saveRepSettlements(result.settlements);
  const cash = loadCashEntries();
  saveCashEntries(postRepSettlementToCash(id ? removeLinkedCashEntries(cash, id) : cash, result.settlement, rep.name));
  return null;
}

/** ↩️ A deleted operation of the account back, with its line in الكاش. */
export function restoreRepStoreMoney(rep: Pick<Representative, "id" | "name">, deletedId: string, settlement: RepSettlement): void {
  if (!restoreDeletedOp(deletedId)) return;
  saveCashEntries(postRepSettlementToCash(removeLinkedCashEntries(loadCashEntries(), settlement.id), settlement, rep.name));
}

export function deleteRepStoreMoney(settlement: Pick<RepSettlement, "id">): void {
  saveRepSettlements(deleteRepSettlement(loadRepSettlements(), settlement.id));
  saveCashEntries(removeLinkedCashEntries(loadCashEntries(), settlement.id));
}
