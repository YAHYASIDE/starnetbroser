"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { formatAmount } from "@/lib/formatAmount";
import { LEDGER_CURRENCIES, LEDGER_CURRENCY_LABELS, type LedgerCurrency } from "@/lib/ledgerStore";
import { loadAccountsBook } from "@/lib/moneyAccounts";
import { confirmClosedMonthChange } from "@/lib/monthClosing";
import { balanceParts, nonZero } from "@/lib/repStatementDoc";
import { deleteRepStoreMoney, restoreRepStoreMoney, saveRepStoreMoney, STORE_KINDS, storeRowText, type RepStoreAccount } from "@/lib/repStoreAccount";
import type { Representative, RepSettlement, RepSettlementKind } from "@/lib/repStore";
import { todayKey } from "@/lib/storeSave";
import type { StoreItemRegistry } from "@/lib/storeStore";
import { PartySheet } from "./AccountsSection";
import { DateInput } from "./DateInput";

const STEP = 15;
const label = (code: string) => LEDGER_CURRENCY_LABELS[code as LedgerCurrency] ?? code;

function Signed({ values, sign = 1 }: { values: Record<string, number>; sign?: 1 | -1 }) {
  const parts = nonZero(values);
  if (parts.length === 0) return <>0</>;
  return (
    <>
      {parts.map(([code, v]) => (
        <span key={code} className={v * sign > 0 ? "rep-now-for" : "rep-now-on"}>
          <bdi dir="ltr">{`${v * sign > 0 ? "+" : "-"}${formatAmount(Math.abs(v))}`}</bdi> <small>{label(code)}</small>
        </span>
      ))}
    </>
  );
}

/** «عليه 975,000 أوقية» in its colour. */
export function StoreBalance({ values }: { values: Record<string, number> }) {
  return (
    <span className="rep-store-balance">
      {balanceParts(values).map((p, i) => (
        <span key={i} className={p.tone === "due" ? "rep-now-for" : p.tone === "clear" ? "rep-now-on" : "rep-now-zero"}>
          {p.tone === "zero" ? "متوازن ✓" : p.text}
        </span>
      ))}
    </span>
  );
}

/** 🏬 A rep's account in the store (lib/repStoreAccount.ts): what is on him and why, what he hands over, and every operation.
 * The same sheet from the store and from his page. */
export function RepStoreSheet({ rep, account, items, onChanged, onClose }: { rep: Representative; account: RepStoreAccount; items: StoreItemRegistry; onChanged: () => void; onClose: () => void }) {
  const [form, setForm] = useState<{ kind: RepSettlementKind; edit?: RepSettlement } | null>(null);
  const [shown, setShown] = useState(STEP);
  const formAt = useRef<HTMLDivElement>(null);
  const { goods } = account;
  const parts: [string, Record<string, number>, 1 | -1][] = [
    [`📦 بضاعة عنده بسعر الشراء (${formatAmount(goods.pieces)} قطعة)`, goods.value, -1],
    ["💵 قبضه من المبيعات", account.collected, -1],
    ["🤝 عمولته", account.commission, 1],
    ["✅ سلّمه لك", account.handed, 1],
    ["💸 دفعت له", account.paid, -1],
    ["✍️ له / عليه كتبتهما", account.byHand, 1],
  ];

  return (
    <PartySheet title={`🏬 حساب المتجر - ${rep.name}`} onClose={onClose}>
      <div className="rep-store" data-tour="rep-store-sheet">
        <p className="rep-store-total">
          <span>الرصيد الآن</span>
          <StoreBalance values={account.balance} />
        </p>
        <dl className="rep-store-parts">
          {parts.map(([text, values, sign], i) =>
            i === 0 || nonZero(values).length > 0 ? (
              <div key={text}>
                <dt>{text}</dt>
                <dd>
                  <Signed values={values} sign={sign} />
                </dd>
              </div>
            ) : null,
          )}
        </dl>
        {goods.unpriced > 0 && (
          <p className="account-card-alert">
            ⚠️ <bdi dir="ltr">{formatAmount(goods.unpriced)}</bdi> قطعة بلا سعر شراء - لا تُحسب عليه.
          </p>
        )}
        <div className="rep-store-actions" ref={formAt}>
          {STORE_KINDS.map((k) => (
            <button key={k.kind} type="button" className={form?.kind === k.kind && !form.edit ? "dialog-primary" : "dialog-secondary"} aria-pressed={form?.kind === k.kind && !form.edit} onClick={() => setForm(form?.kind === k.kind && !form.edit ? null : { kind: k.kind })}>
              {k.text}
            </button>
          ))}
        </div>
        {form && (
          <StoreMoneyForm
            key={form.edit?.id ?? form.kind}
            rep={rep}
            kind={form.kind}
            edit={form.edit}
            toHand={account.toHand}
            onCancel={() => setForm(null)}
            onSaved={() => {
              setForm(null);
              onChanged();
            }}
          />
        )}
        <h3>العمليات</h3>
        {account.lines.length === 0 ? (
          <p className="party-empty">لا عمليات بعد.</p>
        ) : (
          <ul className="rep-last">
            {account.lines.slice(0, shown).map((line) => {
              const row = line.row;
              const deleted = row.type === "deleted" && row.deleted.store === "settlement" ? row.deleted : undefined;
              const text = storeRowText(row, (invoice) => invoice.lines.map((l) => items[l.itemId]?.name).filter(Boolean).join("، "));
              const body = (
                <>
                  <span className="rep-last-what">
                    <strong>{text}</strong>
                    <small>
                      <bdi dir="ltr">{row.date}</bdi> · بعدها {balanceParts(line.after).map((p) => (p.tone === "zero" ? "0" : p.text)).join(" · ")}
                      {row.type === "settlement" ? " · ✎" : deleted ? " · ↩️ استرجاع" : ""}
                    </small>
                  </span>
                  <span className="rep-last-move">
                    {row.type === "deleted" ? (
                      <s>
                        <bdi dir="ltr">{formatAmount(row.amount)}</bdi> {label(row.currency)}
                      </s>
                    ) : (
                      <Signed values={line.delta} />
                    )}
                  </span>
                </>
              );
              const open =
                row.type === "settlement"
                  ? () => {
                      setForm({ kind: row.settlement.kind, edit: row.settlement });
                      formAt.current?.scrollIntoView({ block: "center" });
                    }
                  : deleted
                    ? () => {
                        if (!window.confirm("استرجاع هذه العملية كما كانت؟")) return;
                        restoreRepStoreMoney(rep, deleted.id, deleted.record);
                        onChanged();
                      }
                    : undefined;
              return (
                <li key={line.key}>
                  {open ? (
                    <button type="button" onClick={open}>
                      {body}
                    </button>
                  ) : (
                    <div>{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {account.lines.length > shown && (
          <button type="button" className="text-action" onClick={() => setShown((n) => n + STEP * 2)}>
            عرض المزيد ({account.lines.length - shown})
          </button>
        )}
        <p className="settings-hint">البضاعة والمبيعات تأتي من المتجر وحدها: ألغِ العملية هناك فيزول سطرها. هذا الحساب عندك فقط، والمندوب لا يراه.</p>
      </div>
    </PartySheet>
  );
}

function StoreMoneyForm({ rep, kind, edit, toHand, onCancel, onSaved }: { rep: Representative; kind: RepSettlementKind; edit?: RepSettlement; toHand: Record<string, number>; onCancel: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState(edit ? String(edit.amount) : "");
  const [currency, setCurrency] = useState<string>(edit?.currencyCode ?? Object.keys(toHand)[0] ?? "MRU");
  const [place, setPlace] = useState(edit?.accountId ?? "cash");
  const [date, setDate] = useState(edit?.date ?? todayKey());
  const [note, setNote] = useState(edit?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const places = useMemo(() => loadAccountsBook().accounts.filter((a) => a.currencyCode === currency), [currency]);
  const moves = kind === "cashHandover" || kind === "commissionPayout";
  const all = kind === "cashHandover" && !edit ? toHand[currency] : undefined;

  function save(store = true) {
    const value = Number(amount.replace(/[\s,]/g, ""));
    if (!(value > 0)) return setError("اكتب المبلغ");
    if (!confirmClosedMonthChange([edit?.date, date])) return setError("لم تُحفظ العملية (الشهر مُقفل)");
    const failed = saveRepStoreMoney(rep, { kind, amount: value, currencyCode: currency, date, note, store, ...(place !== "cash" && places.some((a) => a.id === place) ? { accountId: place } : {}) }, edit?.id);
    if (failed) return setError(failed);
    onSaved();
  }

  return (
    <form
      className="party-balance-form"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="settings-hint">{edit ? `تعديل: ${STORE_KINDS.find((k) => k.kind === kind)?.text ?? ""}` : STORE_KINDS.find((k) => k.kind === kind)?.hint}</p>
      <div className="party-balance-row">
        <input className="search-input" inputMode="decimal" dir="ltr" placeholder="المبلغ" aria-label="المبلغ" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <select className="search-input" aria-label="العملة" value={currency} onChange={(e) => setCurrency(e.target.value)}>
          {!LEDGER_CURRENCIES.includes(currency as LedgerCurrency) && <option value={currency}>{currency}</option>}
          {LEDGER_CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {LEDGER_CURRENCY_LABELS[c]}
            </option>
          ))}
        </select>
      </div>
      {all !== undefined && (
        <button type="button" className="text-action" onClick={() => setAmount(String(all))}>
          نقود المتجر عنده كلها: <bdi dir="ltr">{formatAmount(all)}</bdi> {label(currency)}
        </button>
      )}
      {moves && (
        <label className="form-field party-source-field">
          <span>{kind === "cashHandover" ? "أين دخلت؟" : "من أين دفعت؟"}</span>
          <select className="search-input" value={place} onChange={(e) => setPlace(e.target.value)}>
            <option value="cash">💵 الكاش</option>
            {places.map((a) => (
              <option key={a.id} value={a.id}>
                {a.icon ? `${a.icon} ` : ""}
                {a.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <DateInput className="search-input" value={date} onChange={(e) => setDate(e.target.value)} />
      <input className="search-input" placeholder="ملاحظة (اختياري)" value={note} onChange={(e) => setNote(e.target.value)} />
      {error && (
        <div className="account-card-alert ledger-form-error" role="alert">
          {error}
        </div>
      )}
      <div className="settings-actions">
        <button type="submit" className="dialog-primary">
          حفظ
        </button>
        {edit && (
          <button
            type="button"
            className="dialog-danger"
            onClick={() => {
              if (!window.confirm("حذف هذه العملية؟ يُحذف قيدها في الكاش أيضًا.") || !confirmClosedMonthChange([edit.date])) return;
              deleteRepStoreMoney(edit);
              onSaved();
            }}
          >
            حذف
          </button>
        )}
        <button type="button" className="text-action" onClick={onCancel}>
          إلغاء
        </button>
      </div>
      {edit && (
        <button type="button" className="text-action" onClick={() => save(false)}>
          📡 انقلها إلى حساب الأجهزة
        </button>
      )}
    </form>
  );
}
