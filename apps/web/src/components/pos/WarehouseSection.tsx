"use client";

import { useMemo, useState } from "react";
import { formatAmount } from "@/lib/formatAmount";
import { listRepresentatives } from "@/lib/repStore";
import type { PosData } from "@/lib/posCart";
import { deviceStock, isStarlinkItem, unitIds, unitText } from "@/lib/saleDevices";
import { saveTransfer, todayKey, undoTransfer } from "@/lib/storeSave";
import { listStoreItems, MAIN_WAREHOUSE, stockIn, type TransferUnit, type WarehouseStock } from "@/lib/storeStore";
import { closedWithGoods, closeWarehouse, listWarehouses, loadWarehouses, reopenWarehouse, saveWarehouse, saveWarehouses, warehouseName, type CommissionMode, type Warehouse } from "@/lib/warehouseStore";
import { PartySheet } from "../AccountsSection";
import { AuthorMark } from "../AuthorMark";
import { DateInput } from "../DateInput";
import { CurrencySelect, Field, NumberField } from "./shared";

/** 🏬 The warehouses: what each holds, a rep's own one, and 🔁 moving goods between them. */
export function WarehouseSection({ data, stock, onSaved }: { data: PosData; stock: WarehouseStock; onSaved: () => void }) {
  const [form, setForm] = useState<Warehouse | "new" | null>(null);
  const [moving, setMoving] = useState<{ from: string; to?: string } | null>(null);
  const [history, setHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const warehouses = useMemo(() => listWarehouses(data.warehouses), [data.warehouses]);
  const transfers = useMemo(() => [...data.transfers].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [data.transfers]);
  // ⚠️ two phones sold the same goods while one was offline: nothing can refuse it, so it is said plainly
  const below = useMemo(
    () => Object.entries(stock).flatMap(([itemId, row]) => Object.entries(row).filter(([, q]) => q < 0).map(([w, q]) => `${data.items[itemId]?.name ?? "مادة"} في ${warehouseName(data.warehouses, w)}: ${q}`)),
    [stock, data.items, data.warehouses],
  );
  const pieces = (id: string) => Object.values(stock).reduce((n, row) => n + Math.max(0, row[id] ?? 0), 0);

  return (
    <section className="section" data-tour="store-warehouses">
      <div className="store-items-header">
        <h2 className="section-title">🏬 المخازن</h2>
        <button type="button" className="btn-icon" onClick={() => setForm("new")}>
          + مخزن
        </button>
      </div>
      {below.length > 0 && (
        <p className="account-card-alert">⚠️ مخزون أقل من صفر (بيع من هاتفين في وقت واحد؟): {below.join("، ")}. سجّل الشراء الناقص أو ألغِ البيع المكرر.</p>
      )}
      <ul className="pos-warehouses">
        {warehouses.map((w) => (
          <li key={w.id}>
            <div>
              <strong>{w.name}</strong>
              <small>
                {formatAmount(pieces(w.id))} قطعة{w.repId ? ` · 🤝 ${data.reps[w.repId]?.name ?? "مندوب محذوف"}` : ""}
              </small>
            </div>
            {warehouses.length > 1 && (
              <button type="button" className="text-action" onClick={() => setMoving({ from: w.id })}>
                🔁 انقل منه
              </button>
            )}
            {w.id !== MAIN_WAREHOUSE && (
              <button type="button" className="text-action" onClick={() => setForm(w)}>
                ✎
              </button>
            )}
          </li>
        ))}
        {closedWithGoods(data.warehouses, stock).map((w) => (
          <li key={w.id}>
            <div>
              <strong>{w.name}</strong>
              <small>🔒 مغلق وعادت إليه بضاعة: {formatAmount(pieces(w.id))} قطعة</small>
            </div>
            <button
              type="button"
              className="text-action"
              onClick={() => {
                saveWarehouses(reopenWarehouse(loadWarehouses(), w.id));
                onSaved();
              }}
            >
              افتحه
            </button>
          </li>
        ))}
      </ul>
      {transfers.length > 0 && (
        <>
          <button type="button" className="pos-row-btn" aria-expanded={history} onClick={() => setHistory((v) => !v)}>
            <span>🔁 عمليات النقل</span>
            <strong>{transfers.length}</strong>
            <i aria-hidden="true">{history ? "▲" : "▼"}</i>
          </button>
          {history && (
            <ul className="pos-transfers">
              {transfers.slice(0, 60).map((t) => (
                <li key={t.id}>
                  <div>
                    <strong>
                      {warehouseName(data.warehouses, t.from)} ← {warehouseName(data.warehouses, t.to)}
                    </strong>
                    <small>
                      <bdi dir="ltr">{t.date}</bdi> · {t.lines.map((l) => `${data.items[l.itemId]?.name ?? "مادة"} × ${formatAmount(l.quantity)}`).join("، ")}
                      {t.note ? ` · ${t.note}` : ""}
                    </small>
                    <AuthorMark record={t} />
                  </div>
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => {
                      if (!window.confirm("إلغاء هذا النقل؟ ترجع البضاعة إلى مخزنها.")) return;
                      const message = undoTransfer(t.id);
                      setError(message);
                      if (!message) onSaved();
                    }}
                  >
                    ↩ إلغاء
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && (
        <p className="account-card-alert ledger-form-error" role="alert">
          {error}
        </p>
      )}

      {form && (
        <PartySheet title={form === "new" ? "🏬 مخزن جديد" : `✎ ${form.name}`} onClose={() => setForm(null)}>
          <WarehouseForm
            warehouse={form === "new" ? undefined : form}
            data={data}
            onDone={() => {
              setForm(null);
              onSaved();
            }}
          />
        </PartySheet>
      )}
      {moving && (
        <PartySheet title="🔁 نقل بين المخازن" onClose={() => setMoving(null)}>
          <TransferForm
            from={moving.from}
            data={data}
            stock={stock}
            onDone={() => {
              setMoving(null);
              onSaved();
            }}
          />
        </PartySheet>
      )}
    </section>
  );
}

function WarehouseForm({ warehouse, data, onDone }: { warehouse?: Warehouse; data: PosData; onDone: () => void }) {
  const [name, setName] = useState(warehouse?.name ?? "");
  const [repId, setRepId] = useState(warehouse?.repId && data.reps[warehouse.repId] ? warehouse.repId : "");
  const [mode, setMode] = useState<CommissionMode>(warehouse?.commissionMode ?? "auto");
  const [value, setValue] = useState<number | undefined>(warehouse?.commissionValue);
  const [currency, setCurrency] = useState(warehouse?.commissionCurrency ?? "MRU");
  const [error, setError] = useState<string | null>(null);
  const own = data.reps[repId]?.commissionPercent;

  function done(result: ReturnType<typeof saveWarehouse>) {
    if (!result.ok) return setError(result.message);
    try {
      saveWarehouses(result.book);
    } catch {
      return setError("تعذّر الحفظ - ذاكرة الهاتف ممتلئة");
    }
    onDone();
  }

  return (
    <div className="pos-cart">
      <Field label="اسم المخزن">
        <input className="search-input" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="لمندوب؟">
        <select
          className="search-input"
          value={repId}
          onChange={(e) => {
            setRepId(e.target.value);
            if (!name.trim() && data.reps[e.target.value]) setName(`مخزن ${data.reps[e.target.value]!.name}`);
          }}
        >
          <option value="">لا - مخزن لنا</option>
          {listRepresentatives(data.reps).map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </Field>
      {repId && (
        <>
          <Field label="عمولته من كل بيعة (تُغيَّر في أي بيعة)">
            <select className="search-input" value={mode} onChange={(e) => setMode(e.target.value as CommissionMode)}>
              <option value="auto">نسبته من الربح{own !== undefined ? ` (${formatAmount(own)}%)` : ""}</option>
              <option value="percent">نسبة أخرى من الربح</option>
              <option value="amount">مبلغ ثابت لكل بيعة</option>
            </select>
          </Field>
          {mode !== "auto" && (
            <div className="sale-grid-2">
              <Field label={mode === "percent" ? "النسبة %" : "المبلغ"}>
                <NumberField value={value} onChange={setValue} />
              </Field>
              {mode === "amount" && (
                <Field label="العملة">
                  <CurrencySelect value={currency} onChange={setCurrency} />
                </Field>
              )}
            </div>
          )}
          <p className="pos-note">البيع من هذا المخزن يُسجَّل في حساب المندوب الموجود: نقوده «عليه» حتى تسجّل «استلمت منه»، وعمولته «له».</p>
        </>
      )}
      {error && (
        <p className="account-card-alert ledger-form-error" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className="dialog-primary pos-save"
        onClick={() => done(saveWarehouse(loadWarehouses(), { name, repId: repId || undefined, commissionMode: mode, commissionValue: value, commissionCurrency: currency }, data.reps, warehouse?.id))}
      >
        حفظ المخزن
      </button>
      {warehouse && (
        <button type="button" className="text-action pos-clear" onClick={() => window.confirm(`إغلاق «${warehouse.name}»؟ فواتيره تبقى.`) && done(closeWarehouse(loadWarehouses(), warehouse.id, data.transactions, data.transfers))}>
          إغلاق المخزن
        </button>
      )}
    </div>
  );
}

function TransferForm({ from: initial, data, stock, onDone }: { from: string; data: PosData; stock: WarehouseStock; onDone: () => void }) {
  const warehouses = listWarehouses(data.warehouses);
  const [from, setFrom] = useState(initial);
  const [to, setTo] = useState(warehouses.find((w) => w.id !== initial)?.id ?? "");
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const [chosen, setChosen] = useState<string[]>([]);
  const [date, setDate] = useState(todayKey());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const items = listStoreItems(data.items).filter((i) => stockIn(stock, i.id, from) > 0);
  const devices = useMemo(() => deviceStock(data.invoices, data.transfers).filter((d) => d.warehouseId === from), [data.invoices, data.transfers, from]);
  const key = (u: TransferUnit) => unitIds(u).join("|");

  function save() {
    const lines = items
      .map((item) => {
        const units = isStarlinkItem(item) ? devices.filter((d) => d.itemId === item.id && chosen.includes(key(d.unit))).map((d) => ({ kit: d.unit.kit, serial: d.unit.serial })) : [];
        return { itemId: item.id, quantity: (amounts[item.id] ?? 0) + units.length, units };
      })
      .filter((l) => l.quantity > 0);
    const message = saveTransfer({ from, to, date, lines, note });
    if (message) setError(message);
    else onDone();
  }

  return (
    <div className="pos-cart">
      <div className="sale-grid-2">
        <Field label="من">
          <select
            className="search-input"
            value={from}
            onChange={(e) => {
              if (e.target.value === to) setTo(from);
              setFrom(e.target.value);
              setAmounts({});
              setChosen([]);
            }}
          >
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="إلى">
          <select className="search-input" value={to} onChange={(e) => setTo(e.target.value)}>
            {warehouses.filter((w) => w.id !== from).map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {items.length === 0 && <p className="empty-state">هذا المخزن فارغ.</p>}
      <ul className="pos-lines">
        {items.map((item) => {
          const mine = isStarlinkItem(item) ? devices.filter((d) => d.itemId === item.id) : [];
          const available = stockIn(stock, item.id, from);
          const unnamed = Math.max(0, available - mine.length);
          return (
            <li key={item.id} className="pos-line">
              <div className="pos-line-top">
                <strong>{item.name}</strong>
                <span>
                  المتاح <bdi dir="ltr">{formatAmount(available)}</bdi>
                </span>
              </div>
              {mine.map((d) => (
                <label key={key(d.unit)} className="sale-check">
                  <input type="checkbox" checked={chosen.includes(key(d.unit))} onChange={(e) => setChosen((all) => (e.target.checked ? [...all, key(d.unit)] : all.filter((x) => x !== key(d.unit))))} />
                  <span>
                    📡 <bdi dir="ltr">{unitText(d.unit)}</bdi>
                  </span>
                </label>
              ))}
              {unnamed > 0 && (
                <Field label={mine.length > 0 ? `بلا رقم (${formatAmount(unnamed)})` : "الكمية المنقولة"}>
                  <NumberField value={amounts[item.id]} onChange={(v) => setAmounts((a) => ({ ...a, [item.id]: v ?? 0 }))} />
                </Field>
              )}
            </li>
          );
        })}
      </ul>
      <div className="sale-grid-2">
        <Field label="التاريخ">
          <DateInput className="search-input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="ملاحظة">
          <input className="search-input" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      {error && (
        <p className="account-card-alert ledger-form-error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="dialog-primary pos-save" onClick={save}>
        ✅ انقل
      </button>
    </div>
  );
}

