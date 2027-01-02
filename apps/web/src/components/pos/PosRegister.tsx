"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { type Client, type ClientStore, type CreateClientInput } from "@/lib/clientStore";
import { activateDeviceHref, PENDING_DEVICES_HREF } from "@/lib/homeActions";
import { normalizeSearchText } from "@/lib/homeInsights";
import { invoiceTotal, type Invoice } from "@/lib/invoiceStore";
import type { PartyAdjustment } from "@/lib/partyBalanceStore";
import { addToCart, cartRepId, cartTotals, justRecorded, lastPrices, lineRepPrice, newCart, posPrice, type Cart, type CartKind, type PosData } from "@/lib/posCart";
import { cleanKit, deviceStock, isStarlinkItem, unitIds, unitText, type StockDevice } from "@/lib/saleDevices";
import type { CostBook } from "@/lib/storeCost";
import { buildInvoicePdf } from "@/lib/storeInvoicePdf";
import { saveCart, saveInvoiceDelete, todayKey } from "@/lib/storeSave";
import { isLowStock, itemRepPrice, listStoreItems, stockIn, type StoreItem, type WarehouseStock } from "@/lib/storeStore";
import type { CreateSupplierInput, Supplier, SupplierStore } from "@/lib/supplierStore";
import { getWarehouse, listWarehouses } from "@/lib/warehouseStore";
import { formatAmount } from "@/lib/formatAmount";
import { PartySheet } from "../AccountsSection";
import { PdfButton } from "../PdfButton";
import { CartLineRow } from "./CartLine";
import { PosCart } from "./PosCart";
import { fallbackCurrency, InvoiceWhatsApp, Money } from "./shared";

/** The cart survives leaving the page, the phone locking or news from another phone (a phone setting - never shared).
 * Each warehouse has its own; the key alone is the one cart of the version before. */
const CART_KEY = "starnet.posCart";
const cartKey = (warehouseId: string) => `${CART_KEY}.${warehouseId}`;

function loadCart(warehouseId: string): Cart | null {
  for (const key of [cartKey(warehouseId), CART_KEY]) {
    try {
      const cart = JSON.parse(window.localStorage.getItem(key) ?? "null") as Cart | null;
      if (cart && typeof cart.id === "string" && Array.isArray(cart.lines) && cart.warehouseId === warehouseId) return cart;
    } catch {
      // unreadable: as if there were none
    }
  }
  return null;
}

function keepCart(cart: Cart): void {
  try {
    window.localStorage.setItem(cartKey(cart.warehouseId), JSON.stringify(cart));
  } catch {
    // a full phone: the cart lives on in the open page
  }
}

interface Props {
  /** The warehouse whose page this is: it sells and buys for that one alone. */
  warehouseId: string;
  data: PosData;
  costs: CostBook;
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
  /** «🔁 انقل إليه» of an empty warehouse. */
  onTransfer: () => void;
  /** Another warehouse chosen over the goods: its own register. */
  onWarehouse: (warehouseId: string) => void;
}

/** 🛒 The register of one warehouse: tap goods, tap «💵 نقدًا» - done. On a phone the cart is docked under the goods, its
 * quantities and prices changed right there; the customer, a debt, the rep and the options are one tap further. */
export function PosRegister({ warehouseId, data, costs, stock, clients, clientStore, suppliers, supplierStore, adjustments, request, onRequestDone, onSaved, onRepPrice, onCreateClient, onCreateSupplier, onAddItem, onTransfer, onWarehouse }: Props) {
  const [cart, setCartState] = useState<Cart>(() => (typeof window === "undefined" ? null : loadCart(warehouseId)) ?? newCart("sale", warehouseId));
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [last, setLast] = useState<{ invoice: Invoice; deviceIds: string[] } | null>(null);
  const [wide, setWide] = useState(false);
  const [folded, setFolded] = useState(false);
  /** The line just tapped: shown in the dock, with the cursor in its price when it has none. */
  const [focus, setFocus] = useState<{ itemId: string; nonce: number } | null>(null);
  const [touched, setTouched] = useState<{ itemId: string; nonce: number } | null>(null);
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

  useEffect(() => {
    if (touched) document.querySelector(`.pos-dock [data-item="${CSS.escape(touched.itemId)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [touched]);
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
    // 🏬 selling: only what this warehouse has or had; buying: any item can come in
    const mine = cart.kind === "sale" ? ranked.filter((i) => stock[i.id]?.[cart.warehouseId] !== undefined) : ranked;
    if (q) return mine.filter((i) => normalizeSearchText(`${i.name} ${i.code ?? ""}`).includes(q));
    // what can be sold now comes first (the order of each half is kept)
    const has = (i: StoreItem) => (stockIn(stock, i.id, cart.warehouseId) > 0 ? 0 : 1);
    return cart.kind === "sale" ? [...mine].sort((a, b) => has(a) - has(b)) : mine;
  }, [ranked, query, cart.kind, cart.warehouseId, stock]);
  // 📡 a KIT / SN typed (or scanned) in the search finds the very device
  const found = useMemo(() => {
    const id = cleanKit(query);
    return cart.kind === "sale" && id.length >= 4 ? devices.filter((d) => d.warehouseId === cart.warehouseId && unitIds(d.unit).some((u) => u.includes(id))).slice(0, 5) : [];
  }, [devices, query, cart.kind, cart.warehouseId]);

  const sale = cart.kind === "sale";
  const totals = cartTotals(cart);
  const warehouses = listWarehouses(data.warehouses);
  const repId = getWarehouse(data.warehouses, warehouseId)?.repId;
  const rep = repId ? data.reps[repId] : undefined;
  const bought = sale ? 0 : cart.lines.reduce((sum, l) => sum + l.quantity * (l.unitPrice || 0), 0);

  function tap(item: StoreItem, device?: StockDevice) {
    const result = addToCart(cart, item, posPrice(item, prices, cart.kind, false, cart.warehouseId), stockIn(stock, item.id, cart.warehouseId), fallbackCurrency());
    if (!result.ok) return setError(result.message);
    setError(null);
    setLast(null);
    let next = result.cart;
    if (device) {
      next = { ...next, lines: next.lines.map((l) => (l.itemId === item.id ? { ...l, units: l.units?.map((u, k) => (k === l.units!.length - 1 ? { ...u, kit: device.unit.kit, serial: device.unit.serial } : u)) } : l)) };
      setQuery("");
    }
    setCart(next);
    show(next, item.id);
  }

  /** The line in sight - and asked for its price at once when it has none. */
  function show(next: Cart, itemId: string) {
    setFolded(false);
    setTouched({ itemId, nonce: Date.now() });
    if (!(next.lines.find((l) => l.itemId === itemId)!.unitPrice > 0)) setFocus({ itemId, nonce: Date.now() });
  }

  useEffect(() => {
    if (!request) return;
    onRequestDone();
    const item = data.items[request.itemId];
    if (!item) return;
    if (cart.kind !== request.kind && cart.lines.length > 0 && !window.confirm("السلة فيها مواد - تُفرَّغ. متابعة؟")) return;
    const base = cart.kind === request.kind ? cart : { ...newCart(request.kind, cart.warehouseId) };
    const result = base.lines.some((l) => l.itemId === item.id) ? { ok: true as const, cart: base } : addToCart(base, item, posPrice(item, prices, request.kind, false, base.warehouseId), stockIn(stock, item.id, base.warehouseId), fallbackCurrency());
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setLast(null);
    setCart(result.cart);
    show(result.cart, item.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.nonce]);

  function switchTo(kind: CartKind) {
    if (cart.lines.length > 0 && !window.confirm("السلة فيها مواد - تُفرَّغ. متابعة؟")) return;
    setCart(newCart(kind, cart.warehouseId));
    setError(null);
    setLast(null);
  }

  /** 🏬 The warehouse we buy for / sell from. What is being bought follows him to the one he chose; a sale stays with the
   * goods of its own warehouse (its cart waits there). */
  function moveTo(id: string) {
    const there = loadCart(id);
    if (!there || there.lines.length === 0) {
      const carried = !sale && cart.lines.length > 0;
      keepCart(carried ? { ...cart, warehouseId: id } : newCart(cart.kind, id));
      if (carried) keepCart(newCart(cart.kind, cart.warehouseId));
    }
    onWarehouse(id);
  }

  function save(target: Cart, chargeNow = false) {
    if (saving.current) return;
    saving.current = true;
    try {
      const bare = target.lines.find((l) => data.items[l.itemId] && !(l.unitPrice > 0));
      if (bare) {
        setError(`اكتب سعر «${data.items[bare.itemId]!.name}»`);
        show(target, bare.itemId);
        return;
      }
      const units = target.lines.flatMap((l) => l.units ?? []);
      if (target.kind === "sale" && units.length > 0 && !target.clientId && !window.confirm("لم تختر الزبون - تُحفظ الأجهزة بلا زبون. متابعة؟")) return;
      if (justRecorded(target, data.invoices) && !window.confirm("سجّلت العملية نفسها قبل لحظات. تسجيلها مرة ثانية؟")) return;
      const result = saveCart(target);
      if (!result.ok && !result.duplicate) {
        setError(result.message);
        // who owes the rest is chosen in the full cart; everything else is fixed where it is
        if (result.message.startsWith("اختر ال")) setOpen(true);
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
      setFocus(null);
      setError(result.ok ? result.note ?? null : null);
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
      costs={costs}
      focus={focus}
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
    <div className={`pos${!wide && cart.lines.length > 0 ? " has-dock" : ""}`}>
      <div className="pos-shelf">
        <div className="pos-head">
          <div className="sale-kind-tabs" role="tablist" aria-label="نوع العملية">
            {(["sale", "purchase"] as const).map((kind) => (
              <button key={kind} type="button" role="tab" aria-selected={cart.kind === kind} className={cart.kind === kind ? "active" : ""} onClick={() => cart.kind !== kind && switchTo(kind)}>
                {kind === "sale" ? "🧾 بيع" : "📥 شراء"}
              </button>
            ))}
          </div>
        </div>
        {warehouses.length > 1 && (
          <label className="pos-for" data-tour="pos-warehouse">
            <span>{sale ? "🏬 نبيع من مخزن" : "🏬 نشتري لمخزن"}</span>
            <select className="search-input" value={cart.warehouseId} onChange={(e) => moveTo(e.target.value)}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                  {w.repId && data.reps[w.repId] ? ` · 🤝 ${data.reps[w.repId]!.name}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        {!sale && rep && (
          <p className="pos-note pos-on-rep">
            🤝 ما تشتريه هنا يُكتب على {rep.name} بسعر الشراء فور الحفظ
            {bought > 0 && (
              <>
                : <Money amount={bought} code={cart.currencyCode} />
              </>
            )}
          </p>
        )}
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
        {items.length > 0 && shown.length === 0 && found.length === 0 &&
          (query ? (
            <p className="empty-state">{sale ? "ليست في هذا المخزن." : "لا نتيجة."}</p>
          ) : (
            <div className="empty-state">
              <p>هذا المخزن فارغ.</p>
              <button type="button" className="dialog-primary" onClick={() => switchTo("purchase")}>
                📥 اشترِ له
              </button>
              {Object.values(stock).some((row) => Object.values(row).some((q) => q > 0)) && (
                <button type="button" className="dialog-secondary" onClick={onTransfer}>
                  🔁 انقل إليه من مخزن آخر
                </button>
              )}
            </div>
          ))}

        <div className="pos-grid" data-tour="pos-grid">
          {shown.map((item) => {
            const price = posPrice(item, prices, cart.kind, false, cart.warehouseId);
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
      {error && cart.lines.length === 0 && (
        <p className="account-card-alert ledger-form-error pos-toast" role="alert">
          {error}
        </p>
      )}

      {!wide && !open && cart.lines.length > 0 && (
        <div className="pos-dock" data-tour="pos-dock">
          <button type="button" className="pos-dock-head" aria-expanded={!folded} onClick={() => setFolded((v) => !v)}>
            <span>
              🛒 {sale ? "سلة البيع" : "سلة الشراء"} ({formatAmount(totals.pieces)})
            </span>
            <strong>
              <Money amount={totals.total} code={cart.currencyCode} />
            </strong>
            <i aria-hidden="true">{folded ? "▲" : "▼"}</i>
          </button>
          {!folded && (
            <ul className="pos-lines">
              {[...cart.lines].reverse().map((line) => (
                <CartLineRow
                  key={line.itemId}
                  line={line}
                  cart={cart}
                  data={data}
                  stock={stock}
                  prices={prices}
                  costs={costs}
                  repId={cartRepId(cart, getWarehouse(data.warehouses, cart.warehouseId))}
                  partyName={(cart.clientId ? clientStore[cart.clientId] : cart.supplierId ? supplierStore[cart.supplierId] : undefined)?.name}
                  focus={focus?.itemId === line.itemId ? focus.nonce : undefined}
                  onChange={(next) => {
                    setCart(next);
                    setError(null);
                  }}
                  onError={setError}
                />
              ))}
            </ul>
          )}
          {error && (
            <p className="account-card-alert ledger-form-error" role="alert">
              {error}
            </p>
          )}
          <div className="pos-bar">
            <button type="button" className="pos-bar-cart" data-tour="pos-more" onClick={() => {
              setFocus(null);
              setOpen(true);
            }}>
              <span>{(sale ? cart.clientId && clientStore[cart.clientId]?.name : cart.supplierId && supplierStore[cart.supplierId]?.name) || (sale ? "زبون نقدي" : "بلا مورد")}</span>
              <strong>{sale ? "👤 زبون · دين · خصم" : "🏭 مورد · دين · خصم"}</strong>
            </button>
            <button type="button" className="dialog-primary pos-cash" data-tour="pos-cash" onClick={() => save(cart)}>
              {cart.paidAmount === undefined ? "💵 نقدًا" : "✅ سجّل"}
            </button>
          </div>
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
