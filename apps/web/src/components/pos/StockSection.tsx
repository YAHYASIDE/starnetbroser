"use client";

import { FormEvent, useMemo, useState } from "react";
import { getClient, type ClientStore } from "@/lib/clientStore";
import { formatAmount } from "@/lib/formatAmount";
import { resizeImageToDataUrl } from "@/lib/imageUtils";
import { LEDGER_CURRENCIES, LEDGER_CURRENCY_LABELS, type LedgerCurrency } from "@/lib/ledgerStore";
import { lastPrices, posPrice, type PosData } from "@/lib/posCart";
import { listRepresentatives, type Representative } from "@/lib/repStore";
import { deviceStock, isStarlinkItem, unitText } from "@/lib/saleDevices";
import type { CostBook } from "@/lib/storeCost";
import { deleteLooseMovement } from "@/lib/storeSave";
import {
  computeStockByItem,
  type CreateStoreItemInput,
  createStoreItem,
  isLowStock,
  listStoreItems,
  listTransactionsForItem,
  loadStoreItems,
  saveStoreItems,
  type StoreItem,
  type StoreTransactionList,
  updateStoreItem,
  type WarehouseStock,
} from "@/lib/storeStore";
import { warehouseView } from "@/lib/warehouseReports";
import { warehouseName } from "@/lib/warehouseStore";
import { currencyLabel, Money } from "./shared";

interface Props {
  /** One warehouse's page: only its items, its quantities, its movements. Absent = every item of the store. */
  warehouseId?: string;
  costs: CostBook;
  data: PosData;
  stock: WarehouseStock;
  clientStore: ClientStore;
  /** The add form open from the start («أضف أول مادة»). */
  adding?: boolean;
  onSaved: () => void;
  /** «شراء» / «بيع» on an item: into the cart. */
  onTrade: (itemId: string, kind: "sale" | "purchase") => void;
  onRepPrice: (itemId: string, repId: string, value: { price: number; currencyCode: string } | null) => void;
}

/** 📦 The items: stock and value, add / edit, and each item's movements. */
export function StockSection({ warehouseId, costs, data, stock: byWarehouse, clientStore, adding = false, onSaved, onTrade, onRepPrice }: Props) {
  const { items } = data;
  const { transactions } = useMemo(() => (warehouseId ? warehouseView(data, warehouseId) : data), [data, warehouseId]);
  const [showAddItem, setShowAddItem] = useState(adding);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const itemList = useMemo(() => listStoreItems(items).filter((i) => !warehouseId || byWarehouse[i.id]?.[warehouseId] !== undefined), [items, warehouseId, byWarehouse]);
  const stockByItem = useMemo(() => (warehouseId ? Object.fromEntries(Object.entries(byWarehouse).map(([id, row]) => [id, row[warehouseId] ?? 0])) : computeStockByItem(items, transactions)), [items, transactions, warehouseId, byWarehouse]);
  /** What the goods here cost us - each warehouse at its own cost, each currency alone. */
  const worth = useMemo(() => {
    const out: Record<string, { currency: string; value: number }[]> = {};
    for (const [itemId, row] of Object.entries(byWarehouse)) {
      for (const [w, q] of Object.entries(row)) {
        const cost = q > 0 && items[itemId] && (!warehouseId || w === warehouseId) ? costs.own(itemId, w) : undefined;
        if (cost) (out[itemId] ??= []).push({ currency: cost.currencyCode, value: q * cost.amount });
      }
    }
    return out;
  }, [byWarehouse, items, warehouseId, costs]);
  const inventoryValue = useMemo(() => {
    const sum: Record<string, number> = {};
    for (const v of Object.values(worth).flat()) sum[v.currency] = (sum[v.currency] ?? 0) + v.value;
    return sum;
  }, [worth]);
  const prices = useMemo(() => lastPrices(data.transactions, data.invoices), [data.transactions, data.invoices]);
  const inventoryValueCurrencies = Object.keys(inventoryValue);
  const lowStockCount = useMemo(() => itemList.filter((item) => isLowStock(item, stockByItem[item.id] ?? 0)).length, [itemList, stockByItem]);
  const representatives = useMemo(() => listRepresentatives(data.reps), [data.reps]);
  const several = Object.values(data.warehouses).some((w) => !w.archivedAt);
  const where = (itemId: string) =>
    several && !warehouseId
      ? Object.entries(byWarehouse[itemId] ?? {})
          .filter(([, q]) => q !== 0)
          .map(([id, q]) => `${warehouseName(data.warehouses, id)} ${formatAmount(q)}`)
          .join(" · ")
      : "";

  function submitNewItem(input: CreateStoreItemInput) {
    const result = createStoreItem(loadStoreItems(), input);
    saveStoreItems(result.items);
    setShowAddItem(false);
    onSaved();
    // a new item: straight to its purchase (stock in - of this warehouse - with its KITs)
    onTrade(result.item.id, "purchase");
  }

  function submitEditItem(itemId: string, input: CreateStoreItemInput) {
    saveStoreItems(updateStoreItem(loadStoreItems(), itemId, input));
    setEditingItemId(null);
    onSaved();
  }

  return (
    <section className="section">
      {itemList.length > 0 && (
        <div className="store-summary-row">
          <div className="store-summary-tile">
            <span className="store-summary-label"><span className="store-summary-icon" aria-hidden="true">📦</span>عدد المواد</span>
            <strong className="store-summary-value">{itemList.length}</strong>
          </div>
          <div className="store-summary-tile">
            <span className="store-summary-label"><span className="store-summary-icon" aria-hidden="true">💰</span>بكلفتها</span>
            {inventoryValueCurrencies.length === 0 ? (
              <strong className="store-summary-value">—</strong>
            ) : (
              <div className="store-summary-value-stack">
                {inventoryValueCurrencies.map((c) => (
                  <strong key={c} dir="ltr">
                    {formatAmount(inventoryValue[c])} {currencyLabel(c)}
                  </strong>
                ))}
              </div>
            )}
          </div>
          {lowStockCount > 0 && (
            <div className="store-summary-tile store-summary-tile-warning">
              <span className="store-summary-label"><span className="store-summary-icon" aria-hidden="true">⚠️</span>قارب النفاد</span>
              <strong className="store-summary-value">{lowStockCount}</strong>
            </div>
          )}
        </div>
      )}

      <div className="store-items-header">
        <h2 className="section-title">🗃️ {warehouseId ? "مواد هذا المخزن" : "كل المواد"}</h2>
        <button
          type="button"
          className="btn-icon"
          onClick={() => {
            setEditingItemId(null);
            setShowAddItem((v) => !v);
          }}
        >
          {showAddItem ? "إلغاء" : "+ إضافة مادة"}
        </button>
      </div>

      {showAddItem && (
        <ItemForm onSubmit={submitNewItem} onCancel={() => setShowAddItem(false)} />
      )}

      {itemList.length === 0 && !showAddItem && (
        <p className="empty-state">{warehouseId && Object.keys(items).length > 0 ? "هذا المخزن فارغ - اشترِ له من «البيع والشراء»، أو انقل إليه بـ«🔁 نقل»." : "لا توجد مواد بعد - أضف أول مادة لبدء تتبع المخزون."}</p>
      )}

      <ul className="store-item-list">
        {itemList.map((item) => {
          const stock = stockByItem[item.id] ?? 0;
          const isEditing = editingItemId === item.id;
          const sale = posPrice(item, prices, "sale", false, warehouseId);
          const lowStock = isLowStock(item, stock);
          return (
            <li key={item.id}>
              <div className={`store-item-card${isEditing ? " store-item-card-active" : ""}`}>
                <button
                  type="button"
                  className="store-item-row"
                  onClick={() => {
                    setEditingItemId(isEditing ? null : item.id);
                  }}
                  aria-expanded={isEditing}
                >
                  {item.imageDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.imageDataUrl} alt="" className="store-item-image" />
                  ) : (
                    <span className="store-item-icon" aria-hidden="true">📦</span>
                  )}
                  <span className="store-item-main">
                    <span className="store-item-name">
                      {item.name}
                      {item.code && (
                        <span className="store-item-code" dir="ltr">
                          {item.code}
                        </span>
                      )}
                    </span>
                    {where(item.id) && <span className="store-item-price">{where(item.id)}</span>}
                    <span className="store-item-price">{sale.price > 0 ? <>البيع: <Money amount={sale.price} code={sale.currency} /></> : "بلا سعر بيع"}</span>
                  </span>
                  <span className="store-item-end">
                    <span className={`store-item-stock${stock <= 0 ? " store-item-stock-empty" : ""}`} dir="ltr">
                      {formatAmount(stock)} {item.unit}
                    </span>
                    {lowStock && <span className="store-item-low-badge">⚠️ قارب على النفاد</span>}
                    {(worth[item.id] ?? []).map((v, i) => (
                      <span key={i} className="store-item-value">
                        <Money amount={Math.round(v.value * 100) / 100} code={v.currency} />
                      </span>
                    ))}
                  </span>
                </button>
                <div className="store-item-quick-actions">
                  <button
                    type="button"
                    className="store-quick-btn store-quick-buy"
                    onClick={() => onTrade(item.id, "purchase")}
                  >
                    📥 شراء
                  </button>
                  <button
                    type="button"
                    className="store-quick-btn store-quick-sell"
                    onClick={() => onTrade(item.id, "sale")}
                    disabled={stock <= 0}
                  >
                    🧾 بيع
                  </button>
                  <button
                    type="button"
                    className="store-quick-btn store-quick-edit"
                    onClick={() => {
                        setEditingItemId(isEditing ? null : item.id);
                    }}
                  >
                    {isEditing ? "✕ إلغاء" : "✏️ تعديل"}
                  </button>
                </div>
                {isEditing && (
                  <div className="store-item-panel">
                    <ItemForm
                      initial={item}
                      onSubmit={(input) => submitEditItem(item.id, input)}
                      onCancel={() => setEditingItemId(null)}
                    />
                    <StoreItemPanel
                      key={item.id}
                      item={item}
                      stock={stock}
                      kits={isStarlinkItem(item) ? deviceStock(data.invoices, data.transfers).filter((d) => d.itemId === item.id && (!warehouseId || d.warehouseId === warehouseId)).map((d) => unitText(d.unit)) : []}
                      transactions={transactions}
                      clientStore={clientStore}
                      representatives={representatives}
                      onSaved={onSaved}
                      onRepPrice={(repId, value) => onRepPrice(item.id, repId, value)}
                    />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface ItemFormProps {
  initial?: StoreItem;
  onSubmit: (input: CreateStoreItemInput) => void;
  onCancel: () => void;
}

/** The add/edit form for one item's own record - name, code, photo, default buy/sell prices, and
 * a low-stock threshold. Shared between "+ إضافة مادة" and an item's own "تعديل" action, since both
 * edit the exact same fields. */
function ItemForm({ initial, onSubmit, onCancel }: ItemFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [unit, setUnit] = useState(initial?.unit ?? "");
  const [code, setCode] = useState(initial?.code ?? "");
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(initial?.imageDataUrl);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [purchasePrice, setPurchasePrice] = useState(
    initial?.defaultPurchasePrice !== undefined ? String(initial.defaultPurchasePrice) : "",
  );
  const [purchaseCurrency, setPurchaseCurrency] = useState<LedgerCurrency>(
    (initial?.defaultPurchaseCurrencyCode as LedgerCurrency | undefined) ?? "MRU",
  );
  const [salePrice, setSalePrice] = useState(
    initial?.defaultSalePrice !== undefined ? String(initial.defaultSalePrice) : "",
  );
  const [saleCurrency, setSaleCurrency] = useState<LedgerCurrency>(
    (initial?.defaultSaleCurrencyCode as LedgerCurrency | undefined) ?? "MRU",
  );
  const [wholesalePrice, setWholesalePrice] = useState(
    initial?.defaultWholesalePrice !== undefined ? String(initial.defaultWholesalePrice) : "",
  );
  const [threshold, setThreshold] = useState(
    initial?.lowStockThreshold !== undefined ? String(initial.lowStockThreshold) : "",
  );
  // 🛰️ «هذا جهاز Starlink»: unset follows the name (V4, Mini…) until he ticks it himself.
  const [deviceFlag, setDeviceFlag] = useState<boolean | undefined>(initial?.isStarlinkDevice);
  const isDevice = deviceFlag ?? isStarlinkItem({ name });

  async function handleImagePick(file: File | undefined) {
    if (!file) return;
    setImageError(null);
    setImageBusy(true);
    try {
      setImageDataUrl(await resizeImageToDataUrl(file));
    } catch {
      setImageError("تعذر معالجة الصورة - جرّب صورة أخرى");
    } finally {
      setImageBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    onSubmit({
      name,
      unit: unit || undefined,
      code: code || undefined,
      imageDataUrl,
      defaultPurchasePrice: purchasePrice ? Number(purchasePrice) : undefined,
      defaultPurchaseCurrencyCode: purchasePrice ? purchaseCurrency : undefined,
      defaultSalePrice: salePrice ? Number(salePrice) : undefined,
      defaultSaleCurrencyCode: salePrice ? saleCurrency : undefined,
      defaultWholesalePrice: wholesalePrice ? Number(wholesalePrice) : undefined,
      lowStockThreshold: threshold ? Number(threshold) : undefined,
      ...(deviceFlag !== undefined ? { isStarlinkDevice: deviceFlag } : {}),
    });
  }

  return (
    <form className="auth-form store-item-form" onSubmit={submit}>
      <div className="store-item-form-image-row">
        {imageDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageDataUrl} alt="" className="store-item-form-image-preview" />
        ) : (
          <span className="store-item-form-image-placeholder" aria-hidden="true">📦</span>
        )}
        <label className="btn-icon store-item-form-image-btn">
          {imageBusy ? "جارِ المعالجة…" : imageDataUrl ? "تغيير الصورة" : "إضافة صورة"}
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => handleImagePick(e.target.files?.[0])}
          />
        </label>
        {imageDataUrl && (
          <button type="button" className="text-action" onClick={() => setImageDataUrl(undefined)}>
            إزالة
          </button>
        )}
      </div>
      {imageError && <div className="account-card-alert">{imageError}</div>}

      <input
        className="search-input"
        placeholder="اسم المادة *"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoFocus
      />
      <div className="store-item-form-row">
        <input
          className="search-input"
          placeholder="الوحدة (افتراضيًا قطعة)"
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
        />
        <input
          className="search-input"
          placeholder="الكود (اختياري)"
          dir="ltr"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </div>

      <div className="store-item-form-row">
        <input
          className="search-input"
          type="text" inputMode="decimal"
          min="0"
          step="0.01"
          dir="ltr"
          placeholder="سعر الشراء الافتراضي"
          value={purchasePrice}
          onChange={(e) => setPurchasePrice(e.target.value)}
        />
        <select className="search-input" value={purchaseCurrency} onChange={(e) => setPurchaseCurrency(e.target.value as LedgerCurrency)}>
          {LEDGER_CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {LEDGER_CURRENCY_LABELS[c]}
            </option>
          ))}
        </select>
      </div>
      <div className="store-item-form-row">
        <input
          className="search-input"
          type="text" inputMode="decimal"
          min="0"
          step="0.01"
          dir="ltr"
          placeholder="سعر البيع الافتراضي (تجزئة)"
          value={salePrice}
          onChange={(e) => setSalePrice(e.target.value)}
        />
        <select className="search-input" value={saleCurrency} onChange={(e) => setSaleCurrency(e.target.value as LedgerCurrency)}>
          {LEDGER_CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {LEDGER_CURRENCY_LABELS[c]}
            </option>
          ))}
        </select>
      </div>

      <input
        className="search-input"
        type="text" inputMode="decimal"
        min="0"
        step="0.01"
        dir="ltr"
        placeholder="سعر الجملة (اختياري، بنفس عملة البيع أعلاه)"
        value={wholesalePrice}
        onChange={(e) => setWholesalePrice(e.target.value)}
      />

      <input
        className="search-input"
        type="text" inputMode="decimal"
        min="0"
        step="1"
        dir="ltr"
        placeholder="تنبيه عند اقتراب النفاد (الكمية)"
        value={threshold}
        onChange={(e) => setThreshold(e.target.value)}
      />

      <label className="sale-check">
        <input type="checkbox" checked={isDevice} onChange={(e) => setDeviceFlag(e.target.checked)} />
        <span>🛰️ هذا جهاز Starlink - عند البيع: رقم KIT لكل قطعة، ويُضاف كل جهاز إلى الأجهزة «غير مفعّل»</span>
      </label>

      <div className="settings-actions">
        <button className="btn-icon" type="submit" disabled={!name.trim() || imageBusy}>
          حفظ المادة
        </button>
        <button type="button" className="text-action" onClick={onCancel}>
          إلغاء
        </button>
      </div>
    </form>
  );
}

interface PanelProps {
  item: StoreItem;
  stock: number;
  transactions: StoreTransactionList;
  clientStore: ClientStore;
  representatives: Representative[];
  /** 📦 Its devices still here. */
  kits: string[];
  onSaved: () => void;
  /** 🤝 Sets / removes (null) a rep's fixed price for this item. */
  onRepPrice: (repId: string, value: { price: number; currencyCode: string } | null) => void;
}

/** One item's own buy/sell form plus its transaction history - shown inline under the item row
 * once expanded, never as a separate navigation (a real inventory's whole point is seeing the
 * item, its current stock, and what to do next all in one place). */
function StoreItemPanel({ item, stock, kits, transactions, clientStore, representatives, onSaved, onRepPrice }: PanelProps) {
  const repPrices = Object.entries(item.repPrices ?? {}).filter(([id]) => representatives.some((r) => r.id === id));
  const itemTransactions = listTransactionsForItem(transactions, item.id);

  function deleteTransaction(transactionId: string) {
    if (!window.confirm("هل تريد حذف هذه الحركة؟ لا يمكن التراجع عن هذا الإجراء.")) return;
    const message = deleteLooseMovement(transactionId);
    if (message) window.alert(message);
    else onSaved();
  }

  return (
    <div className="store-item-panel">
      {repPrices.length > 0 && (
        <div className="store-rep-price" data-tour="store-rep-price">
          <p className="store-panel-kind">🤝 أسعار المندوبين - تُكتب وتُعدَّل في السلة (🚚 على المادة)</p>
          <ul className="store-rep-price-list">
            {repPrices.map(([id, p]) => (
              <li key={id}>
                <span>{representatives.find((r) => r.id === id)?.name}</span>
                <bdi dir="ltr">
                  {formatAmount(p.price)} {LEDGER_CURRENCY_LABELS[p.currencyCode as LedgerCurrency] ?? p.currencyCode}
                </bdi>
                <button type="button" className="ledger-entry-delete" aria-label="حذف سعر المندوب" onClick={() => onRepPrice(id, null)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {kits.length > 0 && (
        <div className="store-stock-kits">
          <p className="store-panel-kind">📦 الأجهزة هنا ({kits.length})</p>
          <div className="sale-kit-picks">
            {kits.map((kit) => (
              <span key={kit} className="store-stock-kit">
                <bdi dir="ltr">{kit}</bdi>
              </span>
            ))}
          </div>
        </div>
      )}

      <p className="settings-hint" dir="ltr">
        المخزون الحالي: {formatAmount(stock)} {item.unit}
      </p>

      <ul className="ledger-entry-list">
        {itemTransactions.length === 0 && <li className="ledger-entry-empty">لا توجد حركات بعد لهذه المادة</li>}
        {itemTransactions.map((t) => {
          const client = getClient(clientStore, t.clientId);
          return (
            <li key={t.id} className="ledger-entry-row">
              <div className="ledger-entry-row-top">
                <span className={`badge ${t.kind === "buy" ? "badge-yellow" : "badge-green"}`}>
                  {t.kind === "buy" ? "شراء" : "بيع"}
                </span>
                <span className="ledger-entry-amount" dir="ltr">
                  {formatAmount(t.quantity)} {item.unit} × {formatAmount(t.unitPrice)} {currencyLabel(t.currencyCode)}
                </span>
                <span className="ledger-entry-date" dir="ltr">
                  {t.date}
                </span>
                {/* a movement of an invoice goes only with its invoice */}
                {!t.invoiceId && (
                  <button
                    className="ledger-entry-delete"
                    type="button"
                    onClick={() => deleteTransaction(t.id)}
                    aria-label="حذف الحركة"
                    title="حذف الحركة"
                  >
                    ×
                  </button>
                )}
              </div>
              {(t.note || client) && (
                <div className="ledger-entry-row-bottom">
                  {client && <span className="ledger-entry-method">الزبون: {client.name}</span>}
                  {t.note && <span className="ledger-entry-note">{t.note}</span>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
