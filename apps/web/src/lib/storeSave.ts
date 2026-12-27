/**
 * 💾 Every save of the store goes through here (the cart, a return, an edited or cancelled invoice, a transfer): what is
 * stored NOW is read again first - another phone of the team may have sold in the meantime - then checked, then the
 * invoice, its stock, its cash and its devices are written as one or not at all (saleDevicesStore.ts).
 */

import { deleteCashEntry, loadCashEntries, recordCashEntry, saveCashEntries } from "./cashStore";
import { getClient, loadClientStore } from "./clientStore";
import { loadCurrencyStore } from "./currencyStore";
import { loadDemoAccounts } from "./demoAccountStore";
import { deleteInvoice, updateInvoice, type InvoiceEditInput, type InvoiceEditResult } from "./invoiceEdit";
import { loadInvoices, type Invoice } from "./invoiceStore";
import { confirmClosedMonthChange } from "./monthClosing";
import { checkoutCart, checkoutReturn, checkUnits, keepCartPrices, lastPrices, type Cart, type PosData, type PosResult, type ReturnInput } from "./posCart";
import { loadRepresentativeStore } from "./repStore";
import { unitIds, type SaleDevicesResult } from "./saleDevices";
import { commitInvoiceWithDevices } from "./saleDevicesStore";
import { isDemoMode } from "./settingsStore";
import { deleteStoreTransaction, loadStoreItems, loadStoreTransactions, MAIN_WAREHOUSE, saveStoreItems, saveStoreTransactions, stockShortfall, warehouseStock } from "./storeStore";
import { addTransfer, loadTransfers, loadWarehouses, removeTransfer, saveTransfers, warehouseName, type TransferInput } from "./warehouseStore";

export type StoreSaveResult = { ok: true; invoice?: Invoice; devices: SaleDevicesResult | null; /** Said to him after a save that went through. */ note?: string } | { ok: false; message: string; duplicate?: Invoice };

const CLOSED = "لم يُحفظ (الشهر مُقفل)";

export function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Everything the store works on, as stored now. */
export function loadPosData(): PosData {
  return {
    items: loadStoreItems(),
    invoices: loadInvoices(),
    transactions: loadStoreTransactions(),
    transfers: loadTransfers(),
    cash: loadCashEntries(),
    warehouses: loadWarehouses(),
    reps: loadRepresentativeStore(),
    accounts: isDemoMode() ? loadDemoAccounts([]) : [],
    rates: Object.fromEntries(Object.entries(loadCurrencyStore()).map(([code, c]) => [code, c.rateFromUsd])),
  };
}

const clientName = (id: string) => getClient(loadClientStore(), id)?.name;

function commit(result: PosResult | InvoiceEditResult, invoiceId: string): StoreSaveResult {
  if (!result.ok) return result;
  const saved = commitInvoiceWithDevices(result, result.invoice, invoiceId);
  return saved.ok ? { ok: true, invoice: result.invoice, devices: saved.devices } : saved;
}

export function saveCart(cart: Cart): StoreSaveResult {
  const data = loadPosData();
  const result = checkoutCart(cart, data, todayKey(), clientName);
  if (result.ok && !confirmClosedMonthChange([result.invoice.date])) return { ok: false, message: CLOSED };
  const saved = commit(result, cart.id);
  if (!saved.ok) return saved;
  // 💾 the prices he chose to keep - judged against what was recorded BEFORE this operation
  const before = loadStoreItems();
  const items = keepCartPrices(cart, before, lastPrices(data.transactions, data.invoices));
  if (items !== before && write(() => saveStoreItems(items))) return { ...saved, note: "سُجّلت العملية، ولم يُحفظ السعر الجديد (الذاكرة ممتلئة)" };
  return saved;
}

/** 🏬 An expense of one warehouse: an ordinary entry of الكاش that says its warehouse. */
export function saveWarehouseExpense(input: { warehouseId: string; amount: number; currencyCode: string; date: string; note?: string }): string | null {
  const result = recordCashEntry(loadCashEntries(), { kind: "out", category: `مصروف ${warehouseName(loadWarehouses(), input.warehouseId)}`, ...input });
  if (!result.ok) return result.message;
  if (!confirmClosedMonthChange([input.date])) return CLOSED;
  return write(() => saveCashEntries(result.entries));
}

export function deleteWarehouseExpense(id: string): string | null {
  const entries = loadCashEntries();
  const entry = entries.find((e) => e.id === id);
  if (!entry?.warehouseId || entry.invoiceId) return "المصروف غير موجود";
  if (!confirmClosedMonthChange([entry.date])) return CLOSED;
  return write(() => saveCashEntries(deleteCashEntry(entries, id)));
}

/** `id` is made when the return sheet opens: a second tap finds the first. */
export function saveReturn(invoiceId: string, input: ReturnInput, id: string): StoreSaveResult {
  const result = checkoutReturn(invoiceId, input, loadPosData(), id);
  if (result.ok && !confirmClosedMonthChange([input.date])) return { ok: false, message: CLOSED };
  return commit(result, id);
}

export function saveInvoiceEdit(invoiceId: string, input: InvoiceEditInput): StoreSaveResult {
  const data = loadPosData();
  const original = data.invoices.find((i) => i.id === invoiceId);
  // 📡 a KIT / SN changed on a sale is checked like a new one; what was already there is left alone.
  const known = new Set(original?.lines.flatMap((l) => l.units ?? []).flatMap(unitIds));
  const changed = input.lines.some((l) => (l.units ?? []).some((u) => unitIds(u).some((id) => !known.has(id))));
  if (original && changed) {
    const lines = input.lines.map((l, i) => ({ itemId: original.lines[i]?.itemId ?? "", quantity: l.quantity, unitPrice: l.unitPrice, units: l.units }));
    const others = { ...data, invoices: data.invoices.filter((i) => i.id !== invoiceId) };
    const units = checkUnits({ kind: original.kind, warehouseId: original.warehouseId ?? MAIN_WAREHOUSE, lines }, others, clientName, invoiceId);
    if (!units.ok) return units;
    input = { ...input, lines: input.lines.map((l, i) => (l.units ? { ...l, units: units.lines[i]!.units } : l)) };
  }
  const result = updateInvoice(data.invoices, data.transactions, data.cash, invoiceId, input, data.transfers);
  if (result.ok && !confirmClosedMonthChange([original?.date, input.date])) return { ok: false, message: CLOSED };
  return commit(result, invoiceId);
}

export function saveInvoiceDelete(invoiceId: string): StoreSaveResult {
  const data = loadPosData();
  const result = deleteInvoice(data.invoices, data.transactions, data.cash, invoiceId, data.transfers);
  if (result.ok && !confirmClosedMonthChange([data.invoices.find((i) => i.id === invoiceId)?.date])) return { ok: false, message: CLOSED };
  return commit(result, invoiceId);
}

export function saveTransfer(input: TransferInput): string | null {
  const data = loadPosData();
  const result = addTransfer({ ...data, book: data.warehouses }, input);
  if (!result.ok) return result.message;
  return write(() => saveTransfers(result.transfers));
}

export function undoTransfer(id: string): string | null {
  const data = loadPosData();
  const result = removeTransfer({ ...data, book: data.warehouses }, id);
  if (!result.ok) return result.message;
  return write(() => saveTransfers(result.transfers));
}

/** × on an old movement that belongs to no invoice. */
export function deleteLooseMovement(id: string): string | null {
  const { transactions, transfers } = loadPosData();
  const next = deleteStoreTransaction(transactions, id);
  if (stockShortfall(warehouseStock(transactions, transfers), warehouseStock(next, transfers))) return "بيعت أو نُقلت هذه البضاعة - حذف الحركة يجعل المخزون أقل من صفر";
  return write(() => saveStoreTransactions(next));
}

function write(save: () => void): string | null {
  try {
    save();
    return null;
  } catch {
    return "تعذّر الحفظ - ذاكرة الهاتف ممتلئة";
  }
}
