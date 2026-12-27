/**
 * Sales and purchase invoices for the store - a higher-level wrapper over storeStore.ts's own
 * buy/sell transaction log. Every invoice line still goes through recordStoreTransaction (the one
 * place stock is ever actually moved/validated), so an invoice can never desync stock from what
 * the item's own transaction history says: creating an invoice is really "create N linked
 * transactions, then remember them together as one invoice" - nothing more.
 *
 * A RETURN is its own invoice (returnOfInvoiceId set) whose lines move stock in the OPPOSITE
 * direction of a normal invoice of the same kind: a sale return puts stock back (buy-direction),
 * a purchase return takes stock back out (sell-direction) - which is also why a purchase return
 * is naturally capped at whatever is still in stock (the existing "can't sell what you don't
 * have" check in recordStoreTransaction applies unchanged).
 */

import {
  computeStock,
  CreateStoreTransactionInput,
  MAIN_WAREHOUSE,
  recordStoreTransaction,
  StoreTransactionKind,
  StoreTransactionList,
  type StoreTransferList,
} from "./storeStore";
import { adjustmentDelta, PartyAdjustment, PartyKind } from "./partyBalanceStore";
import { foldOne, type FoldedFrom } from "./sifaFold";
import { stampList, type Authored } from "./authorMark";
import { currentAuthor } from "./authorName";
import { storedBefore } from "./changeLogStore";

export type InvoiceKind = "sale" | "purchase";
export type InvoicePaymentStatus = "paid" | "credit" | "partial";

export interface InvoiceLineInput {
  itemId: string;
  /** What one piece cost us, in the invoice's currency, locked when it was sold (never re-read from later purchases). */
  unitCost?: number;
  quantity: number;
  unitPrice: number;
  /** Sale only. What shipping this line actually cost us - entered directly per line/invoice
   * (never averaged like an item's own purchase cost), since the shipping price varies shipment
   * to shipment. Stripped to undefined on a purchase invoice, see createInvoice. */
  shippingCost?: number;
  /** Sale only. What we charged the customer to ship this line - added on top of quantity*
   * unitPrice into the invoice's own subtotal/total (see invoiceSubtotal), so payment status and
   * the WhatsApp message always reflect one single "amount owed" figure. */
  shippingCharge?: number;
  /** Sale through a rep only: his fixed price for this item (StoreItem.repPrices), LOCKED here when
   * the invoice is made - he owes it, the rest of the line is his, no percent (invoiceRepCommission). */
  repUnitPrice?: number;
  /** 💾 A price he typed «لهذه العملية فقط»: never offered again as the item's last price (lib/posCart.ts `lastPrices`). */
  priceOnce?: boolean;
  /** 📦 A Starlink device item only: one entry per device on this line (KIT, optional name). Sold → each
   * becomes its own «غير مفعّل» device; bought → its KIT is in stock to pick when selling (lib/saleDevices.ts).
   * Kept only when it matches the quantity. */
  units?: SaleUnit[];
}

/** One device sold on an invoice line. `id` stays the same through edits - it links the device. */
export interface SaleUnit {
  id: string;
  kit?: string;
  /** The serial number (SN), when he types it apart from the KIT. */
  serial?: string;
  name?: string;
}

/** 🤝 How the rep's commission on this sale is worked out (his Dec 26 2026 choice «نسبته من الربح تلقائيًا»), locked on
 * the invoice. `profit` = a percent of the sale's profit (a loss gives him nothing), `amount` = a fixed sum he typed,
 * `return` = on a return: what is taken back from him. Absent = an invoice from before: a percent of the sale. */
export type RepShareRule = { mode: "profit"; percent: number } | { mode: "amount"; amount: number } | { mode: "return"; amount: number };

export interface InvoiceLine extends InvoiceLineInput {
  /** The storeStore.ts transaction this line created - full traceability from invoice to stock
   * movement and back. */
  transactionId: string;
}

export interface Invoice extends Authored {
  id: string;
  kind: InvoiceKind;
  date: string;
  /** currencyStore.ts registry code - one currency per invoice, matching every line's own
   * transaction currency. */
  currencyCode: string;
  lines: InvoiceLine[];
  /** Absolute amount off the invoice's subtotal (never a percentage, so it's never ambiguous what
   * base it applies to). */
  discount: number;
  /** How much was actually collected (sale) or paid (purchase) at invoice time - 0 for pure
   * credit, equal to the total for "paid", anything in between for "partial". */
  paidAmount: number;
  /** Sale only. */
  clientId?: string;
  /** Purchase only. */
  supplierId?: string;
  /** Sale only - the sales representative (repStore.ts) credited with this sale, if any. */
  representativeId?: string;
  /** Sale only, set only alongside representativeId - a LOCKED snapshot of that representative's
   * own commissionPercent at the moment this invoice was created, so changing their rate later
   * never rewrites already-accrued commission (same reasoning as ledgerStore.ts's own locked
   * currency rates). */
  representativeCommissionPercent?: number;
  /** 🤝 The commission rule of a sale from the new store screen (invoiceRepCommission). With it,
   * `representativeCommissionPercent` holds the percent of the SALE that gives the same sum, so a phone with an older
   * version shows the same commission. */
  repShare?: RepShareRule;
  /** Who holds the money paid at the sale: `rep` = the rep, until he hands it over (nothing enters الكاش), `owner` = us.
   * Absent = an invoice from before (counted as it always was). */
  paidTo?: "rep" | "owner";
  /** 🏬 The warehouse its goods left / entered. Absent = the main one. */
  warehouseId?: string;
  /** Return only: the part of its value given back in money - the rest went to the party's account. */
  refund?: number;
  /** Return only: the money came out of الكاش (absent) or from what the rep holds. */
  refundFrom?: "rep";
  note?: string;
  /** Set only on a return invoice - the id of the original invoice it reverses. */
  returnOfInvoiceId?: string;
  createdAt: string;
}

export type InvoiceList = Invoice[];

const INVOICES_KEY = "starnet_store_invoices_v1";

function nowIso(): string {
  return new Date().toISOString();
}

function newId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${prefix}-${Date.now()}-${Math.random()}`;
}

export function loadInvoices(): InvoiceList {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(INVOICES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as InvoiceList) : [];
  } catch {
    return [];
  }
}

export function saveInvoices(invoices: InvoiceList): void {
  if (typeof window === "undefined") return;
  // ✍️ who recorded the invoice / changed its money (lib/authorMark.ts)
  window.localStorage.setItem(INVOICES_KEY, JSON.stringify(stampList(storedBefore(INVOICES_KEY), invoices, currentAuthor(), { money: true })));
}

// ---- Pure logic below - independent of localStorage, so this is what is actually unit-tested. ----

export function invoiceSubtotal(invoice: Invoice): number {
  return invoice.lines.reduce((sum, l) => sum + l.quantity * l.unitPrice + (l.shippingCharge ?? 0), 0);
}

export function invoiceTotal(invoice: Invoice): number {
  return Math.max(0, invoiceSubtotal(invoice) - invoice.discount);
}

/** 🤝 What the rep earns on a sale invoice attributed to him, in its currency (undefined = nothing to
 * him). Lines with his fixed price (`repUnitPrice`): (sale price − his price) × quantity, a loss counts
 * too (he owes his price), minus the invoice discount; other lines: his locked percent of their value
 * (with their shipping charge), as before. */
export function invoiceRepCommission(invoice: Invoice): number | undefined {
  if (invoice.kind !== "sale" || !invoice.representativeId) return undefined;
  const rule = invoice.repShare;
  if (invoice.returnOfInvoiceId) return rule?.mode === "return" ? -rule.amount : undefined;
  if (rule?.mode === "amount") return amountCommission(invoice, rule.amount);
  if (rule?.mode === "profit") return profitCommission(invoice, rule.percent);
  const fixed = invoice.lines.filter((l) => l.repUnitPrice !== undefined);
  const percent = invoice.representativeCommissionPercent;
  if (fixed.length === 0) return percent === undefined ? undefined : (percent / 100) * invoiceTotal(invoice);
  const own = fixed.reduce((sum, l) => sum + (l.unitPrice - l.repUnitPrice!) * l.quantity, 0);
  const others = invoice.lines.filter((l) => l.repUnitPrice === undefined).reduce((sum, l) => sum + l.quantity * l.unitPrice + (l.shippingCharge ?? 0), 0);
  return Math.round((own - invoice.discount + (percent !== undefined ? (percent / 100) * others : 0)) * 100) / 100;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** His fixed-price lines as always (sale − his price); the other lines: the percent of their profit (value + delivery
 * charge − what they and their delivery cost us − the discount), never below zero. */
function profitCommission(invoice: Invoice, percent: number): number {
  const fixed = invoice.lines.filter((l) => l.repUnitPrice !== undefined);
  const others = invoice.lines.filter((l) => l.repUnitPrice === undefined);
  const own = fixed.reduce((sum, l) => sum + (l.unitPrice - l.repUnitPrice!) * l.quantity, 0) - (fixed.length > 0 ? invoice.discount : 0);
  const profit = others.reduce((sum, l) => sum + l.quantity * (l.unitPrice - (l.unitCost ?? l.unitPrice)) + (l.shippingCharge ?? 0) - (l.shippingCost ?? 0), 0) - (fixed.length > 0 ? 0 : invoice.discount);
  return cents(own + Math.max(0, (percent / 100) * profit));
}

/** A sum per sale. Lines with his fixed price keep it (sale − his price); the sum is for the other lines. */
function amountCommission(invoice: Invoice, amount: number): number {
  const fixed = invoice.lines.filter((l) => l.repUnitPrice !== undefined);
  if (fixed.length === 0) return amount;
  return cents(fixed.reduce((sum, l) => sum + (l.unitPrice - l.repUnitPrice!) * l.quantity, 0) - invoice.discount + (fixed.length < invoice.lines.length ? amount : 0));
}

/** The percent of the sale that gives an older version of the app the same commission (see `Invoice.repShare`). */
function samePercentOfSale(invoice: Invoice, commission: number): number {
  const fixed = invoice.lines.filter((l) => l.repUnitPrice !== undefined);
  if (fixed.length === 0) return invoiceTotal(invoice) > 0 ? (commission / invoiceTotal(invoice)) * 100 : 0;
  const own = fixed.reduce((sum, l) => sum + (l.unitPrice - l.repUnitPrice!) * l.quantity, 0) - invoice.discount;
  const others = invoice.lines.filter((l) => l.repUnitPrice === undefined).reduce((sum, l) => sum + l.quantity * l.unitPrice + (l.shippingCharge ?? 0), 0);
  return others > 0 ? ((commission - own) / others) * 100 : 0;
}

/** 💵 The money this invoice put in the rep's hand (a return he paid back himself: negative) - it is on him until he
 * hands it over. An invoice from before counts its whole paid amount, as it always did. */
export function repCollected(invoice: Invoice): number {
  if (invoice.kind !== "sale" || !invoice.representativeId) return 0;
  if (invoice.returnOfInvoiceId) return invoice.refundFrom === "rep" ? -(invoice.refund ?? 0) : 0;
  return invoice.paidTo === "owner" ? 0 : Math.max(0, invoice.paidAmount);
}

/** ↩️ What a return takes off the party's account: its value without the part given back in money. */
export function returnCredit(ret: Invoice): number {
  return cents(invoiceTotal(ret) - (ret.refund ?? 0));
}

export function invoiceBalanceDue(invoice: Invoice): number {
  return invoiceTotal(invoice) - invoice.paidAmount;
}

export function invoicePaymentStatus(invoice: Invoice): InvoicePaymentStatus {
  const due = invoiceBalanceDue(invoice);
  if (due <= 0.005) return "paid"; // less than a cent is rounding, not a debt
  if (invoice.paidAmount <= 0.0001) return "credit";
  return "partial";
}

export interface CreateInvoiceInput {
  kind: InvoiceKind;
  date: string;
  currencyCode: string;
  lines: InvoiceLineInput[];
  discount?: number;
  paidAmount?: number;
  clientId?: string;
  supplierId?: string;
  /** Sale only - see Invoice.representativeId. */
  representativeId?: string;
  /** Sale only, required alongside representativeId - the representative's commission percent to
   * lock onto this invoice (the caller reads it from the current Representative record). */
  representativeCommissionPercent?: number;
  repShare?: RepShareRule;
  paidTo?: Invoice["paidTo"];
  warehouseId?: string;
  refund?: number;
  refundFrom?: "rep";
  note?: string;
  /** Only for a return invoice - the original invoice this one reverses. */
  returnOfInvoiceId?: string;
}

export type CreateInvoiceResult =
  | { ok: true; invoices: InvoiceList; transactions: StoreTransactionList; invoice: Invoice }
  | { ok: false; message: string };

/** The only way an invoice is ever created - one recordStoreTransaction call per line (so every
 * existing quantity/price/stock validation still applies unchanged), then the invoice record
 * itself. Any line failing aborts the whole invoice: transactions/invoices are returned unchanged,
 * never a partially-applied invoice. */
export function createInvoice(
  invoices: InvoiceList,
  transactions: StoreTransactionList,
  input: CreateInvoiceInput,
  /** ✎ An edited invoice keeps its own id and creation time (lib/invoiceEdit.ts). */
  keep?: { id: string; createdAt: string },
  /** 🏬 What was moved between the warehouses (each sells only what it holds). */
  transfers: StoreTransferList = [],
): CreateInvoiceResult {
  if (input.lines.length === 0) {
    return { ok: false, message: "أضف مادة واحدة على الأقل للفاتورة" };
  }

  const isReturn = input.returnOfInvoiceId !== undefined;
  const normalTxnKind: StoreTransactionKind = input.kind === "sale" ? "sell" : "buy";
  const txnKind: StoreTransactionKind = isReturn ? (normalTxnKind === "sell" ? "buy" : "sell") : normalTxnKind;

  const invoiceId = keep?.id ?? newId("invoice");
  let workingTransactions = transactions;
  const lines: InvoiceLine[] = [];

  for (const line of input.lines) {
    const shippingCost = input.kind === "sale" ? line.shippingCost : undefined;
    const shippingCharge = input.kind === "sale" ? line.shippingCharge : undefined;
    if (shippingCost !== undefined && (!Number.isFinite(shippingCost) || shippingCost < 0)) {
      return { ok: false, message: "تكلفة الشحن يجب أن تكون صفرًا أو أكبر" };
    }
    if (shippingCharge !== undefined && (!Number.isFinite(shippingCharge) || shippingCharge < 0)) {
      return { ok: false, message: "سعر الشحن يجب أن يكون صفرًا أو أكبر" };
    }

    const txnInput: CreateStoreTransactionInput = {
      itemId: line.itemId,
      kind: txnKind,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      currencyCode: input.currencyCode,
      clientId: input.kind === "sale" && !isReturn ? input.clientId : undefined,
      date: input.date,
      invoiceId,
      warehouseId: input.warehouseId,
    };
    const result = recordStoreTransaction(workingTransactions, txnInput, transfers);
    if (!result.ok) return { ok: false, message: result.message };
    workingTransactions = result.transactions;
    lines.push({
      itemId: line.itemId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      shippingCost,
      shippingCharge,
      ...(input.kind === "sale" && line.unitCost !== undefined && Number.isFinite(line.unitCost) && line.unitCost >= 0 ? { unitCost: line.unitCost } : {}),
      ...(input.kind === "sale" && !isReturn && input.representativeId && line.repUnitPrice !== undefined && line.repUnitPrice >= 0 ? { repUnitPrice: line.repUnitPrice } : {}),
      ...(line.priceOnce && !isReturn ? { priceOnce: true } : {}),
      // 📦 one KIT per device piece - a sale makes a device of each, a purchase puts them in stock.
      // A return names the pieces that came back (all of them, or the ones he knows).
      ...(line.units && line.units.length > 0 && (isReturn ? line.units.length <= line.quantity : line.units.length === line.quantity)
        ? { units: line.units.map((u) => ({ id: u.id, ...(u.kit?.trim() ? { kit: u.kit.trim() } : {}), ...(u.serial?.trim() ? { serial: u.serial.trim() } : {}), ...(u.name?.trim() ? { name: u.name.trim() } : {}) })) }
        : {}),
      transactionId: result.transaction.id,
    });
  }

  const subtotal = lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
  const discount = input.discount ?? 0;
  if (!Number.isFinite(discount) || discount < 0) {
    return { ok: false, message: "الخصم يجب أن يكون صفرًا أو أكبر" };
  }
  if (discount > subtotal) {
    return { ok: false, message: "الخصم أكبر من إجمالي الفاتورة" };
  }

  // A paidAmount above the total is a real, legitimate case (the customer prepaid more than this
  // invoice's own value) - never rejected. It just makes invoiceBalanceDue negative, which
  // computeClientStoreBalance already reports as a "له" credit owed back to them (see
  // AccountsSection.tsx), exactly like an ordinary underpayment reports as a debt owed by them.
  const paidAmount = Math.max(0, input.paidAmount ?? 0);

  const refund = isReturn ? input.refund ?? 0 : 0;
  if (!Number.isFinite(refund) || refund < 0) return { ok: false, message: "المبلغ المُعاد يجب أن يكون صفرًا أو أكبر" };
  if (refund > subtotal - discount + 0.005) return { ok: false, message: "المبلغ المُعاد أكبر من قيمة المرتجع" };
  const rule = input.kind === "sale" && input.representativeId ? input.repShare : undefined;
  if (rule && (isReturn ? rule.mode !== "return" : rule.mode === "return")) return { ok: false, message: "عمولة المندوب غير صحيحة" };
  if (rule?.mode === "profit" && !(rule.percent >= 0 && rule.percent <= 100)) return { ok: false, message: "نسبة المندوب بين 0 و 100" };
  if (rule && rule.mode !== "profit" && !Number.isFinite(rule.amount)) return { ok: false, message: "أدخل مبلغ العمولة" };
  if (rule?.mode === "amount" && rule.amount < 0) return { ok: false, message: "العمولة يجب أن تكون صفرًا أو أكبر" };
  const withRep = input.kind === "sale" && Boolean(input.representativeId) && (!isReturn || rule?.mode === "return");

  const invoice: Invoice = {
    id: invoiceId,
    kind: input.kind,
    date: input.date,
    currencyCode: input.currencyCode,
    lines,
    discount,
    paidAmount,
    clientId: input.kind === "sale" && !isReturn ? input.clientId : undefined,
    supplierId: input.kind === "purchase" && !isReturn ? input.supplierId : undefined,
    representativeId: withRep ? input.representativeId : undefined,
    representativeCommissionPercent:
      input.kind === "sale" && !isReturn && input.representativeId ? input.representativeCommissionPercent : undefined,
    ...(rule ? { repShare: rule } : {}),
    ...(withRep && !isReturn && input.paidTo ? { paidTo: input.paidTo } : {}),
    ...(input.warehouseId && input.warehouseId !== MAIN_WAREHOUSE ? { warehouseId: input.warehouseId } : {}),
    ...(refund > 0 ? { refund } : {}),
    ...(refund > 0 && withRep && input.refundFrom === "rep" ? { refundFrom: "rep" as const } : {}),
    note: input.note?.trim() || undefined,
    returnOfInvoiceId: input.returnOfInvoiceId,
    createdAt: keep?.createdAt ?? nowIso(),
  };
  if (rule && !isReturn) invoice.representativeCommissionPercent = samePercentOfSale(invoice, invoiceRepCommission(invoice) ?? 0);

  return { ok: true, invoices: [...invoices, invoice], transactions: workingTransactions, invoice };
}

export function getInvoice(invoices: InvoiceList, invoiceId: string): Invoice | undefined {
  return invoices.find((inv) => inv.id === invoiceId);
}

/** Every invoice, newest first. */
export function listInvoices(invoices: InvoiceList): InvoiceList {
  return [...invoices].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.createdAt < b.createdAt ? 1 : -1));
}

export function listInvoicesForClient(invoices: InvoiceList, clientId: string): InvoiceList {
  return listInvoices(invoices.filter((inv) => inv.clientId === clientId));
}

export function listInvoicesForSupplier(invoices: InvoiceList, supplierId: string): InvoiceList {
  return listInvoices(invoices.filter((inv) => inv.supplierId === supplierId));
}

/** Every return already recorded against one invoice, newest first - shown on the original
 * invoice so it's obvious some of it was already reversed. */
export function listReturnsForInvoice(invoices: InvoiceList, invoiceId: string): InvoiceList {
  return listInvoices(invoices.filter((inv) => inv.returnOfInvoiceId === invoiceId));
}

/** How much a client currently owes from store sales, grouped by currency (positive = they owe
 * us) - every one of their own (non-return) sale invoices' still-unpaid balance, minus the full
 * value of any return filed against one of those invoices (a return forgives that much debt
 * outright, except the part given back in money: `returnCredit`). Never mixes currencies - a MRU invoice and a USD invoice for
 * the same client are two separate figures, exactly like ledgerStore.ts's own per-currency
 * balances. Entirely separate from ledgerStore.ts's own per-device Starlink balance too - a
 * different business (retail goods, not the subscription service). */
export function computeClientStoreBalance(
  invoices: InvoiceList,
  clientId: string,
  adjustments: PartyAdjustment[] = [],
): Record<string, number> {
  const own = invoices.filter((inv) => inv.kind === "sale" && !inv.returnOfInvoiceId && inv.clientId === clientId);
  const balance: Record<string, number> = {};
  for (const inv of own) {
    balance[inv.currencyCode] = (balance[inv.currencyCode] ?? 0) + invoiceBalanceDue(inv);
    for (const ret of listReturnsForInvoice(invoices, inv.id)) {
      balance[ret.currencyCode] = (balance[ret.currencyCode] ?? 0) - returnCredit(ret);
    }
  }
  addAdjustments(balance, adjustments, "client", clientId);
  return balance;
}

/** Manual balance entries (partyBalanceStore.ts) on top of an invoice-derived balance. */
function addAdjustments(balance: Record<string, number>, adjustments: PartyAdjustment[], partyKind: PartyKind, partyId: string) {
  for (const a of adjustments) {
    if (a.partyKind !== partyKind || a.partyId !== partyId) continue;
    balance[a.currencyCode] = (balance[a.currencyCode] ?? 0) + adjustmentDelta(a);
  }
}

/** The mirror of computeClientStoreBalance for a supplier - how much WE still owe them (positive
 * = we owe them), grouped by currency, from purchase invoices minus anything returned to them. */
export function computeSupplierStoreBalance(
  invoices: InvoiceList,
  supplierId: string,
  adjustments: PartyAdjustment[] = [],
): Record<string, number> {
  const own = invoices.filter((inv) => inv.kind === "purchase" && !inv.returnOfInvoiceId && inv.supplierId === supplierId);
  const balance: Record<string, number> = {};
  for (const inv of own) {
    balance[inv.currencyCode] = (balance[inv.currencyCode] ?? 0) + invoiceBalanceDue(inv);
    for (const ret of listReturnsForInvoice(invoices, inv.id)) {
      balance[ret.currencyCode] = (balance[ret.currencyCode] ?? 0) - returnCredit(ret);
    }
  }
  addAdjustments(balance, adjustments, "supplier", supplierId);
  return balance;
}

export interface PartyStoreTotals {
  /** Sum of every own (non-return) invoice's total. */
  total: number;
  /** Sum of what was actually paid on those invoices. */
  paid: number;
  /** Full value of every return filed against those invoices. */
  returned: number;
  /** Net signed effect of manual balance entries (partyBalanceStore.ts), same sign convention as
   * remaining. */
  adjusted: number;
  /** 💱 Only in أوقية, when سيفا / فرنك operations with a locked rate were taken off it (lib/sifaFold.ts): the سيفا
   * that folded in (absolute) and the rates used - for «منه 38,000 سيفا خُصمت بسعر …». */
  foldedSifa?: { sifa: number; rates: number[] };
  /** 💱 A سيفا balance of an أوقية customer holding an operation with no locked rate: it stays apart, and says so. */
  noRate?: boolean;
  /** total - paid - returned + adjusted: same figure computeClientStoreBalance /
   * computeSupplierStoreBalance report (positive = still unpaid, negative = overpaid). */
  remaining: number;
}

function partyKindFor(kind: InvoiceKind): PartyKind {
  return kind === "sale" ? "client" : "supplier";
}

function ownPartyInvoices(invoices: InvoiceList, kind: InvoiceKind, partyId: string): InvoiceList {
  return invoices.filter(
    (inv) =>
      inv.kind === kind &&
      !inv.returnOfInvoiceId &&
      (kind === "sale" ? inv.clientId === partyId : inv.supplierId === partyId),
  );
}

/** Per-currency invoiced/paid/returned/adjusted/remaining breakdown for one client ("sale") or
 * supplier ("purchase") - never mixes currencies, same rule as every balance in this app. */
export function computePartyStoreTotals(
  invoices: InvoiceList,
  kind: InvoiceKind,
  partyId: string,
  adjustments: PartyAdjustment[] = [],
  /** 💱 A customer in أوقية: his سيفا entries with a locked rate count in أوقية at it (sifaFold.ts). */
  foldSifa = false,
): Record<string, PartyStoreTotals> {
  const result: Record<string, PartyStoreTotals> = {};
  const bucket = (currency: string) =>
    (result[currency] ??= { total: 0, paid: 0, returned: 0, adjusted: 0, remaining: 0 });
  for (const inv of ownPartyInvoices(invoices, kind, partyId)) {
    const own = bucket(inv.currencyCode);
    own.total += invoiceTotal(inv);
    own.paid += inv.paidAmount;
    for (const ret of listReturnsForInvoice(invoices, inv.id)) {
      bucket(ret.currencyCode).returned += returnCredit(ret);
    }
  }
  const partyKind = partyKindFor(kind);
  for (const a of adjustments) {
    if (a.partyKind !== partyKind || a.partyId !== partyId) continue;
    const fold = foldSifa ? foldOne(a.currencyCode, a.amount, a.sifaMruPer1000) : null;
    if (fold) {
      const mru = bucket("MRU");
      mru.adjusted += Math.sign(adjustmentDelta(a)) * fold.amount;
      const note = (mru.foldedSifa ??= { sifa: 0, rates: [] });
      note.sifa += a.amount;
      note.rates.push(fold.rate);
      continue;
    }
    const own = bucket(a.currencyCode);
    own.adjusted += adjustmentDelta(a);
    if (foldSifa && a.currencyCode === "SIFA") own.noRate = true;
  }
  for (const totals of Object.values(result)) {
    totals.remaining = totals.total - totals.paid - totals.returned + totals.adjusted;
  }
  return result;
}

/** "deleted" (🗑️ lib/deletedOps.ts): an operation deleted at that moment - shown, never counted (delta 0). */
export type PartyStatementRowType = "invoice" | "return" | "adjustment" | "device-charge" | "device-payment" | "deleted";

export interface PartyStatementRow {
  id: string;
  type: PartyStatementRowType;
  date: string;
  /** Orders same-day rows. */
  createdAt: string;
  currencyCode: string;
  /** Set for "invoice"/"return" rows. */
  invoice?: Invoice;
  /** Set for "adjustment" rows. */
  adjustment?: PartyAdjustment;
  /** Set for "device-*" rows (see clientAccount.ts). */
  deviceName?: string;
  /** The device of a "device-*" row (its email, its shipment's profit - lib/partyMovements.ts). */
  accountId?: string;
  /** A "device-payment" row: how it was paid / the customers' سيفا rate locked on it - for «15,000F» (opMoney.ts). */
  paymentMethod?: string;
  sifaMruPer1000?: number;
  /** 💱 The row was folded into أوقية (sifaFold.ts): currencyCode/amount/paid/delta are أوقية; this is what it was. */
  foldedFrom?: FoldedFrom;
  note?: string;
  amount: number;
  paid: number;
  /** This row's own signed effect on the running balance. */
  delta: number;
  /** Running balance in this row's own currency after this row, oldest-first order. */
  balanceAfter: number;
}

export type PartyStatementRowInput = Omit<PartyStatementRow, "balanceAfter">;

/** Sorts rows oldest-first, fills in each one's running per-currency balance, and returns them
 * newest-first for display. */
export function withRunningBalance(rows: PartyStatementRowInput[]): PartyStatementRow[] {
  const sorted = [...rows].sort((a, b) =>
    a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0,
  );
  const running: Record<string, number> = {};
  return sorted
    .map((row) => {
      running[row.currencyCode] = (running[row.currencyCode] ?? 0) + row.delta;
      return { ...row, balanceAfter: running[row.currencyCode] };
    })
    .reverse();
}

/** The store's own rows for one party (invoices, returns, manual balance entries), before the
 * running balance is computed - see buildPartyStatement. */
export function buildPartyStatementRows(
  invoices: InvoiceList,
  kind: InvoiceKind,
  partyId: string,
  adjustments: PartyAdjustment[] = [],
  foldSifa = false,
): PartyStatementRowInput[] {
  const own = ownPartyInvoices(invoices, kind, partyId);
  const ownIds = new Set(own.map((inv) => inv.id));
  const returns = invoices.filter((inv) => inv.returnOfInvoiceId !== undefined && ownIds.has(inv.returnOfInvoiceId));
  const partyKind = partyKindFor(kind);
  return [
    ...[...own, ...returns].map((invoice): PartyStatementRowInput => {
      const isReturn = invoice.returnOfInvoiceId !== undefined;
      const amount = invoiceTotal(invoice);
      // a return given back in money (now or partly) moves the account only by the rest
      const paid = isReturn ? invoice.refund ?? 0 : invoice.paidAmount;
      return {
        id: invoice.id,
        type: isReturn ? "return" : "invoice",
        date: invoice.date,
        createdAt: invoice.createdAt,
        currencyCode: invoice.currencyCode,
        invoice,
        note: invoice.note,
        amount,
        paid,
        delta: isReturn ? -returnCredit(invoice) : amount - paid,
      };
    }),
    ...adjustments
      .filter((a) => a.partyKind === partyKind && a.partyId === partyId)
      .map((adjustment): PartyStatementRowInput => {
        const fold = foldSifa ? foldOne(adjustment.currencyCode, adjustment.amount, adjustment.sifaMruPer1000) : null;
        if (fold) {
          return {
            id: adjustment.id,
            type: "adjustment",
            date: adjustment.date,
            createdAt: adjustment.createdAt,
            currencyCode: "MRU",
            adjustment,
            note: adjustment.note,
            amount: fold.amount,
            paid: 0,
            delta: Math.sign(adjustmentDelta(adjustment)) * fold.amount,
            sifaMruPer1000: fold.rate,
            foldedFrom: { currency: "SIFA", amount: adjustment.amount, rate: fold.rate, ...(adjustment.paymentMethod ? { paymentMethod: adjustment.paymentMethod } : {}) },
          };
        }
        return {
          id: adjustment.id,
          type: "adjustment",
          date: adjustment.date,
          createdAt: adjustment.createdAt,
          currencyCode: adjustment.currencyCode,
          adjustment,
          note: adjustment.note,
          amount: adjustment.amount,
          paid: 0,
          delta: adjustmentDelta(adjustment),
        };
      }),
  ];
}

/** كشف الحساب: every own invoice, every return filed against one of them, and every manual
 * balance entry, with a running per-currency balance computed oldest-first. Returned newest-first
 * for display. */
export function buildPartyStatement(
  invoices: InvoiceList,
  kind: InvoiceKind,
  partyId: string,
  adjustments: PartyAdjustment[] = [],
): PartyStatementRow[] {
  return withRunningBalance(buildPartyStatementRows(invoices, kind, partyId, adjustments));
}

/** Total quantity of one item already returned against an invoice - used to cap how much more of
 * that line can still be returned. */
export function returnedQuantityForLine(invoices: InvoiceList, invoiceId: string, itemId: string): number {
  return listReturnsForInvoice(invoices, invoiceId)
    .flatMap((inv) => inv.lines)
    .filter((l) => l.itemId === itemId)
    .reduce((sum, l) => sum + l.quantity, 0);
}

/** Current stock, exposed here too (re-exported thinly from storeStore.ts) so callers building an
 * invoice form don't need a second import just to check sell-line quantities against it. */
export { computeStock };
