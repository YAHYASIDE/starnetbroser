"use client";

import { useMemo, useState } from "react";
import type { ClientStore } from "@/lib/clientStore";
import { listCashEntries } from "@/lib/cashStore";
import { formatAmount } from "@/lib/formatAmount";
import type { PosData } from "@/lib/posCart";
import type { GoodsBook } from "@/lib/repGoods";
import type { CostBook } from "@/lib/storeCost";
import { deleteWarehouseExpense, saveWarehouseExpense, todayKey } from "@/lib/storeSave";
import type { WarehouseStock } from "@/lib/storeStore";
import type { SupplierStore } from "@/lib/supplierStore";
import { STORE_PERIODS, warehouseDebts, warehouseHoldings, warehouseResult, warehouseView, type InvoiceDues, type StorePeriod } from "@/lib/warehouseReports";
import type { Warehouse } from "@/lib/warehouseStore";
import { PartySheet } from "../AccountsSection";
import { DateInput } from "../DateInput";
import { Amounts, CurrencySelect, currencyLabel, fallbackCurrency, Field, Money, NumberField } from "./shared";
import { TransferLog } from "./Transfers";
import { warehouseTies } from "./StoreHome";

interface Props {
  warehouse: Warehouse;
  data: PosData;
  stock: WarehouseStock;
  costs: CostBook;
  dues: InvoiceDues;
  goods: GoodsBook;
  onRep: (repId: string) => void;
  clientStore: ClientStore;
  supplierStore: SupplierStore;
  onSaved: () => void;
}

/** 📊 The account of ONE warehouse: what it earned in a period, what it holds now, its cash, its debts and its transfers.
 * Every figure is read from its own records (lib/warehouseReports.ts) - no other warehouse is in it. */
export function WarehouseAccount({ warehouse, data, stock, costs, dues, goods, clientStore, supplierStore, onRep, onSaved }: Props) {
  const [period, setPeriod] = useState<StorePeriod>("month");
  const [spending, setSpending] = useState(false);
  const [allCash, setAllCash] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = warehouse.id;
  const today = todayKey();
  const result = useMemo(() => warehouseResult(data, id, period, today, costs), [data, id, period, today, costs]);
  const holds = useMemo(() => warehouseHoldings(data, id, stock, dues, costs, goods), [data, id, stock, dues, costs, goods]);
  const cash = useMemo(() => listCashEntries(warehouseView(data, id).cash), [data, id]);
  const debts = useMemo(
    () => ({ sale: [...warehouseDebts(data, id, "sale", dues)].map(([k, m]) => ({ id: k, name: clientStore[k]?.name ?? "زبون محذوف", m })), purchase: [...warehouseDebts(data, id, "purchase", dues)].map(([k, m]) => ({ id: k, name: supplierStore[k]?.name ?? "مورد محذوف", m })) }),
    [data, id, dues, clientStore, supplierStore],
  );
  const invoiceOf = useMemo(() => new Map(data.invoices.map((i) => [i.id, i])), [data.invoices]);
  const rep = warehouse.repId ? data.reps[warehouse.repId] : undefined;
  const unpriced = rep ? goods.held(id).unpriced : 0;
  const currencies = Object.entries(result.byCurrency);

  return (
    <section className="section">
      <p className="pos-note">{warehouseTies(warehouse, data)}</p>
      <PeriodChips value={period} onChange={setPeriod} />
      {currencies.length === 0 && <p className="empty-state">لا حركة في هذه المدة.</p>}
      {currencies.map(([code, f]) => (
        <dl key={code} className="sale-summary wh-result" data-tour="warehouse-result">
          {currencies.length > 1 && <h3>{currencyLabel(code)}</h3>}
          {(
            [
              ["المبيعات", f.sales],
              ["كلفة ما بيع", -f.cost],
              ["عمولة المندوب", -f.commission],
              ["مصاريف المخزن", -f.expenses],
            ] as const
          ).map(([label, n]) =>
            n !== 0 || label === "المبيعات" ? (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <Money amount={n || 0} code={code} />
                </dd>
              </div>
            ) : null,
          )}
          <div className={`sale-summary-total ${f.profit < 0 ? "is-due" : "pos-profit"}`}>
            <dt>{f.profit < 0 ? "خسارة المخزن" : "ربح المخزن"}</dt>
            <dd>
              <Money amount={Math.abs(f.profit)} code={code} />
            </dd>
          </div>
          <div>
            <dt>المشتريات في المدة</dt>
            <dd>
              <Money amount={f.purchases} code={code} />
            </dd>
          </div>
        </dl>
      ))}
      {result.unknownCost > 0 && <p className="account-card-alert">⚠️ {result.unknownCost} مادة بيعت وكلفتها غير معروفة - الربح أكبر من الحقيقي بقدرها.</p>}

      <h2 className="section-title">الآن في هذا المخزن</h2>
      <div className="wh-now">
        <div>
          <span>📦 البضاعة بكلفتها</span>
          <Amounts values={holds.goods} />
          <small>
            <bdi dir="ltr">{formatAmount(holds.pieces)}</bdi> قطعة
          </small>
        </div>
        <div>
          <span>💵 كاش المخزن</span>
          <Amounts values={holds.cash} signed />
          <small>ما قبضه ناقص ما دفعه</small>
        </div>
        <div>
          <span>👤 لنا على الزبائن</span>
          <Amounts values={holds.owedToUs} />
        </div>
        <div>
          <span>🏭 علينا للموردين</span>
          <Amounts values={holds.weOwe} />
        </div>
      </div>
      {rep && (
        <div className="pos-rep">
          <header>
            <strong>🤝 على {rep.name}</strong>
          </header>
          <dl className="wh-rep-owes" data-tour="warehouse-rep-owes">
            <div>
              <dt>ثمن البضاعة التي عنده (بسعر الشراء)</dt>
              <dd>
                <Amounts values={holds.goods} />
              </dd>
            </div>
            <div>
              <dt>ما قبضه من مبيعات هذا المخزن</dt>
              <dd>
                <Amounts values={holds.withRep} />
              </dd>
            </div>
          </dl>
          {unpriced > 0 && <p className="account-card-alert">⚠️ <bdi dir="ltr">{formatAmount(unpriced)}</bdi> قطعة بلا سعر شراء - لا تُحسب عليه.</p>}
          <p className="pos-note">ما سلّمه لك وعمولته وما بقي عليه في كل مخازنه: في حسابه في المتجر.</p>
          <button type="button" className="dialog-secondary" data-tour="warehouse-rep-account" onClick={() => onRep(rep.id)}>
            🏬 حساب {rep.name} في المتجر
          </button>
        </div>
      )}

      <div className="store-items-header">
        <h2 className="section-title">💵 حركة كاش المخزن</h2>
        <button type="button" className="btn-icon" data-tour="warehouse-expense" onClick={() => setSpending(true)}>
          ➖ مصروف
        </button>
      </div>
      {error && (
        <p className="account-card-alert ledger-form-error" role="alert">
          {error}
        </p>
      )}
      {cash.length === 0 && <p className="empty-state">لا حركة بعد.</p>}
      <ul className="pos-transfers">
        {cash.slice(0, allCash ? undefined : 8).map((e) => {
          const invoice = e.invoiceId ? invoiceOf.get(e.invoiceId) : undefined;
          const party = invoice && (invoice.clientId ? clientStore[invoice.clientId] : invoice.supplierId ? supplierStore[invoice.supplierId] : undefined);
          return (
            <li key={e.id}>
              <div>
                <strong>{e.category ?? (e.kind === "in" ? "دخول" : "خروج")}</strong>
                <small>
                  <bdi dir="ltr">{e.date}</bdi>
                  {party ? ` · ${party.name}` : ""}
                  {e.note ? ` · ${e.note}` : ""}
                </small>
              </div>
              <span className={e.kind === "in" ? "is-clear" : "is-due"}>
                <Money amount={e.kind === "in" ? e.amount : -e.amount} code={e.currencyCode} />
              </span>
              {!e.invoiceId && (
                <button
                  type="button"
                  className="pos-x"
                  aria-label="حذف المصروف"
                  onClick={() => {
                    if (!window.confirm("حذف هذا المصروف؟")) return;
                    const message = deleteWarehouseExpense(e.id);
                    setError(message);
                    if (!message) onSaved();
                  }}
                >
                  ×
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {cash.length > 8 && !allCash && (
        <button type="button" className="dialog-secondary" onClick={() => setAllCash(true)}>
          الكل ({cash.length})
        </button>
      )}

      {(
        [
          ["👤 ديون زبائن هذا المخزن", debts.sale],
          ["🏭 ديون موردي هذا المخزن", debts.purchase],
        ] as const
      ).map(([title, list]) =>
        list.length === 0 ? null : (
          <details key={title} className="pos-debts" open={list.length <= 8}>
            <summary>
              {title} <b>{list.length}</b>
            </summary>
            <ul>
              {list.map((r) => (
                <li key={r.id}>
                  <strong>{r.name}</strong>
                  <span className="is-due">
                    <Amounts values={r.m} />
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ),
      )}

      <h2 className="section-title">🔁 ما دخل وخرج بالنقل</h2>
      <TransferLog data={data} warehouseId={id} onSaved={onSaved} />

      {spending && (
        <PartySheet title={`➖ مصروف ${warehouse.name}`} onClose={() => setSpending(false)}>
          <ExpenseForm
            warehouseId={id}
            onDone={() => {
              setSpending(false);
              onSaved();
            }}
          />
        </PartySheet>
      )}
    </section>
  );
}

export function PeriodChips({ value, onChange }: { value: StorePeriod; onChange: (p: StorePeriod) => void }) {
  return (
    <div className="pos-chips">
      {STORE_PERIODS.map(([key, label]) => (
        <button key={key} type="button" aria-pressed={value === key} className={value === key ? "active" : ""} onClick={() => onChange(key)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function ExpenseForm({ warehouseId, onDone }: { warehouseId: string; onDone: () => void }) {
  const [amount, setAmount] = useState<number | undefined>(undefined);
  const [currencyCode, setCurrency] = useState(fallbackCurrency());
  const [date, setDate] = useState(todayKey());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="pos-cart">
      <div className="sale-grid-2">
        <Field label="المبلغ">
          <NumberField value={amount} onChange={setAmount} />
        </Field>
        <Field label="العملة">
          <CurrencySelect value={currencyCode} onChange={setCurrency} />
        </Field>
        <Field label="التاريخ">
          <DateInput className="search-input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="لماذا؟">
          <input className="search-input" value={note} placeholder="إيجار، نقل…" onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      <p className="pos-note">يخرج من الكاش، ويُحسب على هذا المخزن وحده.</p>
      {error && (
        <p className="account-card-alert ledger-form-error" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className="dialog-primary pos-save"
        onClick={() => {
          const message = saveWarehouseExpense({ warehouseId, amount: amount ?? 0, currencyCode, date, note });
          if (message) setError(message);
          else onDone();
        }}
      >
        ✅ سجّل المصروف
      </button>
    </div>
  );
}
