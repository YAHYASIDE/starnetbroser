"use client";

import { useState } from "react";
import type { FeesView } from "@/lib/bankBooks";
import { cashCurrencyLabel } from "@/lib/cashCurrencies";
import { formatAmount } from "@/lib/formatAmount";
import { PartySheet } from "./AccountsSection";

/** 🧾 «الرسوم» beside his accounts (his Dec 31 2026 «واحسب فيه كل الرسوم التي دفعتها، فقط لأعرف الرسوم»): a number to read, in no total. Logic: lib/bankBooks.ts. */
export function BankFees({ view, placeName }: { view: FeesView; placeName: (accountId: string | undefined) => string }) {
  const [open, setOpen] = useState(false);
  const amount = (v: number, currency: string) => (
    <>
      <bdi dir="ltr">{formatAmount(v)}</bdi> {cashCurrencyLabel(currency)}
    </>
  );
  return (
    <>
      <ul className="money-lines">
        <li>
          <button type="button" className="money-line-button" data-tour="bank-fees" onClick={() => setOpen(true)}>
            <span>
              🧾 الرسوم <small>(للعلم فقط)</small>
            </span>
            <span className="money-line-amount">{view.totals.length ? view.totals.map((t) => <span key={t.currency}>{amount(t.all, t.currency)}</span>) : "0"}</span>
            <span className="money-line-go" aria-hidden="true">
              ‹
            </span>
          </button>
        </li>
      </ul>
      {open && (
        <PartySheet title="🧾 الرسوم" onClose={() => setOpen(false)}>
          <p className="settings-hint">كل ما أخذته البنوك رسومًا على عملياتك. للعلم فقط: لا يدخل في مجموع مالك.</p>
          {view.totals.map((t) => (
            <p key={t.currency} className="bank-fees-total">
              <strong>{amount(t.all, t.currency)}</strong>
              <span>هذا الشهر: {amount(t.month, t.currency)}</span>
            </p>
          ))}
          {view.list.length === 0 ? (
            <p className="settings-hint">لا رسوم مسجّلة بعد. افتح كشف الحساب في البنك واضغط «كلاص» مطولًا، ثم «موافق» على سطر الرسوم.</p>
          ) : (
            <ul className="bank-fees-list">
              {view.list.map((e) => (
                <li key={e.id}>
                  <span>
                    {placeName(e.accountId)}
                    <small>
                      <bdi dir="ltr">{e.date}</bdi>
                      {e.note ? ` · ${e.note}` : ""}
                    </small>
                  </span>
                  <strong>{amount(e.amount, e.currencyCode)}</strong>
                </li>
              ))}
            </ul>
          )}
          <p className="settings-hint">لحذف واحدة: «المصروفات» ← رسوم البنك.</p>
        </PartySheet>
      )}
    </>
  );
}
