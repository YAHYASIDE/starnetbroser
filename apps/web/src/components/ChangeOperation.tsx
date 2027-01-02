"use client";

import Link from "next/link";
import type { PlaceLedgerRow } from "@/lib/placeLedger";

/** ✏️ «غيّر» on an operation of a statement: a card top-up opens to be changed, any of them can be deleted - its money goes back where it was. */
export function ChangeOperation({ row, amount, place, onDelete }: { row: PlaceLedgerRow; amount: string; place: string; onDelete: () => void }) {
  const out = row.direction === "out";
  const other = row.ref.kind === "card-move" ? "بطاقة KAST" : row.ref.kind === "transfer" ? "الحساب الآخر" : row.ref.kind === "exchange" ? "العملة المشتراة" : null;
  return (
    <div className="party-balance-form change-operation">
      <p>
        <strong>{row.label}</strong>
        <br />
        <bdi dir="ltr">{row.date}</bdi> · {out ? "خرج من" : "دخل"} {place}: <bdi>{amount}</bdi>
      </p>
      {row.ref.kind === "card-move" && (
        <Link className="dialog-primary" href={`/starlink?topup=${encodeURIComponent(row.ref.id)}`}>
          ✏️ غيّر المبلغ أو من أين خرج
        </Link>
      )}
      <button
        type="button"
        className="dialog-danger"
        onClick={() => {
          if (window.confirm(`حذف «${row.label}»؟\n${out ? "يرجع إلى" : "يخرج من"} ${place}: ${amount}${other ? `\nويتعدّل رصيد ${other} أيضًا.` : ""}`)) onDelete();
        }}
      >
        🗑️ احذفها: لم تحدث
      </button>
      <p className="settings-hint">
        الحذف {out ? "يُرجع المال إلى" : "يُخرج المال من"} {place}
        {other ? ` ويتعدّل رصيد ${other} معه` : ""}.
      </p>
    </div>
  );
}
