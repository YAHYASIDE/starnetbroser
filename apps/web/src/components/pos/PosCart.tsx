"use client";

import { useMemo, useRef, useState } from "react";
import type { Client, ClientStore, CreateClientInput } from "@/lib/clientStore";
import { formatAmount } from "@/lib/formatAmount";
import { computeClientStoreBalance } from "@/lib/invoiceStore";
import type { PartyAdjustment } from "@/lib/partyBalanceStore";
import { cartCommission, cartPaidTo, cartPreview, cartRepId, cartTotals, lineRepPrice, posPrice, removeLine, setLineQuantity, updateLine, type Cart, type CartLine, type PosData } from "@/lib/posCart";
import { listRepresentatives, repFromClientDevice } from "@/lib/repStore";
import { cleanKit, deviceStock, unitIds, unitText } from "@/lib/saleDevices";
import { stockIn, type WarehouseStock } from "@/lib/storeStore";
import type { CreateSupplierInput, Supplier } from "@/lib/supplierStore";
import { getWarehouse } from "@/lib/warehouseStore";
import { ClientPicker } from "../ClientPicker";
import { DateInput } from "../DateInput";
import { SupplierPicker } from "../SupplierPicker";
import { CurrencySelect, currencyLabel, Field, Money, NumberField } from "./shared";

interface Props {
  cart: Cart;
  data: PosData;
  stock: WarehouseStock;
  prices: Map<string, { price: number; currency: string }>;
  today: string;
  clients: Client[];
  clientStore: ClientStore;
  suppliers: Supplier[];
  adjustments: PartyAdjustment[];
  error: string | null;
  onChange: (cart: Cart) => void;
  onError: (message: string | null) => void;
  onCreateClient: (input: CreateClientInput) => Client;
  onCreateSupplier: (input: CreateSupplierInput) => Supplier;
  /** `chargeNow`: open «شحن / تفعيل» of the one device after saving. */
  onSave: (chargeNow: boolean) => void;
  onClear: () => void;
}

type PayMode = "full" | "part" | "debt";

/** 🛒 What is in the cart: the goods, who, how much is paid - then one button. Everything rare is under «خيارات». */
export function PosCart({ cart, data, stock, prices, today, clients, clientStore, suppliers, adjustments, error, onChange, onError, onCreateClient, onCreateSupplier, onSave, onClear }: Props) {
  const sale = cart.kind === "sale";
  const totals = cartTotals(cart);
  const warehouse = getWarehouse(data.warehouses, cart.warehouseId);
  const repId = cartRepId(cart, warehouse);
  const preview = cartPreview(cart, data);
  const [options, setOptions] = useState(false);
  const [partyOpen, setPartyOpen] = useState(false);
  const [chargeNow, setChargeNow] = useState(false);
  const [mode, setMode] = useState<PayMode>(cart.paidAmount === undefined ? "full" : cart.paidAmount === 0 ? "debt" : "part");
  const partyId = sale ? cart.clientId : cart.supplierId;
  const partyName = sale ? (partyId ? clientStore[partyId]?.name : undefined) : suppliers.find((s) => s.id === partyId)?.name;
  const needsParty = !partyId && Math.abs(totals.remaining) > 0.005;
  const devices = cart.lines.reduce((n, l) => n + (l.units?.length ?? 0), 0);
  const patch = (change: Partial<Cart>) => onChange({ ...cart, ...change });

  // ⚠️ warns, never blocks: this debt passes the customer's limit (in this currency only).
  const overLimit = useMemo(() => {
    const client = sale && partyId ? clientStore[partyId] : undefined;
    if (!client?.creditLimit || totals.remaining <= 0) return null;
    const after = (computeClientStoreBalance(data.invoices, client.id, adjustments)[cart.currencyCode] ?? 0) + totals.remaining;
    return after > client.creditLimit ? { after, limit: client.creditLimit } : null;
  }, [sale, partyId, clientStore, data.invoices, adjustments, cart.currencyCode, totals.remaining]);

  function pay(next: PayMode) {
    setMode(next);
    patch({ paidAmount: next === "full" ? undefined : next === "debt" ? 0 : cart.paidAmount ?? 0 });
    if (next !== "full" && !partyId) setPartyOpen(true);
  }

  function pickClient(id: string | undefined) {
    // 🤝 the customer's own rep comes with them, unless a rep is chosen already (as in the old invoice form).
    const auto = id && !repId && cart.repId === undefined ? repFromClientDevice(data.accounts, id) : undefined;
    patch({ clientId: id, ...(auto ? { repId: auto } : {}) });
    if (id) setPartyOpen(false);
  }

  return (
    <div className="pos-cart">
      <ul className="pos-lines">
        {cart.lines.map((line) => (
          <PosLine key={line.itemId} line={line} cart={cart} data={data} stock={stock} repId={repId} partyName={partyName} onChange={onChange} onError={onError} />
        ))}
      </ul>

      <div className="pos-party" data-tour="pos-party">
        <button type="button" className={`pos-row-btn${needsParty ? " is-needed" : ""}`} aria-expanded={partyOpen} onClick={() => setPartyOpen((v) => !v)}>
          <span>{sale ? "👤 الزبون" : "🏭 المورد"}</span>
          <strong>{partyName ?? (needsParty ? `اختر - الباقي يُسجَّل ${sale ? "عليه" : "له"}` : sale ? "زبون نقدي" : "بدون مورد")}</strong>
          <i aria-hidden="true">{partyOpen ? "▲" : "▼"}</i>
        </button>
        {partyOpen &&
          (sale ? (
            <ClientPicker clients={clients} selectedClientId={cart.clientId} onSelect={pickClient} onCreateClient={onCreateClient} />
          ) : (
            <SupplierPicker
              suppliers={suppliers}
              selectedSupplierId={cart.supplierId}
              onSelect={(id) => {
                patch({ supplierId: id });
                if (id) setPartyOpen(false);
              }}
              onCreateSupplier={onCreateSupplier}
            />
          ))}
      </div>

      <div className="pos-pay" role="radiogroup" aria-label="الدفع">
        {(
          [
            ["full", "💵 كامل"],
            ["part", "✂️ جزء"],
            ["debt", "📒 دين"],
          ] as const
        ).map(([key, label]) => (
          <button key={key} type="button" role="radio" aria-checked={mode === key} className={mode === key ? "active" : ""} onClick={() => pay(key)}>
            {label}
          </button>
        ))}
      </div>
      {mode === "part" && (
        <Field label={`المدفوع الآن (${currencyLabel(cart.currencyCode)})`}>
          <NumberField value={cart.paidAmount || undefined} onChange={(v) => patch({ paidAmount: v ?? 0 })} />
        </Field>
      )}

      {repId && <RepBox cart={cart} data={data} repId={repId} commission={preview.commission} unknownCost={preview.unknownCost} onChange={onChange} />}

      <button type="button" className="pos-row-btn" aria-expanded={options} onClick={() => setOptions((v) => !v)}>
        <span>⚙️ خيارات</span>
        <strong>{[cart.discount ? `خصم ${formatAmount(cart.discount)}` : "", cart.date && cart.date !== today ? cart.date : "", cart.note ? "ملاحظة" : ""].filter(Boolean).join(" · ") || "خصم، تاريخ، ملاحظة…"}</strong>
        <i aria-hidden="true">{options ? "▲" : "▼"}</i>
      </button>
      {options && (
        <div className="pos-options">
          <div className="sale-grid-2">
            <Field label="الخصم">
              <NumberField value={cart.discount} onChange={(v) => patch({ discount: v })} />
            </Field>
            <Field label="العملة">
              <CurrencySelect value={cart.currencyCode} onChange={(code) => patch({ currencyCode: code })} />
            </Field>
            <Field label="التاريخ">
              <DateInput className="search-input" value={cart.date ?? today} onChange={(e) => patch({ date: e.target.value })} />
            </Field>
            {sale && (
              <Field label="المندوب">
                <select className="search-input" value={repId ?? ""} onChange={(e) => patch({ repId: e.target.value, commission: undefined, paidTo: undefined, lines: cart.lines.map(({ repPrice: _his, ...l }) => l) })}>
                  <option value="">بلا مندوب</option>
                  {listRepresentatives(data.reps).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          {sale && cart.lines.some((l) => data.items[l.itemId]?.defaultWholesalePrice !== undefined) && (
            <div className="pos-pay">
              {[false, true].map((wholesale) => (
                <button
                  key={String(wholesale)}
                  type="button"
                  onClick={() =>
                    patch({
                      lines: cart.lines.map((l) => {
                        const price = posPrice(data.items[l.itemId]!, prices, "sale", wholesale);
                        return price.price > 0 && price.currency === cart.currencyCode ? { ...l, unitPrice: price.price } : l;
                      }),
                    })
                  }
                >
                  {wholesale ? "سعر الجملة" : "سعر التجزئة"}
                </button>
              ))}
            </div>
          )}
          <Field label="ملاحظة" wide>
            <input className="search-input" value={cart.note ?? ""} onChange={(e) => patch({ note: e.target.value })} />
          </Field>
          <button type="button" className="text-action pos-clear" onClick={onClear}>
            🗑 إفراغ السلة
          </button>
        </div>
      )}

      {sale && devices === 1 && (
        <label className="sale-check">
          <input type="checkbox" checked={chargeNow} onChange={(e) => setChargeNow(e.target.checked)} />
          <span>⚡ شحن الاشتراك الآن (بعد الحفظ)</span>
        </label>
      )}

      <dl className="sale-summary">
        {(totals.discount > 0 || totals.shipping > 0) && (
          <div>
            <dt>المواد{totals.shipping > 0 ? " والتوصيل" : ""}</dt>
            <dd>
              <Money amount={totals.subtotal + totals.shipping} code={cart.currencyCode} />
            </dd>
          </div>
        )}
        {totals.discount > 0 && (
          <div>
            <dt>الخصم</dt>
            <dd>
              <Money amount={-totals.discount} code={cart.currencyCode} />
            </dd>
          </div>
        )}
        <div className="sale-summary-total">
          <dt>الإجمالي</dt>
          <dd>
            <Money amount={totals.total} code={cart.currencyCode} />
          </dd>
        </div>
        {Math.abs(totals.remaining) > 0.005 && (
          <div className={totals.remaining > 0 ? "is-due" : "is-clear"}>
            <dt>{totals.remaining > 0 ? (sale ? "الباقي عليه" : "الباقي علينا") : sale ? "الزائد له" : "الزائد لنا"}</dt>
            <dd>
              <Money amount={Math.abs(totals.remaining)} code={cart.currencyCode} />
            </dd>
          </div>
        )}
        {sale && preview.profit !== undefined && (
          <div className={preview.profit < 0 ? "is-due" : "pos-profit"}>
            <dt>{preview.profit < 0 ? "⚠️ خسارة" : "ربحك"}</dt>
            <dd>
              <Money amount={Math.abs(preview.profit)} code={cart.currencyCode} />
            </dd>
          </div>
        )}
      </dl>

      {overLimit && (
        <p className="account-card-alert">
          ⚠️ يتجاوز سقف دينه ({formatAmount(overLimit.limit)}) - يصير <Money amount={overLimit.after} code={cart.currencyCode} />
        </p>
      )}
      {error && (
        <p className="account-card-alert ledger-form-error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="dialog-primary pos-save" onClick={() => onSave(chargeNow && devices === 1)}>
        {sale ? "✅ سجّل البيع" : "✅ سجّل الشراء"} · {formatAmount(totals.total)} {currencyLabel(cart.currencyCode)}
      </button>
    </div>
  );
}

/** 🤝 The rep of this sale: their commission (changeable for this sale only) and who holds the money. */
function RepBox({ cart, data, repId, commission, unknownCost, onChange }: { cart: Cart; data: PosData; repId: string; commission?: number; unknownCost: string[]; onChange: (cart: Cart) => void }) {
  const [editing, setEditing] = useState(false);
  const warehouse = getWarehouse(data.warehouses, cart.warehouseId);
  const rule = cartCommission(cart, warehouse, data.reps);
  const paidTo = cartPaidTo(cart, warehouse);
  const paid = cartTotals(cart).paid;
  const fixedLines = cart.commission?.mode !== "amount" && cart.lines.some((l) => lineRepPrice(l, data.items[l.itemId], repId, cart.currencyCode) !== undefined);
  const why = fixedLines ? "بسعره الثابت" : rule?.mode === "profit" ? `${formatAmount(rule.percent)}% من الربح` : "مبلغ ثابت";
  return (
    <section className="pos-rep" data-tour="pos-rep">
      <header>
        <strong>🤝 {data.reps[repId]?.name ?? "المندوب"}</strong>
        <span>
          عمولته {commission === undefined ? "؟" : <Money amount={commission} code={cart.currencyCode} />} <small>({why})</small>
        </span>
        <button type="button" className="text-action" onClick={() => setEditing((v) => !v)}>
          {editing ? "تم" : "✎ غيّر"}
        </button>
      </header>
      {unknownCost.length > 0 && rule?.mode === "profit" && rule.percent > 0 && <p className="pos-note">⚠️ تكلفة «{unknownCost[0]}» غير معروفة بهذه العملة - اكتب عمولته مبلغًا</p>}
      {editing && (
        <div className="sale-grid-2">
          <Field label="نسبة من الربح %">
            <NumberField value={cart.commission?.mode === "percent" ? cart.commission.value : undefined} placeholder={rule?.mode === "profit" ? String(rule.percent) : ""} onChange={(v) => onChange({ ...cart, commission: v === undefined ? undefined : { mode: "percent", value: v } })} />
          </Field>
          <Field label={`أو مبلغ (${currencyLabel(cart.currencyCode)})`}>
            <NumberField value={cart.commission?.mode === "amount" ? cart.commission.value : undefined} placeholder="" onChange={(v) => onChange({ ...cart, commission: v === undefined ? undefined : { mode: "amount", value: v } })} />
          </Field>
        </div>
      )}
      {paid > 0 && (
        <div className="pos-pay" role="radiogroup" aria-label="من استلم النقود">
          <button type="button" role="radio" aria-checked={paidTo === "rep"} className={paidTo === "rep" ? "active" : ""} onClick={() => onChange({ ...cart, paidTo: "rep" })}>
            النقود عنده
          </button>
          <button type="button" role="radio" aria-checked={paidTo === "owner"} className={paidTo === "owner" ? "active" : ""} onClick={() => onChange({ ...cart, paidTo: "owner" })}>
            استلمتها أنا
          </button>
        </div>
      )}
    </section>
  );
}

function PosLine({ line, cart, data, stock, repId, partyName, onChange, onError }: { line: CartLine; cart: Cart; data: PosData; stock: WarehouseStock; repId?: string; partyName?: string; onChange: (cart: Cart) => void; onError: (message: string | null) => void }) {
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
  return (
    <li className="pos-line">
      <div className="pos-line-top">
        <strong>{item.name}</strong>
        <Money amount={line.quantity * line.unitPrice} code={cart.currencyCode} />
        <button type="button" className="pos-x" aria-label={`إزالة ${item.name}`} onClick={() => onChange(removeLine(cart, line.itemId))}>
          ×
        </button>
      </div>
      <div className="pos-line-edit">
        <div className="pos-stepper">
          <button type="button" aria-label="زيادة" onClick={() => quantity(line.quantity + 1)}>
            +
          </button>
          <NumberField label="الكمية" className="" value={line.quantity} onChange={(v) => v !== undefined && v > 0 && quantity(v)} />
          <button type="button" aria-label="إنقاص" onClick={() => quantity(Math.max(0, line.quantity - 1))}>
            −
          </button>
        </div>
        <span aria-hidden="true">×</span>
        <NumberField label="السعر" value={line.unitPrice || undefined} placeholder="السعر" onChange={(v) => set({ unitPrice: v ?? 0 })} />
        {sale && (
          <button type="button" className="pos-more" aria-expanded={more} aria-label="توصيل وسعر المندوب" onClick={() => setMore((v) => !v)}>
            🚚
          </button>
        )}
      </div>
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
