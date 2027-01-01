"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { statementNow, type ReadyStatement } from "@/lib/clientStatement";
import { exportStatementImage } from "@/lib/imageExport";
import { isRepWorkspace } from "@/lib/repMode";
import { SAME_PAGE_ROUTE_EVENT } from "@/lib/shortcuts";
import { parseStatementRoute, STATEMENT_OFFER_EVENT, type PictureSend, type StatementOf } from "@/lib/statementOffer";
import { loadAccounts } from "@/lib/telegramCommands";

const SHOWN_MS = 15_000;

/**
 * 🖼️ «أرسل له كشف حسابه» (lib/statementOffer.ts): after an operation on a customer, one tap sends their statement as a picture. It goes by itself after
 * 15 seconds. Also what the phone opens (`/clients?kashf=…`) when it could not make the picture with the app closed - then it waits for him.
 */
export function StatementOfferBar() {
  const [of, setOf] = useState<StatementOf | null>(null);
  const [ready, setReady] = useState<ReadyStatement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const pathname = usePathname();

  const close = () => {
    window.clearTimeout(timer.current);
    setOf(null);
    setReady(null);
    setError("");
  };

  useEffect(() => {
    if (isRepWorkspace()) return;
    let turn = 0;
    const show = async (next: StatementOf, stays: boolean) => {
      const mine = ++turn;
      window.clearTimeout(timer.current);
      const found = statementNow(next, await loadAccounts());
      if (mine !== turn || !found) return;
      setError("");
      setReady(found);
      setOf(next);
      if (!stays) timer.current = window.setTimeout(close, SHOWN_MS);
    };
    const onOffer = (e: Event) => void show((e as CustomEvent<StatementOf>).detail, false);
    const onSamePage = (e: Event) => {
      const asked = parseStatementRoute((e as CustomEvent<string>).detail);
      if (asked) void show(asked, true);
    };
    window.addEventListener(STATEMENT_OFFER_EVENT, onOffer);
    window.addEventListener(SAME_PAGE_ROUTE_EVENT, onSamePage);
    return () => {
      turn++;
      window.clearTimeout(timer.current);
      window.removeEventListener(STATEMENT_OFFER_EVENT, onOffer);
      window.removeEventListener(SAME_PAGE_ROUTE_EVENT, onSamePage);
    };
  }, []);

  // the phone opened the app on it, whatever page was there before
  useEffect(() => {
    const route = window.location.pathname + window.location.search;
    if (parseStatementRoute(route)) window.dispatchEvent(new CustomEvent(SAME_PAGE_ROUTE_EVENT, { detail: route }));
  }, [pathname]);

  if (!of || !ready) return null;

  async function send(to: PictureSend) {
    window.clearTimeout(timer.current);
    setBusy(true);
    setError("");
    // read again: another operation may have been written since the bar came
    const now = statementNow(of!, await loadAccounts()) ?? ready!;
    const result = await exportStatementImage(now.data, to.phone);
    setBusy(false);
    if (result.ok) close();
    else setError(result.message);
  }

  return (
    <div className="statement-offer" role="status" data-tour="statement-offer">
      <div className="statement-offer-head">
        <strong>✓ سُجّلت · {ready.name}</strong>
        <button type="button" className="dialog-close" onClick={close} aria-label="إغلاق">
          ×
        </button>
      </div>
      {ready.sends.map((to) => (
        <button key={to.label} type="button" className="dialog-primary" disabled={busy} onClick={() => void send(to)}>
          {busy ? "⏳ جارِ تجهيز الصورة…" : to.label}
        </button>
      ))}
      {error && <span className="account-card-alert">{error}</span>}
    </div>
  );
}
