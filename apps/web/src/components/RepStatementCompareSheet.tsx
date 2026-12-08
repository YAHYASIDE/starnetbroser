"use client";

import { useMemo, useState } from "react";
import { DateInput } from "@/components/DateInput";
import { formatAmount } from "@/lib/formatAmount";
import { LEDGER_CURRENCY_LABELS, type LedgerCurrency } from "@/lib/ledgerStore";
import { buildRepPeriodStatement, keepCurrency, repRowSplit } from "@/lib/repAccount";
import { compareStatements, parseTheirStatement, theirSpan, type CompareLine, type OurRow, type PdfTextItem, type TheirRow } from "@/lib/repStatementCompare";
import type { RepStatementDay, RepStatementRow } from "@/lib/repStore";

/** pdf.js, loaded only when he picks a file. The file is read in the phone and kept nowhere (it holds customers'
 * passwords - his choice «للمقارنة فقط»). */
async function readPdfItems(file: File): Promise<PdfTextItem[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const items: PdfTextItem[] = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      for (const it of content.items) {
        if (!("str" in it) || !it.str.trim()) continue;
        const [, , , , x, y] = it.transform as number[];
        items.push({ page: p, x: x! + (it.width ?? 0) / 2, y: y!, str: it.str });
      }
    }
  } finally {
    void doc.destroy();
  }
  return items;
}

const n = (v: number) => <bdi dir="ltr">{formatAmount(Math.round(v * 100) / 100)}</bdi>;
/** «عليه» positive → «عليه X» / «له X». */
const owes = (v: number) => (Math.abs(v) < 0.5 ? "0" : v > 0 ? <>عليه {n(v)}</> : <>له {n(-v)}</>);
/** A gap «ours − his»: what our account puts on him more (or less) than his. */
const gap = (v: number) => (Math.abs(v) < 0.5 ? "✓ متطابق" : v > 0 ? <>حسابنا أعلى بـ {n(v)}</> : <>حسابنا أقل بـ {n(-v)}</>);

const KIND_LABEL: Record<CompareLine["kind"], string> = {
  same: "✓",
  amount: "≠ اختلف المبلغ",
  ours: "عندنا فقط",
  theirs: "عنده فقط",
  pay: "💵 دفعات اليوم",
  payShift: "💵 نفس الدفعة بيوم مختلف",
};

/**
 * 📥 «قارن بكشف المندوب» (his Dec 9 2026 ask): he loads the PDF the rep keeps himself, picks the period «من - إلى»,
 * and sees both accounts side by side - opening, closing, and every line (lib/repStatementCompare.ts).
 */
export function RepStatementCompareSheet({
  allDays,
  describe,
  email,
  onOpen,
}: {
  allDays: RepStatementDay[];
  describe: (row: RepStatementRow) => string;
  email: (row: RepStatementRow) => string | undefined;
  onOpen?: (row: RepStatementRow) => void;
}) {
  const [theirs, setTheirs] = useState<TheirRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [onlyDiff, setOnlyDiff] = useState(false);

  // the currencies on his «ما عليه», سيفا first
  const currencies = useMemo(() => {
    const seen = new Set<string>();
    for (const day of allDays) for (const row of day.rows) for (const c of Object.keys(repRowSplit(row, keepCurrency).debt)) seen.add(c);
    return [...seen].sort((a, b) => (a === "SIFA" ? -1 : b === "SIFA" ? 1 : a.localeCompare(b)));
  }, [allDays]);
  const [currency, setCurrency] = useState("");
  const code = currency || currencies[0] || "SIFA";

  const byId = useMemo(() => new Map(allDays.flatMap((d) => d.rows.map((r) => [r.id, r] as const))), [allDays]);
  const ours = useMemo<OurRow[]>(() => {
    const out: OurRow[] = [];
    for (const day of allDays) {
      for (const row of day.rows) {
        const v = repRowSplit(row, keepCurrency).debt[code];
        if (!v || Math.abs(v) < 0.005) continue;
        // debt: negative = «عليه» (a charge), positive = «له» (a payment)
        out.push({ id: row.id, date: row.date, text: describe(row), email: email(row), debit: v < 0 ? -v : 0, credit: v > 0 ? v : 0 });
      }
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }, [allDays, code, describe, email]);

  const result = useMemo(() => {
    if (!theirs || !from || !to) return null;
    const oursOpening = -(buildRepPeriodStatement(allDays, { from }, keepCurrency).debt.opening[code] ?? 0);
    return compareStatements({ theirs, ours, from, to, oursOpening });
  }, [theirs, ours, from, to, allDays, code]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const rows = parseTheirStatement(await readPdfItems(file));
      if (!rows.length) {
        setTheirs(null);
        setError("لم أجد سطورًا بتاريخ في هذا الملف. يجب أن يكون كشفًا فيه أعمدة: التاريخ، التفاصيل، عليه، له، الرصيد.");
        return;
      }
      const span = theirSpan(rows)!;
      setTheirs(rows);
      setFileName(file.name);
      setFrom(span.from);
      setTo(span.to);
    } catch {
      setTheirs(null);
      setError("تعذّر قراءة الملف. تأكد أنه PDF كشف حساب (ليس صورة).");
    } finally {
      setBusy(false);
    }
  }

  const lines = result ? (onlyDiff ? result.lines.filter((l) => l.kind !== "same" && Math.abs(l.diff) >= 0.5) : result.lines) : [];
  const diffCount = result ? result.lines.filter((l) => l.kind !== "same" && Math.abs(l.diff) >= 0.5).length : 0;

  return (
    <div className="rep-compare">
      <p className="settings-hint">حمّل ملف PDF الكشف الذي يرسله المندوب. يُقرأ في هاتفك للمقارنة فقط ولا يُحفظ.</p>
      <label className="rep-compare-file">
        <input type="file" accept="application/pdf,.pdf" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        <span>{busy ? "⏳ جارِ القراءة…" : theirs ? `📄 ${fileName} - ${theirs.length} سطر (اضغط لتغييره)` : "📥 اختر ملف PDF المندوب"}</span>
      </label>
      {error && <p className="account-card-alert ledger-form-error">{error}</p>}

      {theirs && (
        <>
          <div className="rep-period-range">
            <label>
              <span>من</span>
              <DateInput value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              <span>إلى</span>
              <DateInput value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
          {currencies.length > 1 && (
            <label className="rep-form-field">
              <span>العملة</span>
              <select className="search-input" value={code} onChange={(e) => setCurrency(e.target.value)}>
                {currencies.map((c) => (
                  <option key={c} value={c}>{LEDGER_CURRENCY_LABELS[c as LedgerCurrency] ?? c}</option>
                ))}
              </select>
            </label>
          )}
        </>
      )}

      {result && (
        <>
          <div className="rep-compare-summary">
            <div className="rep-compare-head"><span /><strong>حسابنا</strong><strong>حسابه</strong></div>
            <div className="rep-compare-row"><span>البداية <bdi dir="ltr" className="rep-compare-date">{result.from}</bdi></span><span>{owes(result.ours.opening)}</span><span>{owes(result.theirs.opening)}</span></div>
            <div className="rep-compare-row"><span>النهاية <bdi dir="ltr" className="rep-compare-date">{result.to}</bdi></span><span>{owes(result.ours.closing)}</span><span>{owes(result.theirs.closing)}</span></div>
            <p className={`rep-compare-gap${Math.abs(result.openingGap) < 0.5 ? " is-ok" : ""}`}>الفرق في البداية: {gap(result.openingGap)}</p>
            <p className={`rep-compare-gap${Math.abs(result.closingGap) < 0.5 ? " is-ok" : ""}`}>الفرق في النهاية: {gap(result.closingGap)}</p>
            {result.theirs.openingFromLump && <p className="settings-hint">سطره الأول رصيد كامل دفعة واحدة - اعتبرته رصيد بدايته.</p>}
          </div>
          <label className="rep-compare-only">
            <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} /> الفروق فقط ({diffCount})
          </label>
          {lines.length === 0 ? (
            <p className="party-empty">{onlyDiff ? "لا فروق في هذه الفترة." : "لا سطور في هذه الفترة."}</p>
          ) : (
            <ul className="rep-compare-list">
              {lines.map((l, i) => {
                const pay = l.kind === "pay" || l.kind === "payShift";
                const bad = Math.abs(l.diff) >= 0.5;
                const row = l.ours ? byId.get(l.ours.id) : undefined;
                return (
                  <li key={i} className={`rep-compare-line${bad ? " is-diff" : ""}`}>
                    <div className="rep-compare-meta">
                      <span><bdi dir="ltr">{l.date}</bdi></span>
                      <span className={`rep-compare-kind${bad ? " is-diff" : ""}`}>{pay && !bad ? "💵 ✓" : KIND_LABEL[l.kind]}</span>
                      {bad && <bdi dir="ltr" className="rep-compare-diff">{l.diff > 0 ? "+" : "−"}{formatAmount(Math.round(Math.abs(l.diff) * 100) / 100)}</bdi>}
                    </div>
                    <div className="rep-compare-sides">
                      <button type="button" className="rep-compare-side" disabled={!row || !onOpen} onClick={() => row && onOpen?.(row)}>
                        <small>عندنا</small>
                        {pay ? <strong>{l.oursPaid ? <>دفع {n(l.oursPaid)}</> : "—"}</strong> : l.ours ? <><strong>{n(l.ours.debit)}</strong><span>{l.ours.text}</span></> : <strong>—</strong>}
                      </button>
                      <div className="rep-compare-side">
                        <small>عنده</small>
                        {pay ? <strong>{l.theirsPaid ? <>دفع {n(l.theirsPaid)}</> : "—"}</strong> : l.theirs ? <><strong>{n(l.theirs.debit)}</strong><span>{l.theirs.details}</span></> : <strong>—</strong>}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="settings-hint">الفرق = حسابنا − حسابه («+» يعني عندنا عليه أكثر). المقارنة للقراءة فقط - لا يتغيّر شيء.</p>
        </>
      )}
    </div>
  );
}
