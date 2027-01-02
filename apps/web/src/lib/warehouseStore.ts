/**
 * 🏬 The store's warehouses (his Dec 26 2026 ask «مخازن متعددة، وإمكانية تخصيص مخزن لكل مندوب… نقل المواد والأجهزة
 * بين المخازن»). The main warehouse is not a record: it holds everything bought before, and every movement without a
 * `warehouseId`. A warehouse may belong to one of the existing reps - a sale from it is his sale, in his existing
 * account. A warehouse is never deleted, only closed (`archivedAt`), so old invoices keep its name.
 *
 * The stock of each warehouse is derived (storeStore.ts `warehouseStock`); a transfer is its own reviewable record.
 */

import { currentAuthor } from "./authorName";
import { stampList, stampMap, type Authored } from "./authorMark";
import { storedBefore } from "./changeLogStore";
import type { Invoice } from "./invoiceStore";
import type { RepresentativeStore } from "./repStore";
import { costBook } from "./storeCost";
import { cleanKit, deviceStock, isStarlinkItem, unitText } from "./saleDevices";
import {
  MAIN_WAREHOUSE,
  stockIn,
  stockShortfall,
  tidyQuantity,
  warehouseStock,
  type StoreItemRegistry,
  type StoreTransactionList,
  type StoreTransfer,
  type StoreTransferList,
  type TransferUnit,
  type WarehouseStock,
} from "./storeStore";

export const WAREHOUSES_KEY = "starnet_store_warehouses_v1";
export const TRANSFERS_KEY = "starnet_store_transfers_v1";

/** How the rep's commission is worked out on a sale from this warehouse, before any change on the sale itself:
 * `auto` = his own percent of the profit, `percent` = another percent of the profit, `amount` = a fixed sum per sale. */
export type CommissionMode = "auto" | "percent" | "amount";

export interface Warehouse extends Authored {
  id: string;
  name: string;
  repId?: string;
  /** When a warehouse that already existed was given to this rep: what was in it goes on his account from then
   * (lib/repGoods.ts). Absent = his since it was made. */
  repSince?: string;
  commissionMode?: CommissionMode;
  /** The percent (0-100) or the sum of `commissionMode` "percent" / "amount". */
  commissionValue?: number;
  /** "amount" only: the currency of the sum - never applied to a sale in another one. */
  commissionCurrency?: string;
  /** 💰 Where the money of its sales goes (a rep's warehouse only): absent = the rep's account, until he hands it over;
   * `owner` = straight into الكاش. A sale can still say otherwise. */
  money?: "owner";
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type WarehouseBook = Record<string, Warehouse>;

export const MAIN_WAREHOUSE_NAME = "المخزن الرئيسي";

function now(): string {
  return new Date().toISOString();
}

function newId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${prefix}-${Date.now()}-${Math.random()}`;
}

export function loadWarehouses(): WarehouseBook {
  if (typeof window === "undefined") return {};
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(WAREHOUSES_KEY) ?? "{}");
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as WarehouseBook) : {};
  } catch {
    return {};
  }
}

export function saveWarehouses(book: WarehouseBook): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(WAREHOUSES_KEY, JSON.stringify(stampMap(storedBefore(WAREHOUSES_KEY), book, currentAuthor())));
}

export function loadTransfers(): StoreTransferList {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(TRANSFERS_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as StoreTransferList) : [];
  } catch {
    return [];
  }
}

export function saveTransfers(transfers: StoreTransferList): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TRANSFERS_KEY, JSON.stringify(stampList(storedBefore(TRANSFERS_KEY), transfers, currentAuthor())));
}

// ---- Pure logic below ----

export function mainWarehouse(): Warehouse {
  return { id: MAIN_WAREHOUSE, name: MAIN_WAREHOUSE_NAME, createdAt: "", updatedAt: "" };
}

/** The open warehouses, the main one first. */
export function listWarehouses(book: WarehouseBook): Warehouse[] {
  return [mainWarehouse(), ...Object.values(book).filter((w) => w.id !== MAIN_WAREHOUSE && !w.archivedAt).sort((a, b) => a.name.localeCompare(b.name, "ar"))];
}

export function getWarehouse(book: WarehouseBook, id: string | undefined): Warehouse | undefined {
  return !id || id === MAIN_WAREHOUSE ? mainWarehouse() : book[id];
}

export function warehouseName(book: WarehouseBook, id: string | undefined): string {
  return getWarehouse(book, id)?.name ?? "مخزن غير معروف";
}

export interface WarehouseInput {
  name: string;
  repId?: string;
  commissionMode?: CommissionMode;
  commissionValue?: number;
  commissionCurrency?: string;
  money?: "rep" | "owner";
}

export type WarehouseResult = { ok: true; book: WarehouseBook; warehouse: Warehouse } | { ok: false; message: string };

/** Adds a warehouse, or changes one (`id`). */
export function saveWarehouse(book: WarehouseBook, input: WarehouseInput, reps: RepresentativeStore, id?: string): WarehouseResult {
  const name = input.name.trim();
  if (!name) return { ok: false, message: "اكتب اسم المخزن" };
  if (id === MAIN_WAREHOUSE) return { ok: false, message: "المخزن الرئيسي ثابت" };
  if (id && !book[id]) return { ok: false, message: "المخزن غير موجود" };
  if (name === MAIN_WAREHOUSE_NAME || Object.values(book).some((w) => w.id !== id && !w.archivedAt && w.name.trim() === name)) return { ok: false, message: "يوجد مخزن بهذا الاسم" };
  if (input.repId && !reps[input.repId]) return { ok: false, message: "المندوب غير موجود" };
  const mode = input.repId ? input.commissionMode ?? "auto" : undefined;
  const value = input.commissionValue;
  if (mode === "percent" && (value === undefined || !Number.isFinite(value) || value < 0 || value > 100)) return { ok: false, message: "النسبة بين 0 و 100" };
  if (mode === "amount" && (value === undefined || !Number.isFinite(value) || value < 0)) return { ok: false, message: "اكتب مبلغ العمولة" };
  if (mode === "amount" && !input.commissionCurrency) return { ok: false, message: "اختر عملة العمولة" };
  const existing = id ? book[id] : undefined;
  const since = existing && existing.repId !== input.repId ? now() : existing?.repSince;
  const warehouse: Warehouse = {
    ...(existing?.by ? { by: existing.by } : {}),
    id: existing?.id ?? newId("warehouse"),
    name,
    ...(input.repId ? { repId: input.repId } : {}),
    ...(input.repId && since ? { repSince: since } : {}),
    ...(mode && mode !== "auto" ? { commissionMode: mode, commissionValue: value } : {}),
    ...(mode === "amount" ? { commissionCurrency: input.commissionCurrency } : {}),
    ...(input.repId && input.money === "owner" ? { money: "owner" as const } : {}),
    ...(existing?.archivedAt ? { archivedAt: existing.archivedAt } : {}),
    createdAt: existing?.createdAt ?? now(),
    updatedAt: now(),
  };
  return { ok: true, book: { ...book, [warehouse.id]: warehouse }, warehouse };
}

/** Closes an empty warehouse (its name stays for the old invoices). */
export function closeWarehouse(book: WarehouseBook, id: string, transactions: StoreTransactionList, transfers: StoreTransferList): WarehouseResult {
  const existing = book[id];
  if (!existing) return { ok: false, message: "المخزن غير موجود" };
  const stock = warehouseStock(transactions, transfers);
  if (Object.keys(stock).some((itemId) => Math.abs(stockIn(stock, itemId, id)) > 0.000001)) return { ok: false, message: "المخزن ليس فارغًا - انقل ما فيه أولًا" };
  const warehouse = { ...existing, archivedAt: now(), updatedAt: now() };
  return { ok: true, book: { ...book, [id]: warehouse }, warehouse };
}

/** A closed warehouse that holds something again (a customer's return, a cancelled sale, the other phone's work). */
export function closedWithGoods(book: WarehouseBook, stock: WarehouseStock): Warehouse[] {
  return Object.values(book).filter((w) => w.archivedAt && Object.values(stock).some((row) => Math.abs(row[w.id] ?? 0) > 0.000001));
}

export function reopenWarehouse(book: WarehouseBook, id: string): WarehouseBook {
  const existing = book[id];
  if (!existing) return book;
  const { archivedAt: _closed, ...rest } = existing;
  return { ...book, [id]: { ...rest, updatedAt: now() } };
}

export interface TransferInput {
  from: string;
  to: string;
  date: string;
  lines: { itemId: string; quantity: number; units?: TransferUnit[] }[];
  note?: string;
}

export interface TransferContext {
  items: StoreItemRegistry;
  book: WarehouseBook;
  invoices: Invoice[];
  transactions: StoreTransactionList;
  transfers: StoreTransferList;
}

export type TransferResult = { ok: true; transfers: StoreTransferList; transfer: StoreTransfer } | { ok: false; message: string };

/** 🔁 The only way goods move between warehouses. Devices whose KIT / SN is known are named one by one: the ones not
 * named must be pieces with no number. */
export function addTransfer(ctx: TransferContext, input: TransferInput): TransferResult {
  const fail = (message: string): TransferResult => ({ ok: false, message });
  if (input.from === input.to) return fail("اختر مخزنين مختلفين");
  for (const id of [input.from, input.to]) {
    const w = getWarehouse(ctx.book, id);
    if (!w || w.archivedAt) return fail("المخزن غير موجود");
  }
  if (!input.date) return fail("أدخل التاريخ");
  const lines = input.lines.filter((l) => l.itemId);
  if (lines.length === 0) return fail("اختر مادة واحدة على الأقل");
  if (new Set(lines.map((l) => l.itemId)).size !== lines.length) return fail("المادة مكررة في النقل");
  const stock = warehouseStock(ctx.transactions, ctx.transfers);
  const devices = deviceStock(ctx.invoices, ctx.transfers);
  const costs = costBook(ctx);
  const out: StoreTransfer["lines"] = [];
  for (const line of lines) {
    const item = ctx.items[line.itemId];
    if (!item) return fail("المادة غير موجودة");
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) return fail(`أدخل كمية صحيحة لـ «${item.name}»`);
    const available = stockIn(stock, line.itemId, input.from);
    if (line.quantity > available + 0.000001) return fail(`«${item.name}»: المتاح في ${warehouseName(ctx.book, input.from)} ${available} فقط`);
    const units: TransferUnit[] = [];
    if (isStarlinkItem(item)) {
      if (!Number.isInteger(line.quantity)) return fail("عدد الأجهزة رقم صحيح");
      const here = devices.filter((d) => d.itemId === line.itemId && d.warehouseId === input.from);
      for (const unit of line.units ?? []) {
        const found = here.find((d) => cleanKit(d.unit.kit) === cleanKit(unit.kit) && cleanKit(d.unit.serial) === cleanKit(unit.serial));
        if (!found) return fail(`الجهاز ${unitText(unit)} ليس في ${warehouseName(ctx.book, input.from)}`);
        if (units.some((u) => cleanKit(u.kit) === cleanKit(unit.kit) && cleanKit(u.serial) === cleanKit(unit.serial))) return fail(`الجهاز ${unitText(unit)} مكرر`);
        units.push({ ...(cleanKit(unit.kit) ? { kit: cleanKit(unit.kit) } : {}), ...(cleanKit(unit.serial) ? { serial: cleanKit(unit.serial) } : {}) });
      }
      if (units.length > line.quantity) return fail("عدد الأجهزة المختارة أكبر من الكمية");
      const unnamed = Math.max(0, tidyQuantity(available - here.length));
      if (line.quantity - units.length > unnamed) return fail(`اختر أجهزة «${item.name}» التي تنقلها بأرقامها`);
    }
    const cost = costs.own(line.itemId, input.from);
    out.push({ itemId: line.itemId, quantity: line.quantity, ...(units.length ? { units } : {}), ...(cost ? { unitCost: Math.round(cost.amount * 1e6) / 1e6, costCurrency: cost.currencyCode } : {}) });
  }
  const transfer: StoreTransfer = {
    id: newId("transfer"),
    from: input.from,
    to: input.to,
    date: input.date,
    lines: out,
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    createdAt: now(),
  };
  return { ok: true, transfers: [...ctx.transfers, transfer], transfer };
}

/** ↩️ Takes a transfer back - refused once its goods left the second warehouse. */
export function removeTransfer(ctx: TransferContext, id: string): { ok: true; transfers: StoreTransferList } | { ok: false; message: string } {
  const transfer = ctx.transfers.find((t) => t.id === id);
  if (!transfer) return { ok: false, message: "النقل غير موجود" };
  const transfers = ctx.transfers.filter((t) => t.id !== id);
  const used = { ok: false as const, message: `بيعت أو نُقلت هذه البضاعة من ${warehouseName(ctx.book, transfer.to)} - لا يمكن إلغاء النقل` };
  if (stockShortfall(warehouseStock(ctx.transactions, ctx.transfers), warehouseStock(ctx.transactions, transfers))) return used;
  const there = deviceStock(ctx.invoices, ctx.transfers).filter((d) => d.warehouseId === transfer.to);
  for (const line of transfer.lines) {
    for (const unit of line.units ?? []) {
      if (!there.some((d) => d.itemId === line.itemId && cleanKit(d.unit.kit) === cleanKit(unit.kit) && cleanKit(d.unit.serial) === cleanKit(unit.serial))) return used;
    }
  }
  return { ok: true, transfers };
}
