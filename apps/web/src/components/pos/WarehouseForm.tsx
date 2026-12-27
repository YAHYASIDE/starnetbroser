"use client";

import { useState } from "react";
import { formatAmount } from "@/lib/formatAmount";
import type { PosData } from "@/lib/posCart";
import { listRepresentatives } from "@/lib/repStore";
import { closeWarehouse, loadWarehouses, saveWarehouse, saveWarehouses, type CommissionMode, type Warehouse } from "@/lib/warehouseStore";
import { CurrencySelect, Field, NumberField } from "./shared";

/** 🏬 One warehouse: its name, its rep, their commission and the account its money goes to. */
export function WarehouseForm({ warehouse, data, onDone }: { warehouse?: Warehouse; data: PosData; onDone: () => void }) {
  const [name, setName] = useState(warehouse?.name ?? "");
  const [repId, setRepId] = useState(warehouse?.repId && data.reps[warehouse.repId] ? warehouse.repId : "");
  const [mode, setMode] = useState<CommissionMode>(warehouse?.commissionMode ?? "auto");
  const [value, setValue] = useState<number | undefined>(warehouse?.commissionValue);
  const [currency, setCurrency] = useState(warehouse?.commissionCurrency ?? "MRU");
  const [money, setMoney] = useState<"rep" | "owner">(warehouse?.money ?? "rep");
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
          <Field label="💰 حسابه المالي: أين تذهب نقود مبيعاته؟">
            <select className="search-input" value={money} onChange={(e) => setMoney(e.target.value as "rep" | "owner")}>
              <option value="rep">حساب {data.reps[repId]?.name} - عنده حتى يسلّمها</option>
              <option value="owner">الكاش - تستلمها أنت مع كل بيعة</option>
            </select>
          </Field>
          <p className="pos-note">🏬 كل بضاعة في هذا المخزن تُحسب عليه بسعر الشراء من لحظة دخولها، وتنزل عنه حين تخرج أو تُباع.</p>
          <p className="pos-note">عمولته تُسجَّل «له» في حسابه الموجود في «المندوبون». وتغيير الحساب أو النسبة لا يغيّر أي بيعة سابقة.</p>
        </>
      )}
      {!repId && <p className="pos-note">💰 حسابه المالي: كاش هذا المخزن - جزء من الكاش، ويظهر وحده في صفحة المخزن.</p>}
      {error && (
        <p className="account-card-alert ledger-form-error" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className="dialog-primary pos-save"
        onClick={() => done(saveWarehouse(loadWarehouses(), { name, repId: repId || undefined, commissionMode: mode, commissionValue: value, commissionCurrency: currency, money }, data.reps, warehouse?.id))}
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
