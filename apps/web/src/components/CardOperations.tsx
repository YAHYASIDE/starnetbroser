"use client";

import { FormEvent, ReactNode, useMemo, useState } from "react";
import { CARD_OP_FILTERS, cardOpKind, cardOpsByMonth, loadOpsHidden, saveOpsHidden, type CardOpFilter, type CardOpsMonth } from "@/lib/cardOps";
import { formatAmount } from "@/lib/formatAmount";
import { monthLabel } from "@/lib/monthClosing";
import { debtMatchesQuery, type CardStatementRow } from "@/lib/starlinkDebt";

const PAGE = 20;

const usd = (value: number) => `${value < 0 ? "-" : ""}${formatAmount(Math.abs(value))} $`;

/** 🔽 A folded group: one line, opened on a tap; its rows are drawn 20 at a time. */
export function FoldGroup<T>({ title, sub, items, startOpen = false, row, listClass = "" }: { title: string; sub?: ReactNode; items: T[]; startOpen?: boolean; row: (item: T) => ReactNode; listClass?: string }) {
  const [open, setOpen] = useState(startOpen);
  const [shown, setShown] = useState(PAGE);
  return (
    <div className="card-fold">
      <button type="button" className="card-fold-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="card-fold-title">
          <strong>{title}</strong>
          <small>{items.length}</small>
          <i aria-hidden="true">{open ? "▴" : "▾"}</i>
        </span>
        {sub && <span className="card-fold-sub">{sub}</span>}
      </button>
      {open && (
        <>
          <ul className={`sl-list ${listClass}`}>{items.slice(0, shown).map(row)}</ul>
          {items.length > shown && (
            <button type="button" className="text-action card-fold-more" onClick={() => setShown(shown + PAGE)}>
              عرض المزيد (بقي {items.length - shown})
            </button>
          )}
        </>
      )}
    </div>
  );
}

function MonthTotals({ month }: { month: CardOpsMonth }) {
  const t = month.totals;
  return (
    <>
      {t.payment > 0 && (
        <span>
          تسديد <bdi dir="ltr">{usd(t.payment)}</bdi>
        </span>
      )}
      {t.topup > 0 && (
        <span className="sl-in">
          شحن <bdi dir="ltr">{usd(t.topup)}</bdi>
        </span>
      )}
      {t.withdraw > 0 && (
        <span className="sl-out">
          سحب <bdi dir="ltr">{usd(t.withdraw)}</bdi>
        </span>
      )}
      {Math.abs(t.fix) > 0.004 && (
        <span>
          تصحيح <bdi dir="ltr">{usd(t.fix)}</bdi>
        </span>
      )}
    </>
  );
}

/** 🧾 The KAST card's operations: hidden or shown by one button, a line a month, searched and filtered. */
export function CardOperations({ rows, textsOf, row }: { rows: CardStatementRow[]; textsOf: (row: CardStatementRow) => (string | undefined)[]; row: (item: CardStatementRow) => ReactNode }) {
  const [hidden, setHidden] = useState(loadOpsHidden);
  const [filter, setFilter] = useState<CardOpFilter>("all");
  const [query, setQuery] = useState("");
  const months = useMemo(
    () => cardOpsByMonth(rows.filter((r) => (filter === "all" || cardOpKind(r) === filter) && debtMatchesQuery(query, textsOf(r), Math.abs(r.amountUsd)))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, filter, query],
  );
  const kinds = useMemo(() => new Set(rows.map(cardOpKind)), [rows]);
  const searching = query.trim() !== "";
  return (
    <div data-tour="card-ops">
      <div className="sl-head card-ops-head">
        <h3 className="sl-title">🧾 العمليات ({rows.length})</h3>
        <button
          type="button"
          className="btn-icon"
          aria-pressed={hidden}
          onClick={() => {
            saveOpsHidden(!hidden);
            setHidden(!hidden);
          }}
        >
          {hidden ? "👁 إظهار العمليات" : "🙈 إخفاء العمليات"}
        </button>
      </div>
      {!hidden && rows.length === 0 && <p className="empty-state">لا توجد عمليات بعد. سجّل «شحن» عندما تضع في البطاقة مالًا.</p>}
      {!hidden && rows.length > 0 && (
        <>
          <input className="search-input" type="search" placeholder="🔍 ابحث: الجهاز، الزبون أو المبلغ" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="card-ops-filters">
            {CARD_OP_FILTERS.filter((f) => f.id === "all" || kinds.has(f.id)).map((f) => (
              <button key={f.id} type="button" aria-pressed={filter === f.id} className={filter === f.id ? "is-on" : ""} onClick={() => setFilter(f.id)}>
                {f.label}
              </button>
            ))}
          </div>
          {months.length === 0 && <p className="empty-state">لا توجد نتيجة.</p>}
          {months.map((m) => (
            <FoldGroup key={`${m.month}-${searching}`} title={monthLabel(m.month)} sub={<MonthTotals month={m} />} items={m.rows} startOpen={searching} row={row} />
          ))}
        </>
      )}
    </div>
  );
}

/** ✏️ «صحّح الرصيد»: what the KAST app shows now. */
export function CardCorrectForm({ balanceUsd, onSave, onCancel }: { balanceUsd: number; onSave: (actualUsd: number) => string | null; onCancel: () => void }) {
  const [actual, setActual] = useState("");
  const [error, setError] = useState<string | null>(null);
  const value = Number(actual);
  const typed = actual.trim() !== "" && Number.isFinite(value);
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(typed ? onSave(value) : "اكتب الرصيد كما يظهر في تطبيق KAST");
  }
  return (
    <form className="party-balance-form" onSubmit={submit}>
      <p className="settings-hint">
        افتح تطبيق KAST واكتب رصيدك كما يظهر فيه. الرصيد في التطبيق الآن <bdi dir="ltr">{usd(balanceUsd)}</bdi>.
      </p>
      <label className="rep-form-field">
        <span>الرصيد الحقيقي في KAST (دولار)</span>
        <input className="search-input" type="text" lang="en" dir="ltr" inputMode="decimal" placeholder="0" value={actual} onChange={(e) => setActual(e.target.value)} />
      </label>
      {typed && (
        <p className="settings-hint">
          يُسجَّل تصحيح بـ <bdi dir="ltr">{usd(value - balanceUsd)}</bdi>. ليس مصروفًا ولا دخلًا، ولا يتغير الكاش ولا جهاز ولا زبون، ويمكن حذفه من «العمليات».
        </p>
      )}
      {error && <div className="account-card-alert ledger-form-error">{error}</div>}
      <div className="settings-actions">
        <button className="dialog-primary" type="submit" disabled={!typed}>
          حفظ التصحيح
        </button>
        <button type="button" className="text-action" onClick={onCancel}>
          إلغاء
        </button>
      </div>
    </form>
  );
}
