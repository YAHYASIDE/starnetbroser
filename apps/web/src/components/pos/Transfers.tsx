"use client";

import { useMemo, useState } from "react";
import { formatAmount } from "@/lib/formatAmount";
import type { PosData } from "@/lib/posCart";
import { deviceStock, isStarlinkItem, unitIds, unitText } from "@/lib/saleDevices";
import { saveTransfer, todayKey, undoTransfer } from "@/lib/storeSave";
import { listStoreItems, stockIn, type StoreTransferList, type TransferUnit, type WarehouseStock } from "@/lib/storeStore";
import { listWarehouses, warehouseName } from "@/lib/warehouseStore";
import { AuthorMark } from "../AuthorMark";
import { DateInput } from "../DateInput";
import { Field, NumberField } from "./shared";

const PAGE = 40;

/** 🔁 The record of what moved between the warehouses, newest first - each can be taken back while its goods are still
 * there. `warehouseId`: only those of one warehouse, said as in / out of it. */
export function TransferLog({ data, warehouseId, onSaved }: { data: PosData; warehouseId?: string; onSaved: () => void }) {
  const [limit, setLimit] = useState(PAGE);
  const [error, setError] = useState<string | null>(null);
  const transfers: StoreTransferList = useMemo(
    () => data.transfers.filter((t) => !warehouseId || t.from === warehouseId || t.to === warehouseId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.transfers, warehouseId],
  );
  if (transfers.length === 0) return <p className="empty-state">لا نقل بعد.</p>;
  return (
    <>
      {error && (
        <p className="account-card-alert ledger-form-error" role="alert">
          {error}
        </p>
      )}
      <ul className="pos-transfers">
        {transfers.slice(0, limit).map((t) => (
          <li key={t.id}>
            <div>
              <strong>
                {!warehouseId
                  ? `من ${warehouseName(data.warehouses, t.from)} إلى ${warehouseName(data.warehouses, t.to)}`
                  : t.to === warehouseId
                    ? `📥 دخل من ${warehouseName(data.warehouses, t.from)}`
                    : `📤 خرج إلى ${warehouseName(data.warehouses, t.to)}`}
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
      {transfers.length > limit && (
        <button type="button" className="dialog-secondary" onClick={() => setLimit((n) => n + PAGE)}>
          المزيد ({transfers.length - limit})
        </button>
      )}
    </>
  );
}

/** 🔁 New transfer: from one warehouse into another. `from` / `to` = the page it was opened from. */
export function TransferForm({ from: initial, to: into, data, stock, onDone }: { from: string; to?: string; data: PosData; stock: WarehouseStock; onDone: () => void }) {
  const warehouses = listWarehouses(data.warehouses);
  const [from, setFrom] = useState(initial);
  const [to, setTo] = useState(into ?? warehouses.find((w) => w.id !== initial)?.id ?? "");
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

  // 🏬 whose account the goods go to, and whose they leave (lib/repGoods.ts)
  const repOf = (id: string) => {
    const repId = data.warehouses[id]?.repId;
    return repId ? data.reps[repId]?.name : undefined;
  };
  const giver = repOf(from);
  const taker = repOf(to);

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
      {giver !== taker && (
        <p className="pos-note pos-on-rep">
          🤝 ثمن البضاعة بسعر الشراء {[taker && `يُكتب على ${taker}`, giver && `ينزل عن ${giver}`].filter(Boolean).join(" و")} فور النقل.
        </p>
      )}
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
        ✅ سجّل النقل
      </button>
    </div>
  );
}
