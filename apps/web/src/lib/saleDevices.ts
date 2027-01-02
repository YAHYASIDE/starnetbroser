/**
 * 📦 Selling a Starlink device by invoice (his Oct 22 2026 ask): each device on a sale line (one per
 * piece, its own KIT and optional name) becomes its own device record - linked to the customer and
 * the invoice, «⏳ غير مفعّل» until «شحن / تفعيل». The devices carry no money: the sale's amount,
 * profit and debt stay the invoice's alone. Pure: the device list in, the device list out.
 */

import { DeviceStatus, type StarlinkAccountSummary } from "@starnet/shared";
import { normalizeKit } from "./accountCreation";
import type { Invoice, SaleUnit } from "./invoiceStore";
import { MAIN_WAREHOUSE, type StoreTransferList, type TransferUnit } from "./storeStore";

const DEVICE_NAME = /starlink|ستار ?لينك|\bkit\b|كيت|جهاز|طبق|dish|mini|ميني|\bv ?[2-9]\b|\bgen ?[1-9]\b|standard|ستاندرد|\bhp\b|flat/i;
const ACCESSORY_NAME = /كابل|cable|راوتر|router|حامل|mount|محول|adapter|شاحن|charger|wire|سلك|pipe|ماسورة/i;

/** 🛰️ The item is a Starlink device: his own flag on the item, else guessed from its name (a cable,
 * router or mount never is). */
export function isStarlinkItem(item: { name: string; isStarlinkDevice?: boolean } | undefined): boolean {
  if (!item) return false;
  if (item.isStarlinkDevice !== undefined) return item.isStarlinkDevice;
  return DEVICE_NAME.test(item.name) && !ACCESSORY_NAME.test(item.name);
}

/** The devices a line of `quantity` pieces holds: the ones typed so far, cut or padded to the count
 * (a whole number of pieces - a fraction makes no device). */
export function resizeUnits(units: SaleUnit[] | undefined, quantity: number, newId: () => string): SaleUnit[] {
  const count = Number.isInteger(quantity) && quantity > 0 ? Math.min(quantity, 200) : 0;
  const list = (units ?? []).slice(0, count);
  while (list.length < count) list.push({ id: newId() });
  return list;
}

export function cleanKit(kit: string | undefined): string {
  return normalizeKit(kit ?? "");
}

/** The numbers a piece is known by (its KIT and / or its serial), cleaned. */
export function unitIds(unit: TransferUnit | undefined): string[] {
  return [...new Set([cleanKit(unit?.kit), cleanKit(unit?.serial)].filter(Boolean))];
}

export function unitText(unit: TransferUnit | undefined): string {
  return unitIds(unit).join(" / ") || "بلا رقم";
}

export interface KitClash {
  kit: string;
  /** Typed twice in this same invoice. */
  sameInvoice?: boolean;
  /** A purchase of a KIT already in stock. */
  inStock?: boolean;
  /** Already on a device (not one of this invoice's own). */
  accountId?: string;
  accountName?: string;
  clientId?: string;
}

/**
 * Every KIT that can't be saved: typed twice in the form, or already on another device (its KIT or
 * serial, trash excluded). The invoice's own devices don't count - an edit keeps its KITs.
 */
export function findKitClashes(units: SaleUnit[], accounts: StarlinkAccountSummary[], invoiceId?: string): KitClash[] {
  const out: KitClash[] = [];
  const seen = new Set<string>();
  const ownUnits = new Set(units.map((u) => u.id));
  for (const unit of units) {
    for (const kit of unitIds(unit)) {
      if (seen.has(kit)) {
        if (!out.some((c) => c.kit === kit && c.sameInvoice)) out.push({ kit, sameInvoice: true });
        continue;
      }
      seen.add(kit);
      const owner = accounts.find(
        (a) =>
          !a.deletedAt &&
          !(a.storeSaleUnitId && ownUnits.has(a.storeSaleUnitId)) &&
          !(invoiceId && a.storeInvoiceId === invoiceId && a.storeSaleUnitId) &&
          (cleanKit(a.kitNumber) === kit || cleanKit(a.serialNumber) === kit),
      );
      if (owner) out.push({ kit, accountId: owner.id, accountName: owner.name, clientId: owner.clientId });
    }
  }
  return out;
}

/** The Arabic message for the first clash, naming the device that has the KIT. */
export function kitClashMessage(clash: KitClash, clientName?: (id: string) => string | undefined): string {
  if (clash.sameInvoice) return `رقم KIT ${clash.kit} مكتوب لجهازين في هذه الفاتورة`;
  if (clash.inStock) return `رقم KIT ${clash.kit} موجود في المخزون من شراء سابق`;
  const owner = clash.clientId ? clientName?.(clash.clientId) : undefined;
  return `رقم KIT ${clash.kit} مسجّل مسبقًا للجهاز «${clash.accountName ?? ""}»${owner ? ` (${owner})` : ""} - افتحه من الأجهزة بدل إنشاء نسخة ثانية`;
}

export function blankDevice(id: string, now: string): StarlinkAccountSummary {
  return {
    id,
    customerId: `customer-${id}`,
    addedAt: now,
    name: "",
    phone: "",
    expectedEmail: "",
    deviceName: "Standard Kit",
    kitNumber: "",
    serialNumber: "",
    standbyDate: "",
    rechargeDate: "",
    balanceDue: "0",
    currency: "$",
    dishStatus: DeviceStatus.GRAY,
    wifiStatus: DeviceStatus.GRAY,
    alertReason: "",
    lastUpdated: "الآن",
    lastSuccessfulScanAt: null,
    planName: "",
  };
}

export interface SaleDevicesInput {
  invoice: Invoice;
  itemName: (itemId: string) => string | undefined;
  isDeviceItem: (itemId: string) => boolean;
  client?: { name: string; phone?: string };
  now: string;
  newId: () => string;
}

export interface SaleDevicesResult {
  accounts: StarlinkAccountSummary[];
  created: StarlinkAccountSummary[];
  updated: StarlinkAccountSummary[];
  /** Devices whose piece left the invoice: a «غير مفعّل» one goes to the trash, an active one only
   * loses its link to the sale. */
  released: StarlinkAccountSummary[];
}

/**
 * The invoice's devices made to match it: a new piece → a new «غير مفعّل» device; an existing one
 * (found by its unit id, so saving twice never doubles it) → its KIT, name, customer and rep follow
 * the invoice; a piece no longer there → released. A return invoice makes nothing.
 */
export function syncSaleDevices(accounts: StarlinkAccountSummary[], input: SaleDevicesInput): SaleDevicesResult {
  const { invoice } = input;
  const created: StarlinkAccountSummary[] = [];
  const updated: StarlinkAccountSummary[] = [];
  const keep = new Set<string>();
  let next = accounts.slice();
  if (invoice.kind === "sale" && !invoice.returnOfInvoiceId) {
    for (const line of invoice.lines) {
      if (!line.units?.length || !input.isDeviceItem(line.itemId)) continue;
      const model = input.itemName(line.itemId) ?? "";
      line.units.forEach((unit, index) => {
        keep.add(unit.id);
        const kit = cleanKit(unit.kit);
        const typedName = unit.name?.trim();
        const fallbackName = [input.client?.name, model].filter(Boolean).join(" - ") + (line.units!.length > 1 ? ` (${index + 1})` : "");
        const at = next.findIndex((a) => a.storeSaleUnitId === unit.id);
        if (at === -1) {
          const device: StarlinkAccountSummary = {
            ...blankDevice(input.newId(), input.now),
            name: typedName || fallbackName || model || "جهاز",
            phone: input.client?.phone ?? "",
            kitNumber: kit,
            serialNumber: cleanKit(unit.serial),
            deviceModel: model || undefined,
            clientId: invoice.clientId,
            representativeId: invoice.representativeId,
            storeInvoiceId: invoice.id,
            storeSaleUnitId: unit.id,
            pendingActivation: { soldAt: invoice.date },
          };
          created.push(device);
          next = [device, ...next];
          return;
        }
        const current = next[at]!;
        const pending = Boolean(current.pendingActivation);
        const patched: StarlinkAccountSummary = {
          ...current,
          ...(kit && kit !== cleanKit(current.kitNumber) ? { kitNumber: kit } : {}),
          ...(!kit && pending ? { kitNumber: "" } : {}),
          // the serial typed on the invoice fills the device's - an empty one never wipes what Starlink's page gave.
          ...(cleanKit(unit.serial) && cleanKit(unit.serial) !== cleanKit(current.serialNumber) ? { serialNumber: cleanKit(unit.serial) } : {}),
          // a typed name wins; an automatic one («الزبون - V4») follows the customer while still «غير مفعّل».
          ...(typedName ? { name: typedName } : pending && fallbackName ? { name: fallbackName } : {}),
          clientId: invoice.clientId,
          ...(pending ? { representativeId: invoice.representativeId, pendingActivation: { soldAt: invoice.date } } : {}),
          deviceModel: model || current.deviceModel,
          storeInvoiceId: invoice.id,
        };
        if (JSON.stringify(patched) !== JSON.stringify(current)) {
          next[at] = patched;
          updated.push(patched);
        }
      });
    }
  }
  const released: StarlinkAccountSummary[] = [];
  next = next.map((a) => {
    if (a.storeInvoiceId !== invoice.id || !a.storeSaleUnitId || keep.has(a.storeSaleUnitId) || a.deletedAt) return a;
    const out: StarlinkAccountSummary = a.pendingActivation
      ? { ...a, deletedAt: input.now }
      : (({ storeSaleUnitId: _unit, ...rest }) => rest)(a);
    released.push(out);
    return out;
  });
  return { accounts: next, created, updated, released };
}

/** 🗑 The invoice is gone: its «غير مفعّل» devices go to the trash, active ones only lose the link. */
export function releaseSaleDevices(accounts: StarlinkAccountSummary[], invoiceId: string, now: string): SaleDevicesResult {
  const empty = { id: invoiceId, kind: "sale", date: "", currencyCode: "", lines: [], discount: 0, paidAmount: 0, createdAt: now } as Invoice;
  return syncSaleDevices(accounts, { invoice: empty, itemName: () => undefined, isDeviceItem: () => false, now, newId: () => "" });
}

/** ✅ «شحن / تفعيل» done (the account saved or a first charge): the device is active from now on. */
export function markActivated(account: StarlinkAccountSummary, now: string): StarlinkAccountSummary {
  if (!account.pendingActivation) return account;
  return { ...account, pendingActivation: null, activatedAt: now };
}

export function isPendingActivation(account: Pick<StarlinkAccountSummary, "pendingActivation" | "deletedAt" | "archivedAt">): boolean {
  return Boolean(account.pendingActivation) && !account.deletedAt && !account.archivedAt;
}

/** The pieces still missing a KIT (shown on the card as «KIT ناقص»). */
export function missingKit(account: Pick<StarlinkAccountSummary, "kitNumber" | "serialNumber">): boolean {
  return !cleanKit(account.kitNumber) && !cleanKit(account.serialNumber);
}

/** ↩️ A returned sale: its «غير مفعّل» devices go to the trash with the return (`storeReturnId`, so deleting the
 * return brings them back); an activated one is never touched - it stays in «الأجهزة» until he deals with it. */
export function returnSaleDevices(accounts: StarlinkAccountSummary[], ret: Invoice, now: string): SaleDevicesResult {
  const back = new Set(ret.lines.flatMap((l) => l.units ?? []).map((u) => u.id));
  const released: StarlinkAccountSummary[] = [];
  const next = accounts.map((a) => {
    if (!a.storeSaleUnitId || !back.has(a.storeSaleUnitId) || a.deletedAt || !a.pendingActivation) return a;
    const out: StarlinkAccountSummary = { ...a, deletedAt: now, storeReturnId: ret.id };
    released.push(out);
    return out;
  });
  return { accounts: next, created: [], updated: [], released };
}

/** The return was deleted: the devices it sent to the trash are back. */
export function undoReturnDevices(accounts: StarlinkAccountSummary[], returnId: string): SaleDevicesResult {
  const updated: StarlinkAccountSummary[] = [];
  const next = accounts.map((a) => {
    if (a.storeReturnId !== returnId) return a;
    const { storeReturnId: _return, deletedAt: _deleted, ...rest } = a;
    updated.push(rest);
    return rest;
  });
  return { accounts: next, created: [], updated, released: [] };
}

export interface StockDevice {
  itemId: string;
  warehouseId: string;
  unit: SaleUnit;
}

/**
 * 📦 The devices with a known KIT / SN still in the store, and in which warehouse - replayed in the order things were
 * recorded: bought (or come back from a customer) = in, sold (or returned to the supplier) = out, a transfer that named
 * the device moves it. Oldest first.
 */
export function deviceStock(invoices: Invoice[], transfers: StoreTransferList = []): StockDevice[] {
  type Step = { at: string; run: () => void };
  const here = new Map<string, StockDevice>();
  /** Each with the day it came in. */
  const all = new Map<StockDevice, string>();
  /** Sold before its number was known here: the purchase typed later is that very piece, not a new one. */
  const owed = new Map<string, string[]>();
  const find = (ids: string[]) => ids.map((id) => here.get(id)).find(Boolean);
  const drop = (d: StockDevice) => {
    all.delete(d);
    unitIds(d.unit).forEach((id) => here.delete(id));
  };
  const settle = (ids: string[]): boolean => {
    const sale = ids.map((id) => owed.get(id)).find(Boolean);
    sale?.forEach((id) => owed.delete(id));
    return Boolean(sale);
  };
  const enter = (day: string, itemId: string, warehouseId: string, unit: SaleUnit) => {
    if (find(unitIds(unit))) return;
    const d = { itemId, warehouseId, unit };
    all.set(d, day);
    unitIds(unit).forEach((id) => here.set(id, d));
  };
  const steps: Step[] = [];
  for (const inv of invoices) {
    const at = inv.createdAt || inv.date;
    const place = inv.warehouseId ?? MAIN_WAREHOUSE;
    for (const l of inv.lines) {
      for (const unit of l.units ?? []) {
        const ids = unitIds(unit);
        if (ids.length === 0) continue;
        const bought = inv.kind === "purchase";
        const back = Boolean(inv.returnOfInvoiceId);
        steps.push({
          at,
          run: () => {
            if (bought && !back) {
              if (!settle(ids)) enter(inv.date, l.itemId, place, unit);
            } else if (!bought && back) {
              settle(ids);
              enter(inv.date, l.itemId, place, unit);
            } else {
              const d = find(ids);
              if (d) drop(d);
              else if (!bought) ids.forEach((id) => owed.set(id, ids));
            }
          },
        });
      }
    }
  }
  for (const t of transfers) {
    for (const l of t.lines) {
      for (const unit of l.units ?? []) {
        steps.push({
          at: t.createdAt,
          run: () => {
            const d = find(unitIds(unit));
            if (d) d.warehouseId = t.to;
          },
        });
      }
    }
  }
  // (sort is stable: things of the same moment keep the order of the lists)
  steps.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).forEach((s) => s.run());
  return [...all].sort(([, a], [, b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([d]) => d);
}

/** 📦 The KITs of an item still in stock (his Oct 22 2026 choice): typed on purchase invoices, not yet
 * on a sale invoice - offered as one-tap picks when selling. Oldest bought first. */
export function stockKits(invoices: Invoice[], itemId: string): string[] {
  return deviceStock(invoices).filter((d) => d.itemId === itemId).map((d) => cleanKit(d.unit.kit)).filter(Boolean);
}

/** A purchase can't bring in a KIT / SN typed twice, or one already in stock (bought and not sold). */
export function findPurchaseKitClashes(units: SaleUnit[], invoices: Invoice[], itemId?: string, invoiceId?: string): KitClash[] {
  const out: KitClash[] = [];
  const seen = new Set<string>();
  const inStock = new Set(deviceStock(invoices.filter((i) => i.id !== invoiceId)).filter((d) => !itemId || d.itemId === itemId).flatMap((d) => unitIds(d.unit)));
  for (const unit of units) {
    for (const kit of unitIds(unit)) {
      if (seen.has(kit)) {
        if (!out.some((c) => c.kit === kit)) out.push({ kit, sameInvoice: true });
        continue;
      }
      seen.add(kit);
      if (inStock.has(kit)) out.push({ kit, inStock: true });
    }
  }
  return out;
}
