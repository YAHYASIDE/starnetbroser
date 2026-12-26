"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { type Client, type ClientStore, type CreateClientInput } from "@/lib/clientStore";
import { activateDeviceHref, PENDING_DEVICES_HREF } from "@/lib/homeActions";
import { normalizeSearchText } from "@/lib/homeInsights";
import { invoiceTotal, type Invoice } from "@/lib/invoiceStore";
import { LEDGER_CURRENCIES } from "@/lib/ledgerStore";
import type { PartyAdjustment } from "@/lib/partyBalanceStore";
import { addToCart, cartRepId, cartTotals, justRecorded, lastPrices, lineRepPrice, newCart, posPrice, type Cart, type CartKind, type PosData } from "@/lib/posCart";
import { cleanKit, deviceStock, isStarlinkItem, unitIds, unitText, type StockDevice } from "@/lib/saleDevices";
import { getDefaultInvoiceCurrency } from "@/lib/settingsStore";
import { buildInvoicePdf } from "@/lib/storeInvoicePdf";
import { saveCart, saveInvoiceDelete, todayKey } from "@/lib/storeSave";
import { MAIN_WAREHOUSE, isLowStock, itemRepPrice, listStoreItems, stockIn, type StoreItem, type WarehouseStock } from "@/lib/storeStore";
import type { CreateSupplierInput, Supplier, SupplierStore } from "@/lib/supplierStore";
import { getWarehouse, listWarehouses } from "@/lib/warehouseStore";
import { formatAmount } from "@/lib/formatAmount";
import { PartySheet } from "../AccountsSection";
import { PdfButton } from "../PdfButton";
import { PosCart } from "./PosCart";
import { InvoiceWhatsApp, Money } from "./shared";

/** The cart survives leaving the page, the phone locking or news from another phone (a phone setting - never shared). */
export const CART_KEY = "starnet.posCart";

function loadCart(): Cart | null {
  try {
    const cart = JSON.parse(window.localStorage.getItem(CART_KEY) ?? "null") as Cart | null;
    return cart && typeof cart.id === "string" && Array.isArray(cart.lines) ? cart : null;
  } catch {
    return null;
  }
}

function keepCart(cart: Cart): void {
  try {
    window.localStorage.setItem(CART_KEY, JSON.stringify(cart));
  } catch {
    // a full phone: the cart lives on in the open page
  }
}

function fallbackCurrency(): string {
  const saved = getDefaultInvoiceCurrency();
  return (LEDGER_CURRENCIES as readonly string[]).includes(saved) ? saved : "MRU";
}

interface Props {
  data: PosData;
  stock: WarehouseStock;
  clients: Client[];
  clientStore: ClientStore;
  suppliers: Supplier[];
  supplierStore: SupplierStore;
  adjustments: PartyAdjustment[];
  /** «بيع» / «شراء» pressed on an item elsewhere. */
  request?: { itemId: string; kind: CartKind; nonce: number } | null;
  onRequestDone: () => void;
  onSaved: () => void;
  onRepPrice: (itemId: string, repId: string, value: { price: number; currencyCode: string }) => void;
  onCreateClient: (input: CreateClientInput) => Client;
  onCreateSupplier: (input: CreateSupplierInput) => Supplier;
  onAddItem: () => void;
}

/** 🛒 The register: tap goods, tap «💵 نقدًا» - done. Anything else (customer, debt, KIT, delivery) is in the cart. */
export function PosRegister({ data, stock, clients, clientStore, suppliers, supplierStore, adjustments, request, onRequestDone, onSaved, onRepPrice, onCreateClient, onCreateSupplier, onAddItem }: Props) {
  const [cart, setCartState] = useState<Cart>(() => (typeof window === "undefined" ? null : loadCart()) ?? newCart("sale"));
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [last, setLast] = useState<{ invoice: Invoice; deviceIds: string[] } | null>(null);
  const [wide, setWide] = useState(false);
  const saving = useRef(false);
  const today = todayKey();

  useEffect(() => {
    const media = window.matchMedia("(min-width: 900px)");
    const follow = () => setWide(media.matches);
    follow();
    media.addEventListener("change", follow);
    return () => media.removeEventListener("change", follow);
  }, []);

  function setCart(next: Cart) {
    setCartState(next);
    keepCart(next);
  }

  // a cart kept from before whose sale is already saved (the phone died right after) starts over
  useEffect(() => {
    if (data.invoices.some((i) => i.id === cart.id)) setCart(newCart(cart.kind, cart.warehouseId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.invoices]);

  const warehouses = useMemo(() => listWarehouses(data.warehouses), [data.warehouses]);
  // the warehouse of the cart was closed (here or on another phone): it goes on from the main one
  useEffect(() => {
    if (warehouses.some((w) => w.id === cart.warehouseId)) return;
    setCart(cart.lines.length > 0 ? { ...cart, warehouseId: MAIN_WAREHOUSE } : newCart(cart.kind));
    if (cart.lines.length > 0) setError("أُغلق مخزن هذه السلة - صارت من المخزن الرئيسي");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouses, cart.warehouseId]);
  const items = useMemo(() => listStoreItems(data.items), [data.items]);
  const prices = useMemo(() => lastPrices(data.transactions, data.invoices), [data.transactions, data.invoices]);
  // the goods sold most in the last 90 days first
  const ranked = useMemo(() => {
    const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    const sold = new Map<string, number>();
    for (const t of data.transactions) if (t.kind === "sell" && t.date >= since) sold.set(t.itemId, (sold.get(t.itemId) ?? 0) + 1);
    return [...items].sort((a, b) => (sold.get(b.id) ?? 0) - (sold.get(a.id) ?? 0));
  }, [items, data.transactions]);
  const devices = useMemo(() => deviceStock(data.invoices, data.transfers), [data.invoices, data.transfers]);
  const shown = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q && cart.kind === "sale") {
      // what can be sold now comes first (the order of each half is kept)
      const has = (i: StoreItem) => (stockIn(stock, i.id, cart.warehouseId) > 0 ? 0 : 1);
      return [...ranked].sort((a, b) => has(a) - has(b));
    }
    return q ? ranked.filter((i) => normalizeSearchText(`${i.name} ${i.code ?? ""}`).includes(q)) : ranked;
  }, [ranked, query, cart.kind, cart.warehouseId, stock]);
  // 📡 a KIT / SN typed (or scanned) in the search finds the very device
  const found = useMemo(() => {
    const id = cleanKit(query);
    return cart.kind === "sale" && id.length >= 4 ? devices.filter((d) => d.warehouseId === cart.warehouseId && unitIds(d.unit).some((u) => u.includes(id))).slice(0, 5) : [];
  }, [devices, query, cart.kind, cart.warehouseId]);

  const sale = cart.kind === "sale";
  const totals = cartTotals(cart);

  function tap(item: StoreItem, device?: StockDevice) {
    const result = addToCart(cart, item, posPrice(item, prices, cart.kind), stockIn(stock, item.id, cart.warehouseId), fallbackCurrency());
    if (!result.ok) return setError(result.message);
    setError(null);
    setLast(null);
    let next = result.cart;
    if (device) {
      next = { ...next, lines: next.lines.map((l) => (l.itemId === item.id ? { ...l, units: l.units?.map((u, k) => (k === l.units!.length - 1 ? { ...u, kit: device.unit.kit, serial: device.unit.serial } : u)) } : l)) };
      setQuery("");
    }
    setCart(next);
    // a device needs its KIT, an item with no price its price: straight to the cart
    if (isStarlinkItem(item) || !(next.lines.find((l) => l.itemId === item.id)!.unitPrice > 0)) setOpen(true);
  }

  useEffect(() => {
    if (!request) return;
    onRequestDone();
    const item = data.items[request.itemId];
    if (!item) return;
    if (cart.kind !== request.kind && cart.lines.length > 0 && !window.confirm("السلة فيها مواد - تُفرَّغ. متابعة؟")) return;
    const base = cart.kind === request.kind ? cart : { ...newCart(request.kind, cart.warehouseId) };
    const result = base.lines.some((l) => l.itemId === item.id) ? { ok: true as const, cart: base } : addToCart(base, item, posPrice(item, prices, request.kind), stockIn(stock, item.id, base.warehouseId), fallbackCurrency());
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setLast(null);
    setCart(result.cart);
    setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.nonce]);

  function switchTo(change: { kind?: CartKind; warehouseId?: string }) {
    if (cart.lines.length > 0 && !window.confirm("السلة فيها مواد - تُفرَّغ. متابعة؟")) return;
    setCart(newCart(change.kind ?? cart.kind, change.warehouseId ?? cart.warehouseId));
    setError(null);
    setLast(null);
  }

  function save(target: Cart, chargeNow = false) {
    if (saving.current) return;
    saving.current = true;
    try {
      const units = target.lines.flatMap((l) => l.units ?? []);
      if (target.kind === "sale" && units.length > 0 && !target.clientId && !window.confirm("لم تختر الزبون - تُحفظ الأجهزة بلا زبون. متابعة؟")) return;
      if (justRecorded(target, data.invoices) && !window.confirm("سجّلت العملية نفسها قبل لحظات. تسجيلها مرة ثانية؟")) return;
      const result = saveCart(target);
      if (!result.ok && !result.duplicate) {
        setError(result.message);
        setOpen(true);
        return;
      }
      const invoice = result.ok ? result.invoice! : result.duplicate!;
      // 🤝 a fixed price typed for the rep stays on the item for the next sale
      const repId = cartRepId(target, getWarehouse(data.warehouses, target.warehouseId));
      if (result.ok && repId && target.commission?.mode !== "amount") {
        for (const l of target.lines) {
          const price = lineRepPrice(l, data.items[l.itemId], repId, target.currencyCode);
          if (l.repPrice && price !== undefined && price !== itemRepPrice(data.items[l.itemId], repId, target.currencyCode)) onRepPrice(l.itemId, repId, { price, currencyCode: target.currencyCode });
        }
      }
      const deviceIds = result.ok ? [...(result.devices?.created ?? []), ...(result.devices?.updated ?? [])].map((d) => d.id) : [];
      setCart(newCart(target.kind, target.warehouseId));
      setOpen(false);
      setError(null);
      setLast({ invoice, deviceIds });
      onSaved();
      if (chargeNow && deviceIds.length === 1) window.location.assign(activateDeviceHref(deviceIds[0]!));
    } finally {
      saving.current = false;
    }
  }

  function undo() {
    if (!last || !window.confirm("إلغاء هذه العملية؟ يرجع المخزون وتُزال نقودها.")) return;
    const result = saveInvoiceDelete(last.invoice.id);
    if (!result.ok) return setError(result.message);
    setLast(null);
    onSaved();
  }

  const cartView = (
    <PosCart
      key={cart.id}
      cart={cart}
      data={data}
      stock={stock}
      prices={prices}
      today={today}
      clients={clients}
      clientStore={clientStore}
      suppliers={suppliers}
      adjustments={adjustments}
      error={error}
      onChange={(next) => {
        setCart(next);
        setError(null);
        if (next.lines.length === 0) setOpen(false);
      }}
      onError={setError}
      onCreateClient={onCreateClient}
      onCreateSupplier={onCreateSupplier}
      onSave={(chargeNow) => save(cart, chargeNow)}
      onClear={() => {
        if (!window.confirm("إفراغ السلة؟")) return;
        setCart(newCart(cart.kind, cart.warehouseId));
        setOpen(false);
      }}
    />
  );

  return (
    <div className="pos">
      <div className="pos-shelf">
        <div className="pos-head">
          <div className="sale-kind-tabs" role="tablist" aria-label="نوع العملية">
            {(["sale", "purchase"] as const).map((kind) => (
              <button key={kind} type="button" role="tab" aria-selected={cart.kind === kind} className={cart.kind === kind ? "active" : ""} onClick={() => cart.kind !== kind && switchTo({ kind })}>
                {kind === "sale" ? "🧾 بيع" : "📥 شراء"}
              </button>
            ))}
          </div>
          {warehouses.length > 1 && (
            <select className="search-input pos-warehouse" aria-label="المخزن" value={cart.warehouseId} onChange={(e) => switchTo({ warehouseId: e.target.value })}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  🏬 {w.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <input className="search-input pos-search" type="search" placeholder="🔎 مادة، كود، KIT أو SN" value={query} onChange={(e) => setQuery(e.target.value)} />

        {found.map((d) => (
          <button key={unitIds(d.unit).join()} type="button" className="pos-row-btn" onClick={() => data.items[d.itemId] && tap(data.items[d.itemId]!, d)}>
            <span>📡 {data.items[d.itemId]?.name}</span>
            <strong>
              <bdi dir="ltr">{unitText(d.unit)}</bdi>
            </strong>
          </button>
        ))}
        {items.length === 0 && (
          <div className="empty-state">
            <p>لا توجد مواد بعد.</p>
            <button type="button" className="dialog-primary" onClick={onAddItem}>
              + أضف أول مادة
            </button>
          </div>
        )}
        {items.length > 0 && shown.length === 0 && found.length === 0 && <p className="empty-state">لا نتيجة.</p>}

        <div className="pos-grid" data-tour="pos-grid">
          {shown.map((item) => {
            const price = posPrice(item, prices, cart.kind);
            const available = stockIn(stock, item.id, cart.warehouseId);
            const inCart = cart.lines.find((l) => l.itemId === item.id)?.quantity ?? 0;
            const none = sale && available <= 0;
            return (
              <button key={item.id} type="button" className={`pos-tile${inCart ? " in-cart" : ""}${none ? " is-out" : ""}`} onClick={() => tap(item)}>
                {inCart > 0 && <b className="pos-count">{formatAmount(inCart)}</b>}
                {item.imageDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.imageDataUrl} alt="" loading="lazy" />
                ) : (
                  <span className="pos-icon" aria-hidden="true">
                    {isStarlinkItem(item) ? "🛰️" : "📦"}
                  </span>
                )}
                <span className="pos-name">{item.name}</span>
                <span className="pos-price">{price.price > 0 ? <Money amount={price.price} code={price.currency} /> : "بلا سعر"}</span>
                <span className={`pos-stock${none || available < 0 ? " is-out" : isLowStock(item, available) ? " is-low" : ""}`}>
                  {none ? "نفد" : <>المتاح <bdi dir="ltr">{formatAmount(available)}</bdi></>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {wide && cart.lines.length > 0 && <aside className="pos-side">{cartView}</aside>}

      {last && (
        <div className="pos-done" role="status">
          <strong>
            ✅ {last.invoice.kind === "sale" ? "بيع" : "شراء"} <Money amount={invoiceTotal(last.invoice)} code={last.invoice.currencyCode} />
          </strong>
          {last.deviceIds.length > 0 && <small>📡 {last.deviceIds.length === 1 ? "الجهاز" : `${last.deviceIds.length} أجهزة`} في الأجهزة «⏳ غير مفعّل»</small>}
          <div>
            {last.deviceIds.length === 1 && (
              <a className="text-action" href={activateDeviceHref(last.deviceIds[0]!)}>
                ⚡ شحن / تفعيل
              </a>
            )}
            {last.deviceIds.length > 1 && (
              <a className="text-action" href={PENDING_DEVICES_HREF}>
                الأجهزة غير المفعّلة
              </a>
            )}
            <PdfButton
              className="text-action"
              label="🖨️ PDF"
              build={() => {
                const party = last.invoice.clientId ? clientStore[last.invoice.clientId] : last.invoice.supplierId ? supplierStore[last.invoice.supplierId] : undefined;
                return buildInvoicePdf(last.invoice, data.items, { name: party?.name, phone: party?.phone }, last.invoice.representativeId ? data.reps[last.invoice.representativeId]?.name : undefined);
              }}
            />
            <InvoiceWhatsApp invoice={last.invoice} items={data.items} clients={clientStore} reps={data.reps} />
            <button type="button" className="text-action" onClick={undo}>
              ↩ تراجع
            </button>
            <button type="button" className="pos-x" aria-label="إغلاق" onClick={() => setLast(null)}>
              ×
            </button>
          </div>
        </div>
      )}
      {error && !open && !(wide && cart.lines.length > 0) && (
        <p className="account-card-alert ledger-form-error pos-toast" role="alert">
          {error}
        </p>
      )}

      {!wide && cart.lines.length > 0 && (
        <div className="pos-bar">
          <button type="button" className="pos-bar-cart" onClick={() => setOpen(true)}>
            <span>🛒 السلة ({formatAmount(totals.pieces)})</span>
            <strong>
              <Money amount={totals.total} code={cart.currencyCode} />
            </strong>
          </button>
          <button type="button" className="dialog-primary pos-cash" data-tour="pos-cash" onClick={() => save(cart)}>
            {cart.paidAmount === undefined ? "💵 نقدًا" : "✅ سجّل"}
          </button>
        </div>
      )}
      {!wide && open && cart.lines.length > 0 && (
        <PartySheet title={sale ? "🛒 سلة البيع" : "🛒 سلة الشراء"} onClose={() => setOpen(false)}>
          {cartView}
        </PartySheet>
      )}
    </div>
  );
}
