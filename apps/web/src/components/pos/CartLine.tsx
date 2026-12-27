"use client";

import { useMemo, useRef, useState } from "react";
import { keepsPrice, lineRepPrice, posPrice, priceChanged, removeLine, setLineQuantity, updateLine, type Cart, type CartLine, type PosData } from "@/lib/posCart";
import { cleanKit, deviceStock, unitIds, unitText } from "@/lib/saleDevices";
import type { CostBook } from "@/lib/storeCost";
import { canKeepPrice, stockIn, type WarehouseStock } from "@/lib/storeStore";
import { currencyLabel, fallbackCurrency, Field, Money, NumberField } from "./shared";

export interface CartLineProps {
  line: CartLine;
  cart: Cart;
  data: PosData;
  stock: WarehouseStock;
  prices: Map<string, { price: number; currency: string }>;
  costs: CostBook;
  repId?: string;
  partyName?: string;
  /** A new number puts the cursor in its price (an item with no price was just tapped). */
  focus?: number;
  onChange: (cart: Cart) => void;
  onError: (message: string | null) => void;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** 🛒 One item of the cart: its quantity, its sale price and its purchase price, each changed right here (Order 002, Dec 27
 * 2026 «دون فتح إعدادات أو نوافذ إضافية»). A price that is not the recorded one asks: this operation only, or the coming ones. */
export function CartLineRow({ line, cart, data, stock, prices, costs, repId, partyName, focus, onChange, onError }: CartLineProps) {
  const item = data.items[line.itemId];
  const sale = cart.kind === "sale";
  const [more, setMore] = useState(false);
  const kept = useRef(line.units ?? []);
  const available = stockIn(stock, line.itemId, cart.warehouseId);
  // 📦 the devices of this item in this warehouse, not typed in the cart yet
  const picks = useMemo(() => (sale && line.units ? deviceStock(data.invoices, data.transfers).filter((d) => d.itemId === line.itemId && d.warehouseId === cart.warehouseId) : []), [sale, line.units, line.itemId, data.invoices, data.transfers, cart.warehouseId]);
  const typed = new Set((line.units ?? []).flatMap(unitIds));
  const free = picks.filter((d) => !unitIds(d.unit).some((id) => typed.has(id)));
  if (!item) {
    return (
      <li className="pos-line">
        <p>مادة محذوفة</p>
        <button type="button" className="text-action" onClick={() => onChange(removeLine(cart, line.itemId))}>
          إزالة
        </button>
      </li>
    );
  }
  function quantity(next: number) {
    // typing 12 over 3 passes by 1: the numbers already typed come back with the pieces
    const typedUnits = [...(line.units ?? []), ...kept.current.slice(line.units?.length ?? 0)];
    kept.current = typedUnits;
    const from = line.units ? updateLine(cart, line.itemId, (l) => ({ ...l, units: typedUnits })).cart : cart;
    const result = setLineQuantity(from, item!, next, available);
    onError(result.ok ? null : result.message);
    if (result.ok) onChange(result.cart);
  }
  const set = (change: Partial<CartLine>) => onChange(updateLine(cart, line.itemId, (l) => ({ ...l, ...change })).cart);
  const setUnit = (k: number, change: object) => set({ units: line.units!.map((u, i) => (i === k ? { ...u, ...change } : u)) });
  const repPrice = lineRepPrice(line, item, repId, cart.currencyCode);

  const recorded = posPrice(item, prices, cart.kind, false, cart.warehouseId);
  const known = sale ? costs.cost(item.id, cart.warehouseId, cart.currencyCode) : undefined;
  const cost = known === undefined ? undefined : cents(known);
  // a purchase: its sale price, in the currency it is sold in (bought in dollars, sold in ouguiya)
  const selling = posPrice(item, prices, "sale", false, cart.warehouseId);
  const sellingCurrency = selling.currency || fallbackCurrency();
  const next = sale ? "للمبيعات القادمة" : "للمشتريات القادمة";

  const priceField = (
    <Field label={sale ? "سعر البيع" : "سعر الشراء"}>
      <NumberField className={`search-input${line.unitPrice > 0 ? "" : " is-missing"}`} label={sale ? "سعر البيع" : "سعر الشراء"} value={line.unitPrice || undefined} placeholder="اكتبه" focus={focus} onChange={(v) => set({ unitPrice: v ?? 0, keepPrice: undefined })} />
    </Field>
  );
  return (
    <li className="pos-line" data-item={item.id}>
      <div className="pos-line-top">
        <strong>{item.name}</strong>
        <Money amount={line.quantity * line.unitPrice} code={cart.currencyCode} />
        {sale && (
          <button type="button" className="pos-x" aria-expanded={more} aria-label="توصيل وسعر المندوب" onClick={() => setMore((v) => !v)}>
            🚚
          </button>
        )}
        <button type="button" className="pos-x" aria-label={`إزالة ${item.name}`} onClick={() => onChange(removeLine(cart, line.itemId))}>
          ×
        </button>
      </div>
      <div className="pos-line-edit">
        <div className="sale-field">
          <span>الكمية</span>
          <div className="pos-stepper" data-tap-repeat>
            <button type="button" aria-label="زيادة" onClick={() => quantity(line.quantity + 1)}>
              +
            </button>
            <NumberField label="الكمية" className="" value={line.quantity} onChange={(v) => v !== undefined && v > 0 && quantity(v)} />
            <button type="button" aria-label="إنقاص" onClick={() => quantity(Math.max(0, line.quantity - 1))}>
              −
            </button>
          </div>
        </div>
        {priceField}
        {sale ? (
          <Field label="سعر الشراء">
            <NumberField className={`search-input${line.cost ?? cost ?? 0 ? "" : " is-asked"}`} label="سعر الشراء" value={line.cost ?? cost} placeholder="اكتبه" onChange={(v) => set({ cost: v === cost ? undefined : v, keepCost: undefined })} />
          </Field>
        ) : (
          <Field label={`سعر البيع${sellingCurrency !== cart.currencyCode ? ` (${currencyLabel(sellingCurrency)})` : ""}`}>
            <NumberField label="سعر البيع" value={line.salePrice?.price ?? (selling.price || undefined)} placeholder="اختياري" onChange={(v) => set({ salePrice: v === undefined || v === selling.price ? undefined : { price: v, currencyCode: sellingCurrency } })} />
          </Field>
        )}
      </div>
      {priceChanged(line, recorded, cart.currencyCode) &&
        (canKeepPrice(item, cart.warehouseId, cart.kind, cart.currencyCode) ? (
          <Keep label={sale ? "سعر البيع" : "سعر الشراء"} next={next} kept={keepsPrice(line, item, recorded, cart)} onChange={(keepPrice) => set({ keepPrice })} />
        ) : (
          <p className="pos-note">بعملة غير عملة سعر المادة المسجّل - لهذه العملية فقط</p>
        ))}
      {sale && line.cost !== undefined && <Keep label="سعر الشراء" next={next} kept={Boolean(line.keepCost)} onChange={(keepCost) => set({ keepCost })} />}
      {!sale && line.salePrice && <p className="pos-note">💾 سعر البيع هذا يُحفظ للمبيعات القادمة</p>}
      {(more || line.shippingCharge !== undefined || line.shippingCost !== undefined) && (
        <div className="sale-grid-2">
          <Field label="توصيل: على الزبون">
            <NumberField value={line.shippingCharge} onChange={(v) => set({ shippingCharge: v })} />
          </Field>
          <Field label="توصيل: يكلّفنا">
            <NumberField value={line.shippingCost} onChange={(v) => set({ shippingCost: v })} />
          </Field>
        </div>
      )}
      {repId && (more || repPrice !== undefined) && (
        <Field label="🤝 سعر ثابت للمندوب (للقطعة)">
          <NumberField value={repPrice} placeholder="بلا سعر ثابت = نسبته من الربح" onChange={(v) => set({ repPrice: v === undefined || v <= 0 ? null : v })} />
        </Field>
      )}
      {line.units?.map((unit, k) => (
        <div key={unit.id} className="pos-unit">
          <span>📡 {line.units!.length > 1 ? k + 1 : ""}</span>
          <input className="search-input" dir="ltr" autoCapitalize="characters" placeholder="KIT" aria-label={`KIT ${k + 1}`} value={unit.kit ?? ""} onChange={(e) => setUnit(k, { kit: e.target.value })} />
          <input className="search-input" dir="ltr" autoCapitalize="characters" placeholder="SN" aria-label={`SN ${k + 1}`} value={unit.serial ?? ""} onChange={(e) => setUnit(k, { serial: e.target.value })} />
          {sale && <input className="search-input pos-unit-name" placeholder={`اسم الجهاز: ${[partyName, item.name].filter(Boolean).join(" - ")}`} aria-label={`اسم الجهاز ${k + 1}`} value={unit.name ?? ""} onChange={(e) => setUnit(k, { name: e.target.value })} />}
          {free.length > 0 && !cleanKit(unit.kit) && !cleanKit(unit.serial) && (
            <div className="sale-kit-picks">
              {free.slice(0, 8).map((d) => (
                <button key={unitIds(d.unit)[0]} type="button" onClick={() => setUnit(k, { kit: d.unit.kit, serial: d.unit.serial })}>
                  <bdi dir="ltr">{unitText(d.unit)}</bdi>
                </button>
              ))}
              {free.length > 8 && <span>+{free.length - 8} (اكتب الرقم)</span>}
            </div>
          )}
        </div>
      ))}
    </li>
  );
}

/** 💾 A changed price: for this operation only, or for the coming ones too. */
function Keep({ label, next, kept, onChange }: { label: string; next: string; kept: boolean; onChange: (keep: boolean) => void }) {
  return (
    <div className="pos-keep" role="radiogroup" aria-label={`${label} الجديد`}>
      <button type="button" role="radio" aria-checked={!kept} className={kept ? "" : "active"} onClick={() => onChange(false)}>
        هذه العملية فقط
      </button>
      <button type="button" role="radio" aria-checked={kept} className={kept ? "active" : ""} onClick={() => onChange(true)}>
        💾 {next}
      </button>
      <small>{label} الجديد</small>
    </div>
  );
}
