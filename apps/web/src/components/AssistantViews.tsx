"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { isRunningInAndroidApp, listVerificationCodes } from "@/lib/localBrowser";
import { isDesktopApp } from "@/lib/desktop";
import { buildCodeRows, type StoredCode } from "@/lib/verificationCodes";
import { loadAccounts } from "@/lib/telegramCommands";
import { buildTodayReport, type TodayReport } from "@/lib/todayReport";
import { loadLedgerStore } from "@/lib/ledgerStore";
import { loadCashEntries } from "@/lib/cashStore";
import { loadSessionCheckResults } from "@/lib/sessionCheck";
import { loadPromises } from "@/lib/paymentPromises";
import { loadMyReminders } from "@/lib/myReminders";
import { localDay } from "@/lib/eveningSummary";
import { loadRepresentativeStore } from "@/lib/repStore";
import { RepAttentionList } from "@/components/RepAttentionList";
import { answerIntent, type AnswerLine, type AssistantAnswer } from "@/lib/assistantAnswers";
import type { AssistantIntent } from "@/lib/assistantIntents";
import { loadClientStore } from "@/lib/clientStore";
import { cashInHandEntries, loadAccountsBook } from "@/lib/moneyAccounts";
import { clientDevicesWithHistory, loadClientMoves } from "@/lib/clientMoves";
import { computeClientCombinedTotals } from "@/lib/clientAccount";
import { loadInvoices } from "@/lib/invoiceStore";
import { loadPartyAdjustments } from "@/lib/partyBalanceStore";

/** How many codes «آخر كود» shows (his Dec 28 2026 choice); the full list is on the mailboxes page. */
const CODES_SHOWN = 5;

function useAccounts(): StarlinkAccountSummary[] | null {
  const [accounts, setAccounts] = useState<StarlinkAccountSummary[] | null>(null);
  useEffect(() => {
    let alive = true;
    void loadAccounts().then((list) => alive && setAccounts(list));
    return () => {
      alive = false;
    };
  }, []);
  return accounts;
}

/** 🔑 «آخر كود»: the newest codes the phone read from the mailboxes, each with «📋 نسخ». On the phone only. */
export function AssistantCodesView({ onBack }: { onBack: () => void }) {
  const router = useRouter();
  const accounts = useAccounts();
  const [codes, setCodes] = useState<StoredCode[] | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const inApp = isRunningInAndroidApp() || isDesktopApp();
  useEffect(() => {
    let alive = true;
    void listVerificationCodes().then((list) => alive && setCodes(list));
    return () => {
      alive = false;
    };
  }, []);
  const rows = useMemo(() => buildCodeRows(codes ?? [], accounts ?? [], "", Date.now()).slice(0, CODES_SHOWN), [codes, accounts]);

  async function copy(key: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(key);
      window.setTimeout(() => setCopied((k) => (k === key ? null : k)), 1500);
    } catch {
      window.prompt("انسخ الرمز:", code);
    }
  }

  return (
    <div className="assistant-view" role="region" aria-label="آخر الأكواد">
      <strong>🔑 آخر الأكواد</strong>
      {!inApp ? (
        <p className="sync-choice-hint">الأكواد تُقرأ في تطبيق الهاتف فقط.</p>
      ) : codes === null ? (
        <p className="sync-choice-hint">…</p>
      ) : rows.length === 0 ? (
        <p className="sync-choice-hint">لا أكواد محفوظة على هذا الهاتف.</p>
      ) : (
        <ul className="assistant-list">
          {rows.map((row) => (
            <li key={row.key} className="assistant-row">
              <span className="assistant-row-main">
                <bdi dir="ltr" className="assistant-code">
                  {row.code}
                </bdi>
                <span className="sync-choice-hint">
                  {row.deviceName || row.email} · {row.kindLabel} · {row.ago}
                  {row.fresh ? " · 🟢 جديد" : ""}
                </span>
              </span>
              <button type="button" className="card-more-item assistant-copy" onClick={() => void copy(row.key, row.code)}>
                {copied === row.key ? "✓ نُسخ" : "📋 نسخ"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="card-more-list">
        <button type="button" className="card-more-item" onClick={() => router.push("/mailboxes#codes")}>
          🔑 كل الأكواد
        </button>
        <button type="button" className="card-more-item" onClick={onBack}>
          ↩️ رجوع
        </button>
      </div>
    </div>
  );
}

/** A part of the report stays short (212 devices can all be late at once): the first lines, the rest one tap away. */
const REPORT_FIRST = 8;

function Section({ title, lines, empty }: { title: string; lines: string[]; empty: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, REPORT_FIRST);
  return (
    <div className="assistant-report-part">
      <strong>{title}</strong>
      {lines.length === 0 ? (
        <p className="sync-choice-hint">{empty}</p>
      ) : (
        <ul className="assistant-list">
          {shown.map((line, i) => (
            <li key={i}>
              <bdi>{line}</bdi>
            </li>
          ))}
        </ul>
      )}
      {lines.length > REPORT_FIRST && (
        <button type="button" className="btn-link" onClick={() => setAll((v) => !v)}>
          {all ? "أقل" : `عرض الكل (${lines.length})`}
        </button>
      )}
    </div>
  );
}

/** 📋 «تقرير اليوم»: today's figures, devices needing attention, promises and reminders, and the reps' «يحتاج انتباهك». */
export function AssistantReportView({ onBack }: { onBack: () => void }) {
  const router = useRouter();
  const accounts = useAccounts();
  const reps = useMemo(() => Object.values(loadRepresentativeStore()), []);
  const report: TodayReport | null = useMemo(() => {
    if (!accounts) return null;
    const now = Date.now();
    return buildTodayReport({
      day: localDay(new Date(now)),
      now,
      accounts,
      ledgerStore: loadLedgerStore(),
      cash: loadCashEntries(),
      sessions: loadSessionCheckResults(),
      promises: loadPromises(),
      reminders: loadMyReminders(),
    });
  }, [accounts]);

  return (
    <div className="assistant-view" role="region" aria-label="تقرير اليوم">
      <strong>📋 تقرير اليوم</strong>
      {!report || !accounts ? (
        <p className="sync-choice-hint">…</p>
      ) : (
        <>
          <Section title="💵 أرقام اليوم" lines={report.figures} empty="لا حركة مسجّلة اليوم." />
          <Section
            title="📡 أجهزة تحتاج انتباهك"
            lines={report.attention.map((a) => `${a.name} · ${a.why}`)}
            empty="لا جهاز يحتاج انتباهًا الآن."
          />
          <Section title="🤝 وعود الدفع" lines={report.promises} empty="لا وعد متأخر ولا وعد اليوم." />
          <Section title="⏰ التذكيرات" lines={report.reminders} empty="لا تذكير اليوم." />
          <div className="assistant-report-part">
            <strong>👥 المندوبون</strong>
            {reps.length === 0 ? (
              <p className="sync-choice-hint">لا مندوبين.</p>
            ) : (
              <div className="assistant-reps">
                <RepAttentionList reps={reps} accounts={accounts} requestsOpen={false} onRequests={() => router.push("/representatives")} />
              </div>
            )}
          </div>
        </>
      )}
      <p className="sync-choice-hint">من بيانات هاتفك فقط. لا يُرسل شيء.</p>
      <div className="card-more-list">
        <button type="button" className="card-more-item" onClick={onBack}>
          ↩️ رجوع
        </button>
      </div>
    </div>
  );
}

/** The phone's records for an answer (each read once, when the answer opens). */
function buildAnswer(intent: AssistantIntent, accounts: StarlinkAccountSummary[]): AssistantAnswer {
  const ledger = loadLedgerStore();
  const cash = loadCashEntries();
  const moves = loadClientMoves();
  const invoices = loadInvoices();
  const adjustments = loadPartyAdjustments();
  const kept = accounts.filter((a) => !a.deletedAt);
  return answerIntent(intent, {
    today: localDay(new Date()),
    accounts,
    clients: loadClientStore(),
    reps: loadRepresentativeStore(),
    ledger,
    cash,
    cashInHand: cashInHandEntries(cash, ledger, loadAccountsBook()),
    sessions: loadSessionCheckResults(),
    remainingOf: (clientId) => {
      const devices = clientDevicesWithHistory(kept, clientId, moves);
      const totals = computeClientCombinedTotals(invoices, adjustments, clientId, devices, ledger, moves);
      return Object.fromEntries(Object.entries(totals).map(([currency, t]) => [currency, t.remaining]));
    },
  });
}

/** 🧠 An answer to «كم على محمد»، «كم في الكاش»، «من ينتهي غدا»، «أجهزة حسين»، «افتح محمد»، «دفعة 5000 من محمد»:
 * lines from the phone's records; tapping one opens that place. Nothing is saved or sent from here. */
export function AssistantAnswerView({
  text,
  intent,
  onOpen,
  onBack,
  onAsk,
}: {
  text: string;
  intent: AssistantIntent;
  onOpen: (href: string) => void;
  onBack: () => void;
  /** Nothing found: maybe he meant a page - «ماذا تقصد؟», where his pick is learned. */
  onAsk: () => void;
}) {
  const accounts = useAccounts();
  const answer = useMemo(() => (accounts ? buildAnswer(intent, accounts) : null), [accounts, intent]);
  const [all, setAll] = useState(false);
  const lines: AnswerLine[] = answer ? (all ? answer.lines : answer.lines.slice(0, REPORT_FIRST)) : [];
  return (
    <div className="assistant-view" role="region" aria-label="الجواب">
      <p className="sync-choice-hint">
        سألت: «<bdi>{text}</bdi>»
      </p>
      {!answer ? (
        <p className="sync-choice-hint">…</p>
      ) : (
        <>
          <strong>
            <bdi>{answer.title}</bdi>
          </strong>
          {answer.hint && <p className="sync-choice-hint">{answer.hint}</p>}
          {lines.length > 0 && (
            <ul className="assistant-list">
              {lines.map((line, i) => (
                <li key={i}>
                  {line.href ? (
                    <button type="button" className="card-more-item assistant-answer-line" onClick={() => onOpen(line.href!)}>
                      <bdi>{line.text}</bdi>
                    </button>
                  ) : (
                    <bdi>{line.text}</bdi>
                  )}
                </li>
              ))}
            </ul>
          )}
          {answer.lines.length > REPORT_FIRST && (
            <button type="button" className="btn-link" onClick={() => setAll((v) => !v)}>
              {all ? "أقل" : `عرض الكل (${answer.lines.length})`}
            </button>
          )}
        </>
      )}
      <p className="sync-choice-hint">من بيانات هاتفك فقط. لا يُحفظ ولا يُرسل شيء.</p>
      <div className="card-more-list">
        {answer && answer.lines.length === 0 && (
          <button type="button" className="card-more-item" onClick={onAsk}>
            🧠 قصدت مكانًا في التطبيق؟
          </button>
        )}
        <button type="button" className="card-more-item" onClick={onBack}>
          ↩️ رجوع
        </button>
      </div>
    </div>
  );
}
