import { awaitingCost } from "./awaitingBill";
import { isShipmentEntry, type LedgerEntry, type StarlinkCost } from "./ledgerStore";

/**
 * ✏️ «تعديل الحركة» - what the Starlink cost of an edited entry becomes (EditLedgerEntryDialog).
 *
 * Dec 21 2026 audit: the dialog rebuilt the cost from its fields on EVERY save, so
 * - a plain «➕ إضافة عليه» (no cost at all) became «⏳ الفاتورة لم تنزل بعد» - a D he never owed;
 * - a shipment paid from the card lost `paidVia: "card"` (and settledAt, stillDueOk…) - the card's balance rose;
 * - the profit rates were locked again at today's rates by a note-only edit.
 * Now: cost fields he did not touch keep the cost exactly as it was; a cost he changed keeps every other mark.
 */

export interface CostEdit {
  /** The «تكلفة» field as typed ("" = none). */
  amount: string;
  currencyCode: string;
  /** The cost currency's rate field as typed (1 USD = ? currency). */
  rate: string;
  /** «D - لم أدفع لستارلينك بعد». */
  markD: boolean;
}

export interface CostEditContext {
  /** The entry's (possibly edited) date - a cost settled here is paid that day unless it already had a day. */
  date: string;
  mruRate?: number;
  sifaRate?: number;
  now?: Date;
}

export type CostEditResult =
  | { ok: true; starlinkCost: StarlinkCost | undefined; profitCurrencyRates: LedgerEntry["profitCurrencyRates"] }
  | { ok: false; error: string };

/** The cost section is shown for a shipment, or for any entry that already carries a cost - never for a plain balance
 * («➕ إضافة عليه») or a travel-registration fee. */
export function editShowsCost(entry: LedgerEntry): boolean {
  return entry.kind === "debit" && (isShipmentEntry(entry) || entry.starlinkCost !== undefined);
}

/** The dialog's cost fields still say exactly what the entry has. */
export function costUnchanged(entry: LedgerEntry, edit: CostEdit): boolean {
  const cost = entry.starlinkCost;
  const typed = edit.amount.trim();
  if (!cost) return typed === "";
  const sameAmount = cost.amount === undefined ? typed === "" : typed !== "" && Number(typed) === cost.amount;
  const sameCurrency = (cost.currencyCode ?? "") === edit.currencyCode;
  const sameRate = cost.rate ? Number(edit.rate) === cost.rate.rateFromUsd : true;
  const sameStatus = (cost.status === "pending") === edit.markD;
  return sameAmount && sameCurrency && sameRate && sameStatus;
}

export function editedCost(entry: LedgerEntry, edit: CostEdit, ctx: CostEditContext): CostEditResult {
  const same: CostEditResult = { ok: true, starlinkCost: entry.starlinkCost, profitCurrencyRates: entry.profitCurrencyRates };
  if (entry.kind !== "debit" || !editShowsCost(entry) || costUnchanged(entry, edit)) return same;
  const now = ctx.now ?? new Date();
  const old = entry.starlinkCost;
  const typed = edit.amount.trim();

  if (!typed) {
    // ⏭️ the cost was cleared (his Oct 30 2026 «تخطي بدون إضافة مبلغ»): waiting for Starlink's invoice, filled by a read
    return { ok: true, starlinkCost: old?.awaitingBill ? old : awaitingCost(edit.currencyCode || undefined, now), profitCurrencyRates: undefined };
  }
  if (!edit.currencyCode) return { ok: false, error: "اختر عملة دفع Starlink" };
  const amount = Number(typed);
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: "أدخل مبلغ تكلفة Starlink أكبر من صفر" };
  const isUsd = edit.currencyCode === "USD";
  const rateFromUsd = Number(edit.rate);
  if (!isUsd && (!Number.isFinite(rateFromUsd) || rateFromUsd <= 0)) return { ok: false, error: "أدخل سعر صرف صحيح لعملة الدفع لـ Starlink" };
  if (!edit.markD) {
    if (ctx.mruRate === undefined) return { ok: false, error: "سعر الأوقية مقابل الدولار غير موجود في الإعدادات" };
    if (ctx.sifaRate === undefined) return { ok: false, error: "سعر السيفا مقابل الدولار غير موجود في الإعدادات" };
  }
  const rate = isUsd ? undefined : { rateFromUsd, usdValue: amount / rateFromUsd };
  // every other mark stays (paidVia "card", settledAt, stillDueOk, note…); a typed cost is a real one: no longer waiting,
  // waived (burned device) or dropped
  const { awaitingBill: _waiting, waived: _waived, dropped: _dropped, ...kept } = old ?? ({} as Partial<StarlinkCost>);
  if (edit.markD) {
    const { paidAt: _paidAt, paidVia: _paidVia, settledAt: _settledAt, stillDueOk: _ok, ...unpaid } = kept;
    return {
      ok: true,
      starlinkCost: { ...unpaid, status: "pending", currencyCode: edit.currencyCode, amount, rate, ...(old?.status === "settled" ? { unsettledAt: now.toISOString() } : {}) },
      profitCurrencyRates: undefined,
    };
  }
  const wasPaid = old?.status === "settled";
  return {
    ok: true,
    starlinkCost: {
      ...kept,
      status: "settled",
      currencyCode: edit.currencyCode,
      amount,
      rate,
      paidAt: old?.paidAt ?? ctx.date,
      ...(wasPaid ? {} : { settledAt: now.toISOString() }),
    },
    // an explicit correction of the cost is made now - its profit is locked at today's rates (as before)
    profitCurrencyRates: { MRU: ctx.mruRate, SIFA: ctx.sifaRate },
  };
}
