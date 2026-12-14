"use client";

import { useMemo, useState } from "react";
import { baseText, buildRepEarningsAudit, earningsReportText, REASON_LABEL } from "@/lib/repShareRules";
import type { RepDeviceCommissionRow } from "@/lib/repStore";
import { shareText } from "@/lib/shareText";

const num = (n: number): string => (Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
const label = (c: string): string => (c === "SIFA" ? "سيفا" : c === "MRU" ? "أوقية" : c === "USD" ? "$" : c);

/**
 * 🔎 «فحص أرباح المندوبين» (his Dec 14 2026) - read only: every landed share whose shown figure differs from the two
 * rules' (lib/repShareRules.ts), with the reason and the base under each line. Nothing is corrected here.
 */
export function RepEarningsAuditSheet({
  repName,
  rows,
  accountName,
  onOpen,
}: {
  repName: string;
  rows: RepDeviceCommissionRow[];
  accountName: (accountId: string) => string;
  onOpen: (row: RepDeviceCommissionRow) => void;
}) {
  const audit = useMemo(() => buildRepEarningsAudit(rows), [rows]);
  const [note, setNote] = useState<string | null>(null);
  return (
    <div className="rep-earnings-audit">
      <p className="settings-hint">
        قراءة فقط - لا يتغير شيء. «الصحيح» = نسبته × (البيع − التكلفة) بعملة البيع وبسعر البيع المقفل؛ وفي المحروق التكلفة هي الفاتورة الأصلية التي أُسقطت. افتح سطرًا لتعدّله بيدك.
      </p>
      {audit.lines.length === 0 ? (
        <p className="rep-compare-summary">✓ لا فرق في حصص {repName}</p>
      ) : (
        <>
          <p className="rep-compare-summary">
            {audit.lines.length} سطر · مجموع الفروق: <bdi dir="ltr">{Object.entries(audit.totals).map(([c, v]) => `${num(v)} ${label(c)}`).join(" · ")}</bdi>
          </p>
          <ul className="rep-earnings-list">
            {audit.lines.map((l) => (
              <li key={l.row.entry.id} className="rep-earnings-row">
                <button type="button" className="rep-earnings-head" onClick={() => onOpen(l.row)}>
                  <strong>{accountName(l.accountId)}</strong>
                  <small>
                    عملية <bdi dir="ltr">{l.date}</bdi> · ظهر <bdi dir="ltr">{l.shareDate}</bdi>
                  </small>
                  <span className="rep-earnings-reasons">{l.reasons.map((r) => REASON_LABEL[r]).join(" + ")}</span>
                </button>
                <div className="rep-earnings-figures">
                  <span>المعروض <bdi dir="ltr">{num(l.shown)}</bdi></span>
                  <span>الصحيح <bdi dir="ltr">{num(l.correct)}</bdi></span>
                  <span>الفرق <bdi dir="ltr">{num(l.diff)}</bdi> {label(l.currency)}</span>
                </div>
                <small className="rep-earnings-base">{baseText(l.base)}</small>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="dialog-secondary"
            onClick={() => void shareText(earningsReportText(repName, audit, accountName), `فحص أرباح ${repName}`).then((r) => setNote(r === "failed" ? "تعذّر النسخ" : r === "copied" ? "✓ نُسخ التقرير" : null))}
          >
            📋 نسخ التقرير
          </button>
          {note && <p className="settings-hint">{note}</p>}
        </>
      )}
    </div>
  );
}
