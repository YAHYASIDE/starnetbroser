"use client";

import { useEffect, useMemo, useState } from "react";
import { DateInput } from "@/components/DateInput";
import { formatAmount } from "@/lib/formatAmount";
import { LEDGER_CURRENCY_LABELS, type LedgerCurrency } from "@/lib/ledgerStore";
import { buildRepPeriodStatement, keepCurrency, repRowSplit } from "@/lib/repAccount";
import { compareStatements, parseTheirStatement, theirSpan, type CompareLine, type OurRow, type PdfTextItem, type TheirRow } from "@/lib/repStatementCompare";
import type { RepStatementDay, RepStatementRow } from "@/lib/repStore";
import { compareReportText, isDiff, keyLines, lastEqualDay, lastSentAt, loadChoices, loadSentLog, pruneChoices, saveChoices, setChoice, summarize, type ChoiceKind } from "@/lib/repCompareResolve";
import { shareText } from "@/lib/shareText";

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
/** What the line buttons can really do - supplied by the reps page, which owns the stores. Each opens the ordinary
 * dialog or asks first; nothing here changes a record by itself (his Dec 24 2026 rule). */
export interface CompareActions {
  /** «➕ أضفه عندي»: his line → the operation form, pre-filled. */
  onAdd: (draft: { date: string; amount: number; currency: string; email?: string }) => void;
  /** «🗑️ احذفه» (to «🗑️ المحذوفات», restorable) - only for a record that can be deleted from here. */
  canDelete: (row: RepStatementRow) => boolean;
  onDelete: (row: RepStatementRow) => void;
  /** «✏️ عدّل مبلغي إلى مبلغه» - opens the edit form with his amount. */
  canEditAmount: (row: RepStatementRow, amount: number) => boolean;
  onEditAmount: (row: RepStatementRow, amount: number) => void;
}

export function RepStatementCompareSheet({
  repId,
  repName,
  allDays,
  describe,
  email,
  onOpen,
  actions,
}: {
  repId: string;
  repName: string;
  allDays: RepStatementDay[];
  describe: (row: RepStatementRow) => string;
  email: (row: RepStatementRow) => string | undefined;
  onOpen?: (row: RepStatementRow) => void;
  actions?: CompareActions;
}) {
  const [theirs, setTheirs] = useState<TheirRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [onlyDiff, setOnlyDiff] = useState(false);
  // ✓ / تجاهل: kept per rep (business data, backed up) - it stays recorded that he decided it
  const [choices, setChoices] = useState(() => loadChoices(repId));
  const [note, setNote] = useState<string | null>(null);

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

  const keyed = useMemo(() => (result ? keyLines(result.lines) : []), [result]);
  // a decision whose line is gone (the record was added / deleted / edited) falls away
  useEffect(() => {
    if (!result) return;
    const pruned = pruneChoices(choices, keyed);
    if (Object.keys(pruned).length !== Object.keys(choices).length) {
      setChoices(pruned);
      saveChoices(repId, pruned);
    }
  }, [result, keyed, choices, repId]);
  const summary = useMemo(() => (result ? summarize(result, choices, keyed) : null), [result, choices, keyed]);
  const equal = useMemo(() => (result ? lastEqualDay(result) : null), [result]);
  const sentAt = useMemo(() => {
    if (typeof window === "undefined") return null;
    let auto: { at: string; ok: boolean } | undefined;
    try {
      auto = (JSON.parse(window.localStorage.getItem("starnet.repAutoStatementStatus") ?? "{}") as Record<string, { at: string; ok: boolean }>)[repId];
    } catch {
      auto = undefined;
    }
    return lastSentAt(loadSentLog(), repId, auto);
  }, [repId]);
  /** Our balance at the end of a day («عليه» positive): what the period before the next day carries in. */
  const balanceOn = (date: string) => {
    const next = new Date(`${date}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    return -(buildRepPeriodStatement(allDays, { from: next.toISOString().slice(0, 10) }, keepCurrency).debt.opening[code] ?? 0);
  };
  const decide = (key: string, kind: ChoiceKind | null) => {
    const next = setChoice(choices, key, kind);
    setChoices(next);
    saveChoices(repId, next);
  };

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

  const lines = keyed.filter(({ line }) => (onlyDiff ? isDiff(line) : true));
  const diffCount = keyed.filter(({ line }) => isDiff(line)).length;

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
          {summary && equal && (
            <div className={`rep-compare-status${summary.status === "open" ? "" : " is-ok"}`} data-tour="rep-compare-status">
              <p className="rep-compare-status-main">
                {summary.status === "match" ? (
                  "✅ الحسابان متطابقان"
                ) : summary.status === "decided" ? (
                  <>✅ لا فروق مفتوحة - بقي فرق {n(summary.closingGap)} بقرارك ({summary.ignored + summary.kept} سطرًا)</>
                ) : (
                  <>⚠️ بقي {summary.open} {summary.open === 1 ? "فرق مفتوح" : "فروق مفتوحة"} من {summary.total}{summary.ignored + summary.kept > 0 ? <> · قررتَ في {summary.ignored + summary.kept}</> : null} · {gap(summary.closingGap)}</>
                )}
              </p>
              {Math.abs(summary.openingGap) >= 0.5 && <p className="settings-hint">فرق البداية ({gap(summary.openingGap)}) ليس سطرًا - راجع ما قبل {result.from}.</p>}
              <p>
                🟰 آخر مرة كنا متساوين:{" "}
                {equal.date ? (
                  <>
                    <bdi dir="ltr">{equal.date}</bdi> · الرصيد {owes(equal.balance)}
                    {equal.after.length > 0 ? <> · بعدها {equal.after.length} {equal.after.length === 1 ? "فرق" : "فروق"} بمجموع <bdi dir="ltr">{equal.afterSum > 0 ? "+" : "−"}{formatAmount(Math.round(Math.abs(equal.afterSum) * 100) / 100)}</bdi></> : " - ولم يتغيّر شيء بعدها"}
                  </>
                ) : (
                  "لم نتساوَ في هذه الفترة"
                )}
              </p>
              <p>
                📤 آخر كشف أرسلته له:{" "}
                {sentAt ? (
                  <>
                    <bdi dir="ltr">{sentAt.slice(0, 10)}</bdi> · الرصيد يومها {owes(balanceOn(sentAt.slice(0, 10)))} <small>(من سجلاتي الآن)</small>
                  </>
                ) : (
                  "لا أعرف - لم يُسجَّل إرسال بعد"
                )}
              </p>
              <button
                type="button"
                className="text-action"
                onClick={() =>
                  void shareText(compareReportText({ repName, currencyLabel: LEDGER_CURRENCY_LABELS[code as LedgerCurrency] ?? code, result, choices, sentAt }), `مقارنة كشف ${repName}`).then((r) =>
                    setNote(r === "failed" ? "تعذّر النسخ" : r === "copied" ? "✓ نُسخ التقرير" : null),
                  )
                }
              >
                📋 نسخ تقرير المقارنة
              </button>
              {note && <small className="settings-hint">{note}</small>}
            </div>
          )}
          <label className="rep-compare-only">
            <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} /> الفروق فقط ({diffCount})
          </label>
          {lines.length === 0 ? (
            <p className="party-empty">{onlyDiff ? "لا فروق في هذه الفترة." : "لا سطور في هذه الفترة."}</p>
          ) : (
            <ul className="rep-compare-list">
              {lines.map(({ line: l, key }) => {
                const pay = l.kind === "pay" || l.kind === "payShift";
                const bad = Math.abs(l.diff) >= 0.5;
                const row = l.ours ? byId.get(l.ours.id) : undefined;
                const choice = choices[key];
                const pending = bad && !choice;
                return (
                  <li key={key} className={`rep-compare-line${bad ? " is-diff" : ""}${choice ? " is-decided" : ""}`}>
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
                    {choice && (
                      <p className="rep-compare-decided">
                        {choice.kind === "ignore" ? "🙈 تجاهلتَه" : "✓ أبقيتَه صحيحًا عندك"} · <bdi dir="ltr">{choice.at.slice(0, 10)}</bdi>{" "}
                        <button type="button" className="text-action" onClick={() => decide(key, null)}>↩️ ألغِ القرار</button>
                      </p>
                    )}
                    {pending && (
                      <div className="rep-compare-actions">
                        {l.kind === "theirs" && l.theirs && actions && (
                          <button type="button" className="btn-secondary" onClick={() => actions.onAdd({ date: l.theirs!.date, amount: l.theirs!.debit, currency: code, email: l.theirs!.details.match(/[\w.+-]+@[\w.-]+/)?.[0] })}>
                            ➕ أضفه عندي
                          </button>
                        )}
                        {l.kind === "ours" && row && actions?.canDelete(row) && (
                          <button type="button" className="btn-secondary rep-compare-danger" onClick={() => actions.onDelete(row)}>
                            🗑️ احذفه
                          </button>
                        )}
                        {l.kind === "amount" && l.theirs && row && actions?.canEditAmount(row, l.theirs.debit) && (
                          <button type="button" className="btn-secondary" onClick={() => actions.onEditAmount(row, l.theirs!.debit)}>
                            ✏️ عدّل مبلغي إلى مبلغه
                          </button>
                        )}
                        <button type="button" className="btn-secondary" onClick={() => decide(key, "keep")}>
                          {l.kind === "ours" ? "✓ صحيح عندي، اتركه" : l.kind === "theirs" ? "✓ لا يخصني، اتركه" : "✓ مبلغي هو الصحيح"}
                        </button>
                        <button type="button" className="btn-secondary" onClick={() => decide(key, "ignore")}>
                          🙈 تجاهل
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="settings-hint">الفرق = حسابنا − حسابه («+» يعني عندنا عليه أكثر). لا يتغيّر شيء إلا بضغطك على زر في سطر - وكل تغيير سجل عادي تراجعه وتحذفه.</p>
        </>
      )}
    </div>
  );
}
