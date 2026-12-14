"use client";

import { useMemo, useState } from "react";
import { browserLinkStorage, loadOrigins } from "@/lib/deviceLink";
import type { RepConvert } from "@/lib/repAccount";
import { baseText, buildRepEarningsAudit, earningsReportText, percentMismatches, repShareRates, REASON_LABEL, twinGroups } from "@/lib/repShareRules";
import { entryOrigin } from "@/lib/teamActivity";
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
  repPercent,
  rows,
  convert,
  profitBalance,
  statementShares,
  list,
  accountName,
  onOpen,
}: {
  repName: string;
  /** His percent now. */
  repPercent: number;
  rows: RepDeviceCommissionRow[];
  convert: RepConvert;
  /** «📈 ربحه الآن» exactly as his statement shows it, and the statement's total of device shares. */
  profitBalance: Record<string, number>;
  statementShares: Record<string, number>;
  list: (values: Record<string, number>) => string;
  accountName: (accountId: string) => string;
  onOpen: (row: RepDeviceCommissionRow) => void;
}) {
  const audit = useMemo(() => buildRepEarningsAudit(rows, 1, repPercent), [rows, repPercent]);
  const origins = useMemo(() => (typeof window === "undefined" ? {} : loadOrigins(browserLinkStorage())), []);
  const mismatches = useMemo(() => percentMismatches(rows, repPercent), [rows, repPercent]);
  const twins = useMemo(() => twinGroups(rows), [rows]);
  // what his statement counts: every landed share, in the display currencies, each at its own rates
  const shownAll = useMemo(() => {
    const out: Record<string, number> = {};
    for (const r of rows) {
      if (r.repShareUsd === undefined || Math.abs(r.repShareUsd) < 0.000001) continue;
      for (const [c, v] of Object.entries(convert(r.repShareUsd, "USD", repShareRates(r.entry)))) out[c] = (out[c] ?? 0) + v;
    }
    return out;
  }, [rows, convert]);
  const sameAsStatement = Object.keys({ ...shownAll, ...statementShares }).every((c) => Math.abs((shownAll[c] ?? 0) - (statementShares[c] ?? 0)) < 1);
  const otherItems = useMemo(() => {
    const out: Record<string, number> = {};
    for (const c of new Set([...Object.keys(profitBalance), ...Object.keys(statementShares)])) {
      const v = (profitBalance[c] ?? 0) - (statementShares[c] ?? 0);
      if (Math.abs(v) >= 0.5) out[c] = v;
    }
    return out;
  }, [profitBalance, statementShares]);
  const [note, setNote] = useState<string | null>(null);
  return (
    <div className="rep-earnings-audit">
      <p className="settings-hint">
        قراءة فقط - لا يتغير شيء. «الصحيح» = نسبته × (البيع − التكلفة) بعملة البيع وبسعر البيع المقفل؛ وفي المحروق التكلفة هي الفاتورة الأصلية التي أُسقطت. افتح سطرًا لتعدّله بيدك.
      </p>
      <div className="rep-earnings-head-box">
        <div>📈 ربحه الآن (كما في كشفه): <bdi dir="ltr">{list(profitBalance)}</bdi></div>
        <div>مجموع حصص الأجهزة في كشفه: <bdi dir="ltr">{list(statementShares)}</bdi></div>
        <div>مجموع «المعروض» في الفحص (كل الحصص): <bdi dir="ltr">{list(shownAll)}</bdi></div>
        <div>بنود أخرى في ربحه (دفعات / عمولات / تحويلات): <bdi dir="ltr">{list(otherItems)}</bdi></div>
        <div className={sameAsStatement ? "rep-earnings-ok" : "rep-earnings-bad"}>
          {sameAsStatement ? "✓ مجموع الفحص = حصص كشفه" : "⚠️ مجموع الفحص لا يساوي حصص كشفه - الفحص يضم حصصًا لا يعدّها الكشف (قبل تصفير؟) أو العكس"}
        </div>
      </div>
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
                {l.reasons.includes("percent") && <small className="rep-earnings-base">⚠️ النسبة المقفولة {l.base.percent}% ونسبته الآن {repPercent}%{l.correctAtCurrent !== undefined ? <> - الصحيح بنسبته الآن <bdi dir="ltr">{num(l.correctAtCurrent)}</bdi> {label(l.currency)}</> : null} - تُنسخ نسبة المندوب على العملية يوم تسجيلها (أو تُضبط يدويًا على شحنة)</small>}
                {l.twin && (
                  <small className="rep-earnings-base">
                    ♊ سُجّلت <bdi dir="ltr">{new Date(l.row.entry.createdAt).toLocaleTimeString("en-GB")}</bdi> وتكرّر الأصل <bdi dir="ltr">{new Date(l.twin.createdAt).toLocaleTimeString("en-GB")}</bdi> ({l.twin.gapSeconds} ثانية)
                  </small>
                )}
                {(() => {
                  const o = entryOrigin(origins, l.accountId, l.row.entry.id);
                  return o ? <small className="rep-earnings-base">👤 آخر تغيير من {o.by} {new Date(o.at).toLocaleString("en-GB")}</small> : null;
                })()}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="dialog-secondary"
            onClick={() => void shareText(earningsReportText(repName, audit, accountName, [`📈 ربحه الآن (كشفه): ${list(profitBalance)}`, `حصص الأجهزة في كشفه: ${list(statementShares)}`, `مجموع المعروض في الفحص: ${list(shownAll)}`, `بنود أخرى: ${list(otherItems)}`, sameAsStatement ? "✓ الفحص = الكشف" : "⚠️ الفحص لا يساوي الكشف"]), `فحص أرباح ${repName}`).then((r) => setNote(r === "failed" ? "تعذّر النسخ" : r === "copied" ? "✓ نُسخ التقرير" : null))}
          >
            📋 نسخ التقرير
          </button>
          {note && <p className="settings-hint">{note}</p>}
        </>
      )}
      {mismatches.length > 0 && (
        <details className="rep-earnings-extra">
          <summary>⚠️ حصص نسبتها المقفولة ليست {repPercent}% ({mismatches.length})</summary>
          <p className="settings-hint">«المعروض» محسوب بالنسبة المقفولة. «لو {repPercent}%» = نفس الحصة بنسبته الآن (للمقارنة فقط - لا يُغيَّر شيء).</p>
          <ul className="rep-earnings-list">
            {mismatches.map(({ row, atCurrent }) => (
              <li key={row.entry.id} className="rep-earnings-row">
                <button type="button" className="rep-earnings-head" onClick={() => onOpen(row)}>
                  <strong>{accountName(row.accountId)}</strong>
                  <small><bdi dir="ltr">{row.entry.date}</bdi></small>
                </button>
                <div className="rep-earnings-figures">
                  <span>مقفولة <bdi dir="ltr">{row.percent}%</bdi></span>
                  <span>الحصة <bdi dir="ltr">{num(row.repShareUsd ?? 0)}$</bdi></span>
                  {atCurrent !== undefined && <span>لو {repPercent}% <bdi dir="ltr">{num(atCurrent)} {label(row.entry.currency)}</bdi></span>}
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
      {twins.length > 0 && (
        <details className="rep-earnings-extra">
          <summary>♊ عمليات متطابقة ({twins.length}) - وقتا التسجيل</summary>
          <ul className="rep-earnings-list">
            {twins.map((g) => (
              <li key={g.rows[0]!.entry.id} className="rep-earnings-row">
                <strong>{accountName(g.accountId)}</strong>
                <small><bdi dir="ltr">{g.rows[0]!.entry.date} · {num(g.rows[0]!.entry.amount)} {label(g.rows[0]!.entry.currency)}</bdi></small>
                <small className="rep-earnings-base">
                  {g.rows.map((r) => new Date(r.entry.createdAt).toLocaleString("en-GB")).join(" ← ")} · {g.gapMs < 60_000 ? `مكرر حقيقي (${Math.round(g.gapMs / 1000)} ثانية)` : "فارق أكبر من دقيقة - ليس مكررًا بالقاعدة"}
                </small>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
