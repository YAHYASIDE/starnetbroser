/**
 * 🛒 STAR NET POS - one cart for buying and selling (his Dec 26 2026 ask; the idea came from the ChatGPT branch, PR 5).
 * It is not a second accounting system: a cart becomes an ordinary invoice (invoiceStore.ts `createInvoice`) with its
 * stock movements, its الكاش entry, its devices and the rep's existing account. This module only checks the cart and
 * fills in what the invoice locks: each piece's cost, the commission rule, who holds the money, the warehouse.
 *
 * 🛡️ Never twice: the cart has its invoice's id from its first item, so saving it again - a second tap, a page reopened
 * after the phone died in between - finds the invoice already there.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import type { CashEntryList } from "./cashStore";
import { syncInvoiceCash } from "./invoiceEdit";
import { createInvoice, invoiceRepCommission, invoiceTotal, listReturnsForInvoice, type Invoice, type InvoiceLine, type InvoiceList, type RepShareRule, type SaleUnit } from "./invoiceStore";
import { LEDGER_CURRENCIES } from "./ledgerStore";
import type { RepresentativeStore } from "./repStore";
import { deviceStock, findKitClashes, findPurchaseKitClashes, isStarlinkItem, kitClashMessage, resizeUnits, unitIds, unitText } from "./saleDevices";
import { costBook } from "./storeCost";
import { canKeepPrice, itemRepPrice, MAIN_WAREHOUSE, setItemPrice, type PriceKind, type StoreItem, type StoreItemRegistry, type StoreTransactionList, type StoreTransferList } from "./storeStore";
import { getWarehouse, warehouseName, type Warehouse, type WarehouseBook } from "./warehouseStore";

export type CartKind = "sale" | "purchase";

export interface CartLine {
  itemId: string;
  quantity: number;
  unitPrice: number;
  units?: SaleUnit[];
  /** 🚚 delivery of this line: what it costs us / what the customer pays. */
  shippingCost?: number;
  shippingCharge?: number;
  /** 💾 What to do with a price that is not the recorded one: true = keep it for the coming operations of this warehouse,
   * false = this operation only. Undefined = keep it only when the item had none (`keepsPrice`). */
  keepPrice?: boolean;
  /** A sale: what one piece cost us, corrected in the cart. Undefined = the warehouse's own cost (lib/storeCost.ts). */
  cost?: number;
  keepCost?: boolean;
  /** A purchase: the sale price typed next to it - kept for the coming sales of this warehouse. */
  salePrice?: { price: number; currencyCode: string };
  /** 🤝 The rep's fixed price as typed; null = taken off for this sale; undefined = the item's saved one. */
  repPrice?: number | null;
}

export interface Cart {
  /** The id its invoice will have. */
  id: string;
  kind: CartKind;
  warehouseId: string;
  currencyCode: string;
  lines: CartLine[];
  date?: string;
  clientId?: string;
  supplierId?: string;
  /** Undefined = the warehouse's own rep; "" = no rep on this sale. */
  repId?: string;
  /** 🤝 The commission typed for this one sale - undefined = the warehouse's / the rep's own. */
  commission?: { mode: "percent" | "amount"; value: number };
  paidTo?: "rep" | "owner";
  discount?: number;
  /** Undefined = paid in full. */
  paidAmount?: number;
  note?: string;
}

export interface PosData {
  items: StoreItemRegistry;
  invoices: InvoiceList;
  transactions: StoreTransactionList;
  transfers: StoreTransferList;
  cash: CashEntryList;
  warehouses: WarehouseBook;
  reps: RepresentativeStore;
  accounts: StarlinkAccountSummary[];
  /** Units of a currency per 1 USD (today's), only to turn a cost bought in another currency. */
  rates: Record<string, number>;
}

export type PosResult = { ok: true; invoice: Invoice; invoices: InvoiceList; transactions: StoreTransactionList; cash: CashEntryList } | { ok: false; message: string; duplicate?: Invoice };

export function posId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `pos-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function newCart(kind: CartKind, warehouseId: string = MAIN_WAREHOUSE): Cart {
  return { id: posId(), kind, warehouseId, currencyCode: "", lines: [] };
}

const round = (n: number) => Math.round(n * 100) / 100;

export interface RecordedPrice {
  price: number;
  currency: string;
  /** `none` = nothing recorded: the cart asks for it at once. */
  from: "item" | "last" | "none";
}

/** The price a tile shows and puts in the cart: this warehouse's own, else the item's, else the last real movement of
 * that kind in this warehouse (in any, when it has none). */
export function posPrice(item: StoreItem, lastPrices: Map<string, { price: number; currency: string }>, kind: CartKind, wholesale = false, warehouseId: string = MAIN_WAREHOUSE): RecordedPrice {
  const here = item.warehousePrices?.[warehouseId]?.[kind];
  if (here && !wholesale) return { price: here.price, currency: here.currencyCode, from: "item" };
  const own = kind === "sale" ? (wholesale ? item.defaultWholesalePrice : undefined) ?? item.defaultSalePrice : item.defaultPurchasePrice;
  const currency = kind === "sale" ? item.defaultSaleCurrencyCode : item.defaultPurchaseCurrencyCode;
  if (own !== undefined && own > 0 && currency) return { price: own, currency, from: "item" };
  const last = lastPrices.get(`${item.id}|${kind}|${warehouseId}`) ?? lastPrices.get(`${item.id}|${kind}`);
  if (last && (!currency || currency === last.currency)) return { price: last.price, currency: last.currency, from: "last" };
  return { price: 0, currency: currency ?? "", from: "none" };
}

/** The last real sale / purchase price of every item, in one pass - overall and per warehouse (returns are not prices he
 * chose, and one typed «لهذه العملية فقط» is not offered again). */
export function lastPrices(transactions: StoreTransactionList, invoices: InvoiceList): Map<string, { price: number; currency: string }> {
  const returns = new Set(invoices.filter((i) => i.returnOfInvoiceId).map((i) => i.id));
  const once = new Set(invoices.flatMap((i) => i.lines.filter((l) => l.priceOnce).map((l) => l.transactionId)));
  const best = new Map<string, { price: number; currency: string; at: string }>();
  for (const t of transactions) {
    if ((t.invoiceId && returns.has(t.invoiceId)) || once.has(t.id)) continue;
    const item = `${t.itemId}|${t.kind === "sell" ? "sale" : "purchase"}`;
    const at = t.date + t.createdAt;
    for (const key of [item, `${item}|${t.warehouseId ?? MAIN_WAREHOUSE}`]) {
      const old = best.get(key);
      if (!old || at >= old.at) best.set(key, { price: t.unitPrice, currency: t.currencyCode, at });
    }
  }
  return new Map([...best].map(([k, v]) => [k, { price: v.price, currency: v.currency }]));
}

/** Is the price of this line another one than the recorded price? */
export function priceChanged(line: Pick<CartLine, "unitPrice">, recorded: RecordedPrice, currencyCode: string): boolean {
  return line.unitPrice > 0 && (recorded.from === "none" || recorded.currency !== currencyCode || Math.abs(recorded.price - line.unitPrice) > 0.004);
}

/** 💾 Will this new price be kept for the coming operations? His choice on the line; an item with no price at all keeps
 * its first one unless he says otherwise. */
export function keepsPrice(line: CartLine, item: StoreItem, recorded: RecordedPrice, cart: Pick<Cart, "kind" | "warehouseId" | "currencyCode">): boolean {
  return priceChanged(line, recorded, cart.currencyCode) && canKeepPrice(item, cart.warehouseId, cart.kind, cart.currencyCode) && (line.keepPrice ?? recorded.from === "none");
}

/** 💾 Every price of the cart to keep once it is saved, applied on the items. The same object when there is none. */
export function keepCartPrices(cart: Cart, items: StoreItemRegistry, prices: Map<string, { price: number; currency: string }>): StoreItemRegistry {
  let next = items;
  const keep = (itemId: string, kind: PriceKind, price: number, currencyCode: string) => (next = setItemPrice(next, itemId, cart.warehouseId, kind, { price, currencyCode }));
  for (const l of cart.lines) {
    const item = items[l.itemId];
    if (!item) continue;
    if (keepsPrice(l, item, posPrice(item, prices, cart.kind, false, cart.warehouseId), cart)) keep(l.itemId, cart.kind, l.unitPrice, cart.currencyCode);
    if (cart.kind === "sale" && l.cost !== undefined && l.keepCost) keep(l.itemId, "cost", l.cost, cart.currencyCode);
    if (cart.kind === "purchase" && l.salePrice && l.salePrice.price > 0) keep(l.itemId, "sale", l.salePrice.price, l.salePrice.currencyCode);
  }
  return next;
}

export type CartChange = { ok: true; cart: Cart } | { ok: false; message: string };

/** One tap on an item: one more piece of it. One currency per cart - never mixed, never converted. */
export function addToCart(cart: Cart, item: StoreItem, price: { price: number; currency: string }, available: number, fallbackCurrency: string): CartChange {
  const line = cart.lines.find((l) => l.itemId === item.id);
  const quantity = (line?.quantity ?? 0) + 1;
  if (cart.kind === "sale" && quantity > available + 0.000001) return { ok: false, message: available > 0 ? `المتاح من «${item.name}» ${available} فقط` : `«${item.name}» غير متوفر في هذا المخزن` };
  if (line) return setLineQuantity(cart, item, quantity, available);
  const currencyCode = cart.lines.length > 0 ? cart.currencyCode : price.currency || fallbackCurrency;
  if (price.currency && currencyCode !== price.currency) return { ok: false, message: "هذه المادة بعملة أخرى - كل عملة في فاتورة وحدها" };
  return {
    ok: true,
    cart: { ...cart, currencyCode, lines: [...cart.lines, { itemId: item.id, quantity: 1, unitPrice: price.price, ...(isStarlinkItem(item) ? { units: resizeUnits(undefined, 1, posId) } : {}) }] },
  };
}

export function setLineQuantity(cart: Cart, item: StoreItem, quantity: number, available: number): CartChange {
  if (!Number.isFinite(quantity) || quantity < 0) return { ok: false, message: "أدخل كمية صحيحة" };
  if (quantity === 0) return { ok: true, cart: removeLine(cart, item.id) };
  if (cart.kind === "sale" && quantity > available + 0.000001) return { ok: false, message: `المتاح من «${item.name}» ${available} فقط` };
  const device = isStarlinkItem(item);
  if (device && (!Number.isInteger(quantity) || quantity > 200)) return { ok: false, message: "عدد الأجهزة رقم صحيح حتى 200" };
  return updateLine(cart, item.id, (l) => ({ ...l, quantity, ...(device ? { units: resizeUnits(l.units, quantity, posId) } : {}) }));
}

export function updateLine(cart: Cart, itemId: string, change: (line: CartLine) => CartLine): { ok: true; cart: Cart } {
  return { ok: true, cart: { ...cart, lines: cart.lines.map((l) => (l.itemId === itemId ? change(l) : l)) } };
}

export function removeLine(cart: Cart, itemId: string): Cart {
  const lines = cart.lines.filter((l) => l.itemId !== itemId);
  // an emptied cart starts over (its party, discount and what was typed belonged to those goods)
  return lines.length === 0 ? newCart(cart.kind, cart.warehouseId) : { ...cart, lines };
}

export interface CartTotals {
  subtotal: number;
  shipping: number;
  discount: number;
  total: number;
  paid: number;
  /** Positive = left on the party's account, negative = he paid more. */
  remaining: number;
  pieces: number;
}

export function cartTotals(cart: Cart): CartTotals {
  const subtotal = round(cart.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0));
  const shipping = cart.kind === "sale" ? round(cart.lines.reduce((s, l) => s + (l.shippingCharge ?? 0), 0)) : 0;
  const discount = cart.discount ?? 0;
  const total = round(Math.max(0, subtotal + shipping - discount));
  const paid = cart.paidAmount ?? total;
  return { subtotal, shipping, discount, total, paid, remaining: round(total - paid), pieces: cart.lines.reduce((s, l) => s + l.quantity, 0) };
}

/** The rep a sale counts for: the one chosen, else the warehouse's own. */
export function cartRepId(cart: Cart, warehouse: Warehouse | undefined): string | undefined {
  if (cart.kind !== "sale") return undefined;
  return (cart.repId !== undefined ? cart.repId : warehouse?.repId) || undefined;
}

/** Who holds its money unless he says otherwise: the account his warehouse is linked to (the rep's own, unless he chose
 * «الكاش» for it); from another warehouse, us. */
export function cartPaidTo(cart: Cart, warehouse: Warehouse | undefined): "rep" | "owner" | undefined {
  const repId = cartRepId(cart, warehouse);
  if (!repId) return undefined;
  return cart.paidTo ?? (warehouse?.repId === repId ? warehouse.money ?? "rep" : "owner");
}

/** The commission rule in force: typed on the sale, else the warehouse's, else the rep's own percent of the profit. */
export function cartCommission(cart: Cart, warehouse: Warehouse | undefined, reps: RepresentativeStore): RepShareRule | undefined {
  const repId = cartRepId(cart, warehouse);
  if (!repId) return undefined;
  if (cart.commission) return cart.commission.mode === "amount" ? { mode: "amount", amount: cart.commission.value } : { mode: "profit", percent: cart.commission.value };
  if (warehouse?.repId === repId && warehouse.commissionValue !== undefined) {
    if (warehouse.commissionMode === "percent") return { mode: "profit", percent: warehouse.commissionValue };
    if (warehouse.commissionMode === "amount" && warehouse.commissionCurrency === cart.currencyCode) return { mode: "amount", amount: warehouse.commissionValue };
  }
  return { mode: "profit", percent: reps[repId]?.commissionPercent ?? 0 };
}

export function lineRepPrice(line: CartLine, item: StoreItem | undefined, repId: string | undefined, currencyCode: string): number | undefined {
  if (!repId) return undefined;
  if (line.repPrice !== undefined) return line.repPrice === null ? undefined : line.repPrice;
  return itemRepPrice(item, repId, currencyCode);
}

/** The invoice the cart would make, before the stock is touched - for the preview of the commission and the profit. */
export function cartPreview(cart: Cart, data: Pick<PosData, "items" | "invoices" | "transactions" | "transfers" | "warehouses" | "reps" | "rates">): { commission?: number; profit?: number; unknownCost: string[] } {
  if (cart.kind !== "sale" || cart.lines.length === 0) return { unknownCost: [] };
  const built = saleLines(cart, data);
  const rule = cartCommission(cart, getWarehouse(data.warehouses, cart.warehouseId), data.reps);
  const repId = cartRepId(cart, getWarehouse(data.warehouses, cart.warehouseId));
  const invoice = { kind: "sale", lines: built.lines, discount: cart.discount ?? 0, representativeId: repId, repShare: rule } as unknown as Invoice;
  const commission = repId ? invoiceRepCommission(invoice) : undefined;
  if (built.unknownCost.length > 0) return { unknownCost: built.unknownCost, ...(rule?.mode === "amount" ? { commission } : {}) };
  const cost = built.lines.reduce((s, l) => s + l.quantity * (l.unitCost ?? 0) + (l.shippingCost ?? 0), 0);
  return { commission, profit: round(cartTotals(cart).total - cost - (commission ?? 0)), unknownCost: [] };
}

function saleLines(cart: Cart, data: Pick<PosData, "items" | "invoices" | "transactions" | "transfers" | "warehouses" | "rates">) {
  const repId = cartRepId(cart, getWarehouse(data.warehouses, cart.warehouseId));
  const unknownCost: string[] = [];
  const amountRule = cart.commission?.mode === "amount";
  const costs = costBook(data);
  const prices = lastPrices(data.transactions, data.invoices);
  const lines = cart.lines.map((l) => {
    const item = data.items[l.itemId];
    const unitCost = l.cost ?? costs.cost(l.itemId, cart.warehouseId, cart.currencyCode);
    const repUnitPrice = amountRule ? undefined : lineRepPrice(l, item, repId, cart.currencyCode);
    if (unitCost === undefined && repUnitPrice === undefined) unknownCost.push(item?.name ?? "مادة");
    return {
      itemId: l.itemId,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      ...(unitCost !== undefined ? { unitCost: Math.round(unitCost * 1e6) / 1e6 } : {}),
      ...(repUnitPrice !== undefined ? { repUnitPrice } : {}),
      ...priceOnce(l, item, cart, prices),
      ...(l.shippingCost !== undefined ? { shippingCost: l.shippingCost } : {}),
      ...(l.shippingCharge !== undefined ? { shippingCharge: l.shippingCharge } : {}),
      ...(l.units?.length ? { units: l.units } : {}),
    };
  });
  return { lines, unknownCost };
}

/** The line's mark when its price is for this operation only. */
function priceOnce(l: CartLine, item: StoreItem | undefined, cart: Cart, prices: Map<string, { price: number; currency: string }>): { priceOnce?: true } {
  if (!item) return {};
  const recorded = posPrice(item, prices, cart.kind, false, cart.warehouseId);
  return priceChanged(l, recorded, cart.currencyCode) && !keepsPrice(l, item, recorded, cart) ? { priceOnce: true } : {};
}

/** Everything that must be true before a cart is saved, then the invoice with its stock and its money. Nothing written. */
export function checkoutCart(cart: Cart, data: PosData, today: string, clientName?: (id: string) => string | undefined): PosResult {
  const fail = (message: string): PosResult => ({ ok: false, message });
  const already = data.invoices.find((i) => i.id === cart.id);
  if (already) return { ok: false, message: "هذه العملية محفوظة من قبل", duplicate: already };
  const sale = cart.kind === "sale";
  const warehouse = getWarehouse(data.warehouses, cart.warehouseId);
  if (!warehouse || warehouse.archivedAt) return fail("المخزن غير موجود");
  if (cart.lines.length === 0) return fail("السلة فارغة");
  if (!(LEDGER_CURRENCIES as readonly string[]).includes(cart.currencyCode)) return fail("اختر العملة");
  if (new Set(cart.lines.map((l) => l.itemId)).size !== cart.lines.length) return fail("المادة مكررة في السلة");
  for (const l of cart.lines) {
    const item = data.items[l.itemId];
    if (!item) return fail("مادة في السلة حُذفت - أزلها");
    if (!Number.isFinite(l.quantity) || l.quantity <= 0) return fail(`أدخل كمية «${item.name}»`);
    if (!Number.isFinite(l.unitPrice) || l.unitPrice <= 0) return fail(`أدخل سعر «${item.name}»`);
    if (l.cost !== undefined && (!Number.isFinite(l.cost) || l.cost < 0)) return fail(`سعر شراء «${item.name}» غير صحيح`);
    if (l.salePrice && (!Number.isFinite(l.salePrice.price) || l.salePrice.price < 0)) return fail(`سعر بيع «${item.name}» غير صحيح`);
    if (isStarlinkItem(item) && (!Number.isInteger(l.quantity) || l.units?.length !== l.quantity)) return fail(`عدد أجهزة «${item.name}» يجب أن يكون رقمًا صحيحًا`);
  }
  const totals = cartTotals(cart);
  if (!Number.isFinite(totals.discount) || totals.discount < 0) return fail("الخصم غير صحيح");
  if (totals.discount > totals.subtotal) return fail("الخصم أكبر من قيمة المواد");
  if (!Number.isFinite(totals.paid) || totals.paid < 0) return fail("المبلغ المدفوع غير صحيح");
  if (sale && !cart.clientId && Math.abs(totals.remaining) > 0.005) return fail(totals.remaining > 0 ? "اختر الزبون ليُسجَّل الباقي عليه" : "المدفوع أكبر من الإجمالي");
  if (!sale && !cart.supplierId && Math.abs(totals.remaining) > 0.005) return fail(totals.remaining > 0 ? "اختر المورد ليُسجَّل الباقي له" : "المدفوع أكبر من الإجمالي");

  const units = checkUnits(cart, data, clientName);
  if (!units.ok) return units;
  const ready = { ...cart, lines: units.lines };

  const repId = cartRepId(cart, warehouse);
  if (repId && !data.reps[repId]) return fail(cart.repId ? "المندوب غير موجود" : "مندوب هذا المخزن حُذف - من «المخزون» اضغط ✎ على المخزن واحفظه بلا مندوب أو لمندوب آخر");
  const rule = cartCommission(cart, warehouse, data.reps);
  const built = sale ? saleLines(ready, data) : null;
  if (rule?.mode === "profit" && rule.percent > 0 && built!.unknownCost.length > 0) {
    return fail(`اكتب «سعر الشراء» لـ«${built!.unknownCost[0]}» في السلة - بدونه لا تُحسب نسبة المندوب من الربح`);
  }
  const bought = lastPrices(data.transactions, data.invoices);
  const created = createInvoice(
    data.invoices,
    data.transactions,
    {
      kind: cart.kind,
      date: cart.date || today,
      currencyCode: cart.currencyCode,
      lines: built?.lines ?? ready.lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity, unitPrice: l.unitPrice, ...priceOnce(l, data.items[l.itemId], cart, bought), ...(l.units?.length ? { units: l.units } : {}) })),
      discount: totals.discount,
      paidAmount: totals.paid,
      clientId: sale ? cart.clientId : undefined,
      supplierId: sale ? undefined : cart.supplierId,
      representativeId: repId,
      repShare: rule,
      paidTo: cartPaidTo(cart, warehouse),
      warehouseId: warehouse.id,
      note: cart.note,
    },
    { id: cart.id, createdAt: new Date().toISOString() },
    data.transfers,
  );
  if (!created.ok) return created;
  return { ...created, cash: syncInvoiceCash(data.cash, created.invoice, created.invoice.id) };
}

/** 📡 The numbers of the devices: not twice, not on another device, and - sold from stock - really in this warehouse
 * (typing one of its two numbers fills in the other). */
export function checkUnits(
  cart: Pick<Cart, "kind" | "warehouseId" | "lines">,
  data: Pick<PosData, "items" | "invoices" | "transfers" | "warehouses" | "accounts">,
  clientName?: (id: string) => string | undefined,
  /** Editing: the invoice itself - its own devices are not a clash. */
  invoiceId?: string,
): { ok: true; lines: CartLine[] } | { ok: false; message: string } {
  const all = cart.lines.flatMap((l) => l.units ?? []);
  if (!all.some((u) => unitIds(u).length > 0)) return { ok: true, lines: cart.lines };
  const stock = deviceStock(data.invoices, data.transfers);
  const lines: CartLine[] = [];
  for (const l of cart.lines) {
    if (cart.kind === "purchase" || !l.units) {
      lines.push(l);
      continue;
    }
    const units: SaleUnit[] = [];
    for (const u of l.units) {
      const ids = unitIds(u);
      const found = ids.length ? stock.filter((d) => unitIds(d.unit).some((id) => ids.includes(id))) : [];
      if (found.length > 1) return { ok: false, message: `KIT و SN المكتوبان لجهازين مختلفين في المخزون (${unitText(u)})` };
      const match = found[0];
      if (match && match.itemId !== l.itemId) return { ok: false, message: `الجهاز ${unitText(u)} مسجّل في المخزون باسم «${data.items[match.itemId]?.name ?? "مادة أخرى"}»` };
      if (match && match.warehouseId !== cart.warehouseId) return { ok: false, message: `الجهاز ${unitText(u)} في «${warehouseName(data.warehouses, match.warehouseId)}» - انقله أو بع من هناك` };
      const known = match ? unitIds(match.unit) : [];
      if (match && u.kit && match.unit.kit && !known.includes(unitIds({ kit: u.kit })[0] ?? "")) return { ok: false, message: `رقم KIT لا يطابق جهاز المخزون ${unitText(match.unit)}` };
      if (match && u.serial && match.unit.serial && !known.includes(unitIds({ serial: u.serial })[0] ?? "")) return { ok: false, message: `رقم SN لا يطابق جهاز المخزون ${unitText(match.unit)}` };
      units.push(match ? { ...u, kit: u.kit?.trim() || match.unit.kit, serial: u.serial?.trim() || match.unit.serial } : u);
    }
    lines.push({ ...l, units });
  }
  const clash = findKitClashes(lines.flatMap((l) => l.units ?? []), data.accounts, invoiceId)[0] ?? (cart.kind === "purchase" ? findPurchaseKitClashes(all, data.invoices, undefined, invoiceId)[0] : undefined);
  if (clash) return { ok: false, message: kitClashMessage(clash, clientName) };
  return { ok: true, lines };
}

/** 🔁 The same sale recorded moments ago (same goods, total and customer - on this phone or another of the team):
 * asked about, never refused - two customers may buy the same thing one after the other. */
export function justRecorded(cart: Cart, invoices: InvoiceList, now: number = Date.now(), withinMs = 2 * 60 * 1000): Invoice | undefined {
  const sign = (lines: { itemId: string; quantity: number; unitPrice: number }[]) => lines.map((l) => `${l.itemId}:${l.quantity}:${l.unitPrice}`).sort().join("|");
  const mine = sign(cart.lines);
  const total = cartTotals(cart).total;
  return invoices.find(
    (i) =>
      !i.returnOfInvoiceId &&
      i.kind === cart.kind &&
      i.currencyCode === cart.currencyCode &&
      (i.warehouseId ?? MAIN_WAREHOUSE) === cart.warehouseId &&
      (i.clientId ?? i.supplierId ?? "") === ((cart.kind === "sale" ? cart.clientId : cart.supplierId) ?? "") &&
      Math.abs(now - Date.parse(i.createdAt)) < withinMs &&
      Math.abs(invoiceTotal(i) - total) < 0.005 &&
      sign(i.lines) === mine,
  );
}

// ---- ↩️ Returns ----

export interface ReturnableLine {
  index: number;
  line: InvoiceLine;
  /** Pieces that can still come back. */
  left: number;
  /** Its devices not returned yet. */
  units: SaleUnit[];
}

/** What can still be returned of an invoice, line by line (an item on two lines is not counted back twice). */
export function returnableLines(invoice: Invoice, invoices: InvoiceList): ReturnableLine[] {
  const returns = listReturnsForInvoice(invoices, invoice.id);
  const backUnits = new Set(returns.flatMap((r) => r.lines.flatMap((l) => l.units ?? []).map((u) => u.id)));
  const returned = new Map<string, number>();
  for (const r of returns) for (const l of r.lines) returned.set(l.itemId, (returned.get(l.itemId) ?? 0) + l.quantity);
  return invoice.lines.map((line, index) => {
    const back = Math.min(line.quantity, returned.get(line.itemId) ?? 0);
    returned.set(line.itemId, (returned.get(line.itemId) ?? 0) - back);
    return { index, line, left: Math.round((line.quantity - back) * 1e6) / 1e6, units: (line.units ?? []).filter((u) => !backUnits.has(u.id)) };
  });
}

export interface ReturnInput {
  /** By line of the invoice. */
  lines: { index: number; quantity: number; unitIds?: string[] }[];
  date: string;
  /** How much of its value goes back in money (undefined = nothing: all off his account). */
  refund?: number;
  /** The money comes from what the rep holds, not from الكاش. */
  fromRep?: boolean;
  note?: string;
}

/** What a return is worth: its goods at their sold price, less their share of the invoice's discount. */
export function returnValue(invoice: Invoice, invoices: InvoiceList, picked: { index: number; quantity: number }[]): { goods: number; discount: number; total: number } {
  const goods = picked.reduce((s, p) => s + p.quantity * (invoice.lines[p.index]?.unitPrice ?? 0), 0);
  const subtotal = invoice.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const before = listReturnsForInvoice(invoices, invoice.id).reduce((s, r) => s + r.discount, 0);
  const left = Math.max(0, invoice.discount - before);
  const all = returnableLines(invoice, invoices).every((r) => r.left <= (picked.find((p) => p.index === r.index)?.quantity ?? 0) + 0.000001);
  const discount = subtotal > 0 ? (all ? left : Math.min(left, round((invoice.discount * goods) / subtotal))) : 0;
  return { goods: round(goods), discount: Math.min(discount, goods), total: round(goods - Math.min(discount, goods)) };
}

/** 🤝 What comes off the rep's commission for this return: the commission of what was left, minus that of what stays. */
export function returnCommission(invoice: Invoice, invoices: InvoiceList, picked: { index: number; quantity: number }[]): number {
  if (invoiceRepCommission(invoice) === undefined) return 0;
  const before = returnableLines(invoice, invoices);
  const taken = new Map(picked.map((p) => [p.index, p.quantity]));
  const discountBack = listReturnsForInvoice(invoices, invoice.id).reduce((s, r) => s + r.discount, 0);
  const discountLeft = Math.max(0, invoice.discount - discountBack);
  const at = (quantityOf: (r: ReturnableLine) => number, discount: number): number => {
    const lines = before.map((r) => ({ ...r.line, quantity: quantityOf(r) })).filter((l) => l.quantity > 0.000001);
    if (lines.length === 0) return 0;
    if (invoice.repShare?.mode === "amount") {
      // the sum shrinks with its goods (those without a fixed price of his)
      const value = (ls: InvoiceLine[]) => ls.reduce((s, l) => s + (l.repUnitPrice === undefined ? l.quantity * l.unitPrice : 0), 0);
      const amount = (invoice.repShare.amount * value(lines)) / Math.max(0.000001, value(invoice.lines));
      return invoiceRepCommission({ ...invoice, lines, discount, repShare: { mode: "amount", amount } }) ?? 0;
    }
    return invoiceRepCommission({ ...invoice, lines, discount }) ?? 0;
  };
  // what earlier returns took is subtracted as recorded, so thirds never leave a cent behind
  const returns = listReturnsForInvoice(invoices, invoice.id);
  const recorded = returns.every((r) => r.repShare?.mode === "return") ? (invoiceRepCommission(invoice) ?? 0) - returns.reduce((s, r) => s + (r.repShare?.mode === "return" ? r.repShare.amount : 0), 0) : at((r) => r.left, discountLeft);
  return round(recorded - at((r) => r.left - (taken.get(r.index) ?? 0), discountLeft - returnValue(invoice, invoices, picked).discount));
}

/** ↩️ A return as its own invoice: the goods back in the warehouse they left, the money or the credit he chose, the
 * rep's commission reduced. Nothing written. */
export function checkoutReturn(invoiceId: string, input: ReturnInput, data: Pick<PosData, "items" | "invoices" | "transactions" | "transfers" | "cash">, id: string = posId()): PosResult {
  const fail = (message: string): PosResult => ({ ok: false, message });
  const already = data.invoices.find((i) => i.id === id);
  if (already) return { ok: false, message: "هذا المرتجع محفوظ من قبل", duplicate: already };
  const original = data.invoices.find((i) => i.id === invoiceId);
  if (!original || original.returnOfInvoiceId) return fail("الفاتورة غير موجودة");
  if (!input.date) return fail("أدخل التاريخ");
  const left = returnableLines(original, data.invoices);
  const picked = input.lines.filter((l) => l.quantity > 0);
  if (picked.length === 0) return fail("اختر ما يرجع");
  const stocked = new Set(original.kind === "purchase" ? deviceStock(data.invoices, data.transfers).filter((d) => d.warehouseId === (original.warehouseId ?? MAIN_WAREHOUSE)).flatMap((d) => unitIds(d.unit)) : []);
  for (const p of picked) {
    const row = left[p.index];
    const name = data.items[row?.line.itemId ?? ""]?.name ?? "المادة";
    if (!row || !Number.isFinite(p.quantity) || p.quantity > row.left + 0.000001) return fail(`المرتجع من «${name}» أكبر مما بقي (${row?.left ?? 0})`);
    if (row.units.length > 0) {
      if (!Number.isInteger(p.quantity)) return fail("عدد الأجهزة رقم صحيح");
      const chosen = (p.unitIds ?? []).filter((u) => row.units.some((x) => x.id === u));
      if (chosen.length !== p.quantity && row.units.length !== p.quantity) return fail(`اختر أجهزة «${name}» التي رجعت`);
      // 📥 only a device still in that warehouse can go back to the supplier
      const going = row.units.length === p.quantity ? row.units : row.units.filter((u) => chosen.includes(u.id));
      const gone = original.kind === "purchase" ? going.find((u) => unitIds(u).length > 0 && !stocked.has(unitIds(u)[0]!)) : undefined;
      if (gone) return fail(`الجهاز ${unitText(gone)} بيع أو نُقل - ليس في هذا المخزن`);
    }
  }
  const value = returnValue(original, data.invoices, picked);
  const refund = round(input.refund ?? 0);
  if (!Number.isFinite(refund) || refund < 0) return fail("المبلغ المُعاد غير صحيح");
  if (refund > value.total + 0.005) return fail("المبلغ المُعاد أكبر من قيمة المرتجع");
  const party = original.kind === "sale" ? original.clientId : original.supplierId;
  if (!party && Math.abs(value.total - refund) > 0.005) return fail(original.kind === "sale" ? "بيع بلا زبون: أعد له المبلغ كاملًا" : "شراء بلا مورد: استرجع المبلغ كاملًا");
  const repId = original.representativeId;
  const fromRep = Boolean(repId && input.fromRep && refund > 0);
  const created = createInvoice(
    data.invoices,
    data.transactions,
    {
      kind: original.kind,
      date: input.date,
      currencyCode: original.currencyCode,
      lines: picked.map((p) => {
        const row = left[p.index]!;
        const units = row.units.length === p.quantity ? row.units : row.units.filter((u) => p.unitIds?.includes(u.id));
        return { itemId: row.line.itemId, quantity: p.quantity, unitPrice: row.line.unitPrice, ...(row.line.unitCost !== undefined ? { unitCost: row.line.unitCost } : {}), ...(units.length ? { units } : {}) };
      }),
      discount: value.discount,
      returnOfInvoiceId: original.id,
      warehouseId: original.warehouseId,
      refund,
      ...(fromRep ? { refundFrom: "rep" as const } : {}),
      ...(repId ? { representativeId: repId, repShare: { mode: "return" as const, amount: returnCommission(original, data.invoices, picked) } } : {}),
      note: input.note,
    },
    { id, createdAt: new Date().toISOString() },
    data.transfers,
  );
  if (!created.ok) return created;
  return { ...created, cash: syncInvoiceCash(data.cash, created.invoice, created.invoice.id) };
}
